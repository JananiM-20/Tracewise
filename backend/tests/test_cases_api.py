from datetime import datetime, timezone
import json
import time
from typing import Any
from urllib.parse import parse_qs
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

TEST_SUPABASE_URL = "https://unit-test.supabase.co"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_AUDIENCE = "authenticated"
TEST_KID = "test-ec-key-1"
TEST_ANON_KEY = "sb_publishable_test_anon_key"
TEST_SERVICE_ROLE_KEY = "sb_secret_MUST_NEVER_BE_FORWARDED"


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
    return jwt.encode(payload, private_key, algorithm="ES256", headers={"kid": TEST_KID})


class _StubSigningKey:
    def __init__(self, public_key: object) -> None:
        self.key = public_key


class _StubJWKClient:
    def __init__(self, public_key: object) -> None:
        self._public_key = public_key

    def get_signing_key_from_jwt(self, token: str) -> _StubSigningKey:
        return _StubSigningKey(self._public_key)


class _FakePostgRESTState:
    """In-memory PostgREST simulator enforcing Supabase auth.uid() RLS checks."""

    def __init__(self, public_key: object) -> None:
        self.public_key = public_key
        self.cases: dict[str, dict[str, Any]] = {}
        self.messages: list[dict[str, Any]] = []
        self.assessments: dict[str, dict[str, Any]] = {}
        self.recorded_requests: list[dict[str, Any]] = []
        self.force_connect_error = False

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

    async def handle(self, request: httpx.Request) -> httpx.Response:
        self.recorded_requests.append(
            {
                "method": request.method,
                "url": str(request.url),
                "headers": {k.lower(): v for k, v in request.headers.items()},
                "body": request.content.decode("utf-8") if request.content else None,
            }
        )

        if self.force_connect_error:
            raise httpx.ConnectError("Sensitive internal host https://secret.internal down")

        apikey = request.headers.get("apikey")
        auth_header = request.headers.get("authorization", "")
        if apikey != TEST_ANON_KEY or not auth_header.startswith("Bearer "):
            return httpx.Response(401, json={"message": "Unauthorized"})

        caller_uid = self._caller_uid(auth_header)
        table = request.url.path.rstrip("/").split("/")[-1]
        params = parse_qs(request.url.query.decode("utf-8"))
        body = json.loads(request.content.decode("utf-8")) if request.content else None
        prefer = request.headers.get("prefer", "")

        if table == "cases":
            return self._handle_cases(request.method, caller_uid, params, body)
        if table == "case_messages":
            return self._handle_messages(request.method, caller_uid, params, body, prefer)
        if table == "intelligence_assessments":
            return self._handle_assessments(request.method, caller_uid, params, body, prefer)

        return httpx.Response(404, json={"message": "Table not found"})

    def _handle_cases(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
    ) -> httpx.Response:
        case_id_filter = self._eq_value(params, "id")
        if method == "GET":
            rows = [
                row
                for row in self.cases.values()
                if row["user_id"] == caller_uid
                and (case_id_filter is None or row["id"] == case_id_filter)
            ]
            rows.sort(key=lambda r: r["updated_at"], reverse=True)
            return httpx.Response(200, json=rows)

        if method == "POST":
            if body.get("user_id") != caller_uid:
                return httpx.Response(403, json={"code": "42501", "message": "RLS violation"})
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

        if method == "PATCH":
            if not case_id_filter:
                return httpx.Response(400, json={"code": "22P02", "message": "Missing id"})
            row = self.cases.get(case_id_filter)
            if not row or row["user_id"] != caller_uid:
                return httpx.Response(200, json=[])
            updated = {**row, **body, "updated_at": _now_iso()}
            self.cases[case_id_filter] = updated
            return httpx.Response(200, json=[updated])

        return httpx.Response(405, json={"message": "Method not allowed"})

    def _handle_messages(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
        prefer: str,
    ) -> httpx.Response:
        case_id_filter = self._eq_value(params, "case_id")

        if method == "GET":
            rows = [
                m
                for m in self.messages
                if m["user_id"] == caller_uid
                and (case_id_filter is None or m["case_id"] == case_id_filter)
            ]
            if params.get("order", [""])[0] == "sequence_no.desc":
                rows.sort(key=lambda r: r["sequence_no"], reverse=True)
            else:
                rows.sort(key=lambda r: r["sequence_no"])
            if "limit" in params:
                rows = rows[: int(params["limit"][0])]
            return httpx.Response(200, json=rows)

        if method == "DELETE":
            not_in_raw = params.get("sequence_no", [None])[0]
            keep_seqs: set[int] | None = None
            if not_in_raw and not_in_raw.startswith("not.in.(") and not_in_raw.endswith(")"):
                inner = not_in_raw[len("not.in.(") : -1]
                keep_seqs = {int(x) for x in inner.split(",") if x}

            deleted: list[dict[str, Any]] = []
            remaining: list[dict[str, Any]] = []
            for m in self.messages:
                matches_case = m["user_id"] == caller_uid and (
                    case_id_filter is None or m["case_id"] == case_id_filter
                )
                should_delete = matches_case and (
                    keep_seqs is None or m["sequence_no"] not in keep_seqs
                )
                if should_delete:
                    deleted.append(m)
                else:
                    remaining.append(m)
            self.messages = remaining
            return httpx.Response(200, json=deleted)

        if method == "POST":
            items = body if isinstance(body, list) else [body]
            saved: list[dict[str, Any]] = []
            is_upsert = "resolution=merge-duplicates" in prefer
            for item in items:
                parent = self.cases.get(item["case_id"])
                if not parent or parent["user_id"] != caller_uid or item["user_id"] != caller_uid:
                    return httpx.Response(403, json={"code": "42501", "message": "RLS violation"})
                existing_idx = next(
                    (
                        i
                        for i, m in enumerate(self.messages)
                        if m["case_id"] == item["case_id"]
                        and m["sequence_no"] == item["sequence_no"]
                    ),
                    None,
                )
                if existing_idx is not None:
                    if not is_upsert:
                        return httpx.Response(409, json={"code": "23505", "message": "Duplicate"})
                    row = {**self.messages[existing_idx], **item}
                    self.messages[existing_idx] = row
                    saved.append(row)
                else:
                    row = {
                        "id": str(uuid4()),
                        "case_id": item["case_id"],
                        "user_id": caller_uid,
                        "client_msg_id": item.get("client_msg_id"),
                        "sequence_no": item["sequence_no"],
                        "role": item["role"],
                        "content": item["content"],
                        "question_id": item.get("question_id"),
                        "ui_metadata": item.get("ui_metadata", {}),
                        "created_at": _now_iso(),
                    }
                    self.messages.append(row)
                    saved.append(row)
            return httpx.Response(201, json=saved)

        return httpx.Response(405, json={"message": "Method not allowed"})

    def _handle_assessments(
        self,
        method: str,
        caller_uid: str,
        params: dict[str, list[str]],
        body: Any,
        prefer: str,
    ) -> httpx.Response:
        case_id_filter = self._eq_value(params, "case_id")

        if method == "GET":
            rows = [
                a
                for a in self.assessments.values()
                if a["user_id"] == caller_uid
                and (case_id_filter is None or a["case_id"] == case_id_filter)
            ]
            return httpx.Response(200, json=rows)

        if method == "POST":
            parent = self.cases.get(body["case_id"])
            if not parent or parent["user_id"] != caller_uid or body["user_id"] != caller_uid:
                return httpx.Response(403, json={"code": "42501", "message": "RLS violation"})
            now = _now_iso()
            existing = self.assessments.get(body["case_id"])
            if existing and "resolution=merge-duplicates" not in prefer:
                return httpx.Response(409, json={"code": "23505", "message": "Duplicate"})
            row = {
                "id": existing["id"] if existing else str(uuid4()),
                "case_id": body["case_id"],
                "user_id": caller_uid,
                "risk_severity": body.get("risk_severity"),
                "assessment_confidence": body.get("assessment_confidence"),
                "recovery_outlook": body.get("recovery_outlook"),
                "assessment_snapshot": body.get("assessment_snapshot", {}),
                "executive_summary_note": body.get("executive_summary_note"),
                "complainant_context_note": body.get("complainant_context_note"),
                "reviewed_by_user": bool(body.get("reviewed_by_user", False)),
                "reviewed_at": body.get("reviewed_at"),
                "created_at": existing["created_at"] if existing else now,
                "updated_at": now,
            }
            self.assessments[body["case_id"]] = row
            return httpx.Response(201, json=[row])

        return httpx.Response(405, json={"message": "Method not allowed"})


@pytest.fixture
def api_env(monkeypatch: pytest.MonkeyPatch):
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()

    test_settings = Settings(
        _env_file=None,
        SUPABASE_URL=TEST_SUPABASE_URL,
        SUPABASE_ANON_KEY=TEST_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY=TEST_SERVICE_ROLE_KEY,
        SUPABASE_JWT_AUDIENCE=TEST_AUDIENCE,
        SUPABASE_JWT_SECRET="",
    )

    monkeypatch.setattr(
        "app.core.security.get_jwk_client",
        lambda _url: _StubJWKClient(public_key),
    )

    state = _FakePostgRESTState(public_key=public_key)
    transport = httpx.MockTransport(state.handle)

    app = create_application()
    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_supabase_rest_client] = lambda: SupabaseRestClient(
        settings=test_settings,
        transport=transport,
    )

    user_a_id = str(uuid4())
    user_b_id = str(uuid4())
    token_a = _make_es256_token(private_key, sub=user_a_id, email="user-a@example.com")
    token_b = _make_es256_token(private_key, sub=user_b_id, email="user-b@example.com")

    client = TestClient(app)
    yield {
        "client": client,
        "state": state,
        "user_a_id": user_a_id,
        "user_b_id": user_b_id,
        "token_a": token_a,
        "token_b": token_b,
    }
    app.dependency_overrides.clear()
    get_jwk_client.cache_clear()


def test_unauthenticated_requests_are_rejected(api_env) -> None:
    client = api_env["client"]
    case_id = str(uuid4())
    for method, path in [
        ("GET", "/api/v1/cases"),
        ("POST", "/api/v1/cases"),
        ("GET", f"/api/v1/cases/{case_id}"),
        ("PATCH", f"/api/v1/cases/{case_id}"),
        ("GET", f"/api/v1/cases/{case_id}/messages"),
        ("PUT", f"/api/v1/cases/{case_id}/messages"),
        ("POST", f"/api/v1/cases/{case_id}/messages"),
        ("GET", f"/api/v1/cases/{case_id}/assessment"),
        ("PUT", f"/api/v1/cases/{case_id}/assessment"),
    ]:
        resp = client.request(method, path)
        assert resp.status_code == 401


def test_token_forwarding_uses_anon_key_and_user_jwt_never_service_role(api_env) -> None:
    client = api_env["client"]
    state: _FakePostgRESTState = api_env["state"]
    token_a = api_env["token_a"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    create_resp = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={
            "title": "UPI Call Scam",
            "category": "financial_fraud",
            "incident_data": {"description": "Caller impersonated bank staff"},
        },
    )
    assert create_resp.status_code == 201
    case_id = create_resp.json()["id"]
    assert create_resp.json()["user_id"] == api_env["user_a_id"]

    assert client.get("/api/v1/cases", headers=headers_a).status_code == 200
    assert (
        client.post(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_a,
            json={"role": "user", "content": "I received a suspicious call."},
        ).status_code
        == 201
    )
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/assessment",
            headers=headers_a,
            json={"risk_severity": "High", "assessment_confidence": "Moderate"},
        ).status_code
        == 200
    )

    assert len(state.recorded_requests) >= 4
    for req in state.recorded_requests:
        assert req["headers"]["apikey"] == TEST_ANON_KEY
        assert req["headers"]["authorization"] == f"Bearer {token_a}"
        assert TEST_SERVICE_ROLE_KEY not in str(req["headers"])
        assert TEST_SERVICE_ROLE_KEY not in (req["body"] or "")


def test_two_user_ownership_isolation_across_all_endpoints(api_env) -> None:
    client = api_env["client"]
    headers_a = {"Authorization": f"Bearer {api_env['token_a']}"}
    headers_b = {"Authorization": f"Bearer {api_env['token_b']}"}

    created = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={"title": "Account Takeover", "category": "account_compromise"},
    )
    assert created.status_code == 201
    case_id = created.json()["id"]

    assert (
        client.post(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_a,
            json={"role": "user", "content": "Password reset email arrived unexpectedly."},
        ).status_code
        == 201
    )
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/assessment",
            headers=headers_a,
            json={
                "risk_severity": "High",
                "assessment_confidence": "High",
                "executive_summary_note": "Confirmed unauthorized reset alert.",
            },
        ).status_code
        == 200
    )

    # User B must not see User A's case in list or access/mutate any child resource.
    list_b = client.get("/api/v1/cases", headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json() == []

    assert client.get(f"/api/v1/cases/{case_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/v1/cases/{case_id}",
            headers=headers_b,
            json={"title": "Tampered by B"},
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/cases/{case_id}/messages", headers=headers_b).status_code == 404
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_b,
            json={"messages": [{"role": "user", "content": "Overwrite attempt"}]},
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_b,
            json={"role": "user", "content": "Injection attempt"},
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/cases/{case_id}/assessment", headers=headers_b).status_code == 404
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/assessment",
            headers=headers_b,
            json={"risk_severity": "Low"},
        ).status_code
        == 404
    )

    # User A's case, messages, and assessment remain intact.
    detail_a = client.get(f"/api/v1/cases/{case_id}", headers=headers_a)
    assert detail_a.status_code == 200
    payload = detail_a.json()
    assert payload["title"] == "Account Takeover"
    assert len(payload["messages"]) == 1
    assert payload["assessment"]["risk_severity"] == "High"


def test_validation_rejects_client_user_id_and_invalid_constraints(api_env) -> None:
    client = api_env["client"]
    headers_a = {"Authorization": f"Bearer {api_env['token_a']}"}
    spoofed_uid = str(uuid4())

    assert (
        client.post(
            "/api/v1/cases",
            headers=headers_a,
            json={"title": "Spoof Test", "user_id": spoofed_uid},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/cases",
            headers=headers_a,
            json={"title": "   "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/cases",
            headers=headers_a,
            json={"title": "Bad Status", "status": "Closed"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/cases",
            headers=headers_a,
            json={"title": "Bad Category", "category": "ransomware"},
        ).status_code
        == 422
    )

    valid_case = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={"title": "Valid Case"},
    )
    assert valid_case.status_code == 201
    case_id = valid_case.json()["id"]

    assert (
        client.patch(
            f"/api/v1/cases/{case_id}",
            headers=headers_a,
            json={},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/cases/{case_id}",
            headers=headers_a,
            json={"user_id": spoofed_uid},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_a,
            json={"role": "system", "content": "Invalid role"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_a,
            json={"role": "user", "content": "Neg seq", "sequence_no": -1},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/messages",
            headers=headers_a,
            json={
                "messages": [
                    {"role": "assistant", "content": "One", "sequence_no": 0},
                    {"role": "user", "content": "Two", "sequence_no": 0},
                ]
            },
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/assessment",
            headers=headers_a,
            json={"risk_severity": "Extreme"},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/cases/{case_id}/assessment",
            headers=headers_a,
            json={"user_id": spoofed_uid, "risk_severity": "High"},
        ).status_code
        == 422
    )
    assert client.get("/api/v1/cases/not-a-uuid", headers=headers_a).status_code == 422


def test_messages_append_replace_and_assessment_lifecycle(api_env) -> None:
    client = api_env["client"]
    headers_a = {"Authorization": f"Bearer {api_env['token_a']}"}

    created = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={"title": "Phishing Link Incident", "category": "phishing"},
    )
    assert created.status_code == 201
    case_id = created.json()["id"]

    # Initially no assessment exists.
    assert client.get(f"/api/v1/cases/{case_id}/assessment", headers=headers_a).status_code == 404

    # Append messages without sequence_no -> assigns 0, 1.
    m0 = client.post(
        f"/api/v1/cases/{case_id}/messages",
        headers=headers_a,
        json={"role": "assistant", "content": "Describe what happened."},
    )
    m1 = client.post(
        f"/api/v1/cases/{case_id}/messages",
        headers=headers_a,
        json={"role": "user", "content": "I clicked a suspicious SMS link."},
    )
    assert m0.status_code == 201 and m0.json()["sequence_no"] == 0
    assert m1.status_code == 201 and m1.json()["sequence_no"] == 1

    # Replace shrinks [0, 1] -> [0] with updated wording.
    replaced = client.put(
        f"/api/v1/cases/{case_id}/messages",
        headers=headers_a,
        json={
            "messages": [
                {"role": "assistant", "content": "Updated prompt.", "question_id": "q1"}
            ]
        },
    )
    assert replaced.status_code == 200
    assert len(replaced.json()) == 1
    assert replaced.json()[0]["content"] == "Updated prompt."

    # Assessment upsert creates and updates 1:1 row cleanly.
    a1 = client.put(
        f"/api/v1/cases/{case_id}/assessment",
        headers=headers_a,
        json={
            "risk_severity": "Moderate",
            "assessment_confidence": "Low",
            "assessment_snapshot": {"confirmedFacts": ["Clicked SMS link"]},
        },
    )
    assert a1.status_code == 200
    a2 = client.put(
        f"/api/v1/cases/{case_id}/assessment",
        headers=headers_a,
        json={
            "risk_severity": "High",
            "assessment_confidence": "Moderate",
            "reviewed_by_user": True,
            "assessment_snapshot": {"confirmedFacts": ["Clicked SMS link", "OTP entered"]},
        },
    )
    assert a2.status_code == 200
    assert a2.json()["id"] == a1.json()["id"]
    assert a2.json()["reviewed_by_user"] is True

    detail = client.get(f"/api/v1/cases/{case_id}", headers=headers_a)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 1
    assert detail.json()["assessment"]["risk_severity"] == "High"


def test_delete_case_route_is_excluded_and_error_responses_sanitize_secrets(api_env) -> None:
    client = api_env["client"]
    state: _FakePostgRESTState = api_env["state"]
    token_a = api_env["token_a"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    created = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={"title": "Safety Check"},
    )
    case_id = created.json()["id"]

    delete_resp = client.delete(f"/api/v1/cases/{case_id}", headers=headers_a)
    assert delete_resp.status_code == 405

    state.force_connect_error = True
    err_resp = client.get("/api/v1/cases", headers=headers_a)
    assert err_resp.status_code == 502
    body_text = err_resp.text
    assert token_a not in body_text
    assert TEST_ANON_KEY not in body_text
    assert TEST_SERVICE_ROLE_KEY not in body_text
    assert "secret.internal" not in body_text
