import asyncio
import os
import secrets
import unittest
from unittest.mock import patch

import httpx

from app import MAX_BYTES, create_app

VALID = dict(schemaVersion=1, trigger="push", attempt=1, cutoff="2026-12-22T10:00:00Z")


class ServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        token = secrets.token_urlsafe(32)
        with patch.dict(os.environ, DEPLOYGUARD_ML_TOKEN=token):
            app = create_app()
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                        base_url="http://internal")
        self.addAsyncCleanup(self.client.aclose)
        self.auth = {"Authorization": f"Bearer {token}"}

    async def test_missing_configuration(self):
        for value in ("", "short", " " * 32):
            with patch.dict(os.environ, DEPLOYGUARD_ML_TOKEN=value):
                with self.assertRaises(RuntimeError):
                    create_app()

    async def test_auth_before_validation(self):
        for path in ("/health", "/model-info", "/predict"):
            method = "POST" if path == "/predict" else "GET"
            for headers in ({}, {"Authorization": "Bearer wrong"},
                            list(self.auth.items()) * 2):
                response = await self.client.request(method, path, headers=headers)
                self.assertEqual(response.status_code, 401)

    async def test_health_is_separate_from_eligibility(self):
        health = await self.client.get("/health", headers=self.auth)
        self.assertEqual(health.json(), dict(apiVersion=1, status="ok"))
        info = await self.client.get("/model-info", headers=self.auth)
        self.assertEqual(info.json(), dict(apiVersion=1, schemaVersion=1,
                         modelVersion=None, status="unavailable", reason="no_eligible_model"))

    async def test_no_score(self):
        for changes, reason in [({}, "no_eligible_model"),
                                (dict(trigger="pull_request"), "no_eligible_model"),
                                (dict(schemaVersion=2), "unsupported_schema"),
                                (dict(attempt=2), "unsupported_attempt")]:
            response = await self.client.post("/predict", headers=self.auth, json=VALID | changes)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), dict(apiVersion=1, status="unavailable", reason=reason))

    async def test_strict_and_redacted(self):
        for body in [{}, VALID | dict(cutoff="2026-01-01T00:00:00"), VALID | dict(cutoff=123),
                     VALID | dict(cutoff="1234567890"), VALID | dict(cutoff="2026-02-30T10:00:00Z"),
                     VALID | dict(attempt=True), VALID | dict(schemaVersion="1"),
                     VALID | dict(trigger="private"), VALID | dict(modelPath="private"),
                     VALID | dict(attempt=0)]:
            response = await self.client.post("/predict", headers=self.auth, json=body)
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("private", response.text)

    async def test_transport_limits(self):
        async def oversized():
            yield b" " * MAX_BYTES
            yield b"x"

        async def slow():
            await asyncio.sleep(.1)
            yield b"{}"

        headers = self.auth | {"Content-Type": "application/json"}
        for body, code in [(oversized(), 413), (b"{", 422)]:
            result = await self.client.post("/predict", content=body, headers=headers)
            self.assertEqual(result.status_code, code)
        with patch("app.READ_SECONDS", .01):
            result = await self.client.post("/predict", content=slow(), headers=headers)
            self.assertEqual(result.status_code, 408)
        result = await self.client.post("/predict", content=b"{}", headers=self.auth)
        self.assertEqual(result.status_code, 415)
