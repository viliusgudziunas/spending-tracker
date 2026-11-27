# Spending Tracker — Architecture

## Overview

Spending Tracker is a full-stack web application for analysing bank statement CSV files. Users upload CSV exports from their bank, the backend parses them into transaction records, and a rules engine categorises each transaction into user-defined categories and filters. Transactions that don't match any rule surface as "unidentified" and can be assigned manually.

---

## Tech Stack

### Backend

| Layer              | Technology                     |
| ------------------ | ------------------------------ |
| Language           | Python 3.14                    |
| Framework          | FastAPI                        |
| ORM                | SQLAlchemy 2 (mapped columns)  |
| Database           | PostgreSQL 16 (Alpine)         |
| Migrations         | Alembic                        |
| Validation         | Pydantic 2 / pydantic-settings |
| CSV Parsing        | Pandas                         |
| Server             | Uvicorn                        |
| Package Manager    | Poetry                         |
| Linting / Types    | Ruff, ty                       |
| Testing            | Pytest (unit + integration)    |

### Frontend

| Layer            | Technology                     |
| ---------------- | ------------------------------ |
| Language         | TypeScript                     |
| UI Library       | React 18                       |
| Routing          | TanStack Router (file-based)   |
| Server State     | TanStack Query                 |
| API Validation   | Zod                            |
| Styling          | Tailwind CSS 4                 |
| Data Grid        | AG Grid (Community)            |
| Drag & Drop      | dnd-kit                        |
| HTTP Client      | Axios                          |
| Build Tool       | Vite 6                         |
| Linting / Format | ESLint, Prettier               |
| Testing          | Vitest                         |

### Infrastructure

| Component     | Technology                              |
| ------------- | --------------------------------------- |
| Orchestration | Docker Compose                          |
| Hot Reload    | `docker compose watch` (sync + rebuild) |
| DB Backups    | `scripts/backup-db.sh` / `restore-db.sh` |

---

## Backend Architecture

### Layers

The backend (`backend/app/`) is organised by layer, with one module per domain (category, filter, plan, report) in each layer:

```
HTTP Request
    │
    ▼
api/routes/       FastAPI routers. Translate repository exceptions → HTTP errors.
api/schemas/      Pydantic request/response models.
    │
    ▼
services/         Business logic (plan ordering, report generation, rule matching, CSV parsing).
    │
    ▼
repositories/     All database access. DTOs for writes; domain exceptions in
                  repositories/exceptions.py (e.g. ReportNotFoundError).
    │
    ▼
db/               SQLAlchemy engine/session (base.py) and all models (models.py).
```

Convention: routes stay thin and delegate to a service; services orchestrate repositories and other services; only repositories touch the session.

### API Surface

Four domains, all registered in `main.py`. Full request/response detail lives in FastAPI's `/docs`; the summary:

- **Reports** (`/reports`) — CRUD for reports (created by uploading a CSV; each report may have a unique `YYYY-MM` month), `POST /{id}/generate` to run the rules engine, `PUT`/`DELETE` on `/{id}/transactions/{tx_id}/assignment` for manual assignments, and `POST /{id}/manual-filters` for report-only filters. `GET /breakdown` is the same domain (not a fifth one): month-by-month actuals across generated reports that have a month, served at `/breakdown` because it is not a `/reports` path.
- **Categories** (`/categories`) — create, list, and update (rename/reposition) rule categories.
- **Filters** (`/filters`) — CRUD for rule filters plus `PUT /{id}/rule-groups` to replace a filter's rule groups wholesale.
- **Plan** (`/plan`) — `GET /plan?from=YYYY-MM&to=YYYY-MM` returns ordered months, the ordered subset of requested months in `locked_months`, sections/lines, resolved row amounts, and section totals for an inclusive range of 1–120 months. Missing bounds return 422; malformed, reversed, or oversized ranges return 400. `/plan/sections` retains section CRUD and nested line reads; `POST /plan/sections/{id}/lines` appends a named line. `PATCH /plan/lines/{id}` renames, reorders, or sets/clears a fixed monthly amount; `DELETE` removes the line and keeps positions contiguous. Amounts use decimal-string JSON or null; omitted PATCH fields remain unchanged.

Monthly overrides use `PUT /plan/lines/{id}/values/{month}` with a required non-negative decimal-string `amount`, and `DELETE` at the same path to revert. Both return 204; missing lines return 404 and invalid month/amount inputs return 422. PUT saves the amount even in a locked month. In an unlocked month, DELETE clears the entry so the cell follows the recurring default. In a locked month, DELETE copies the current default once. A zero is saved as zero and a blank clears the entry. Writes use the existing repository commit/rollback pattern. The grid reads saved overrides when resolving monthly amounts and totals.

### Key Flows

**Plan grid** (`plan_service`) — The route validates the range using the shared month schema and pandas monthly periods. The service loads ordered sections and lines, then fetches saved amounts and month locks for the requested range. A saved amount always wins, including zero. A missing amount uses the live default in an unlocked month and stays blank in a locked month, including for rows added later. Section totals sum these resolved amounts using `Decimal`, treating null as zero, and serialize as two-decimal strings. Deleting a line or section cascades to its saved values. Each `amounts[month]` cell returns `{ amount, is_override }`, with a two-decimal string or null for `amount`. A stored entry sets the flag, including a default copied when locking. Month cells use the inline editor described below. Left-over rows and percentage defaults remain future work.

**Locking a Plan month** — `PUT /plan/months/{month}/lock` returns 204. One transaction records the month lock and copies non-null defaults only into missing monthly entries. Existing entries (including zero) survive, blanks need no entry, and repeating the request does not capture defaults again.

**Archiving a Plan row** — `PUT /plan/lines/{id}/archive` records the archive time and clears the recurring default in one transaction. Repeating the request returns 204. Line responses expose `is_archived`. The grid includes archived rows in their original section, where saved monthly amounts still count toward totals and default-backed cells become blank. Setting a recurring default on an archived row returns 409.

**CSV parsing** (`statement_service`) — The uploaded file is read into a Pandas DataFrame, column names are normalised to `snake_case`, and each row keeps its original un-normalised data in a `raw_data` dict. Reverted and pending rows are stripped in the upload UI after the user confirms; they never reach the API. The report service maps remaining rows into DTOs and persists them as transactions.

**Report generation** (`report_service`) — `POST /reports/{id}/generate` rebuilds the report's categorisation from scratch:

1. Extract any existing manual assignments and manual filters from `report.data`, then reset it.
2. Walk the current rule definitions (category → filter → rule group). Within a group, matches are intersected across rules (AND logic); matched transactions are removed from the pool and recorded against the filter.
3. Re-apply manual filters and manual assignments on top, then persist the whole result as JSON into `report.data`.

Because generation snapshots rule *results* (not references), historical reports are unaffected by later rule edits; regenerating picks up the current rules.

**Rule matching** (`transactions_service`) — Three rule types: `DESCRIPTION` and `PRODUCT` (exact case-insensitive string match) and `AMOUNT` (Decimal comparison using `EQUAL`, `NOT_EQUAL`, `GREATER_THAN`, `LESS_THAN`, `GREATER_THAN_EQUAL`, `LESS_THAN_EQUAL`).

**Manual assignments & manual filters** — A user can assign a transaction to an existing rule filter or to a report-only "manual filter" created ad hoc. Both live inside `report.data` (keyed so they survive regeneration) rather than in their own tables. Removing an assignment also removes its manual filter if it becomes unused.

---

## Database

Single PostgreSQL database, single (public) schema, ten tables:

**Rules domain** — reusable rule definitions, independent of any report:

| Table        | Purpose                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| `category`   | Named, ordered grouping of filters (e.g. "Groceries"). Unique name.            |
| `filter`     | A named, ordered matcher within a category. Unique name.                       |
| `rule_group` | A group of rules on a filter, combined with `AND`/`OR`.                        |
| `rule`       | One matching condition: `type`, `operator`, `value`.                           |

Relationships: `category` 1→N `filter` 1→N `rule_group` 1→N `rule`, cascading deletes throughout.

**Reports domain**:

| Table         | Purpose                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `report`      | A named report created from a CSV upload. Optional unique `month` (`YYYY-MM`). Categorisation lives in a `data` JSONB column. |
| `transaction` | One bank statement row: financial fields, `raw_data` JSONB (original CSV row), `source` enum.        |

Relationship: `report` 1→N `transaction` (cascade delete).

**Planning domain**:

| Table          | Purpose                                                                  |
| -------------- | ------------------------------------------------------------------------ |
| `plan_section` | Named, ordered groups in the budget waterfall; income groups are marked. |
| `plan_line` | Named budget rows, ordered within their section, with an optional fixed monthly euro amount and a UTC `archived_at` timestamp (null for active rows). |
| `plan_month_lock` | One row per locked month, keyed by `YYYY-MM`. Absence means unlocked, including for all pre-existing months. |
| `plan_value` | Explicit monthly amounts, unique per line and month; locking a month also stores its inherited non-null amounts here. |

Relationship: `plan_section` 1→N `plan_line` 1→N `plan_value` (database cascade delete).

Migration `71b239c9f2d8` adds `plan_value` with a UUID primary key, a required line foreign key and month, and a non-null `NUMERIC(12,2)` amount handled as `Decimal`. Its unique `(line_id, month)` constraint also indexes lookups by line; no extra line index or backfill is needed. Downgrading removes override storage and its values while preserving existing sections, lines, and recurring defaults. Monthly save/revert endpoints persist overrides and grid reads resolve them; inline editing saves and clears individual month values.

`plan_line.fixed_amount` uses nullable `NUMERIC(12,2)` and Python `Decimal`; existing rows remain unset (`NULL`), distinct from an explicit zero. Migration `892cb40c7a90` adds storage. The API validates non-negative decimal strings with up to two decimal places, returns two-decimal strings, and commits only submitted updates together. The UI supports fixed-amount editing and section totals; environments must apply the migration before running the updated model.

**Key design choice:** report categorisation is stored as a JSON snapshot in `report.data` — `{categories: [{name, filters: [{name, rule_filter_id, transaction_ids}]}], manual_filters, manual_assignments}` — not as foreign keys into the rules tables. Earlier versions used dedicated snapshot tables (`report.category`, `report.filter`, `override` in a separate `report` schema); those were migrated into the JSONB structure and dropped.

**Schema versioning:** `report` and `transaction` rows carry a `schema_version` integer so old records stay readable. Transaction v1 has only the minimal fields (`description`, `amount`, `fee`, dates); v2 adds `type`, `product`, `currency`, `state`, `balance`, `raw_data`. The API serialises the right shape via Pydantic discriminated unions keyed on `schema_version`.

---

## Frontend Architecture

### Routing

TanStack Router with file-based routes in `src/routes/` (tree auto-generated into `routeTree.gen.ts`). The root route provides the TanStack Query client; the `_app` layout route wraps pages in `AppShell` (collapsible reports sidebar + main area).

| Path                  | Page               |
| --------------------- | ------------------ |
| `/` and `/upload`     | `ReportUploadPage` — CSV upload with client-side AG Grid preview. |
| `/reports/:reportId`  | `ReportDetailPage` — categorised transactions, generation, manual assignment. |
| `/plan`               | `PlanPage` — monthly budget planning. |
| `/breakdown`          | `BreakdownPage` — category/filter actuals by month. Filter rows can be hidden in this browser; category totals stay as the API returned them. |

### Data Layer

```
Component → TanStack Query hooks (src/hooks/) → BackendClient (src/clients/backendClient/)
```

- **`client.ts`** — `BackendClient` class with one method per endpoint, built on a shared Axios instance. A singleton lives in `src/shared/stores/client.ts` (base URL from `VITE_API_URL`).
- **`responseParsers.ts` / `schemas.ts`** — Zod schemas validate API responses and transform snake_case JSON into camelCase domain types; the Zod-inferred types *are* the frontend's domain types.
- **`requestMappers.ts` / `types.ts`** — camelCase payload types mapped back to snake_case for requests.
- **Hooks** (`useReportsQueries`, `useCategoryQueries`, `useFilterQueries`, `usePlanQueries`, …) wrap queries and mutations, and invalidate the relevant query keys on success. There is no other client-side state store.

### Components

- `components/report-detail/` — report page, split into `sections/` (category and unidentified-transaction sections with AG Grid tables and context menus) and `panels/` (side panels for assigning transactions and creating filters).
- `components/categories-panel/` — rule management UI: sortable categories and filters (dnd-kit), inline create/rename, and rule-group editing. See `.cursor/rules/categories-panel.mdc` for its internal structure.
- `components/plan/` — ordered sections and their named budget rows. `PlanPage` and `usePlanSectionsState` manage sections; `PlanSectionLines` manages row creation, reordering, and archiving within a section; `PlanLineRow` displays each row and opens `EditPlanLineForm`, which owns local name/amount drafts and saving. “+ Add section” and “+ Add row” reveal focused forms that close on save or cancel. Up/down moves between active rows. Archive asks for confirmation and clears the recurring default. A collapsed group just above each section total reveals its archived rows and their monthly editors. The total always includes their saved amounts. Failed mutations display errors; failed saves retain the entered name and amount.
- `usePlanQueries` reads one computed grid through `GET /plan`, keyed by `[...PLAN_QUERY_KEY, from, to]`. Every section/row mutation invalidates all Plan ranges and awaits the active refresh; row pending guards include refresh time. Lock month and Archive row use bodyless PUT requests and await the same grid refresh. Monthly save/revert and row archive hooks use the same section-scoped row-update mutation key, so section and page pending guards include them. Their client methods serialize cents for PUT and use DELETE for reversion, accepting empty 204 responses and the existing API error parser. Only successful writes invalidate the Plan query prefix; there are no optimistic updates. The cell editor calls these hooks and closes after the successful write/refresh cycle; a failed refresh remains a grid load error with Retry, rather than resending the write. The parser reads each row’s archive flag, checks that locked months are an ordered subset of the grid months, validates consecutive month keys and complete amount/total maps, converts decimal strings into safe integer cents, and preserves null versus zero. Grid cells become `{ amountCents, isOverride }`; override flags must be booleans, and overrides cannot have null amounts. Monthly section totals are supplied by the backend; the frontend no longer sums them.
- `PlanPage` renders CSS grid/subgrid month columns with horizontal scrolling. An open gray padlock beside each month locks it on click. The refreshed grid shows a closed green padlock for a locked month. Monthly amounts stay editable. The name/actions column is sticky when the grid container is at least `36rem` wide; narrower grids scroll the whole row so month cells remain reachable. The month count supplies the sole runtime inline style (`gridTemplateColumns`); other styling uses Tailwind. Month cells open a separate `EditPlanAmount` tree from `PlanAmountCell`. Enter or blur saves a local draft; Escape cancels. Untouched inputs cancel, while deliberately entered amounts equal to the default still create overrides. Clearing an unlocked override reverts it via DELETE. Clearing a locked cell or an inherited cell cancels the edit. Entering zero saves zero. A synchronous submission guard and remembered attempted draft prevent duplicate Enter/blur writes; failed writes keep the draft and show an inline error, with Enter available to retry. Inputs stay read-only during pending writes/refreshes, and month editing is disabled during row-default editing. Locked-month cells stay white after manual edits. Only unlocked monthly overrides show Revert and have a subtle blue tint and a small corner dot with accessible text, including zero and amounts equal to the default. Amounts stay on one line; the compact reset icon appears on hover or keyboard focus and remains visible on touch devices. Their display tree has a keyboard-accessible Revert button; it is absent from the editor to avoid blur/save conflicts. Revert uses the existing DELETE mutation and section pending guards. Failures retain the override with an inline error; success with stale data disables further writes and directs the user to grid Retry. `PlanMonthRangeForm` owns From/To drafts and applies valid inclusive ranges; Apply is disabled during Plan fetches/mutations. The page retains its last displayed grid through range fetches and errors, keeping row drafts mounted; a load error offers inline Retry. The last valid range submitted with Apply is saved in `localStorage` as `app:plan:month-range` and restored into both controls and grid on reload. Missing or invalid saved data falls back to the current local month plus five; unavailable storage leaves the grid usable in memory. Unapplied drafts are not saved. Step 3b's final verification is tracked in the [step spec](plans/2026-07-12-monthly-plan-and-summary/step-03-month-columns-fixed-defaults.md#verification-so-far).
- `components/breakdown/` — month-by-month category/filter spending grid. Hidden months and hidden filter rows are display preferences in `localStorage`.

---

## Infrastructure

### Docker Compose

| Service    | Port | Purpose                    |
| ---------- | ---- | -------------------------- |
| `postgres` | 5432 | PostgreSQL database        |
| `backend`  | 8001 | FastAPI (Uvicorn). Host port 8001, process port 8000, so another local API can keep 8000. |
| `frontend` | 5174 | Vite dev server. Host and process port 5174. |

All three ports bind to `127.0.0.1` on the host. The backend connects to PostgreSQL at `postgres:5432` on the Compose network.

The backup and restore scripts both accept an archive path and default to `db.backup` in the repository root. Restore reads the archive into a temporary database, checks that its schema and data can be dumped, then disconnects clients and swaps databases in a transaction.

Environment: backend gets `DATABASE_URL` and `ORIGIN_URL` (CORS origin); frontend gets `VITE_API_URL`. `docker compose watch` syncs source into the containers and rebuilds on lockfile changes.

### Make Targets

| Target                           | Description                                        |
| -------------------------------- | -------------------------------------------------- |
| `make up`                        | Start all services with build + watch              |
| `make lint`                      | Backend (ruff + ty) and frontend (eslint + prettier) |
| `make test` / `test-unit` / `test-integration` | Backend pytest suites               |
| `make db-autogenerate msg="..."` | Auto-generate an Alembic migration                 |
| `make db-upgrade` / `db-downgrade-1` | Apply / roll back migrations                   |

### Testing

Backend tests live in `backend/tests/` — `unit/` for services, `integration/` for API routes, separated by pytest markers. By default, integration sessions create a temporary PostgreSQL database, migrate it to head, isolate each test in a rolled-back transaction, then drop the temporary database. `TEST_DATABASE_URL` can point to a dedicated, pre-provisioned test database when the database user cannot create databases. The application database is never migrated or modified by tests. Frontend pure helpers are checked with Vitest (`npm test` in `frontend/`).

### Alembic

Migrations live in `backend/migrations/versions/` with date-prefixed filenames. Post-write hooks run `ruff format` and `ruff check --fix` on generated files, and the template uses modern type hints.
