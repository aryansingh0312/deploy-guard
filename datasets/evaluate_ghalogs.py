"""Freeze the validation decision before evaluating November once."""
import argparse
import json

import numpy as np
from sklearn.metrics import auc, precision_recall_curve

from train_ghalogs import FEATURES, ROOT, fit_logistic, load_inputs, metrics


def choose(y, p):
    precision, recall, thresholds = precision_recall_curve(y, p)
    # The final PR point has no threshold.
    a, b = precision[:-1], recall[:-1]
    f1 = 2 * a * b / np.maximum(a + b, 1e-15)
    return float(thresholds[np.flatnonzero(f1 == f1.max())[-1]])


def summarize(y, p, threshold):
    precision, recall, _ = precision_recall_curve(y, p)
    bins = []
    for i in np.unique(np.minimum((p * 10).astype(int), 9)):
        mask = (p >= i / 10) & ((p < (i + 1) / 10) | (i == 9))
        bins.append(dict(lower=float(i / 10), rows=int(mask.sum()),
                         predicted=round(float(p[mask].mean()), 6),
                         observed=round(float(y[mask].mean()), 6)))
    return dict(metrics(y, p, threshold), rows=len(y), rate=round(float(y.mean()), 6),
                pr_auc=round(float(auc(recall, precision)), 6), calibration=bins)


def prepare(root):
    seen, ids = set(), {}
    (x, y), (v, truth) = load_inputs(root, seen=seen, ids=ids)
    model = fit_logistic(x, y)
    p = model.predict_proba(v)[:, 1].round(10)
    threshold = choose(truth, p)
    decision = dict(model="logistic", rule="maximum F1, highest threshold on ties",
                    threshold=threshold, validation=summarize(truth, p, threshold))
    return decision, model, y.mean(), seen, ids


def workflow_summary(keys, lookup, y, p):
    _, index = np.unique([lookup[key] for key in keys], return_inverse=True)
    counts = np.bincount(index)
    losses = np.bincount(index, weights=(p - y) ** 2) / counts
    return dict(workflows=len(counts), macro_brier=round(float(losses.mean()), 6))


def evaluate(root, frozen):
    decision, model, rate, seen, ids = prepare(root)
    if decision != frozen:
        raise ValueError("Validation decision mismatch")
    names = ("test", "unseen")
    parts = load_inputs(root, names, seen=seen, ids=ids)
    lookup = {}
    with (root / "processed/cohort.jsonl").open() as stream:
        for line in stream:
            row = json.loads(line)
            if row["run"] in lookup:
                raise ValueError("Repeated cohort run")
            lookup[row["run"]] = row["workflow"]
    manifest = json.loads((root / "ghalogs-splits.json").read_text())
    t = decision["threshold"]
    report = dict(threshold=t, intercept=round(float(model.intercept_[0]), 8),
                  coefficients=dict(zip(FEATURES, model.coef_[0].round(8).tolist())))
    for name, (x, y) in zip(names, parts):
        p = model.predict_proba(x)[:, 1].round(10)
        workflow = workflow_summary(ids[name], lookup, y, p)
        if workflow["workflows"] != manifest["splits"][name]["workflows"]:
            raise ValueError("Workflow count mismatch")
        groups = {}
        for flag, label in enumerate(("push", "pull_request")):
            mask = x[:, 0] == flag
            groups[label] = summarize(y[mask], p[mask], t)
        report[name] = dict(overall=summarize(y, p, t), by_trigger=groups,
                            workflow=workflow, prevalence=metrics(y, np.full(len(y), rate), t))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=["select", "evaluate"])
    stage = parser.parse_args().stage
    path = ROOT / "ghalogs-decision.json"
    if stage == "select":
        result = prepare(ROOT)[0]
    else:
        result = evaluate(ROOT, json.loads(path.read_text()))
        path = ROOT / "ghalogs-evaluation.json"
    path.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
