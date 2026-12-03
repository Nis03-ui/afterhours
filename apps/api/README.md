# API

## Build and start

From a clean checkout, run these commands from the repository root:

```sh
npm ci
npm run db:migrate:deploy --workspace=api
npm run build --workspace=api
npm run start --workspace=api
```

The API build generates the Prisma Client before compiling TypeScript. Runtime
requires `DATABASE_URL`; `DIRECT_URL` is needed for Prisma CLI operations such
as migrations.

The browser origin defaults to `http://localhost:3000` for development. Set
`WEB_ORIGIN` to the exact HTTPS browser origin in production. Browser requests
that use the session cookie must include credentials.

The web development server uses `http://localhost:3000`; the API defaults to
port `4000`. These are cross-origin but same-site when both use `localhost`.
The API allows only the configured `WEB_ORIGIN`, and its session cookie remains
`Secure`, `HttpOnly`, and `SameSite=Lax`. Production must use HTTPS and a
same-site frontend/API deployment for this cookie policy.

Registration allows 5 attempts per client IP and login allows 10 attempts per
client IP per 15 minutes by default. Configure `AUTH_REGISTER_MAX_ATTEMPTS`,
`AUTH_LOGIN_MAX_ATTEMPTS`, and `AUTH_RATE_LIMIT_WINDOW_SECONDS` to adjust these
limits. The shared PostgreSQL buckets use an HMAC of the client address;
production must set a random `AUTH_RATE_LIMIT_SECRET` of at least 32 characters.
In development and tests the database URL is used as the HMAC key unless an
explicit secret is provided. The API does not trust forwarded IP headers, so
deployments behind a reverse proxy must configure a trusted proxy boundary
before relying on per-client limits.

## Habit Tracker

The authenticated Habit Tracker routes are mounted at `/habits`:

- `GET /habits?archived=false|true`, `POST /habits`
- `PATCH /habits/:id`, `DELETE /habits/:id`
- `GET /habits/today?timeZone=<IANA zone>`
- `PUT /habits/:id/completion` with `{ "completed": boolean, "timeZone": string }`
- `GET /habits/progression?timeZone=<IANA zone>`
- `GET /habits/history?range=week|month&timeZone=<IANA zone>&habitId=<uuid>`

The server derives a `YYYY-MM-DD` local-day key from the supplied, validated
IANA time zone and the server clock. Weekday schedules use ISO weekdays
(Monday `1` through Sunday `7`). A completion is unique per user, habit, and
local day. Its original reward and category are snapshotted. Correcting a
completion adds a negative ledger transaction; completing it again adds a
positive transaction for the original reward. The database ledger trigger
rejects updates and deletes, and each state transition has a unique key.

XP required to reach level `L` is `50 * L * (L - 1)`; a new account is level
1. Attribute points are the net XP transactions assigned by category:

| Habit category | Attribute |
| --- | --- |
| Discipline | Discipline |
| Focus | Focus |
| Learning | Intelligence |
| Wellness | Consistency |
| Organization | Consistency |
| Fitness | Strength |

Streaks count consecutive scheduled training days on which every active,
scheduled habit was completed. Days with no scheduled habits do not interrupt
a streak; an incomplete current day does not end the streak until that day
has passed. Weekly and monthly summaries use completion and XP records. When
a habit's schedule is edited, historical scheduled-day counts are evaluated
using its current schedule; schedule revisions are not separately versioned.

### Character evaluation

Character data is calculated on the authenticated progression request; it is
not stored separately from habits and completions. The evaluator considers
the current 14 local calendar days and the preceding 14 local calendar days.
Each scheduled habit-day is one opportunity in the completion-rate
denominator. A corrected completion uses its current completion state;
unscheduled days are omitted, not treated as complete. Historical schedules
and categories use the habit's current settings, including archived habits
only through their archive date.

At least seven days of habit history, five current opportunities, and four
active quest days are required for an established current reading. Category
archetypes also require the following:

- **The Prodigy:** at least five learning opportunities over four days and a
  learning completion rate of at least 75%.
- **The Predator:** at least five focus opportunities over four days, focus
  completion of at least 72%, and overall completion of at least 65%.
- **The Iron Wall:** at least five discipline opportunities over four days,
  discipline completion of at least 70%, and fully completed active days of
  at least 65%.
- **The Phantom:** at least three evidenced attribute domains (each with
  three opportunities over three days), a domain average of at least 62%,
  no more than a 20-point spread, and overall completion of at least 60%.
  Wellness and organization form one consistency domain.
- **The Awakening:** current and previous windows each need five opportunities
  over four days; current completion must be at least 55% and improve by at
  least 15 percentage points.

Candidate scores are: Prodigy = learning rate; Predator = `0.6 × focus rate +
0.4 × overall rate`; Iron Wall = `0.55 × discipline rate + 0.45 × fully
completed-day rate`; Phantom = `0.6 × domain average + 0.4 × (1 − domain
spread)`; Awakening = `min(1, 0.7 + improvement)`. Scores are rounded to four
decimal places. Ties resolve in this fixed order: Awakening, Prodigy, Predator,
Iron Wall, Phantom.

To avoid one-window switching, a new non-Awakening archetype must be supported
by both consecutive 14-day windows. Until then, an evidenced prior archetype
is held; a first archetype requires a full 14-day current window. Awakening
can transition immediately only after its improvement threshold is met.
Condition is based on current completion and fully completed active days:
Peak is at least 90%/80%, Ready at least 75%/60%, Building at least 55%
completion, and lower rates are labelled Regrouping. These recent condition
metrics never change lifetime XP, levels, or earned attributes.

## Knowledge Workspace

The authenticated Knowledge routes are mounted at `/knowledge`:

- `GET /knowledge/topics`, `POST /knowledge/topics`
- `PATCH /knowledge/topics/:id`, `DELETE /knowledge/topics/:id`
- `GET /knowledge/entries?page=&limit=&q=&topicId=&tag=&archived=`
- `POST /knowledge/entries`, `GET /knowledge/entries/:id`
- `PATCH /knowledge/entries/:id`, `DELETE /knowledge/entries/:id`
- `GET /knowledge/references?q=` searches active Notebook and Mathematics
  notes that can be linked from an entry.

Knowledge entries, nested topics, normalized user-owned tags, source URLs, and
note references have independent records. Composite foreign keys enforce that
topic, tag, entry, and linked-note relationships cannot cross user boundaries.
Topic filters include their descendants. Search covers entry titles, summaries,
content, key concepts, and tags. Archive and restore update `archivedAt`;
deletion permanently removes only the selected entry and its dependent links,
never its topic or linked Notebook/Mathematics notes. Topics with entries or
child topics cannot be deleted.

Source URLs are limited to HTTP(S), canonicalized by the API, and stored with a
SHA-256 uniqueness key scoped to the entry. Linked notes are validated as
active and user-owned when attached; an already-linked note can remain linked
if it is later archived or soft-deleted in its original workspace.

## Projects Workspace

The authenticated Projects routes are mounted at `/projects`:

- `GET /projects?page=&limit=&q=&status=&priority=&sort=&order=` and
  `POST /projects`
- `GET /projects/:projectId`, `PATCH /projects/:projectId`, and
  `DELETE /projects/:projectId`
- `GET /projects/:projectId/tasks`, `POST /projects/:projectId/tasks`,
  `PATCH|DELETE /projects/:projectId/tasks/:taskId`
- `POST /projects/:projectId/milestones`,
  `PATCH|DELETE /projects/:projectId/milestones/:milestoneId`
- `POST /projects/:projectId/resources`,
  `PATCH|DELETE /projects/:projectId/resources/:resourceId`
- `GET /projects/references?q=` searches active, user-owned Notebook notes
  and Knowledge entries for linking.

Projects, tasks, milestones, and resources are scoped by the authenticated
user. Composite foreign keys enforce project ownership and keep subtasks in the
same project; linked notes and Knowledge entries are likewise constrained to
the resource owner. A task may only be deleted once its subtasks are moved or
deleted. Archiving makes a project read-only, and permanent project deletion
is allowed only after it has been archived; its child records are removed
together.

Project progress is calculated from leaf tasks only: a task with one or more
subtasks is excluded, and its subtasks count instead. The percentage is the
completed leaf-task count divided by all leaf tasks, rounded to the nearest
integer. Projects with no tasks have zero progress. Thus adding subtasks
replaces the parent's single progress unit rather than double-counting it.
Milestone completion timestamps are set and cleared with status corrections.

## AI Improver

The authenticated, user-controlled review workspace is mounted at `/improver`:

- `GET /improver/status` reports whether a server-side provider is configured.
- `GET /improver/sources?type=&q=&page=&limit=` returns selectable source
  metadata only. Supported types are Notebook notes, Mathematics notes,
  Knowledge entries, Projects, submitted Evaluation answers, submitted
  interview submissions, and user-pasted text in the review creation request.
- `GET|POST /improver/reviews` lists history or creates a review with explicit
  source IDs and selected dimensions.
- `GET /improver/reviews/:reviewId` returns its source snapshots, findings,
  finding events, and provider execution metadata.
- `POST /improver/reviews/:reviewId/generate` explicitly sends the selected
  snapshots to the configured provider.
- `GET /improver/findings?q=&status=&severity=&dimension=&reviewId=` searches
  findings. `POST /improver/reviews/:reviewId/findings` records a manual
  finding; `PATCH /improver/findings/:findingId` changes its status; and
  `POST /improver/findings/:findingId/notes` appends an immutable note event.

Configure `IMPROVER_AI_ENDPOINT` and `IMPROVER_AI_MODEL` on the API server to
enable generated reviews. `IMPROVER_AI_API_KEY` is optional and, when set, is
sent only as a server-side Bearer token. `IMPROVER_AI_TIMEOUT_MS` defaults to
20,000 (allowed range 1,000–60,000). The endpoint is a replaceable HTTP JSON
adapter, not a hardcoded vendor SDK: it receives a JSON request with `model`,
`task: "evidence_based_review"`, `instructions`, `dimensions`, and the selected
`sources`; it must return `{ "findings": [...] }` with the exact source snapshot
ID and an evidence excerpt included in that snapshot. The application validates
the response and source citations before saving findings. A missing provider
does not block manual reviews, notes, or history. Rate limits, timeouts,
unreachable endpoints, and malformed responses return explicit errors; only
safe error codes and provider/model labels are stored, never endpoint
credentials or raw provider responses.

Source options return titles and update timestamps, not content. Source content
is loaded only when the authenticated user submits a review containing those
source IDs. Review snapshots and finding events are immutable in PostgreSQL;
findings reference a snapshot within the same user-owned review. Finding status
changes are validated and recorded as history events. Review generation never
modifies original Notebook, Mathematics, Knowledge, Projects, Evaluation, or
interview content.

## Evaluation Workspace

The authenticated academic assessment authoring routes are mounted at
`/evaluations`:

- `GET /evaluations/assessments?page=&limit=&q=&subject=&archived=`
  and `POST /evaluations/assessments`
- `GET /evaluations/assessments/:assessmentId`
- `PATCH /evaluations/assessments/:assessmentId/archive` with
  `{ "archived": boolean }`
- `POST /evaluations/assessments/:assessmentId/revisions` with a published
  `sourceRevisionId` to create a new draft by cloning its definition
- `GET|PATCH /evaluations/assessments/:assessmentId/revisions/:revisionId`
- `POST /evaluations/assessments/:assessmentId/revisions/:revisionId/publish`
- `POST /evaluations/assessments/:assessmentId/revisions/:revisionId/questions`,
  `PATCH|DELETE .../questions/:questionId`, and
  `PUT .../questions/order` with all question IDs
- `POST .../questions/:questionId/criteria`,
  `PATCH|DELETE .../criteria/:criterionId`
- `GET /evaluations/references?q=` searches active, user-owned Notebook notes
  and Knowledge entries for linking
- `POST|DELETE .../references` and
  `DELETE .../references/:referenceId`

Assessment metadata is stored on each revision. Published revisions and their
questions, criteria, and references are immutable; editing requires cloning a
published revision into a new draft. Internal source content and its SHA-256
hash are captured when publishing. External URLs are stored as links only;
their content is not fetched. Assessment totals are derived from question
maximum marks, and criterion totals cannot exceed a question's maximum marks.
Archiving an assessment hides it from the active list without deleting its
revision history.

Attempts are started from a published revision with
`POST /evaluations/assessments/:assessmentId/attempts`, saved with
`PATCH /evaluations/attempts/:attemptId/answers`, and submitted with
`POST /evaluations/attempts/:attemptId/submit`. Attempt history is available
at `GET /evaluations/assessments/:assessmentId/attempts`; submitted written
answers can be manually graded at
`PATCH /evaluations/attempts/:attemptId/answers/:answerId/grade`. Attempts
retain their publication-time snapshots. Correct answers and model answers
are omitted from active attempt responses and become available after
submission. Objective questions are auto-graded on submission; written
answers remain pending until manually graded.

The source library supports authenticated upload, listing, metadata, archive,
delete, original-file download, and extracted-text routes under
`/evaluations/sources`. Uploads are limited to one PDF, DOCX, or TXT file up to
20 MiB. Local development uses the configured local filesystem path by
default; production requires the Supabase Storage provider. The storage key is
a random UUID and the original filename remains metadata only. See the
repository's [free hosting guide](../../DEPLOYMENT.md) for private bucket
configuration.

Coding Interview Practice is a distinct workflow mounted under
`/evaluations/interview`: question-library operations use
`/questions`; session create, resume, save, and submit use `/sessions`; topic
progress is available at `/progress/topics`. Session snapshots preserve the
question and rubric used at creation. Submitted code is persisted for review;
After Hours does not execute user-submitted code.

Apply the migrations in `prisma/migrations` before using the Evaluation
routes.
