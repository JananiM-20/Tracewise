from functools import lru_cache
from typing import Any, Dict, Optional
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from jwt.exceptions import InvalidTokenError, PyJWKClientError

from app.core.config import Settings, get_settings
from app.schemas.auth import AuthenticatedSession, AuthenticatedUser

# Supported asymmetric JWS algorithms served via Supabase JWKS (project currently uses ES256 EC P-256).
ASYMMETRIC_JWT_ALGORITHMS = ("ES256", "RS256", "EdDSA")
LEGACY_SYMMETRIC_ALGORITHM = "HS256"
JWT_CLOCK_SKEW_LEEWAY_SECONDS = 30

_bearer_scheme = HTTPBearer(auto_error=False)


class AuthConfigurationError(Exception):
    """Raised when server-side authentication verification settings are incomplete or unavailable."""


@lru_cache(maxsize=4)
def get_jwk_client(jwks_url: str) -> PyJWKClient:
    """Returns a cached PyJWKClient instance scoped by JWKS URL (with 5-minute key cache)."""
    return PyJWKClient(
        jwks_url,
        cache_keys=True,
        lifespan=300,
        timeout=5.0,
    )


def _unauthorized(detail: str = "Invalid or expired authentication token.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def verify_supabase_access_token(
    token: str,
    app_settings: Settings,
) -> AuthenticatedUser:
    """
    Validates a Supabase JWT access token strictly by algorithm, signature, expiration,
    audience, and issuer without trusting unverified claims or exposing secret material.
    """
    raw_token = (token or "").strip()
    if not raw_token:
        raise _unauthorized("Authentication token is missing.")

    try:
        header = jwt.get_unverified_header(raw_token)
    except InvalidTokenError as exc:
        raise _unauthorized("Malformed authentication token.") from exc

    alg = header.get("alg")
    if not isinstance(alg, str) or alg.lower() == "none":
        raise _unauthorized("Unsupported authentication token algorithm.")

    decode_options: Dict[str, Any] = {
        "verify_signature": True,
        "verify_exp": True,
        "verify_iat": True,
        "verify_nbf": True,
        "verify_aud": bool(app_settings.SUPABASE_JWT_AUDIENCE),
        "verify_iss": bool(app_settings.resolved_jwt_issuer),
        "require": ["sub", "exp", "aud"],
    }

    audience = app_settings.SUPABASE_JWT_AUDIENCE or None
    issuer = app_settings.resolved_jwt_issuer or None

    claims: Dict[str, Any]
    if alg in ASYMMETRIC_JWT_ALGORITHMS:
        jwks_url = app_settings.resolved_jwks_url
        if not jwks_url:
            raise AuthConfigurationError("Authentication JWKS endpoint is not configured.")

        try:
            jwk_client = get_jwk_client(jwks_url)
            signing_key = jwk_client.get_signing_key_from_jwt(raw_token)
            claims = jwt.decode(
                raw_token,
                signing_key.key,
                algorithms=[alg],
                audience=audience,
                issuer=issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
                options=decode_options,
            )
        except PyJWKClientError as exc:
            # Distinguish missing/unmatched kid vs upstream network availability cleanly
            msg = str(exc).lower()
            if "unable to find a signing key" in msg or "kid" in msg:
                raise _unauthorized("Signing key for authentication token is invalid.") from exc
            raise AuthConfigurationError("Unable to reach authentication signing keys.") from exc
        except InvalidTokenError as exc:
            raise _unauthorized("Invalid or expired authentication token.") from exc

    elif alg == LEGACY_SYMMETRIC_ALGORITHM:
        # Never allow symmetric verification unless explicit legacy HS256 secret is configured,
        # preventing asymmetric public-key -> HMAC confusion attacks.
        jwt_secret = app_settings.SUPABASE_JWT_SECRET.strip()
        if not jwt_secret:
            raise _unauthorized("Unsupported authentication token algorithm.")

        try:
            claims = jwt.decode(
                raw_token,
                jwt_secret,
                algorithms=[LEGACY_SYMMETRIC_ALGORITHM],
                audience=audience,
                issuer=issuer,
                leeway=JWT_CLOCK_SKEW_LEEWAY_SECONDS,
                options=decode_options,
            )
        except InvalidTokenError as exc:
            raise _unauthorized("Invalid or expired authentication token.") from exc
    else:
        raise _unauthorized("Unsupported authentication token algorithm.")

    raw_sub = claims.get("sub")
    if not isinstance(raw_sub, str):
        raise _unauthorized("Authentication token subject is missing.")

    try:
        user_id = UUID(raw_sub)
    except ValueError as exc:
        raise _unauthorized("Authentication token subject is invalid.") from exc

    role = claims.get("role")
    if not isinstance(role, str) or role != "authenticated":
        raise _unauthorized("Insufficient token role for user endpoint.")

    email_val = claims.get("email")
    email = email_val.strip() if isinstance(email_val, str) and email_val.strip() else None

    return AuthenticatedUser(
        id=user_id,
        email=email,
        role=role,
    )


async def get_auth_session(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
    app_settings: Settings = Depends(get_settings),
) -> AuthenticatedSession:
    """FastAPI dependency returning verified Supabase user plus raw bearer JWT for RLS forwarding."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication required.")

    token = credentials.credentials.strip()
    if not token:
        raise _unauthorized("Authentication required.")

    try:
        user = verify_supabase_access_token(token, app_settings)
        return AuthenticatedSession(user=user, access_token=token)
    except AuthConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication verification service unavailable.",
        ) from exc


async def get_current_user(
    session: AuthenticatedSession = Depends(get_auth_session),
) -> AuthenticatedUser:
    """FastAPI dependency returning the verified Supabase user for protected endpoints."""
    return session.user
