"""Local replay of the reviewed GHALogs baseline. No service or deployment mode."""
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path

from prepare_ghalogs import FEATURES, encode

VERSION = "ghalogs-logistic-v1"
ARTIFACT = Path(__file__).with_name(VERSION + ".json")
DIGEST = "dfa3cadb8bfcd46562678ed1a810756dc1298e78015eb7c3936520fd768011d3"


def serialize(data):
    return json.dumps(data, sort_keys=True, indent=2, allow_nan=False) + "\n"


def read_baseline(text):
    data = json.loads(text)
    digest = hashlib.sha256(serialize(data).encode()).hexdigest()
    if digest != DIGEST:
        raise ValueError("Unreviewed baseline")
    if (data["version"] != VERSION or data["usage"] != "offline_only"
            or data["features"] != list(FEATURES) or data["target"] != "failure"):
        raise ValueError("Incompatible baseline")
    return data


def score_row(model, row):
    z = model["intercept"] + math.fsum(
        x * w for x, w in zip(row, model["weights"], strict=True)
    )
    score = round(1 / (1 + math.exp(-z)), 10)
    return score, score >= model["threshold"]


def replay(event, created):
    if not isinstance(created, str) or datetime.fromisoformat(created).tzinfo is None:
        raise ValueError("A timestamp with UTC offset is required")
    model = read_baseline(ARTIFACT.read_text(encoding="utf-8"))
    score, positive = score_row(model, encode(event, created))
    return dict(version=VERSION, usage="offline_only", score=score, above_or_equal=positive)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("event", choices=["push", "pull_request"])
    parser.add_argument("created")
    args = parser.parse_args()
    print(json.dumps(replay(args.event, args.created)))
