"""DeployGuard internal eligibility API. No artifact loader or database access."""
import asyncio
from datetime import datetime
import os
import secrets
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError, field_validator

MAX_BYTES = 4096
READ_SECONDS = 3


class Snapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    schemaVersion: int = Field(ge=1)
    trigger: Literal["push", "pull_request"]
    attempt: int = Field(ge=1)
    cutoff: AwareDatetime

    @field_validator("cutoff", mode="before")
    @classmethod
    def require_iso_timestamp(cls, value: object) -> datetime:
        # Strict JSON datetime parsing also accepts epoch strings.
        if not isinstance(value, str) or value[10:11] != "T":
            raise ValueError("Expected ISO timestamp")
        return datetime.fromisoformat(value)


class Health(BaseModel):
    apiVersion: Literal[1] = 1
    status: Literal["ok"] = "ok"


class Unavailable(BaseModel):
    apiVersion: Literal[1] = 1
    status: Literal["unavailable"] = "unavailable"
    reason: Literal["no_eligible_model", "unsupported_schema", "unsupported_attempt"]


class ModelInfo(Unavailable):
    schemaVersion: Literal[1] = 1
    modelVersion: None = None


async def read_snapshot(request: Request) -> Snapshot:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(415, "JSON required")
    body = bytearray()
    try:
        async with asyncio.timeout(READ_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_BYTES:
                    raise HTTPException(413, "Payload too large")
                body.extend(chunk)
    except TimeoutError:
        raise HTTPException(408, "Request timeout") from None

    try:
        return Snapshot.model_validate_json(body)
    except ValidationError:
        raise HTTPException(422, "Invalid or incomplete snapshot") from None


def create_app() -> FastAPI:
    token = os.environ.get("DEPLOYGUARD_ML_TOKEN", "")
    if len(token) < 32 or not token.isascii() or not token.isprintable() or " " in token:
        raise RuntimeError("Configure a dedicated DEPLOYGUARD_ML_TOKEN")
    expected = f"Bearer {token}".encode()

    async def authenticate(request: Request):
        headers = request.headers.getlist("authorization")
        if len(headers) != 1 or not secrets.compare_digest(headers[0].encode(), expected):
            raise HTTPException(401, "Unauthorized", headers={"WWW-Authenticate": "Bearer"})

    app = FastAPI(openapi_url=None, dependencies=[Depends(authenticate)])

    @app.get("/health")
    async def health() -> Health:
        return Health()

    @app.get("/model-info")
    async def model_info() -> ModelInfo:
        return ModelInfo(reason="no_eligible_model")

    @app.post("/predict")
    async def predict(snapshot: Snapshot = Depends(read_snapshot)) -> Unavailable:
        if snapshot.schemaVersion != 1:
            return Unavailable(reason="unsupported_schema")
        if snapshot.attempt != 1:
            return Unavailable(reason="unsupported_attempt")
        return Unavailable(reason="no_eligible_model")

    return app
