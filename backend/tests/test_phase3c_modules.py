from datetime import datetime, timezone
import io
import json
import re
import time
from typing import Any
from urllib.parse import parse_qs, unquote
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.core.security import get_jwk_client
from app.main import create_application
from app.services.supabase_rest import SupabaseRestClient, get_supabase_rest_client
from app.services.supabase_storage import (
    SupabaseStorageClient,
    get_supabase_storage_client,
)

TEST_SUPABASE_URL = "https://unit-test.supabase.co"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_AUDIENCE = "authenticated"
TEST_KID = "test-ec-key-1"
TEST_ANON_KEY = "sb_publishable_test_anon_key"
TEST_SERVICE_ROLE_KEY = "sb_secret_MUST_NEVER_BE_FORWARDED"
TEST_BUCKET = "evidence-private"

_STORAGE_PATH_RE = re.compile(
    r"^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$"
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _make_es256_token(
    private_key: ec.EllipticCurvePrivateKey,
    *,
    sub: str,
    email: str,
) -> str:
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "role": "authenticated",
        "aud": TEST_AUDIENCE,
        "iss": TEST_ISSUER,
        "iat": now - 10,
        "exp": now + 3600,
    }
    return jwt.encode(payload, private_key, algorithm="ES256", headers={"kid": kid}) if (kid := TEST_KID) else ""


class _StubSigningKey:
    def __init__(self, public_key: object) -> None:
        self.key = public_key


class _StubJWKClient:
    def __init__(self, public_key: object) -> None:
        self._public_key = public_key

    def get_signing_key_from_jwt(self, token: str) -> _StubSigningKey:
        return _StubSigningKey(self._public_key)


class _FakeSupabaseRLSBackend:
    """In-memory PostgREST + Private Storage simulator matching migrations 0001..0003."""

    def __init__(self, public_key: object) -> None:
        self.public_key = public_key
        self.cases: dict[str, dict[str, Any]] = {}
        self.complaint_drafts: dict[str, dict[str, Any]] = {}
        self.evidence_files: dict[str, dict[str, Any]] = {}
        self.protection_progress: dict[tuple[str, str], dict[str, Any]] = {}
        self.saved_support: dict[str, dict[str, Any]] = {}
        self.follow_ups: dict[str, dict[str, Any]] = {}
        self.storage_objects: dict[str, tuple[bytes, str]] = {}
        self.recorded_requests: list[dict[str, Any]] = []
        self.force_storage_upload_error = False

    def _caller_uid(self, auth_header: str) -> str:
        assert auth_header.startswith("Bearer ")
        token = auth_header.split(" ", 1)[1]
        claims = jwt.decode(
            token,
            self.public_key,
            algorithms=["ES256"],
            audience=TEST_AUDIENCE,
            issuer=TEST_ISSUER,
        )
        return str(claims["sub"])

    @staticmethod
    def _eq_value(params: dict[str, list[str]], field: str) -> str | None:
        raw = params.get(field, [None])[0]
        if raw and raw.startswith("eq."):
            return raw[3:]
        return None

    def _record_and_auth(self, request: httpx.Request) -> str | httpx.Response:
        self.recorded_requests.append(
            {
                "method": request.method,
                "url": str(request.url),
                "headers": {k.lower(): v for k, v in request.headers.items()},
            }
        )
        apikey = request.headers.get("apikey")
        auth_header = request.headers.get("authorization", "")
        if apikey != TEST_ANON_KEY or not auth_header.startswith("Bearer "):
            return httpx.Response(401, json={"message": "Unauthorized"})
        return self._caller_uid(auth_header)

    async def handle_rest(self, request: httpx.Request) -> httpx.Response:
        auth = self._record_and_auth(request)
        if isinstance(auth, httpx.Response):
            return auth
        caller_uid = auth

        table = request.url.path.rstrip("/").split("/")[-1]
        params = parse_qs(request.url.query.decode("utf-8"))
        body = json.loads(request.content.decode("utf-8")) if request.content else None
        prefer = request.headers.get("prefer", "")

        if table == "cases":
            return self._handle_cases(request.method, caller_uid, params, body)
        if table == "complaint_drafts":
            return self._handle_complaint_drafts(request.method, caller_uid, params, body, prefer)
        if table == "evidence_files":
            return self._handle_evidence_files(request.method, caller_uid, params, body)
        if table == "protection_progress":
            return self._handle_protection(request.method, caller_uid, params, body, prefer)
        if table == "saved_support":
            return self._handle_saved_support(request.method, caller_uid, params, body, prefer)
        if table == "follow_ups":
            return self._handle_follow_ups(request.method, caller_uid, params, body)
        return httpx.Response(404, json={"message": "Table not found"})

    async def handle_storage(self, request: httpx.Request) -> httpx.Response:
        auth = self._record_and_auth(request)
        if isinstance(auth, httpx.Response):
            return auth
        caller_uid = auth

        path = unquote(request.url.path)
        # /storage/v1/object/authenticated/{bucket}/{object_path...}
        # /storage/v1/object/{bucket}/{object_path...}
        marker = "/storage/v1/object/"
        assert marker in path
        tail = path.split(marker, 1)[1]
        if tail.startswith("authenticated/"):
            authenticated_read = True
            tail = tail[len("authenticated/") :]
        else:
            authenticated_read = False

        bucket, object_path = tail.split("/", 1)
        if bucket != TEST_BUCKET:
            return httpx.Response(404, json={"message": "Bucket not found"})

        parts = object_path.split("/")
        folder_uid = parts[0] if len(parts) >= 1 else ""
        folder_case_id = parts[1] if len(parts) >= 2 else ""
        folder_ev_id = parts[2] if len(parts) >= 3 else ""

        if request.method == "POST":
            if self.force_storage_upload_error:
                return httpx.Response(500, json={"message": "https://internal.storage.fail error"})
            if (
                len(parts) != 4
                or not _STORAGE_PATH_RE.match(object_path)
                or "\\" in object_path
                or ".." in object_path
                or folder_uid != caller_uid
            ):
                return httpx.Response(403, json={"message": "Storage RLS path denied"})
            ev = self.evidence_files.get(folder_ev_id)
            parent = self.cases.get(folder_case_id)
            if (
                not ev
                or not parent
                or ev["user_id"] != caller_uid
                or parent["user_id"] != caller_uid
                or ev["storage_path"] != object_path
                or ev["upload_status"] not in ("pending_upload", "uploaded")
            ):
                return httpx.Response(403, json={"message": "Storage RLS metadata missing"})
            ct = request.headers.get("content-type", "application/octet-stream")
            self.storage_objects[object_path] = (request.content, ct)
            return httpx.Response(200, json={"Key": f"{bucket}/{object_path}"})

        if request.method == "GET":
            assert authenticated_read
            ev = self.evidence_files.get(folder_ev_id)
            parent = self.cases.get(folder_case_id)
            if (
                folder_uid != caller_uid
                or not ev
                or not parent
                or ev["user_id"] != caller_uid
                or parent["user_id"] != caller_uid
                or ev["storage_path"] != object_path
            ):
                return httpx.Response(403, json={"message": "Storage SELECT RLS denied"})
            obj = self.storage_objects.get(object_path)
            if not obj:
                return httpx.Response(404, json={"message": "Not found"})
            raw, ct = obj
            return httpx.Response(200, content=raw, headers={"Content-Type": ct})

        if request.method == "DELETE":
            parent = self.cases.get(folder_case_id)
            if folder_uid != caller_uid or not parent or parent["user_id"] != caller_uid:
                return httpx.Response(403, json={"message": "Storage DELETE RLS denied"})
            if object_path not in self.storage_objects:
                return httpx.Response(404, json={"message": "Not found"})
            self.storage_objects.pop(object_path, None)
            return httpx.Response(200, json={"message": "Deleted"})

        return httpx.Response(405)

    def _owns_case(self, case_id: str, caller_uid: str) -> bool:
        c = self.cases.get(case_id)
        return bool(c and c["user_id"] == caller_uid)

    def _handle_cases(
        self, method: str, caller_uid: str, params: dict[str, list[str]], body: Any
    ) -> httpx.Response:
        cid = self._eq_value(params, "id")
        if method == "GET":
            rows = [
                r
                for r in self.cases.values()
                if r["user_id"] == caller_uid and (cid is None or r["id"] == cid)
            ]
            return httpx.Response(200, json=rows)
        if method == "POST":
            if body.get("user_id") != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            now = _now_iso()
            row = {
                "id": str(uuid4()),
                "user_id": caller_uid,
                "legacy_client_id": body.get("legacy_client_id"),
                "title": body["title"],
                "status": body.get("status", "Active"),
                "category": body.get("category"),
                "incident_data": body.get("incident_data", {}),
                "report_generated": bool(body.get("report_generated", False)),
                "created_at": now,
                "updated_at": now,
            }
            self.cases[row["id"]] = row
            return httpx.Response(201, json=[row])
        return httpx.Response(405)

    def _handle_complaint_drafts(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
        prefer: str,
    ) -> httpx.Response:
        case_id = self._eq_value(params, "case_id")
        if method == "GET":
            rows = [
                d
                for d in self.complaint_drafts.values()
                if d["user_id"] == caller_uid
                and (case_id is None or d["case_id"] == case_id)
            ]
            return httpx.Response(200, json=rows)
        if method == "POST":
            if not self._owns_case(body["case_id"], caller_uid) or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            existing = self.complaint_drafts.get(body["case_id"])
            if existing and "resolution=merge-duplicates" not in prefer:
                return httpx.Response(409, json={"code": "23505"})
            now = _now_iso()
            row = {
                "id": existing["id"] if existing else str(uuid4()),
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "status": body["status"],
                "sections": body["sections"],
                "generated_sections": body["generated_sections"],
                "confirmed_fields": body.get("confirmed_fields", []),
                "edited_fields": body.get("edited_fields", []),
                "last_saved_at": body.get("last_saved_at", now),
                "exported_at": body.get("exported_at"),
                "created_at": existing["created_at"] if existing else now,
                "updated_at": now,
            }
            self.complaint_drafts[body["case_id"]] = row
            return httpx.Response(201, json=[row])
        return httpx.Response(405)

    def _handle_evidence_files(
        self, method: str, caller_uid: str, params: dict[str, list[str]], body: Any
    ) -> httpx.Response:
        ev_id = self._eq_value(params, "id")
        case_id = self._eq_value(params, "case_id")
        if method == "GET":
            rows = [
                r
                for r in self.evidence_files.values()
                if r["user_id"] == caller_uid
                and (ev_id is None or r["id"] == ev_id)
                and (case_id is None or r["case_id"] == case_id)
            ]
            return httpx.Response(200, json=rows)
        if method == "POST":
            if not self._owns_case(body["case_id"], caller_uid) or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            now = _now_iso()
            rid = body.get("id") or str(uuid4())
            row = {
                "id": rid,
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "legacy_client_id": body.get("legacy_client_id"),
                "file_name": body["file_name"],
                "mime_type": body.get("mime_type"),
                "size_bytes": body["size_bytes"],
                "storage_bucket": body.get("storage_bucket", TEST_BUCKET),
                "storage_path": body.get("storage_path"),
                "sha256_checksum": body.get("sha256_checksum"),
                "upload_status": body.get("upload_status", "pending_upload"),
                "created_at": now,
                "updated_at": now,
            }
            self.evidence_files[rid] = row
            return httpx.Response(201, json=[row])
        if method == "PATCH":
            row = self.evidence_files.get(ev_id or "")
            if not row or row["user_id"] != caller_uid or (case_id and row["case_id"] != case_id):
                return httpx.Response(200, json=[])
            updated = {**row, **body, "updated_at": _now_iso()}
            self.evidence_files[row["id"]] = updated
            return httpx.Response(200, json=[updated])
        if method == "DELETE":
            row = self.evidence_files.get(ev_id or "")
            if not row or row["user_id"] != caller_uid or (case_id and row["case_id"] != case_id):
                return httpx.Response(200, json=[])
            self.evidence_files.pop(row["id"])
            return httpx.Response(200, json=[row])
        return httpx.Response(405)

    def _handle_protection(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
        prefer: str,
    ) -> httpx.Response:
        case_id = self._eq_value(params, "case_id")
        if method == "GET":
            rows = [
                r
                for r in self.protection_progress.values()
                if r["user_id"] == caller_uid
                and (case_id is None or r["case_id"] == case_id)
            ]
            return httpx.Response(200, json=rows)
        if method == "POST":
            if not self._owns_case(body["case_id"], caller_uid) or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            key = (body["case_id"], body["recommendation_id"])
            existing = self.protection_progress.get(key)
            if existing and "resolution=merge-duplicates" not in prefer:
                return httpx.Response(409, json={"code": "23505"})
            now = _now_iso()
            row = {
                "id": existing["id"] if existing else str(uuid4()),
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "recommendation_id": body["recommendation_id"],
                "completed": bool(body["completed"]),
                "created_at": existing["created_at"] if existing else now,
                "updated_at": now,
            }
            self.protection_progress[key] = row
            return httpx.Response(201, json=[row])
        return httpx.Response(405)

    def _handle_saved_support(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
        prefer: str,
    ) -> httpx.Response:
        saved_id = self._eq_value(params, "id")
        case_id = self._eq_value(params, "case_id")
        if method == "GET":
            rows = [
                r
                for r in self.saved_support.values()
                if r["user_id"] == caller_uid
                and (saved_id is None or r["id"] == saved_id)
                and (case_id is None or r["case_id"] == case_id)
            ]
            return httpx.Response(200, json=rows)
        if method == "POST":
            if not self._owns_case(body["case_id"], caller_uid) or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            existing = next(
                (
                    r
                    for r in self.saved_support.values()
                    if r["case_id"] == body["case_id"]
                    and r["option_id"] == body["option_id"]
                ),
                None,
            )
            if existing and "resolution=merge-duplicates" not in prefer:
                return httpx.Response(409, json={"code": "23505"})
            now = _now_iso()
            rid = existing["id"] if existing else str(uuid4())
            row = {
                "id": rid,
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "option_id": body["option_id"],
                "title": body["title"],
                "category": body["category"],
                "provider_kind": body["provider_kind"],
                "status": body.get("status", "Saved"),
                "notes": body.get("notes"),
                "created_at": existing["created_at"] if existing else now,
                "updated_at": now,
            }
            self.saved_support[rid] = row
            return httpx.Response(201, json=[row])
        if method == "PATCH":
            row = self.saved_support.get(saved_id or "")
            if not row or row["user_id"] != caller_uid:
                return httpx.Response(200, json=[])
            updated = {**row, **body, "updated_at": _now_iso()}
            self.saved_support[row["id"]] = updated
            return httpx.Response(200, json=[updated])
        if method == "DELETE":
            row = self.saved_support.get(saved_id or "")
            if not row or row["user_id"] != caller_uid:
                return httpx.Response(200, json=[])
            self.saved_support.pop(row["id"])
            return httpx.Response(200, json=[row])
        return httpx.Response(405)

    def _handle_follow_ups(
        self, method: str, caller_uid: str, params: dict[str, list[str]], body: Any
    ) -> httpx.Response:
        fid = self._eq_value(params, "id")
        case_id = self._eq_value(params, "case_id")
        source_module = self._eq_value(params, "source_module")
        source_key = self._eq_value(params, "source_key")
        status_eq = self._eq_value(params, "status")

        def _matches(r: dict[str, Any]) -> bool:
            return (
                r["user_id"] == caller_uid
                and (fid is None or r["id"] == fid)
                and (case_id is None or r["case_id"] == case_id)
                and (source_module is None or r["source_module"] == source_module)
                and (source_key is None or r.get("source_key") == source_key)
                and (status_eq is None or r["status"] == status_eq)
            )

        if method == "GET":
            return httpx.Response(
                200, json=[r for r in self.follow_ups.values() if _matches(r)]
            )
        if method == "POST":
            if not self._owns_case(body["case_id"], caller_uid) or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501"})
            if body.get("source_key"):
                dup = next(
                    (
                        r
                        for r in self.follow_ups.values()
                        if r["case_id"] == body["case_id"]
                        and r.get("source_key") == body["source_key"]
                    ),
                    None,
                )
                if dup:
                    return httpx.Response(409, json={"code": "23505"})
            now = _now_iso()
            rid = str(uuid4())
            row = {
                "id": rid,
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "legacy_client_id": body.get("legacy_client_id"),
                "source_key": body.get("source_key"),
                "title": body["title"],
                "description": body.get("description"),
                "source_module": body["source_module"],
                "origin_note": body["origin_note"],
                "status": body.get("status", "Pending"),
                "due_date": body.get("due_date"),
                "created_at": now,
                "updated_at": now,
            }
            self.follow_ups[rid] = row
            return httpx.Response(201, json=[row])
        if method == "PATCH":
            rows = [r for r in self.follow_ups.values() if _matches(r)]
            updated_rows = []
            for r in rows:
                upd = {**r, **body, "updated_at": _now_iso()}
                self.follow_ups[r["id"]] = upd
                updated_rows.append(upd)
            return httpx.Response(200, json=updated_rows)
        if method == "DELETE":
            rows = [r for r in self.follow_ups.values() if _matches(r)]
            for r in rows:
                self.follow_ups.pop(r["id"])
            return httpx.Response(200, json=rows)
        return httpx.Response(405)


@pytest.fixture
def phase3c_env(monkeypatch: pytest.MonkeyPatch):
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    test_settings = Settings(
        _env_file=None,
        SUPABASE_URL=TEST_SUPABASE_URL,
        SUPABASE_ANON_KEY=TEST_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY=TEST_SERVICE_ROLE_KEY,
        SUPABASE_JWT_AUDIENCE=TEST_AUDIENCE,
        SUPABASE_JWT_SECRET="",
        EVIDENCE_STORAGE_BUCKET=TEST_BUCKET,
        MAX_EVIDENCE_FILE_BYTES=10485760,
    )

    monkeypatch.setattr(
        "app.core.security.get_jwk_client",
        lambda _url: _StubJWKClient(public_key),
    )

    state = _FakeSupabaseRLSBackend(public_key=public_key)
    rest_transport = httpx.MockTransport(state.handle_rest)
    storage_transport = httpx.MockTransport(state.handle_storage)

    app = create_application()
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_supabase_rest_client] = lambda: SupabaseRestClient(
        settings=test_settings, transport=rest_transport
    )
    app.dependency_overrides[
        get_supabase_storage_client
    ] = lambda: SupabaseStorageClient(
        settings=test_settings, transport=storage_transport
    )

    user_a_id = str(uuid4())
    user_b_id = str(uuid4())
    token_a = _make_es256_token(private_key, sub=user_a_id, email="user-a@example.com")
    token_b = _make_es256_token(private_key, sub=user_b_id, email="user-b@example.com")

    client = TestClient(app)
    case_resp = client.post(
        "/api/v1/cases",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"title": "Phase 3C Test Case", "category": "financial_fraud"},
    )
    assert case_resp.status_code == 201
    case_a_id = case_resp.json()["id"]

    yield {
        "client": client,
        "state": state,
        "user_a_id": user_a_id,
        "user_b_id": user_b_id,
        "token_a": token_a,
        "token_b": token_b,
        "case_a_id": case_a_id,
    }
    app.dependency_overrides.clear()
    get_jwk_client.cache_clear()


def test_phase3c_endpoints_require_authentication(phase3c_env) -> None:
    client = phase3c_env["client"]
    cid = phase3c_env["case_a_id"]
    uid = str(uuid4())

    for method, path in [
        ("GET", f"/api/v1/cases/{cid}/complaint-draft"),
        ("PUT", f"/api/v1/cases/{cid}/complaint-draft"),
        ("GET", f"/api/v1/cases/{cid}/evidence"),
        ("POST", f"/api/v1/cases/{cid}/evidence"),
        ("POST", f"/api/v1/cases/{cid}/evidence/metadata"),
        ("GET", f"/api/v1/cases/{cid}/evidence/{uid}/download"),
        ("DELETE", f"/api/v1/cases/{cid}/evidence/{uid}"),
        ("GET", "/api/v1/protection-progress"),
        ("GET", f"/api/v1/cases/{cid}/protection-progress"),
        ("PUT", f"/api/v1/cases/{cid}/protection-progress/rec-1"),
        ("GET", "/api/v1/saved-support"),
        ("GET", f"/api/v1/cases/{cid}/saved-support"),
        ("PUT", f"/api/v1/cases/{cid}/saved-support/cyber-1930"),
        ("PATCH", f"/api/v1/saved-support/{uid}"),
        ("DELETE", f"/api/v1/saved-support/{uid}"),
        ("GET", "/api/v1/follow-ups"),
        ("GET", f"/api/v1/cases/{cid}/follow-ups"),
        ("POST", f"/api/v1/cases/{cid}/follow-ups"),
        ("PATCH", f"/api/v1/follow-ups/{uid}"),
        ("DELETE", f"/api/v1/follow-ups/{uid}"),
    ]:
        assert client.request(method, path).status_code == 401


def test_complaint_drafts_crud_validation_and_isolation(phase3c_env) -> None:
    client = phase3c_env["client"]
    cid = phase3c_env["case_a_id"]
    headers_a = {"Authorization": f"Bearer {phase3c_env['token_a']}"}
    headers_b = {"Authorization": f"Bearer {phase3c_env['token_b']}"}

    assert client.get(f"/api/v1/cases/{cid}/complaint-draft", headers=headers_a).status_code == 404

    payload = {
        "status": "Reviewed",
        "sections": {
            "subject": "Formal Complaint Regarding Unauthorized UPI Transfer",
            "incidentSummary": "Received impersonation call.",
        },
        "generated_sections": {
            "subject": "Generated Subject",
            "incidentSummary": "Generated Summary",
        },
        "confirmed_fields": ["subject", "subject"],
        "edited_fields": ["incidentSummary"],
    }
    saved = client.put(
        f"/api/v1/cases/{cid}/complaint-draft", headers=headers_a, json=payload
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body["status"] == "Reviewed"
    assert body["confirmed_fields"] == ["subject"]
    assert body["sections"]["subject"] == "Formal Complaint Regarding Unauthorized UPI Transfer"

    fetched = client.get(f"/api/v1/cases/{cid}/complaint-draft", headers=headers_a)
    assert fetched.status_code == 200
    assert fetched.json()["id"] == body["id"]

    # Reject "Submitted" status, unknown section keys, and spoofed user_id
    assert (
        client.put(
            f"/api/v1/cases/{cid}/complaint-draft",
            headers=headers_a,
            json={**payload, "status": "Submitted"},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/cases/{cid}/complaint-draft",
            headers=headers_a,
            json={
                **payload,
                "sections": {"subject": "OK", "inventedField": "No"},
            },
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/cases/{cid}/complaint-draft",
            headers=headers_a,
            json={**payload, "user_id": phase3c_env["user_b_id"]},
        ).status_code
        == 422
    )

    # User B isolation
    assert client.get(f"/api/v1/cases/{cid}/complaint-draft", headers=headers_b).status_code == 404
    assert (
        client.put(
            f"/api/v1/cases/{cid}/complaint-draft", headers=headers_b, json=payload
        ).status_code
        == 404
    )


def test_evidence_upload_download_delete_validation_and_rollback(phase3c_env) -> None:
    client = phase3c_env["client"]
    state: _FakeSupabaseRLSBackend = phase3c_env["state"]
    cid = phase3c_env["case_a_id"]
    uid_a = phase3c_env["user_a_id"]
    headers_a = {"Authorization": f"Bearer {phase3c_env['token_a']}"}
    headers_b = {"Authorization": f"Bearer {phase3c_env['token_b']}"}

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"fake-image-payload"
    upload_resp = client.post(
        f"/api/v1/cases/{cid}/evidence",
        headers=headers_a,
        files={"file": ("..\\..\\screenshot receipt.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert upload_resp.status_code == 201
    ev = upload_resp.json()
    ev_id = ev["id"]
    assert ev["upload_status"] == "uploaded"
    assert ev["storage_bucket"] == TEST_BUCKET
    assert ev["storage_path"].startswith(f"{uid_a}/{cid}/{ev_id}/")
    assert ".." not in ev["storage_path"]
    assert ev["download_url"] == f"/api/v1/cases/{cid}/evidence/{ev_id}/download"
    assert TEST_SUPABASE_URL not in ev["download_url"]

    # Download streams private object via authenticated user JWT only
    dl = client.get(ev["download_url"], headers=headers_a)
    assert dl.status_code == 200
    assert dl.content == png_bytes
    assert "attachment" in dl.headers.get("content-disposition", "")
    assert dl.headers.get("x-content-type-options") == "nosniff"
    assert "no-store" in dl.headers.get("cache-control", "")

    # User B cannot list, upload, download, or delete User A's evidence
    assert client.get(f"/api/v1/cases/{cid}/evidence", headers=headers_b).status_code == 404
    assert client.get(ev["download_url"], headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/cases/{cid}/evidence/{ev_id}", headers=headers_b).status_code == 404
    assert (
        client.post(
            f"/api/v1/cases/{cid}/evidence",
            headers=headers_b,
            files={"file": ("hack.png", io.BytesIO(png_bytes), "image/png")},
        ).status_code
        == 404
    )

    # Size & type validation
    assert (
        client.post(
            f"/api/v1/cases/{cid}/evidence",
            headers=headers_a,
            files={"file": ("empty.png", io.BytesIO(b""), "image/png")},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/cases/{cid}/evidence",
            headers=headers_a,
            files={"file": ("too-big.txt", io.BytesIO(b"a" * (10485760 + 1)), "text/plain")},
        ).status_code
        == 413
    )
    assert (
        client.post(
            f"/api/v1/cases/{cid}/evidence",
            headers=headers_a,
            files={"file": ("payload.svg", io.BytesIO(b"<svg></svg>"), "image/svg+xml")},
        ).status_code
        == 415
    )

    # Storage failure cleans up pending DB row and never leaks internal URLs
    state.force_storage_upload_error = True
    fail_resp = client.post(
        f"/api/v1/cases/{cid}/evidence",
        headers=headers_a,
        files={"file": ("receipt.txt", io.BytesIO(b"tx ref 123"), "text/plain")},
    )
    assert fail_resp.status_code == 502
    assert "internal.storage.fail" not in fail_resp.text
    assert len(state.evidence_files) == 1
    state.force_storage_upload_error = False

    # Metadata-only upload allowed with upload_status="metadata_only" & no download_url
    meta_resp = client.post(
        f"/api/v1/cases/{cid}/evidence/metadata",
        headers=headers_a,
        json={"file_name": "legacy-email.eml", "mime_type": "message/rfc822", "size_bytes": 1200},
    )
    assert meta_resp.status_code == 201
    assert meta_resp.json()["upload_status"] == "metadata_only"
    assert meta_resp.json()["download_url"] is None
    assert (
        client.get(
            f"/api/v1/cases/{cid}/evidence/{meta_resp.json()['id']}/download",
            headers=headers_a,
        ).status_code
        == 404
    )

    # Delete removes both storage object and DB row
    assert client.delete(f"/api/v1/cases/{cid}/evidence/{ev_id}", headers=headers_a).status_code == 204
    assert ev["storage_path"] not in state.storage_objects
    assert ev_id not in state.evidence_files


def test_protection_saved_support_and_followups_sync_and_isolation(phase3c_env) -> None:
    client = phase3c_env["client"]
    state: _FakeSupabaseRLSBackend = phase3c_env["state"]
    cid = phase3c_env["case_a_id"]
    headers_a = {"Authorization": f"Bearer {phase3c_env['token_a']}"}
    headers_b = {"Authorization": f"Bearer {phase3c_env['token_b']}"}

    # 1. Create a Protection follow-up then toggle protection_progress -> syncs follow-up status
    rec_id = "freeze-upi-id"
    fu_prot = client.post(
        f"/api/v1/cases/{cid}/follow-ups",
        headers=headers_a,
        json={
            "title": "Freeze UPI handle",
            "source_module": "Protection & Recovery",
            "origin_note": "High priority containment",
            "source_key": f"{cid}::{rec_id}",
        },
    )
    assert fu_prot.status_code == 201
    fu_prot_id = fu_prot.json()["id"]

    # Duplicate source_key returns existing follow-up rather than crashing
    fu_dup = client.post(
        f"/api/v1/cases/{cid}/follow-ups",
        headers=headers_a,
        json={
            "title": "Freeze UPI handle",
            "source_module": "Protection & Recovery",
            "origin_note": "Duplicate add",
            "source_key": f"{cid}::{rec_id}",
        },
    )
    assert fu_dup.json()["id"] == fu_prot_id

    prog = client.put(
        f"/api/v1/cases/{cid}/protection-progress/{rec_id}",
        headers=headers_a,
        json={"completed": True},
    )
    assert prog.status_code == 200
    assert prog.json()["completed"] is True
    assert state.follow_ups[fu_prot_id]["status"] == "Completed"

    # Reverting follow-up status syncs back to protection_progress
    fu_patch = client.patch(
        f"/api/v1/follow-ups/{fu_prot_id}",
        headers=headers_a,
        json={"status": "Pending"},
    )
    assert fu_patch.status_code == 200
    assert state.protection_progress[(cid, rec_id)]["completed"] is False

    # 2. Saved support + Support Marketplace follow-up sync and orphan cleanup on delete
    sup = client.put(
        f"/api/v1/cases/{cid}/saved-support/cyber-1930",
        headers=headers_a,
        json={
            "title": "National Cyber Crime Helpline 1930",
            "category": "financial_grievance",
            "provider_kind": "official_government",
            "status": "Saved",
        },
    )
    assert sup.status_code == 200
    saved_id = sup.json()["id"]

    fu_sup = client.post(
        f"/api/v1/cases/{cid}/follow-ups",
        headers=headers_a,
        json={
            "title": "Call 1930 Helpline",
            "source_module": "Support Marketplace",
            "origin_note": "Saved official helpline",
            "source_key": f"{cid}::support::cyber-1930",
        },
    )
    assert fu_sup.status_code == 201
    fu_sup_id = fu_sup.json()["id"]

    sup_patch = client.patch(
        f"/api/v1/saved-support/{saved_id}",
        headers=headers_a,
        json={"status": "Contacted", "notes": "Ticket ref logged"},
    )
    assert sup_patch.status_code == 200
    assert state.follow_ups[fu_sup_id]["status"] == "In Progress"

    # Deleting saved support also removes linked Support Marketplace follow-up
    assert client.delete(f"/api/v1/saved-support/{saved_id}", headers=headers_a).status_code == 204
    assert saved_id not in state.saved_support
    assert fu_sup_id not in state.follow_ups

    # 3. User B RLS isolation across protection, saved support, and follow-ups
    assert client.get("/api/v1/protection-progress", headers=headers_b).json() == []
    assert client.get("/api/v1/saved-support", headers=headers_b).json() == []
    assert client.get("/api/v1/follow-ups", headers=headers_b).json() == []
    assert client.get(f"/api/v1/cases/{cid}/follow-ups", headers=headers_b).status_code == 404
    assert (
        client.put(
            f"/api/v1/cases/{cid}/protection-progress/{rec_id}",
            headers=headers_b,
            json={"completed": True},
        ).status_code
        == 404
    )
    assert client.patch(f"/api/v1/follow-ups/{fu_prot_id}", headers=headers_b, json={"status": "Completed"}).status_code == 404
    assert client.delete(f"/api/v1/follow-ups/{fu_prot_id}", headers=headers_b).status_code == 404

    # 4. Header security check: zero service_role tokens forwarded across REST + Storage
    for req in state.recorded_requests:
        assert req["headers"]["apikey"] == TEST_ANON_KEY
        assert TEST_SERVICE_ROLE_KEY not in str(req["headers"])
