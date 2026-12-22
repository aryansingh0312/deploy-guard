"""Rebuild the offline artifact from train and validation only."""
import hashlib
from importlib.metadata import version
import json
import platform

from evaluate_ghalogs import prepare
from offline_baseline import ARTIFACT, VERSION, read_baseline, score_row, serialize
from train_ghalogs import FEATURES, ROOT, load_inputs


def verify(model, artifact, validation):
    expected = model.predict_proba(validation)[:, 1].round(10)
    for row, score in zip(validation, expected, strict=True):
        if score_row(artifact, row) != (score, score >= artifact["threshold"]):
            raise ValueError("Export score or classification mismatch")


def build(root):
    decision, model, *_ = prepare(root)
    frozen = json.loads((root / "ghalogs-decision.json").read_text())
    report = json.loads((root / "ghalogs-evaluation.json").read_text())
    weights = model.coef_[0]
    if (decision != frozen or decision["threshold"] != report["threshold"]
            or report["intercept"] != round(float(model.intercept_[0]), 8)
            or report["coefficients"] != dict(zip(FEATURES, weights.round(8).tolist()))):
        raise ValueError("Refit differs from the evaluated baseline")

    manifest = json.loads((root / "ghalogs-splits.json").read_text())
    packages = (root / "requirements.txt").read_text().splitlines()
    for pin in packages:
        name, expected = pin.split("==")
        if version(name) != expected:
            raise ValueError(f"Install pinned {name} before export")

    artifact = dict(
        version=VERSION, usage="offline_only", target="failure",
        features=list(FEATURES), encoding="UTC event and calendar v1",
        intercept=float(model.intercept_[0]), weights=weights.tolist(),
        threshold=decision["threshold"], rule=decision["rule"], score_decimals=10,
        python=platform.python_version(), dependencies=packages,
        source=manifest["source"], split_version=manifest["version"],
        training=manifest["splits"]["train"], validation=manifest["splits"]["validation"],
        metrics={"validation": decision["validation"],
                 **{name: report[name]["overall"] for name in ("test", "unseen")}},
    )
    [(validation, _)] = load_inputs(root, ("validation",))
    verify(model, read_baseline(serialize(artifact)), validation)
    return artifact


if __name__ == "__main__":
    content = serialize(build(ROOT)).encode()
    ARTIFACT.write_bytes(content)
    print(ARTIFACT.name, hashlib.sha256(content).hexdigest())
