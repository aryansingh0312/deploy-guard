"""Fetch only the pinned public GHALogs run metadata into ignored local storage."""
import hashlib
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

URL = "https://zenodo.org/api/records/10154920/files/runs.json.gz/content"
SIZE = 1_063_390_519
MD5 = "d6c83b48b14351b16766ca1f01290e87"
FILE = Path(__file__).parent / "raw" / "runs.json.gz"
BLOCK = 8 * 1024 * 1024


def verify(path):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, lambda: hashlib.md5(usedforsecurity=False))
    if path.stat().st_size != SIZE or digest.hexdigest() != MD5:
        raise ValueError("Size or Zenodo checksum mismatch. Inspect the local file before retrying.")


def read_block(offset):
    end = min(offset + BLOCK, SIZE) - 1
    headers = {"Accept-Encoding": "identity", "User-Agent": "DeployGuard research metadata audit",
               "Range": f"bytes={offset}-{end}"}
    for retry in range(3):
        try:
            with urlopen(Request(URL, headers=headers), timeout=90) as response:
                if response.status != 206 or response.headers.get("Content-Range") != f"bytes {offset}-{end}/{SIZE}":
                    raise ValueError("Unexpected download range")
                chunk = response.read(BLOCK + 1)
                if len(chunk) != end - offset + 1:
                    raise OSError("Incomplete download range")
                if offset == 0 and not chunk.startswith(b"\x1f\x8b"):
                    raise ValueError("Expected gzip metadata")
                return chunk
        except HTTPError as exc:
            if exc.code < 500 or retry == 2:
                raise
        except OSError:
            if retry == 2:
                raise
        time.sleep(2 ** (retry + 1))


def fetch():
    FILE.parent.mkdir(exist_ok=True)
    if FILE.exists():
        verify(FILE)
        return
    part = FILE.with_suffix(".gz.part")
    offset = part.stat().st_size if part.exists() else 0
    # Append only contiguous, validated ranges. An interrupted file can be resumed.
    with ThreadPoolExecutor(max_workers=4) as pool, part.open("ab") as out:
        while offset < SIZE:
            batch = range(offset, min(offset + 8 * BLOCK, SIZE), BLOCK)
            for chunk in pool.map(read_block, batch):
                out.write(chunk)
                offset += len(chunk)
            print(f"{offset:,} bytes received", flush=True)
    verify(part)
    part.rename(FILE)


if __name__ == "__main__":
    fetch()
    print("Verified GHALogs run metadata.")
