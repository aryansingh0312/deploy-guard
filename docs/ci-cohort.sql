-- PostgreSQL parameters $1 and $2 are the authorized workspace and repository.
-- Public repository audit only. Outcomes are provisional, never training labels.
-- The row with NULL trigger and coverage is the overall total.
WITH observations AS (
  SELECT s.*, w."startedAt",
    CASE WHEN w.id IS NULL THEN 'unmatched'
         WHEN w."headSha" <> s."headSha" THEN 'conflict'
         WHEN w.status <> 'COMPLETED' THEN 'pending'
         WHEN w.conclusion = 'SUCCESS' THEN 'success'
         WHEN w.conclusion = 'FAILURE' THEN 'failure'
         ELSE 'excluded' END AS outcome
  FROM "FeatureSnapshot" s
  JOIN "Repository" r ON r.id = s."repositoryId"
  LEFT JOIN "WorkflowRun" w ON w."repositoryId" = s."repositoryId"
    AND w."githubRunId" = s."githubRunId" AND w.attempt = s.attempt
  WHERE r."workspaceId" = $1 AND r.id = $2 AND r."isPrivate" = false AND s.attempt = 1
    AND s."schemaVersion" = 1 AND s.trigger IN ('push', 'pull_request')
)
SELECT CURRENT_TIMESTAMP AS audited,
  min(cutoff) AT TIME ZONE 'UTC' AS earliest, max(cutoff) AT TIME ZONE 'UTC' AS latest,
  min(extract(epoch FROM cutoff - "startedAt")) AS min_lag_seconds,
  max(extract(epoch FROM cutoff - "startedAt")) AS max_lag_seconds,
  count(*) AS snapshots, count(DISTINCT "workflowId") AS workflows,
  count(DISTINCT "headSha") AS commits,
  count(*) FILTER (WHERE outcome = 'success') AS successes,
  count(*) FILTER (WHERE outcome = 'failure') AS failures,
  count(*) FILTER (WHERE outcome = 'excluded') AS excluded,
  count(*) FILTER (WHERE outcome IN ('pending','unmatched','conflict')) AS unresolved,
  count(*) FILTER (WHERE "startedAt" > cutoff) AS starts_after_cutoff,
  count(*) FILTER (WHERE "startedAt" IS NULL) AS missing_start,
  count(additions) AS known_additions, count(deletions) AS known_deletions,
  count(churn) AS known_churn, count("filesChanged") AS known_files,
  count(ci) AS known_ci, count(dependencies) AS known_dependencies,
  count(tests) AS known_tests, count(config) AS known_config,
  count("priorRuns") AS known_volume, count("failureRate") AS known_rate,
  count(*) FILTER (WHERE coverage = 'complete' AND ci IS NOT NULL
    AND dependencies IS NOT NULL AND tests IS NOT NULL AND config IS NOT NULL) AS classified_changes,
  count(*) FILTER (WHERE coverage = 'complete' AND ci IS NOT NULL
    AND dependencies IS NOT NULL AND tests IS NOT NULL AND config IS NOT NULL
    AND "filesChanged" IS NOT NULL AND additions IS NOT NULL AND deletions IS NOT NULL
    AND churn IS NOT NULL AND "priorRuns" IS NOT NULL AND "failureRate" IS NOT NULL) AS all_features_known,
  trigger, coverage
FROM observations
GROUP BY GROUPING SETS ((), (trigger, coverage))
ORDER BY trigger NULLS FIRST, coverage;
