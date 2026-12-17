import time
from typing import Tuple
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jwt.exceptions import PyJWKClientConnectionError

from app.core.config import Settings, get_settings
from app.core.security import get_jwk_client
from app.main import create_application

TEST_SUPABASE_URL = "https://unit-test.supabase.co"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_AUDIENCE = "authenticated"
TEST_KID = "test-ec-key-1"


def _generate_ec_keypair() -> Tuple[ec.EllipticCurvePrivateKey, object]:
    private_key = ec.generate_private_key(ec.SECP256R1())
    return private_key, private_key.public_key()


def _make_es256_token(
    private_key: ec.EllipticCurvePrivateKey,
    *,
    sub: str,
    email: str = "victim@example.com",
    role: str = "authenticated",
    aud: str = TEST_AUDIENCE,
    iss: str = TEST_ISSUER,
    exp_offset: int = 3600,
    kid: str = TEST_KID,
) -> str:
    now = int(time.time())
    payload = {
        "sub": sub,
        "email": email,
        "role": role,
        "aud": aud,
        "iss": iss,
        "iat": now - 10,
        "exp": now + exp_offset,
    }
    return jwt.encode(payload, private_key, algorithm="ES256", headers={"kid": kid})


class _StubSigningKey:
    def __init__(self, public_key: object) -> None:
        self.key = public_key


class _StubJWKClient:
    def __init__(self, public_key: object) -> None:
        self._public_key = public_key

    def get_signing_key_from_jwt(self, token: str) -> _StubSigningKey:
        return _StubSigningKey(self._public_key)


@pytest.fixture
def auth_client(monkeypatch: pytest.MonkeyPatch):
    private_key, public_key = _generate_ec_keypair()
    test_settings = Settings(
        _env_file=None,
        SUPABASE_URL=TEST_SUPABASE_URL,
        SUPABASE_JWT_AUDIENCE=TEST_AUDIENCE,
        SUPABASE_JWT_SECRET="",
    )

    monkeypatch.setattr(
        "app.core.security.get_jwk_client",
        lambda _url: _StubJWKClient(public_key),
    )

    app = create_application()
    app.dependency_overrides[get_settings] = lambda: test_settings
    client = TestClient(app)
    yield client, private_key, test_settings
    app.dependency_overrides.clear()
    get_jwk_client.cache_clear()


def test_me_requires_authorization_header(auth_client) -> None:
    client, _, _ = auth_client
    resp = client.get("/api/v1/me")
    assert resp.status_code == 401
    assert resp.headers.get("www-authenticate") == "Bearer"


def test_me_rejects_non_bearer_scheme(auth_client) -> None:
    client, _, _ = auth_client
    resp = client.get("/api/v1/me", headers={"Authorization": "Basic abc123"})
    assert resp.status_code == 401


def test_me_accepts_valid_es256_token(auth_client) -> None:
    client, private_key, _ = auth_client
    user_id = str(uuid4())
    token = _make_es256_token(private_key, sub=user_id, email="user@example.com")

    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json() == {
        "id": user_id,
        "email": "user@example.com",
        "role": "authenticated",
    }


def test_me_rejects_expired_es256_token(auth_client) -> None:
    client, private_key, _ = auth_client
    token = _make_es256_token(private_key, sub=str(uuid4()), exp_offset=-120)

    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401
    assert token not in resp.text


def test_me_rejects_invalid_signature_es256_token(auth_client) -> None:
    client, _, _ = auth_client
    other_private, _ = _generate_ec_keypair()
    token = _make_es256_token(other_private, sub=str(uuid4()))

    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401
    assert token not in resp.text


@pytest.mark.parametrize(
    "bad_token",
    [
        "not-a-jwt",
        "part1.part2",
        "...",
        # alg=none unsigned header
        "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEiLCJhdWQiOiJhdXRoZW50aWNhdGVkIn0.",
    ],
)
def test_me_rejects_malformed_or_alg_none_tokens(auth_client, bad_token: str) -> None:
    client, _, _ = auth_client
    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {bad_token}"})
    assert resp.status_code == 401
    assert bad_token not in resp.text


def test_me_rejects_non_uuid_subject(auth_client) -> None:
    client, private_key, _ = auth_client
    token = _make_es256_token(private_key, sub="not-a-valid-uuid")

    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401


def test_me_rejects_wrong_audience_or_issuer_or_role(auth_client) -> None:
    client, private_key, _ = auth_client

    wrong_aud = _make_es256_token(private_key, sub=str(uuid4()), aud="anon")
    assert client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_aud}"}).status_code == 401

    wrong_iss = _make_es256_token(private_key, sub=str(uuid4()), iss="https://evil.example/auth/v1")
    assert client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_iss}"}).status_code == 401

    service_role_tok = _make_es256_token(private_key, sub=str(uuid4()), role="service_role")
    assert client.get("/api/v1/me", headers={"Authorization": f"Bearer {service_role_tok}"}).status_code == 401


def test_hs256_rejected_when_legacy_secret_not_configured(auth_client) -> None:
    client, _, _ = auth_client
    now = int(time.time())
    hs_token = jwt.encode(
        {
            "sub": str(uuid4()),
            "email": "attacker@example.com",
            "role": "authenticated",
            "aud": TEST_AUDIENCE,
            "iss": TEST_ISSUER,
            "iat": now - 5,
            "exp": now + 600,
        },
        "some-random-hmac-secret",
        algorithm="HS256",
    )
    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {hs_token}"})
    assert resp.status_code == 401


def test_legacy_hs256_supported_when_configured_and_invalid_rejected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    legacy_secret = "unit-test-legacy-hs256-secret-32chars"
    hs_settings = Settings(
        _env_file=None,
        SUPABASE_URL=TEST_SUPABASE_URL,
        SUPABASE_JWT_AUDIENCE=TEST_AUDIENCE,
        SUPABASE_JWT_SECRET=legacy_secret,
    )
    app = create_application()
    app.dependency_overrides[get_settings] = lambda: hs_settings
    client = TestClient(app)

    now = int(time.time())
    user_id = str(uuid4())
    valid_hs = jwt.encode(
        {
            "sub": user_id,
            "email": "legacy@example.com",
            "role": "authenticated",
            "aud": TEST_AUDIENCE,
            "iss": TEST_ISSUER,
            "iat": now - 5,
            "exp": now + 600,
        },
        legacy_secret,
        algorithm="HS256",
    )
    ok_resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {valid_hs}"})
    assert ok_resp.status_code == 200
    assert ok_resp.json()["id"] == user_id

    wrong_secret_hs = jwt.encode(
        {
            "sub": user_id,
            "role": "authenticated",
            "aud": TEST_AUDIENCE,
            "iss": TEST_ISSUER,
            "iat": now - 5,
            "exp": now + 600,
        },
        "wrong-secret-0000000000000000000000",
        algorithm="HS256",
    )
    bad_resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {wrong_secret_hs}"})
    assert bad_resp.status_code == 401

    expired_hs = jwt.encode(
        {
            "sub": user_id,
            "role": "authenticated",
            "aud": TEST_AUDIENCE,
            "iss": TEST_ISSUER,
            "iat": now - 300,
            "exp": now - 60,
        },
        legacy_secret,
        algorithm="HS256",
    )
    exp_resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {expired_hs}"})
    assert exp_resp.status_code == 401
    app.dependency_overrides.clear()


def test_jwks_connection_failure_returns_503_without_leaking_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    private_key, _ = _generate_ec_keypair()
    test_settings = Settings(
        _env_file=None,
        SUPABASE_URL="https://secret-ref.supabase.co",
        SUPABASE_JWT_AUDIENCE=TEST_AUDIENCE,
    )

    class _FailingJWKClient:
        def get_signing_key_from_jwt(self, token: str):
            raise PyJWKClientConnectionError("Connection refused to https://secret-ref.supabase.co")

    monkeypatch.setattr(
        "app.core.security.get_jwk_client",
        lambda _url: _FailingJWKClient(),
    )

    app = create_application()
    app.dependency_overrides[get_settings] = lambda: test_settings
    client = TestClient(app)

    token = _make_es256_token(
        private_key,
        sub=str(uuid4()),
        iss="https://secret-ref.supabase.co/auth/v1",
    )
    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 503
    assert "secret-ref" not in resp.text
    assert token not in resp.text
    app.dependency_overrides.clear()


def test_me_accepts_token_with_minor_clock_skew_on_iat(auth_client) -> None:
    client, private_key, _ = auth_client
    now = int(time.time())
    user_id = str(uuid4())
    token = jwt.encode(
        {
            "sub": user_id,
            "email": "skew@example.com",
            "role": "authenticated",
            "aud": TEST_AUDIENCE,
            "iss": TEST_ISSUER,
            "iat": now + 10,
            "exp": now + 3600,
        },
        private_key,
        algorithm="ES256",
        headers={"kid": TEST_KID},
    )

    resp = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["id"] == user_id
