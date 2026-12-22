"""Run the real web client against an isolated, short-lived loopback API."""
import os
from pathlib import Path
import secrets
import socket
import subprocess
import threading
import time

import uvicorn

from app import create_app


def check():
    web = Path(__file__).resolve().parents[2] / "apps/web"
    os.environ["DEPLOYGUARD_ML_TOKEN"] = secrets.token_urlsafe(32)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        os.environ["DEPLOYGUARD_ML_URL"] = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(create_app(), access_log=False, proxy_headers=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(.05)
            if not server.started:
                raise RuntimeError("Local API did not start")
            subprocess.run(
                ["node", "--conditions=react-server", "--import", "tsx", "scripts/check-ml-contract.ts"],
                cwd=web, check=True, timeout=30,
            )
        finally:
            server.should_exit = True
            thread.join(5)
            if thread.is_alive():
                raise RuntimeError("Local API did not stop")


if __name__ == "__main__":
    check()
