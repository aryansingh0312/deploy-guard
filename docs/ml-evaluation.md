# Why DeployGuard keeps live scoring and Gemini assistance off

[Product tour](product-tour.md) · [Model card](model-card.md) · [Gemini benchmark](investigation-provider-decision.md)

DeployGuard tested two questions at different points in a workflow. Neither experiment justified enabling the feature for users.

| Question | Experiment | Product decision |
| --- | --- | --- |
| Before a run, which first attempts will fail? | A logistic regression model trained on archived GitHub Actions runs | Keep probabilities offline. Show rule-based severity and evidence coverage. |
| After a failure, which existing finding should a developer check first? | Gemini ranked findings from synthetic cases | Keep the deterministic report. Show uncertainty when the evidence cannot establish a priority. |

Neither experiment measures production outages. The [dashboard example](product-tour.md) shows why the distinction matters. A workflow succeeded, its earlier severity remained **Unknown**, and no ML check was recorded.

## Predicting CI failure before a run

### What the model knew

The [GHALogs preparation pipeline](../datasets/README.md) selects first attempts in public repositories for push and pull request events. It deduplicates by repository and run ID, excludes conflicting copies and requires a completed success or failure with valid workflow, commit and timestamp fields. Failure is the positive class. Cancellations, timeouts and retries fall outside this target.

The [training code](../datasets/train_ghalogs.py) fits unweighted logistic regression with L2 regularization. Five inputs describe the event and its creation time.

- **Trigger** is 1 for a pull request and 0 for a push.
- **UTC hour and weekday** each become two values using sine and cosine. This keeps 23:00 close to 00:00 and Sunday close to Monday.

The model applies a sigmoid to the weighted sum plus an intercept, producing a score between 0 and 1. File changes, historical failure rates, logs and final run details never enter this baseline. Its score still needs calibration testing before anyone interprets it as a probability.

### How the experiment limits leakage

| Partition | Runs | Purpose |
| --- | ---: | --- |
| Before October 2023 | 89,369 | Fit the model |
| October 2023 | 64,912 | Compare baselines and select the threshold |
| November 2023, chronological | 111,231 | Evaluate on later runs outside the reserved repository group |
| November 2023, reserved repositories | 29,540 | Evaluate on repositories held out of training and validation |

The [split manifest](../datasets/ghalogs-splits.json) reserves approximately one in five repository IDs and drops earlier records for those repositories. The other November partition may also include new repositories. Preparation removes connected groups that cross partitions using matching commit SHAs and known PR links. It also excludes missing or late updates, which may favor shorter workflows.

Archive timestamps cannot prove when a live webhook arrived. In production, the [observation builder](../apps/web/lib/dal/pre-run.ts) takes a database cutoff and reads earlier evidence. Using logs from the target run to predict its failure would leak the answer. Those logs belong in the later investigation.

### What the model got wrong

The [frozen decision](../datasets/ghalogs-decision.json) flags scores **at or above 0.2115301964**. This threshold maximized October F1, with ties favoring fewer alerts. Both November evaluations used the same threshold.

| November partition | Failure rate | Precision | Recall | F1 | Accuracy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chronological | 15.74% | 18.21% | 67.25% | 28.66% | 47.30% |
| Reserved repositories | 15.71% | 19.05% | 66.06% | 29.57% | 50.57% |

The [saved confusion matrices](../datasets/ghalogs-evaluation.json) reveal a pattern that the aggregate scores hide. Here is the chronological test by trigger.

| Actual trigger | Correct alerts | False alerts | Missed failures | Correctly unflagged successes |
| --- | ---: | ---: | ---: | ---: |
| Pull request | 11,773 | 52,883 | 0 | 0 |
| Push | 0 | 0 | 5,733 | 40,842 |

**Every pull request run triggered an alert. Every push run escaped one.** The same pattern held on the reserved repositories. The time features varied the scores without changing a single alert decision within either trigger group.

- **Precision** asks how often an alert was right. Of 64,656 alerts, 11,773 identified a failure. A developer would see about 4.5 false alerts per correct alert.
- **Recall** asks how many failures the model caught. It caught 11,773 of 17,506 failures, all from pull requests.
- **F1** is the harmonic mean of precision and recall. Optimizing it gave no guarantee that push failures would be detected.
- **Accuracy** counts all correct decisions. Predicting success every time would reach 84.26% on this partition while catching zero failures.

The scores also overstated average risk. The chronological mean score was 19.53% against 15.74% observed failures. The Brier score, the mean squared error between scores and binary outcomes, was 0.133280. Assigning the training failure rate to every run scored 0.133444. Lower is better, and the improvement was small.

### How to read Model Analytics

The [ML service](../services/ml-service/app.py) returns `no_eligible_model` for supported first-attempt inputs. Adding a token cannot turn the research artifact into a live scorer. The [worker](../apps/web/lib/services/prediction-worker.ts) also checks whether the run is still eligible before requesting or recording a result.

| Dashboard state | Interpretation |
| --- | --- |
| No attempt recorded | No prediction check was saved. The label alone cannot identify the reason. |
| Unavailable or error | A check was recorded, so it contributes to coverage. It supplies no score. |
| Scored pair | A pre-run score and a binary outcome exist for the same attempt. Only these pairs can support live score evaluation. |

The [storage contract](ci-prediction.md) currently accepts only unavailable and error results. Enabling live scores would require a reviewed migration and changes to the service and client contracts.

## Choosing a diagnostic check after a failure

The [investigator](failure-investigation.md) identifies findings from available job and log evidence. The Gemini 3.1 Flash-Lite pilot tested whether a model could prioritize **existing** findings and abstain when there was no defensible first choice.

Eight synthetic scenarios appeared in two orders each. Four scenarios had a preferred first check. Four called for abstention. The [recorded benchmark](investigation-provider-decision.md) compares the following methods.

| Method | Correct first checks | Correct abstentions |
| --- | ---: | ---: |
| Always choose the first listed finding | 3/8 | 0/8 |
| Local policy encoding the rubric | 8/8 | 8/8 |
| Gemini | 8/8 | 0/7 |

One ambiguous presentation returned no decision and is excluded from Gemini's abstention denominator. A missing response earns no credit for abstention. All 15 returned responses passed citation validation. In the partial-log case, Gemini still chose the compiler in both orders. **Valid citations establish which evidence was referenced. They cannot establish that the evidence was sufficient.**

The local policy encodes the expected answers, and the reversed presentations reuse the same cases. This small experiment measures instruction following. It cannot establish real-world root-cause accuracy.

### Privacy and failure handling

The [provider adapter](../apps/web/lib/services/investigation-provider.ts) projects findings into categories, evidence aliases, source types, available timestamps and limitations. Raw logs, code, repository names, credentials and run IDs stay out of the prompt. Timestamps can still be identifying. The pilot used synthetic fixtures only.

The adapter limits input and output size, imposes a five-second deadline and validates structured responses against known findings and ordered evidence references. A provider cannot execute commands or change a deployment through this interface. Live assistance stays disabled, and the deterministic report remains available independently.

## What evidence would change these decisions?

These are proposed release criteria. Neither feature has cleared them.

1. **Prediction** — Collect fresh observations before outcomes arrive. Define acceptable alert volume, missed failures and calibration error before evaluating. Compare against constant and trigger-only baselines separately for pushes, pull requests and unseen repositories. Keep scores out of merge decisions during evaluation.
2. **Investigation assistance** — Use independently reviewed cases with missing, contradictory and misleading evidence. Measure incorrect recommendations, abstention, missing responses, latency and cost separately. Require a measurable benefit over local guidance and review consent, retention and outbound fields before using real data.

Both November partitions have already been inspected. Reusing them to tune a new model would compromise an independent final evaluation.

## Verify the results locally

With the [dataset environment](../datasets/README.md) and web dependencies installed, run these checks from the repository root. They use local fixtures and mocked provider responses.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s datasets
pnpm --filter web test tests/unit/gemini-pilot.test.ts tests/unit/investigation-provider.test.ts tests/unit/ml-client.test.ts
```

These commands test the implementation. For training and evaluation reproduction, follow the [dataset instructions](../datasets/README.md) and [artifact contract](model-card.md). The [GHALogs attribution and license](../datasets/README.md) apply to the derived results.
