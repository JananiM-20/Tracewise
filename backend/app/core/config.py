from pathlib import Path
from typing import List, Union
import json

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "CyberX API"
    ENVIRONMENT: str = "development"
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Supabase Auth & Project Configuration
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    # Kept backend-only and hidden from repr; never used for standard user JWT verification.
    SUPABASE_SERVICE_ROLE_KEY: str = Field(default="", repr=False)
    SUPABASE_JWT_AUDIENCE: str = "authenticated"
    SUPABASE_JWKS_URL: str = ""
    # Optional fallback solely for legacy HS256 projects; never use service-role keys here.
    SUPABASE_JWT_SECRET: str = Field(default="", repr=False)

    # Evidence Storage Policy Defaults (used in Phase 3)
    EVIDENCE_STORAGE_BUCKET: str = "evidence-private"
    MAX_EVIDENCE_FILE_BYTES: int = 10485760

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @property
    def resolved_jwks_url(self) -> str:
        if self.SUPABASE_JWKS_URL.strip():
            return self.SUPABASE_JWKS_URL.strip()
        if self.SUPABASE_URL.strip():
            return f"{self.SUPABASE_URL.strip().rstrip('/')}/auth/v1/.well-known/jwks.json"
        return ""

    @property
    def resolved_jwt_issuer(self) -> str:
        if self.SUPABASE_URL.strip():
            return f"{self.SUPABASE_URL.strip().rstrip('/')}/auth/v1"
        return ""

    @property
    def resolved_rest_url(self) -> str:
        if self.SUPABASE_URL.strip():
            return f"{self.SUPABASE_URL.strip().rstrip('/')}/rest/v1"
        return ""

    @property
    def resolved_storage_url(self) -> str:
        if self.SUPABASE_URL.strip():
            return f"{self.SUPABASE_URL.strip().rstrip('/')}/storage/v1"
        return ""

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> Union[List[str], str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",")]
        elif isinstance(v, str):
            return json.loads(v)
        return v


def get_settings() -> Settings:
    return settings


settings = Settings()
