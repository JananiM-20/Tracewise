from typing import Optional
from urllib.parse import quote
import httpx
from fastapi import Depends, HTTPException, status

from app.core.config import Settings, get_settings


class SupabaseStorageConfigurationError(RuntimeError):
    """Raised when Supabase Storage endpoint or anon key settings are missing."""


class SupabaseStorageClient:
    """Stateless Supabase Storage client forwarding only the user's JWT under anon-key RLS."""

    def __init__(
        self,
        settings: Settings,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        timeout_seconds: float = 20.0,
    ) -> None:
        self._storage_url = settings.resolved_storage_url
        self._anon_key = settings.SUPABASE_ANON_KEY.strip()
        self._transport = transport
        self._timeout_seconds = timeout_seconds

    def _ensure_configured(self) -> None:
        if not self._storage_url or not self._anon_key:
            raise SupabaseStorageConfigurationError(
                "Supabase Storage URL or anon key is not configured."
            )

    def _headers(
        self, access_token: str, extra: Optional[dict[str, str]] = None
    ) -> dict[str, str]:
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
        }
        if extra:
            headers.update(extra)
        return headers

    @staticmethod
    def _encode_object_path(bucket: str, storage_path: str) -> str:
        safe_bucket = quote(bucket.strip("/"), safe="")
        safe_path = quote(storage_path.lstrip("/"), safe="/")
        return f"/{safe_bucket}/{safe_path}"

    @staticmethod
    def _raise_for_storage_error(response: httpx.Response) -> None:
        if response.status_code == status.HTTP_401_UNAUTHORIZED:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if response.status_code == status.HTTP_403_FORBIDDEN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to access or modify this evidence file.",
            )
        if response.status_code == status.HTTP_404_NOT_FOUND:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evidence file not found in private storage.",
            )
        if response.status_code == status.HTTP_413_CONTENT_TOO_LARGE:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="Evidence file exceeds maximum allowed size.",
            )
        if response.status_code in (
            status.HTTP_400_BAD_REQUEST,
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            status.HTTP_422_UNPROCESSABLE_ENTITY,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Evidence file violates private storage validation rules.",
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Private storage request failed.",
        )

    async def _request(
        self,
        method: str,
        path: str,
        access_token: str,
        *,
        content: Optional[bytes] = None,
        extra_headers: Optional[dict[str, str]] = None,
    ) -> httpx.Response:
        try:
            self._ensure_configured()
        except SupabaseStorageConfigurationError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Private storage service is not configured.",
            ) from exc

        headers = self._headers(access_token, extra=extra_headers)
        try:
            async with httpx.AsyncClient(
                base_url=self._storage_url,
                timeout=self._timeout_seconds,
                transport=self._transport,
            ) as client:
                response = await client.request(
                    method=method,
                    url=path,
                    content=content,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Private storage service unavailable.",
            ) from exc

        return response

    async def upload_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        content: bytes,
        content_type: str,
        access_token: str,
    ) -> None:
        encoded = self._encode_object_path(bucket, storage_path)
        response = await self._request(
            "POST",
            f"/object{encoded}",
            access_token,
            content=content,
            extra_headers={"Content-Type": content_type},
        )
        if response.status_code >= 400:
            self._raise_for_storage_error(response)

    async def download_authenticated_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        access_token: str,
    ) -> tuple[bytes, Optional[str]]:
        encoded = self._encode_object_path(bucket, storage_path)
        response = await self._request(
            "GET",
            f"/object/authenticated{encoded}",
            access_token,
        )
        if response.status_code >= 400:
            self._raise_for_storage_error(response)
        return response.content, response.headers.get("content-type")

    async def delete_object(
        self,
        *,
        bucket: str,
        storage_path: str,
        access_token: str,
        ignore_missing: bool = True,
    ) -> None:
        encoded = self._encode_object_path(bucket, storage_path)
        response = await self._request(
            "DELETE",
            f"/object{encoded}",
            access_token,
        )
        if response.status_code == status.HTTP_404_NOT_FOUND and ignore_missing:
            return
        if response.status_code >= 400:
            self._raise_for_storage_error(response)


def get_supabase_storage_client(
    settings: Settings = Depends(get_settings),
) -> SupabaseStorageClient:
    """FastAPI dependency returning a stateless Supabase Storage client."""
    return SupabaseStorageClient(settings=settings)
