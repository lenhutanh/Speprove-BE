# Layers and Modules

How a request moves through the code, what each layer may do, and the rules that keep modules separable. Speprove is a **modular monolith**: one deployable, with modules that follow rules so that one of them can later be moved into its own service. The target microservice architecture is in `architecture_roadmap.md` in the workspace folder; the module layout the refactor is moving toward is in [the architecture refactor design](../specs/architecture-refactor/design.md).

## 1. Request Flow

```mermaid
flowchart LR
    C[Client] --> R[Router]
    R --> M["Middlewares: rate limit, auth, validate"]
    M --> CT[Controller]
    CT --> S[Service]
    S --> RP[Repository]
    RP --> DB[(MongoDB)]
    S --> Q[BullMQ queue]
    Q --> W[Worker]
    W --> SK[Socket.io]
```

1.1. The route file lists the middlewares in order: rate limit, `authMiddleware.isAuthorized`, `authMiddleware.hasPermission(...)`, `validateMiddleware(schema)`, then `bindHandler(Controller, 'method')`.
1.2. Routes are mounted under `/api/v1` in `src/main/routes.ts`.
1.3. Long work (speech to text, pronunciation assessment, LLM scoring, mail) goes through a BullMQ queue. Workers (the consumers of `practice` and `notification`, built on `src/core/queue/base.consumer.ts`) run and report progress through Socket.io. The stages are in [the AI scoring flow](../04-business-logic/01-ai-scoring.md).

## 2. What Each Layer May Do

| Layer          | File                      | Does                                                                                               | Does not                                                  |
| :------------- | :------------------------ | :------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| Route          | `*.route.ts`              | Declares path, method, middleware order                                                            | Contain logic                                             |
| Validation     | `*.validation.ts`         | Zod schema for `body`, `params`, `query`                                                           | Check business rules or the database                      |
| Controller     | `*.controller.ts`         | Reads `req.validated` and `req.user`, calls one service method, answers with `ResponseTransformer` | Catch errors, query the database, hold business rules     |
| Service        | `*.service.ts`            | Business rules, transactions, calls repositories and other modules' services, enqueues jobs        | Read `req` or `res`, build HTTP responses                 |
| Repository     | `*.repository.ts`         | Queries and writes of its own collection, extends `BaseRepository`                                 | Contain business rules, touch another module's collection |
| DTO and mapper | `*.dto.ts`, `*.mapper.ts` | Shape of data that enters and leaves the module                                                    | Contain logic beyond mapping                              |
| Model          | `*.model.ts`              | Mongoose schema, indexes                                                                           | Be imported by another module                             |
| DI             | `*.di.ts`                 | Registers interface tokens in `register<Module>Module`                                             | Contain logic                                             |

2.1. Dependency injection uses `tsyringe`. Classes use `@singleton()` or `@injectable()`. A repository is registered against a token and injected by that token. A token lives in the module that owns it (`billing/billing.constants.ts`: `BILLING_TOKENS`, `account/group/group.constants.ts`: `GROUP_TOKENS`); `src/core/di/di.constants.ts` keeps only the tokens of `core` itself (cache, transaction runner, token service, password hasher). Each top-level module has one register function (`registerAccountModule`, `registerAuthModule`, `registerContentModule`, `registerPracticeModule`...) that also registers its submodules, and `src/main/container.ts` calls that one function per module.
2.1.1. `tsyringe` needs `reflect-metadata` before any class that uses it is loaded. Every entry point imports it first: `src/index.ts` and each script in `src/scripts/` that loads a model (`seed.ts`). A model that imports a constant from another module's `public.ts` loads that module's services too, so a new script that imports models needs the same first line.
2.2. A service gets other modules and providers through the constructor, as an interface when one exists.
2.3. Controllers are bound with `bindHandler`, which wraps the method so a thrown error reaches `errorMiddleware`.
2.4. Outside the repository and the model, an id is a `string`: services, controllers and mappers read `id` from results (a filter still names the field `_id`) and do not build an `ObjectId`. References in a result are strings as well, so an id is compared with `===` and never converted with `.toString()`. A mapper tells a populated reference from a bare id with `isEntity`. ESLint and `pnpm deps` check this ([data persistence](../03-architecture/03-data-persistence.md), 3.7).

## 3. Module Rules

These come from `architecture_roadmap.md` and apply to every change.

3.1. **A module touches only its own models.** Do not import another module's model, and do not `.populate()` into its collection. Keep the other module's id, then ask that module's service, or merge the data in the mapper.
3.2. **Calling another module is allowed and normal:** inject its **service** by constructor and call its methods. Never import its repository, model, controller or internal helpers.
3.3. **A call to another module's service is synchronous and needs no queue.** Use a BullMQ job only for work that is slow or must be retried (scoring stages, email). The in-process event bus was removed because nothing used it. Work that carries money, score or exam state must be idempotent.
3.4. **Interfaces:** repositories and external providers (Groq, Azure, PayOS, storage, mail) have interfaces and are faked in tests. A service is injected as a class; a test replaces it with `container.registerInstance`. Do not add an interface to a service only for testing.
3.5. **Data crosses a module boundary as a DTO**, never as a Mongoose document.
3.6. **No circular dependency.** Do not hide one with `delay()`; move the shared piece to a third module or to `core`.

Known violations that the refactor removes are listed in section 11.1 of [the architecture refactor design](../specs/architecture-refactor/design.md) (findings F1, F8, F9, F28).

## 4. Adding a Module

4.1. Create `src/modules/<name>/` with the files of section 2 that the module needs. A module without HTTP has no route, controller or validation. Keep the module flat; add one folder per entity only when the module has two or more entities with their own model, route and service (one level, no folders grouped by layer).
4.2. Define the repository token in `<name>.constants.ts` and a `register<Name>Module` function in `<name>.di.ts`. A submodule is registered by the register function of its parent module; a new top-level module is called from `src/main/container.ts`.
4.3. Mount the router in `src/main/routes.ts` with a singular resource name.
4.4. Add the model's indexes in the model file. Add the permissions it needs (section 5) to the seed.
4.5. Add an integration test in `tests/integration/<module>/` for the endpoints ([testing strategy](../06-testing/01-testing-strategy.md)), then update [layout-and-index.md](../layout-and-index.md).

## 5. Authorization

5.1. `authMiddleware.isAuthorized` reads the access token from the `accessToken` cookie or the `Authorization: Bearer` header and sets `req.user`. `isAuthorizedOptional` does the same but lets a guest through.
5.2. `authMiddleware.hasPermission('RESOURCE:ACTION')` checks `req.user.permissions` (codes: `01-security-and-rbac.md` section 2). A missing permission answers 403.
5.3. A route that changes data or lists data of other users has a `hasPermission` check. A route that is public says so in a comment.
5.4. A resource that belongs to a user is checked in the service against `req.user.id`.

## 6. Configuration of the Process

6.1. `src/main/app.ts` builds the Express app (`createApp`), so tests can start it without a port. `src/index.ts` starts queues, workers and the HTTP server, and stops them in order on shutdown.
6.2. The probes `/health` and `/ready` are served outside `/api/v1`.
