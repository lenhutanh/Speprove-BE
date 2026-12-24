# AGENTS.md

Guidance for AI coding assistants working in this repository. `CLAUDE.md` imports this file.

Speprove backend: a Node.js + Express 5 + TypeScript modular monolith for an IELTS Speaking practice platform. It uses MongoDB/Mongoose, Redis, BullMQ, Socket.io and LiveKit. Package manager is pnpm (v10).

## Commands

- `pnpm dev`: nodemon + ts-node with `tsconfig-paths`. Watches `src` and `.env`. Listens on `APP_PORT` (default 5000).
- `pnpm build`: `tsc` + `tsc-alias` into `dist/`. `pnpm start` runs `dist/index.js`.
- `pnpm lint` / `pnpm lint:fix` / `pnpm format` / `pnpm check` (ESLint + Prettier check)
- `pnpm db:seed`: idempotently syncs indexes and seeds static bootstrap data (`src/scripts/seed.ts`)
- Docker: `docker compose -f docker-compose.dev.yaml up --build`
- `pnpm test`: Vitest. Unit tests sit next to their file in `src` (`x.test.ts`, `pnpm test:unit`); integration tests with an in-memory MongoDB are in `tests/integration/<module>/` and `tests/integration/persistence/` (`pnpm test:integration`); `tests/benchmark/` measures queries only when `PERF_REPORT` is set; `tests/support/` is the shared harness. Layout rules: `docs/06-testing/01-testing-strategy.md`, section 4.1. End-to-end tests against a deployed system live in the separate `speprove-testing` repo.
- `src/config/env.config.ts` validates env with Zod at startup, so a missing variable crashes boot. Copy `.env.example` to `.env` to get started.
- All REST routes are mounted under `/api/v1` (`src/main/routes.ts`), with singular resource names (`/attempt`, `/payment`, `/mock-test`). There is no Swagger: the API contract is in `docs/08-integration-contracts/`.

## Architecture

Request flow: Express router → middlewares (rate limiter, auth, Zod `validateMiddleware`) → controller → service → repository → Mongoose. Services push long-running work onto BullMQ queues (`src/core/queue`). Workers (the consumers in `src/modules/assessment/jobs/`, `src/modules/practice/jobs/`, `src/modules/notification/jobs/` and `src/modules/staff-alert/jobs/`, built on `src/core/queue/base.consumer.ts`) process those jobs and send progress to clients through Socket.io (`src/core/realtime`). `src/index.ts` boots in this order: queues first, then Bull Board, workers, HTTP. Shutdown stops the workers first.

Each `src/modules/<name>/` packages its own model, repository, service, controller, route, validation, DTO, mapper and DI file. The duties of each layer, dependency injection and how to add a module are in `docs/07-development-guides/02-layers-and-modules.md`. Import alias: `~/*` → `src/*`.

External integrations sit behind interfaces in the `adapters/` folder of the module that uses them (`assessment`: Groq STT and LLM, Azure pronunciation, evaluator; `tts`: Edge TTS behind `ITTSProvider`, with timeout, circuit breaker and concurrency limit; `file`: S3-compatible object storage; `notification`: Brevo or SMTP, chosen by `MAIL_PROVIDER`; `voice-room`: LiveKit). Payments go through PayOS.

The AI scoring pipeline runs in the `assessment` module as one job with three stages: ASR (STT) → AZURE (pronunciation assessment) → JUDGE (LLM evaluation and band score). `assessment` reports to `practice` through the `AssessmentListener` interface and imports nothing from `practice`, billing or the socket server. Transient failures are retried by the stage runner, a failed attempt or mock test is final and refunded in the same transaction, progress is reported over Socket.io by `practice`'s `Notifier`, and credits are refunded by `RefundService` (in the transaction that marks the failure).

## Docs

`docs/layout-and-index.md` is the index and `docs/docs-update-guidelines.md` holds the writing rules. **Before you change something, read the document for it from this table, and update the document in the same change when behavior changes.**

| If the task touches...                                              | Read first                                                                                          |
| :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------- |
| Any code you write                                                  | `docs/07-development-guides/01-coding-standards.md`                                                 |
| Where code goes, layers, module boundaries, DI, permissions         | `docs/07-development-guides/02-layers-and-modules.md`                                               |
| A request or response, a status code, pagination                    | `docs/08-integration-contracts/01-api-conventions.md`                                               |
| An error or an `errorCode`                                          | `docs/08-integration-contracts/02-error-codes.md`                                                   |
| A test, a bug fix, a refactor                                       | `docs/06-testing/01-testing-strategy.md`, `docs/06-testing/02-test-plan.md`                         |
| What a feature must do, acceptance criteria, business rules         | `docs/01-introduction/02-requirements.md`                                                           |
| A route, its auth or permission                                     | `docs/08-integration-contracts/03-endpoint-index.md`                                                |
| CI, quality gates, deployment                                       | `docs/09-operations/02-ci-cd-and-quality-gates.md`                                                  |
| Diagrams, deployment shape                                          | `docs/03-architecture/07-system-diagrams.md`                                                        |
| A known weakness or a refactor target                               | `docs/plan/technical-debt.md`                                                                       |
| A new feature, or a spec                                            | `docs/04-business-logic/03-feature-design-guide.md`                                                 |
| Scoring: queue stages, statuses, socket events, retries, refunds    | `docs/04-business-logic/01-ai-scoring.md`                                                           |
| Payment, PayOS webhook, credit, the balance and CreditLog invariant | `docs/04-business-logic/02-payment-and-credit.md`                                                   |
| Running the project, environment variables                          | `docs/02-getting-started/01-setup-local-env.md`, `docs/09-operations/01-configuration-reference.md` |
| Permissions, route protection, security controls                    | `docs/03-architecture/01-security-and-rbac.md`                                                      |
| Sign-in, tokens, sessions, OTP                                      | `docs/03-architecture/02-authentication.md`                                                         |
| Models, repositories, transactions, indexes, Redis keys             | `docs/03-architecture/03-data-persistence.md`, `docs/03-architecture/06-data-dictionary.md`         |
| Request validation (Zod)                                            | `docs/03-architecture/04-validation.md`                                                             |
| Queues, workers, Socket.io events                                   | `docs/03-architecture/05-queues-and-realtime.md`                                                    |
| The big picture and directory structure                             | `docs/01-introduction/01-system-overview.md`                                                        |
| The module layout the refactor is heading to                        | `docs/specs/architecture-refactor/design.md`                                                        |

## Modularity rules (from `../architecture_roadmap.md`)

The monolith is meant to be split into microservices later, so a module touches only its own models, calls other modules through their service (never their repository or model), and passes data as DTOs. The full rules are in `docs/07-development-guides/02-layers-and-modules.md`, section 3.

## Workflow

Before starting a task, read `docs/plan/handoff.md` (current state, next step, working agreement) and `docs/plan/backlog.md` (progress board).

A new feature, or a change spanning several modules or both BE and FE, has a spec in `docs/specs/<feature-name>/` (`requirements.md`, `design.md`, `tasks.md`). If one already exists for the task, read it first and continue from `tasks.md`. Documentation changes and small fixes need no spec.
