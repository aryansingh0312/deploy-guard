# DeployGuard model card · ghalogs-logistic-v1

**Offline research only.** Use this baseline to reproduce a retrospective
GitHub Actions experiment. Exclude it from developer alerts, merge gates,
deployment decisions and outage estimates. It flagged every PR run and
missed every push failure on both held-out partitions.

## Data and cutoff

The target is failure (1) versus success (0) among screened completed
push and pull_request runs. Other conclusions are excluded. Inputs are
limited to the event and recorded creation time. Archive timestamps cannot
establish when DeployGuard would have received an event. Selection of completed
runs and repository mix limit generalization to live traffic.

[GHALogs](https://doi.org/10.5281/zenodo.10154920) by Florent Moriconi,
Thomas Durieux, Jean-Rémi Falleri, Aurélien Francillon and Raphaël Troncy
was filtered, grouped and transformed by DeployGuard. The derived baseline
and aggregate reports are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
See [cohort rules and attribution](../datasets/README.md) and the
[split manifest](../datasets/ghalogs-splits.json).

## Reproduction contract

The [JSON artifact](../datasets/ghalogs-logistic-v1.json) stores ordered
features, full-precision weights, intercept, split hashes and counts, metrics,
threshold and training versions. Unweighted L2 logistic regression (lbfgs,
C=1, tolerance 1e-8, maximum 500 iterations) fit 89,369 pre-October 2023 runs.
There is no random resampling or learned scaling.

1. Require a supported event and an offset-aware ISO timestamp. Convert to UTC.
2. Encode the PR indicator followed by sine and cosine of hour (0–23)
   and weekday (Monday = 0), using periods 24 and 7. Round cyclic values
   to ten decimals. Minutes and seconds do not enter the model.
3. Add the intercept to the weighted sum and apply the logistic sigmoid.
   Round to ten decimals and compare with **>= 0.2115301964**. This maximized
   October validation F1 with ties favoring fewer alerts.

The positive PR coefficient corresponds to about 1.49 times the fitted odds
at the same time. This association could reflect job selection. Calendar
effects offered little discrimination within each trigger.

## Evidence and limitations

| Partition | Runs | Failure rate | Mean score | Average precision | Brier | Constant-rate Brier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| October validation | 64,912 | 16.00% | 19.18% | 0.1890 | 0.134338 | 0.135106 |
| November chronological | 111,231 | 15.74% | 19.53% | 0.1752 | 0.133280 | 0.133444 |
| November unseen repositories | 29,540 | 15.71% | 19.32% | 0.1807 | 0.132491 | 0.133271 |

Lower Brier indicates lower mean squared score error. Gains over assigning
the training failure rate to every run are small. Scores overestimate
observed failure rates. On the chronological set, 52,883 false positives
accompanied 11,773 true positives, with 5,733 failures missed.
See [confusion matrices, calibration and subgroups](../datasets/ghalogs-evaluation.json).
Both November partitions have been evaluated. Require fresh prospective
evidence and a new review before considering any operational use.

## Local verification

From the repository root, replay a synthetic input with Python 3.13.

```powershell
python datasets/offline_baseline.py pull_request 2023-10-02T00:00:00Z
```

Expect an offline score of 0.2323121932 and a true threshold comparison.
The loader reads one repository JSON file and checks its canonical digest
against reviewed code. This detects changes within a trusted checkout.
It cannot authenticate an untrusted checkout.

With the [M2.2 environment and prepared splits](../datasets/README.md)
available, run the following commands.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s datasets
.\.venv\Scripts\python.exe datasets/export_baseline.py
```

Export refits on training data, verifies the frozen decision and published
coefficients, copies held-out aggregate metrics and checks every validation
score and classification after JSON round-trip. It never opens November CSVs.
The strict digest includes Python 3.13.7 and full precision weights. Platform
or library differences can fail reproduction. Investigate any drift before
reviewing a new version. Keep v1 immutable.
