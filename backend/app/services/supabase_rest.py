from typing import Any, Optional
import httpx
from fastapi import Depends, HTTPException, status

from app.core.config import Settings, get_settings


class SupabaseRestConfigurationError(RuntimeError):
    """Raised when Supabase REST endpoint or anon key settings are missing."""


class SupabaseRestClient:
    """Stateless PostgREST client forwarding the verified user's JWT under anon-key RLS."""

    def __init__(
        self,
        settings: Settings,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        timeout_seconds: float = 10.0,
    ) -> None:
        self._rest_url = settings.resolved_rest_url
        self._anon_key = settings.SUPABASE_ANON_KEY.strip()
        self._transport = transport
        self._timeout_seconds = timeout_seconds

    def _ensure_configured(self) -> None:
        if not self._rest_url or not self._anon_key:
            raise SupabaseRestConfigurationError(
                "Supabase REST URL or anon key is not configured."
            )

    def _headers(self, access_token: str, extra: Optional[dict[str, str]] = None) -> dict[str, str]:
        token = access_token.strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        headers = {
            "apikey": self._anon_key,
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    @staticmethod
    def _parse_json_safe(response: httpx.Response) -> Any:
        if not response.content:
            return None
        try:
            return response.json()
        except ValueError:
            return None

    @classmethod
    def _raise_for_postgrest_error(cls, response: httpx.Response) -> None:
        body = cls._parse_json_safe(response)
        pg_code = str(body.get("code", "")) if isinstance(body, dict) else ""

        if response.status_code == status.HTTP_401_UNAUTHORIZED:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if response.status_code == status.HTTP_403_FORBIDDEN or pg_code == "42501":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access or modify this resource.",
            )
        if response.status_code == status.HTTP_404_NOT_FOUND:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resource not found.",
            )
        if pg_code == "23503":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced case not found.",
            )
        if response.status_code == status.HTTP_409_CONFLICT or pg_code == "23505":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Resource conflicts with an existing record.",
            )
        if response.status_code in (
            status.HTTP_400_BAD_REQUEST,
            status.HTTP_422_UNPROCESSABLE_ENTITY,
        ) or pg_code in ("22P02", "23514", "23502", "PGRST116"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Request violates database validation constraints.",
            )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database request failed.",
        )

    async def _request(
        self,
        method: str,
        table: str,
        access_token: str,
        *,
        params: Optional[dict[str, str]] = None,
        json_body: Any = None,
        extra_headers: Optional[dict[str, str]] = None,
    ) -> Any:
        try:
            self._ensure_configured()
        except SupabaseRestConfigurationError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database service is not configured.",
            ) from exc

        headers = self._headers(access_token, extra=extra_headers)
        if json_body is not None:
            headers["Content-Type"] = "application/json"

        try:
            async with httpx.AsyncClient(
                base_url=self._rest_url,
                timeout=self._timeout_seconds,
                transport=self._transport,
            ) as client:
                response = await client.request(
                    method=method,
                    url=f"/{table.lstrip('/')}",
                    params=params,
                    json=json_body,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Database service unavailable.",
            ) from exc

        if response.status_code >= 400:
            self._raise_for_postgrest_error(response)

        return self._parse_json_safe(response)

    async def select(
        self,
        table: str,
        access_token: str,
        params: Optional[dict[str, str]] = None,
    ) -> list[dict[str, Any]]:
        data = await self._request("GET", table, access_token, params=params)
        if data is None:
            return []
        return data if isinstance(data, list) else [data]

    async def insert(
        self,
        table: str,
        access_token: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        return_representation: bool = True,
    ) -> list[dict[str, Any]]:
        prefer = "return=representation" if return_representation else "return=minimal"
        data = await self._request(
            "POST",
            table,
            access_token,
            json_body=payload,
            extra_headers={"Prefer": prefer},
        )
        if data is None:
            return []
        return data if isinstance(data, list) else [data]

    async def upsert(
        self,
        table: str,
        access_token: str,
        payload: dict[str, Any] | list[dict[str, Any]],
        *,
        on_conflict: str,
        return_representation: bool = True,
    ) -> list[dict[str, Any]]:
        prefer = (
            "resolution=merge-duplicates,return=representation"
            if return_representation
            else "resolution=merge-duplicates,return=minimal"
        )
        data = await self._request(
            "POST",
            table,
            access_token,
            params={"on_conflict": on_conflict},
            json_body=payload,
            extra_headers={"Prefer": prefer},
        )
        if data is None:
            return []
        return data if isinstance(data, list) else [data]

    async def update(
        self,
        table: str,
        access_token: str,
        params: dict[str, str],
        payload: dict[str, Any],
        *,
        return_representation: bool = True,
    ) -> list[dict[str, Any]]:
        prefer = "return=representation" if return_representation else "return=minimal"
        data = await self._request(
            "PATCH",
            table,
            access_token,
            params=params,
            json_body=payload,
            extra_headers={"Prefer": prefer},
        )
        if data is None:
            return []
        return data if isinstance(data, list) else [data]

    async def delete(
        self,
        table: str,
        access_token: str,
        params: dict[str, str],
    ) -> list[dict[str, Any]]:
        data = await self._request(
            "DELETE",
            table,
            access_token,
            params=params,
            extra_headers={"Prefer": "return=representation"},
        )
        if data is None:
            return []
        return data if isinstance(data, list) else [data]


def get_supabase_rest_client(
    settings: Settings = Depends(get_settings),
) -> SupabaseRestClient:
    """FastAPI dependency returning a stateless Supabase PostgREST client."""
    return SupabaseRestClient(settings=settings)
