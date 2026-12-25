# DeployGuard architecture

[README](../README.md) · [System overview](#system-overview) · [Database relationships](#database-relationships) · [Webhook sequence](#webhook-sequence) · [Risk assessment](#risk-assessment)

Follow a GitHub Actions run from its first signed event to a saved failure report. The key design constraint is time. A later investigation can explain the failure, but it must never change the evidence used to assess the run earlier.

## System overview

The browser talks to the web service. GitHub sends events to that same service. A private worker polls PostgreSQL and can continue processing after the HTTP request ends.

```mermaid
flowchart TB
    Browser["Developer browser"]
    subgraph GitHub
        OAuth["OAuth sign-in"]
        Events["GitHub App webhooks"]
        API["GitHub REST API"]
    end
    subgraph Railway
        Web["Next.js web service"]
        Worker["Private Node.js worker"]
        DB[("PostgreSQL 17")]
        Web <-->|"Prisma · workspace data and receipts"| DB
        Worker <-->|"Claim deliveries and save results"| DB
    end
    Browser <-->|"HTTPS · dashboard and actions"| Web
    Browser <-->|"Authorize sign-in"| OAuth
    OAuth -->|"Callback via browser"| Web
    Events -->|"Signed HTTPS POST"| Web
    Web -->|"App access, manual sync and investigations"| API
    Worker -->|"Verify runs, PRs and installations"| API
```

**Identity and repository access are separate.** [Auth.js](../apps/web/auth.ts) establishes a database session. The server checks workspace membership and the installation binding before reading repository data. The [GitHub client](../apps/web/lib/github/client.ts) uses installation access for repository requests. The worker has no browser session, so it rechecks access using the stored delivery.

**The database doubles as the work queue.** The [worker process](../apps/web/scripts/webhook-worker.ts) waits three seconds between empty polls. A successful webhook response can precede a visible update in CI History. See the [Railway deployment guide](deployment.md) for service commands and configuration.

## Database relationships

This view shows the models and selected key columns from the [Prisma schema](../apps/web/prisma/schema.prisma). Each line represents a declared relation. A circle means optional, a bar means one and a crow's foot means many. Multiple PK fields in one table form a single composite key.

Start at **Repository**. Follow **WorkflowRun → Investigation** for the failure report or **FeatureSnapshot → RiskAssessment** for the earlier review. The table below explains how those paths meet.

```mermaid
erDiagram
    direction LR
    User ||--o{ Account : links
    User ||--o{ Session : opens
    User |o--o| Workspace : owns
    User ||--o{ Membership : holds
    Workspace ||--o{ Membership : includes
    Session ||--o| GitHubInstallationState : binds
    Membership ||--o{ GitHubInstallationState : authorizes
    Workspace ||--o{ GitHubInstallation : registers
    Workspace ||--o{ Repository : contains
    GitHubInstallation |o--o{ Repository : grants
    GitHubInstallation ||--o{ WebhookDelivery : receives
    Repository |o--o{ WebhookDelivery : scopes
    Repository ||--o{ RepositorySyncJob : tracks
    Repository ||--o{ PullRequest : stores
    Repository ||--o{ PullEvidence : records
    Repository ||--o{ WorkflowEvidence : records
    Repository ||--o{ WorkflowRun : tracks
    Repository ||--o{ FeatureSnapshot : captures
    WorkflowRun ||--o{ Investigation : supports
    FeatureSnapshot ||--o{ Prediction : logs
    FeatureSnapshot ||--o| RiskAssessment : informs
    RiskAssessment ||--o| ShadowDecision : evaluates
    ShadowDecision ||--o| ShadowOutcome : observes

    User {
        String id PK
    }
    Account {
        String id PK
        String userId FK
    }
    Session {
        String id PK
        String userId FK
    }
    VerificationToken {
        String identifier
        String token
    }
    Workspace {
        String id PK
        String personalOwnerId FK, UK
    }
    Membership {
        String id PK
        String userId FK
        String workspaceId FK
    }
    GitHubInstallationState {
        String sessionId PK, FK
        String membershipId FK
    }
    GitHubInstallation {
        String id PK
        String installationId UK
        String workspaceId FK
    }
    Repository {
        String id PK
        String workspaceId FK
        String githubInstallationId FK
    }
    WebhookDelivery {
        String deliveryId PK
        String installationId FK
        String repositoryId FK
    }
    RepositorySyncJob {
        String id PK
        String repositoryId FK
    }
    PullRequest {
        String id PK
        String repositoryId FK
        Int number
    }
    PullEvidence {
        String deliveryId PK
        String repositoryId FK
    }
    WorkflowEvidence {
        String repositoryId PK, FK
        String githubRunId PK
    }
    WorkflowRun {
        String id PK
        String repositoryId FK
        String githubRunId
        Int attempt
    }
    Investigation {
        String workflowRunId PK, FK
        Int version PK
    }
    FeatureSnapshot {
        String id PK
        String repositoryId FK
        String githubRunId
        Int attempt
        DateTime cutoff
    }
    Prediction {
        String snapshotId PK, FK
        Int evaluationAttempt PK
    }
    RiskAssessment {
        String snapshotId PK, FK
    }
    ShadowDecision {
        String snapshotId PK, FK
    }
    ShadowOutcome {
        String snapshotId PK, FK
    }
```

| Design question | How the schema answers it |
| --- | --- |
| Can a repository reference another workspace's installation? | The composite foreign key pairs `workspaceId` and `githubInstallationId` with the installation's `workspaceId` and internal `id`. A delivery instead references the unique GitHub `installationId`. |
| How do we match an assessment to a retry? | Both `WorkflowRun` and `FeatureSnapshot` uniquely identify an attempt by `(repositoryId, githubRunId, attempt)`. The application joins on these values. A snapshot can exist before the worker writes a run. |
| What counts as a separate attempt? | A GitHub rerun increments `WorkflowRun.attempt`. A prediction retry increments `Prediction.evaluationAttempt` for the same snapshot. A report version belongs to one workflow run row. |
| Why is VerificationToken isolated? | The auth model uses a unique pair of `identifier` and `token` and has no declared foreign key. |

## Webhook sequence

This example follows a repository event. A signed ping returns 204 without creating work. Installation events use a separate reconciliation path.

```mermaid
sequenceDiagram
    autonumber
    participant GH as GitHub
    participant Web as Web service
    participant DB as PostgreSQL
    participant W as Worker
    GH->>Web: POST /api/webhooks/github
    Web->>Web: Verify HMAC on raw bytes, then parse
    alt Missing or invalid signature
        Web-->>GH: 401
    else Valid repository event
        Web->>DB: Check binding, lock repository and register receipt
        alt Unauthorized or conflicting receipt
            DB-->>Web: Forbidden or conflict
            Web-->>GH: 403 or 409
        else Matching duplicate or stale event
            DB-->>Web: No new pending work
            Web-->>GH: 204
        else New current event
            DB-->>Web: Commit receipt and any eligible assessment
            Web-->>GH: 204
            W->>DB: Claim due row and commit lease
            W->>DB: Recheck access
            alt Access lost
                W->>DB: Mark cancelled
            else Access valid
                W->>GH: Fetch current resource with installation access
                GH-->>W: Resource or error
                alt Verified and lease still current
                    W->>DB: Save history and evidence, mark processed
                else Processing error with current lease
                    W->>DB: Schedule retry or mark failed
                end
            end
        end
    end
```

**Two different races matter.** The [registration transaction](../apps/web/lib/dal/github-webhooks.ts) checks the delivery ID and receipt contents so a repeated request cannot enqueue the same work twice. The [worker](../apps/web/lib/services/webhook-worker.ts) uses `FOR UPDATE SKIP LOCKED` to avoid claiming an already locked row. After that transaction ends, the attempt counter and five-minute lease prevent an expired worker from committing over a newer claim. GitHub network requests happen outside the claim transaction.

Retryable failures allow up to three automatic attempts. The worker respects provider retry delays when supplied. The [HTTP handler](../apps/web/app/api/webhooks/github/route.ts) also handles malformed requests, size limits and storage failures.

## Risk assessment

The cutoff separates two questions. What evidence existed when the request arrived? What did GitHub report later?

```mermaid
flowchart TD
    Event["Signed workflow_run.requested event"] --> Gate{"Eligible queued first attempt<br/>from push or pull request?"}
    Gate -->|No| Skip["No new snapshot"]
    Gate -->|Yes| Cut["Take database cutoff under repository lock"]
    PR["Earlier matching PR changes or totals"] --> Cut
    History["Earlier outcomes for the same workflow"] --> Cut
    Cut --> Features["Extract available features and apply versioned rules"]
    Features --> Save["Commit immutable snapshot and assessment"]
    Save --> Review["Review severity, missing inputs and findings"]
    Save --> Verify{"Worker confirms still queued<br/>and no later event?"}
    Verify -->|No| Stop["Skip prediction attempt"]
    Verify -->|Yes| Check["Record prediction availability"]
    Check --> Analytics["Model Analytics coverage"]
    Done["Verified completed attempt"] --> CI["CI History"]
    CI -->|Failure and authorized request| Report["Collect job evidence and save investigation"]
    CI -->|Match the same attempt| Analytics
```

The [observation builder](../apps/web/lib/dal/pre-run.ts) excludes the target run from historical counts. It can use matching PR totals when file details are missing. It saves prior run counts and failure rate alongside the snapshot. The [rules](../apps/web/lib/ci/rules.ts) receive the extracted change features separately. An earlier workflow event or evidence that the run already started can prevent a new snapshot.

The [prediction worker](../apps/web/lib/services/prediction-worker.ts) rechecks eligibility after normal synchronization commits. **Live probability scoring is disabled.** A missing attempt and an unavailable result represent different coverage states. Neither means zero risk. Shadow decisions and outcomes are limited to the controlled evaluation path. See the [model card](model-card.md) for the offline baseline's limitations.

The [investigator](../apps/web/lib/dal/saved-investigations.ts) runs on demand after a failure. It preserves a versioned report for the selected attempt. Live Gemini assistance is disabled. Later logs cannot backfill an earlier assessment.

**Try it locally.** The [controlled walkthrough](controlled-walkthrough.md) follows one signed request through a failure with denied log access. Check that reopening the report preserves the original assessment and the missing evidence.
