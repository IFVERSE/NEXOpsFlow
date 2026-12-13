# NEXOpsFlow execution architecture

NEXOpsFlow gives an organization a way to request an operational outcome, execute an approved procedure, and inspect the result and its evidence. A workflow run is the main record operators monitor and act on. Workspaces scope access and organize the work. People participate as requesters, operators, or reviewers. Tasks represent human work needed to move a run forward. Analytics summarize operational outcomes from execution records.

IRIS builds the platform. Examtice is the case study. Keep its content, analytics, and integration settings within its tenant scope.

## Execution lifecycle

```mermaid
flowchart LR
    A[Submit request] --> B[Queue a versioned workflow run]
    B --> C[Worker executes registered steps]
    C --> D[Validate and record output]
    D --> E{Review required by policy?}
    E -->|Yes| F[Reviewer records a decision]
    E -->|No| G[Deliver the output]
    F -->|Approved| G
    F -->|Changes requested| H[Resolve changes and produce a new version]
    H --> D
    F -->|Rejected| I[Close the delivery]
```

The lifecycle above is the target design. In the first milestone the worker produces an internal text brief with no approval requirement or external delivery action.

| Record | Responsibility |
| --- | --- |
| Request | The requested outcome, actor, organization, priority, submitted inputs, and submission identity. Resubmitting the same input with the same identity returns the original request. |
| Workflow definition | An immutable version of the procedure, including approved tool versions, input and output contracts, and any required gates. |
| Workflow run | One execution of one workflow version for a request. Holds the execution state and references its step records and outputs. If reruns are added, each gets its own run ID and remains linked to the original request. |
| Step and attempt | A step has a stable position or key within the run. Each attempt records what ran, timestamps, its result or a safe failure reason, and any retry. |
| Human action | A scoped assignment for an operator or reviewer, linked to its originating run, step, or output version. A blocking action records its resolution before the workflow advances. |
| Deliverable and decision | A deliverable version links to the run that produced it. Validation and review refer to that version. Changes produce a new version, which goes through its own validation and review. |
| Execution event | An append-only record of a committed transition with its time and relevant request, run, step, or output identity. Record human or worker attribution and omit raw credentials and sensitive payloads from diagnostic events. |

Keep execution status, review decisions, and delivery status distinct. A run can succeed in producing an output while that output still awaits review. A delivered result requires evidence of the delivery action. For the first milestone, keep the existing run states `queued`, `running`, `succeeded`, and `failed` in the API.

## Service boundaries

| Component | Owns |
| --- | --- |
| Next.js | Verified user sessions, request intake, scoped reads, progress views, and authorized human actions. It displays states persisted by the services responsible for them. |
| Supabase PostgreSQL | Requests, run and step state, organization and workspace membership, and durable results and events. Commit consequential state and its audit event together. Keep tenant reads scoped through the existing row policies and enforce authorization on write operations. |
| Python worker | Claims eligible runs, resolves pinned workflow and tool versions, executes steps, and commits progress and outputs. Run it as a separately managed process with its own narrowly scoped database access. Keep the loopback Python API for development. |
| Python tool registry | Explicitly registered tool versions and their input, output, and execution requirements. Treat request text as task input. Tool selection and execution options come from approved workflow definitions. |
| Private output storage | Store larger files when the workflow needs them. Keep metadata and access rules with the associated output version and issue access only after authorization. |

Use PostgreSQL execution records as the initial queue. Claim a run atomically with a time-limited lease and a claim identifier. Keep database transactions short while the worker executes tools. Renewal, progress writes, and completion require the current claim so an expired worker cannot finalize a reassigned run. Bound retries and record failures. Make completion, output creation, and audit recording safe to repeat. Before adding a tool that writes to an external service, define how an ambiguous outcome is reconciled and how duplicate effects are prevented.

## Existing screens in the execution model

| Screen | Operational purpose |
| --- | --- |
| Request Centre | Submit an outcome, open its run, follow recorded steps, and read the generated brief or failure reason. This is the first live surface. |
| Overview | Surface queued, running, failed, and blocked work and take the operator to the relevant run. |
| My Workspace and Tasks & Workflow | Show scoped runs and human actions, with a link from each operational task back to the relevant run or step. |
| Deliverables | Open output versions, validation evidence, review decisions, and release history. Keep workspace-authored items and worker-generated outputs linked to their own sources until a shared versioned model is implemented. |
| Performance | Report queue age, run duration, failure and retry rates, and time awaiting review from recorded events. |
| Knowledge Centre and Settings | Explain approved procedures and operating controls. Require the capability for each configuration or audit action. Role changes remain an administrative action. |

Reuse the existing navigation, layouts, and components as each live service becomes available. Keep demo records labeled. Show actual queued, running, success, and failure states from persisted records and provide a way to refresh stale run details.

## First delivery milestone

Hosted Request Centre already creates a request and a queued `request-brief@1` run through `POST /api/v1/operations`. The local engine already normalizes request text and formats it into a brief. The hosted read returns run, tool, output, and event records when they exist. This milestone connects those pieces using the existing API shape and hosted `202` intake response.

1. Add a worker claim and completion contract for the already-queued workflow version. Implement it with additive migrations and test claim competition, lease recovery, and worker authorization.
2. Run the existing `normalize-request@1` and `format-brief@1` tools in the worker. Persist step status as work advances. Commit the terminal state, generated brief when successful, and outcome event. Surface a safe failure reason for unsuccessful runs.
3. Connect Request Centre to the committed progress. Keep refresh available and use bounded polling while the selected run is active. Treat the current API’s single run per request as the supported contract for this milestone.
4. Prove the slice with a hosted-like fixture. Submit a request, observe its queue record, execute it, and verify its brief and timeline. Repeat the submission and confirm the same run is returned. Exercise a tool failure, two competing workers, a worker restart, and cross-organization access denial. Keep the local Python workflow passing.

After this milestone, connect human tasks to workflow steps, apply version-specific approval and delivery rules, and then add operational reporting from the recorded run data.

## Competitor-informed content gap workflow

The assigned workspace Tools panel supports a separate `content_gap` workflow. It accepts 3–5 public HTTPS article URLs, the target topic, optional brand voice/audience/first-party evidence, optional Search Console CSV, and optional operator-entered performance observations. The API requires explicit consent before the worker sends competitor page material and brand context to the configured LLM.

The worker uses the existing public-address-safe fetcher and robots-aware crawler. It analyzes only one page per supplied URL, keeps page text out of durable deliverables, and persists abstract content patterns plus sampled one-way phrase fingerprints for an originality screen. The synthesis step receives those patterns and the organization's own context, creates original metadata, outline and article copy, and marks fact checks. A reviewer approves the hash-bound exact draft. The next task is explicitly human: publish in the organization's CMS and submit evidence. Nothing auto-publishes.

This initial version is request-triggered. Direct Ahrefs/Semrush, Apify/social, Google Trends, CMS, social scheduler and recurring schedule integrations require provider configuration and are not represented as connected. Operator-entered performance observations are unverified, and no competitor rankings or engagement claims are inferred from page structure. The five-word phrase screen is a heuristic review aid, not legal or plagiarism clearance. If the configured model is unavailable, no content draft is produced.

The separate `competitor_watch` workflow performs an on-demand comparison of 3–5 supplied public pages using a one-way digest of title, headings and word count. It persists no source copy. It reports first-scan baselines and later page-structure changes, plus operator observations kept in a distinct `unverified` envelope. It does not discover pages, monitor rankings, social engagement or backlinks, or run continuously. The weighted Opportunity Score follows the agreed component weights and remains unavailable until all five 0–100 values are supplied; user-entered component values are always labeled unverified regardless of submitted source or verification text. A raw operator score is not substituted for this calculation. The decision agent advances only topics with a score of at least 70/100. A matching operator-provided score can qualify a topic but remains labeled unverified and separate from the weighted score; editorial human approval remains mandatory. The product and case-study boundary follows `docs/design-kit/PRODUCT_CONTEXT.md`: NEXOpsFlow is the platform; Examtice is a validation context, not the platform identity.
