"""M2.2 retrospective comparison. Only train and validation are inputs."""
import csv
import hashlib
import io
import json
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, average_precision_score, brier_score_loss, confusion_matrix,
    f1_score, precision_score, recall_score, roc_auc_score,
)

from prepare_ghalogs import FEATURES

ROOT = Path(__file__).parent


def load_inputs(root, names=("train", "validation"), *, seen=None, ids=None):
    manifest = json.loads((root / "ghalogs-splits.json").read_text())
    if (manifest["version"] != 1 or manifest["features"] != list(FEATURES)
            or manifest["target"] != "failure"):
        raise ValueError("Unexpected split schema")
    if seen is None:
        seen = set()
    inputs = []
    for name in names:
        meta = manifest["splits"][name]
        data = (root / "processed" / f"{name}.csv").read_bytes()
        if hashlib.sha256(data).hexdigest() != meta["sha256"]:
            raise ValueError(f"{name} digest mismatch")
        reader = csv.reader(io.StringIO(data.decode("utf-8")))
        if next(reader, None) != ["sample_id", *FEATURES, "failure"]:
            raise ValueError("Unexpected columns")
        rows = []
        keys = []
        for key, *values in reader:
            if not key or key in seen or len(values) != len(FEATURES) + 1:
                raise ValueError("Invalid or repeated sample")
            seen.add(key)
            keys.append(key)
            rows.append(list(map(float, values)))
        if not rows or len(rows) != meta["rows"]:
            raise ValueError("Unexpected row count")
        matrix = np.asarray(rows)
        x, y = matrix[:, :-1], matrix[:, -1]
        if (not np.isfinite(x).all() or np.any(np.abs(x) > 1)
                or not np.isin(x[:, 0], [0, 1]).all()
                or set(y) != {0, 1} or y.sum() != meta["failures"]):
            raise ValueError("Invalid features or outcomes")
        inputs.append((x, y))
        if ids is not None:
            ids[name] = keys
    return inputs


def fit_logistic(x, y, weight=None):
    return LogisticRegression(class_weight=weight, max_iter=500, tol=1e-8).fit(x, y)


def scores(x, y, validation):
    rate = y.mean()
    yield "majority", np.full(len(validation), float(rate >= 0.5))
    yield "prevalence", np.full(len(validation), rate)
    for name, width, weight in (
        ("trigger_only", 1, None),
        ("logistic", len(FEATURES), None),
        ("balanced", len(FEATURES), "balanced"),
    ):
        model = fit_logistic(x[:, :width], y, weight)
        yield name, model.predict_proba(validation[:, :width])[:, 1]


def metrics(y, probability, threshold=0.5):
    predicted = probability >= threshold
    values = {
        "accuracy": accuracy_score(y, predicted),
        "average_precision": average_precision_score(y, probability),
        "roc_auc": roc_auc_score(y, probability),
        "brier": brier_score_loss(y, probability),
        "precision": precision_score(y, predicted, zero_division=0),
        "recall": recall_score(y, predicted),
        "f1": f1_score(y, predicted),
        "mean_score": probability.mean(),
    }
    return {
        **{k: round(float(v), 6) for k, v in values.items()},
        "confusion": confusion_matrix(y, predicted, labels=[0, 1]).tolist(),
    }


def compare(root):
    (x, y), (validation, truth) = load_inputs(root)
    return {
        "train_rate": round(float(y.mean()), 6),
        "validation_rate": round(float(truth.mean()), 6),
        "threshold": 0.5,
        "validation": {name: metrics(truth, p) for name, p in scores(x, y, validation)},
    }


if __name__ == "__main__":
    report = json.dumps(compare(ROOT), indent=2, allow_nan=False)
    (ROOT / "ghalogs-validation.json").write_text(report + "\n", encoding="utf-8")
    print(report)
