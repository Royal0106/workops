# WorkOps: Multi-Company Work Order Management

A work order system for a group of service companies. A **corporate administrator** oversees
every company. **Company administrators** manage customers, properties and work orders for their
own company only. **Technicians** see and update only the work orders assigned to them.

```
Browser ──► NestJS (serves the React build + REST API under /api) ──► PostgreSQL
```

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 7, TypeScript, Ant Design 6 (+ icons, ConfigProvider), React Router 7, TanStack Query 5, Axios, React Context, CSS Modules |
| Backend | NestJS 11, TypeScript, REST, Prisma ORM **7.10.1 (pinned)**, PostgreSQL, JWT in HTTP-only cookies, bcrypt, Passport JWT, Guards, class-validator / class-transformer, Swagger, `@nestjs/throttler` |
| Infrastructure | Docker, Docker Compose (PostgreSQL 17, named volume, health check), Railway-compatible Dockerfile |
| Testing | Jest 29, Supertest, NestJS Testing Module, dedicated PostgreSQL test database |

> **Version choices.** `npm view prisma version` currently reports an 8.0 *release candidate*,
> so Prisma is pinned to **7.10.1**, the latest stable release. NestJS 11 and TypeScript 5.9 were
> chosen over the very recent NestJS 12 / TypeScript 7 because the Jest/ts-jest and Nest CLI
> toolchain is proven on them. All versions are pinned exactly in `package.json`.

---

## Repository layout

```
backend/
  prisma/schema.prisma                 data model (composite tenant FKs)
  prisma/migrations/                   version-controlled SQL migrations
  prisma.config.ts                     Prisma 7 config (datasource URL, migrations, seed)
  src/
    auth/  users/  companies/  customers/  properties/  work-orders/  dashboard/
    prisma/                            PrismaModule, PrismaService, seed
    common/guards/                     JwtAuthGuard (global), RolesGuard (global)
    common/decorators/                 @Public(), @Roles(), @CurrentUser()
    common/security/                   access scopes, Origin check (CSRF), AuthUser type
    common/filters/                    exception filter (safe DB error mapping)
    config/                            environment validation
  test/                                Jest + Supertest integration tests (real PostgreSQL)
frontend/                              React + Vite app
docs/DATABASE.md                       ER diagram, constraints, indexes
docker-compose.yml  Dockerfile  .env.example
scripts/setup-local-postgres.(ps1|sql) helper for a native (non-Docker) PostgreSQL
```

---

## 1. Prerequisites

* Node.js **20.19+** (developed on Node 26; the Docker image uses Node 22 LTS)
* PostgreSQL **17** (or newer). Use **either** option:
  * **Docker (recommended):** install Docker Desktop. `docker compose` starts PostgreSQL 17.
  * **Native install:** install PostgreSQL from <https://www.postgresql.org/download/>, then
    create the role and databases with `scripts/setup-local-postgres.ps1` (Windows) or
    `psql -U postgres -v app_password='…' -f scripts/setup-local-postgres.sql`.

## 2. Environment configuration

```bash
cp .env.example .env                     # used by docker compose
cp backend/.env.example backend/.env     # used by the NestJS app, Prisma CLI and tests
```

Replace every `replace_with_…` value. Generate secrets with
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | App/Prisma connection string. Host is `localhost` on your machine and the service name `postgres` inside Docker Compose |
| `TEST_DATABASE_URL` | Dedicated test database. **Its name must end in `_test`** or the tests refuse to run |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Token signing secret (≥ 32 random chars in production) and lifetime (e.g. `1h`) |
| `APP_ORIGIN` | The origin the browser uses (dev: `http://localhost:5173`, prod: `https://your-domain`) |
| `COOKIE_SECURE` | Optional cookie override. `false` is accepted only for local HTTP testing; public production requires HTTPS and Secure cookies |
| `PORT`, `NODE_ENV` | HTTP port; `development` / `production` / `test` |
| `SEED_DEMO_DATA`, `DEMO_USER_PASSWORD` | Optional demo seed in production; password of all demo accounts |

The app **validates its environment at startup** (`src/config/env.validation.ts`) and refuses
to boot with missing or unsafe values. All real `.env` files are git-ignored. The frontend never
receives any of these values: it only knows the relative path `/api`.

## 3. Start PostgreSQL (Docker Compose)

```bash
docker compose up -d                 # start PostgreSQL 17 (creates workops + workops_test)
docker compose ps                    # status and health ("healthy")
docker compose logs -f postgres      # logs
docker compose stop                  # stop (data is kept)
docker compose down                  # remove containers (data is kept in volume workops_pgdata)
docker compose down -v               # ⚠ also deletes the data volume
```

The port is bound to `127.0.0.1` only. Data lives in the named volume `workops_pgdata` and
survives restarts. If port 5432 is already used by a native PostgreSQL, set `POSTGRES_PORT=5433`
in `.env` and use that port in `backend/.env`.

## 4. Prisma: client, migrations, seed

```bash
cd backend
npm install
npm run db:generate          # prisma generate -> src/generated/prisma (git-ignored)
npm run db:validate          # prisma validate
npm run db:migrate:deploy    # apply committed migrations (safe for any environment)
npm run db:seed              # idempotent demo data (needs DEMO_USER_PASSWORD)
npm run db:studio            # Prisma Studio
npm run db:migrate:dev -- --name <change>   # DEVELOPMENT ONLY: create a new migration
npm run db:migrate:status    # show applied / pending migrations
```

**How Prisma 7 is configured** (it differs from Prisma ≤ 6):

* `prisma.config.ts` holds the datasource URL, migrations path and seed command.
  `schema.prisma` no longer contains `url`, and `.env` is loaded explicitly via `dotenv/config`.
* Generator `prisma-client` writes a TypeScript client to `src/generated/prisma`
  (`moduleFormat = "cjs"` for NestJS).
* The client talks to PostgreSQL through the **driver adapter** `@prisma/adapter-pg`, which
  wraps a node-postgres (`pg`) pool. There is no Rust query engine.
* `PrismaService` extends the generated `PrismaClient`. It is a singleton provider (one pool for
  the whole app), connects in `onModuleInit` (with a `SELECT 1` fail-fast check) and disconnects
  on shutdown.

**Migrations.** `20261206000000_init` is generated by Prisma and contains the tables, enums,
indexes and composite FKs. `20261206000100_tenant_integrity` adds the core CHECK constraints and
triggers. `20261206000200_schedule_integrity` requires every SCHEDULED work order to have a date.
Production uses only `prisma migrate deploy`, which never resets data. Never run
`prisma migrate reset` or `db push --force-reset` against shared databases.

**Windows fallback: `npm run db:migrate:deploy:pg`.** On the development machine (Windows 11
build 26300), Prisma 7.10.1's native `schema-engine-windows.exe` crashes with `0xC0000005` (access
violation) as soon as it connects. The same happens under Node 22 and 26, and with or without TLS.
Every engine-based command (`migrate deploy/status/dev`, `db execute`, `db pull`) fails, or exits
silently without doing anything. The runtime client is unaffected because it uses the JS `pg` adapter.
`scripts/migrate-with-pg.ts` applies the **same committed migration files**, in order, each in its
own transaction. It records them in Prisma's `_prisma_migrations` table with Prisma's SHA-256
checksum, so `prisma migrate deploy` on Linux (Docker/Railway) sees them as already applied. It
refuses to continue if an applied file has been changed. The test setup uses it automatically when
`prisma migrate deploy` fails. On machines where the engine works, keep using the Prisma commands.

**Seed.** Two fictional companies, 1 corporate admin, 2 company admins, 4 technicians,
6 customers, 8 properties and 12 work orders spread over all four statuses. The seed uses fixed
UUIDs and `upsert(… update: {})`, so running it again changes nothing. Passwords are bcrypt-hashed
(cost 12) from `DEMO_USER_PASSWORD`.

| Demo account | Role |
|---|---|
| `corporate@workops.example` | Corporate administrator (both companies) |
| `admin@northwind.example` | Company admin, Northwind Facility Services |
| `admin@summit.example` | Company admin, Summit Property Care |
| `alex.tech@northwind.example`, `bea.tech@northwind.example` | Technicians, Northwind |
| `carlos.tech@summit.example`, `dana.tech@summit.example` | Technicians, Summit |

## 5. Run the application (development)

```bash
cd backend  && npm run start:dev     # http://localhost:3000/api   (Swagger: /api/docs)
cd frontend && npm install && npm run dev   # http://localhost:5173
```

Vite proxies `/api` to NestJS, so the browser talks to **one origin**, just as in production.

---

## 6. Authentication and authorisation

**Authentication.** `POST /api/auth/login` checks the bcrypt hash. Unknown e-mails are compared
against a dummy hash, so response timing doesn't reveal which accounts exist. On success the
server sets the JWT as a cookie that is `HttpOnly` (unreadable by JavaScript), `SameSite=Strict`
(not sent cross-site) and `Secure` in production. The token contains only the user id.
`JwtStrategy` reloads the user on every request, so deactivating a user, or changing their role,
takes effect immediately.

**CSRF.** `SameSite=Strict` plus a middleware that rejects any state-changing request whose
`Origin` header is not `APP_ORIGIN`.

**Rate limiting.** A global guard allows 200 requests per client IP per minute; login is stricter at
5 attempts per minute. The assessment uses the throttler's in-memory storage, suitable for one app
process. A multi-replica deployment should enforce limits at the proxy or use shared storage.

**Authorisation runs in three layers:**

1. **Global guards.** `ThrottlerGuard` applies request limits. `JwtAuthGuard` then requires a valid
   cookie on every route unless it is marked `@Public()`. `RolesGuard` applies `@Roles(...)`:
   customers, properties, technician lists and work order create/edit are admin-only.
2. **Centralised row scopes** in `common/security/access-scope.ts`:

   | Role | Scope added to every query |
   |---|---|
   | CORPORATE_ADMIN | none (all companies) |
   | COMPANY_ADMIN | `companyId = user.companyId` |
   | TECHNICIAN | `companyId = user.companyId AND assignedTechnicianId = user.id` |

   Services always combine `{ AND: [scope, filters] }`, so a filter such as `?companyId=` can only
   *narrow* the result, never widen it. Rows outside the scope return **404**, which doesn't reveal
   that they exist.
3. **Scoped, atomic mutations.** Updates use `updateMany({ where: { AND: [{ id }, scope, …] } })`,
   a single SQL `UPDATE … WHERE id = $1 AND companyId = $2`. There is no "authorised lookup followed
   by an unrestricted update". Technician status transitions carry the allowed *from* statuses in
   the same WHERE clause.

**Work order rules.** Admins create, edit, schedule, assign and set any status through
`PATCH /work-orders/:id`. Dates must be real `YYYY-MM-DD` calendar dates. SCHEDULED requires a
non-null date, and assigning a date to a NEW work order automatically schedules it. The assigned
technician (or an admin) uses `PATCH /work-orders/:id/progress`. A technician may move a work order
to `IN_PROGRESS` from NEW/SCHEDULED, and to `COMPLETED` only from IN_PROGRESS; completing requires
`completionNotes`. `companyId` is not accepted by any update DTO (`forbidNonWhitelisted` returns
400), and a database trigger blocks the change as well.

**Endpoint role matrix.** Company and resource scopes from the table above always apply.

| Endpoint | Corporate admin | Company admin | Technician |
|---|---|---|---|
| `GET /companies` | Both companies | Own company | Own company |
| `GET /users/technicians` | Allowed | Own company only | 403 |
| `GET/POST/PATCH /customers` | Allowed | Own company only | 403 |
| `GET/POST/PATCH /properties` | Allowed | Own company only | 403 |
| `GET /work-orders` | Both companies | Own company only | Assigned work only |
| `POST /work-orders` | Allowed | Own company only | 403 |
| `PATCH /work-orders/:id` | Allowed | Own company only | 403 |
| `PATCH /work-orders/:id/progress` | Allowed | Own company only | Assigned work; status/notes only |
| `GET /dashboard` | Both companies | Own company only | Assigned-work statistics |

**Database errors** are translated by `common/filters/prisma-exception.filter.ts`: FK and CHECK
violations become 400, unique violations 409, and anything else a generic 500. SQL, constraint
internals and stack traces are logged server-side only.

PostgreSQL Row-Level Security was deliberately **not** used. It would need per-request
`SET LOCAL` session variables through the driver adapter, and it couldn't be implemented and
tested properly within the time limit.

---

## 7. Automated tests (real PostgreSQL)

```bash
cd backend
npm test            # = jest --config test/jest-e2e.json --runInBand
```

* `test/global-setup.ts` runs **`prisma migrate deploy` against `TEST_DATABASE_URL`**, so the
  tests use the same SQL migrations as production.
* Each database-backed suite truncates and re-seeds the **test** database.
* **Safety rails** (`test/db-safety.ts` and `resetDatabase`): tests refuse to run unless
  `TEST_DATABASE_URL` is set, its database name ends in `_test`, it is not the same database as
  `DATABASE_URL`, and `NODE_ENV` is not `production`. Before truncating, a second check confirms
  `current_database()` ends in `_test`.

| File | Covers |
|---|---|
| `auth.e2e-spec.ts` | login success, cookie flags, wrong password, inactive user/company sessions, unauthenticated 401s, forged and expired tokens, logout, credentialed CSRF rejection with DB unchanged |
| `production-auth.e2e-spec.ts` | production login sets `Secure`, `HttpOnly`, `SameSite=Strict` cookie flags |
| `rate-limit.e2e-spec.ts` | five login attempts are allowed and the sixth in one minute returns 429 |
| `config-validation.e2e-spec.ts` | HTTPS/cookie rules, local HTTP exception, malformed origins, identical database URL rejection, production test rejection |
| `tenant-isolation.e2e-spec.ts` | corporate access to both companies, company-admin isolation, `?companyId` cannot widen scope, cross-company GET/PATCH → 404 with DB unchanged, ownership change rejected, technician sees only own work, dashboard isolation |
| `work-orders.e2e-spec.ts` | customer create/edit + validation, cross-company associations, technician assignment rules, strict calendar dates, required scheduling dates, work order lifecycle, unauthorised field updates, admin complete/reopen |
| `db-constraints.e2e-spec.ts` | direct PostgreSQL tests of composite FKs, triggers, CHECKs (including scheduling and completion), RESTRICT deletes, catalogue checks and seed idempotency |

---

## 8. Production deployment (Railway or any Docker host)

The root `Dockerfile` builds the React app and the NestJS app, then runs one Node process that
serves both from **the same origin**. That avoids CORS, and the cookie can stay `SameSite=Strict`.
On start the container runs `prisma migrate deploy` (non-destructive), then the optional demo seed
(only if `SEED_DEMO_DATA=true`), then the server. Health check: `GET /api/health`.

**Railway steps** (no resources were created by me):

1. **Check current availability and pricing first** at <https://railway.com/pricing>. Railway is
   usage-based and not guaranteed to be free. I did not verify prices for this submission.
2. Create a project → **Deploy from GitHub repo** (this repository). Railway detects the Dockerfile.
3. Add **PostgreSQL** to the project (Railway's managed Postgres service).
4. In the app service's **Variables**, set:
   * `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (reference variable; uses Railway's private network)
   * `JWT_SECRET` = a long random value, `JWT_EXPIRES_IN=1h`, `NODE_ENV=production`
   * `APP_ORIGIN` = `https://<your-service>.up.railway.app` (or your custom domain)
   * optionally `SEED_DEMO_DATA=true` and `DEMO_USER_PASSWORD=<strong value>` for a demo
5. *(Optional, more controlled)* set the service's **Pre-Deploy Command** to
   `npx prisma migrate deploy` so a failed migration blocks the release.
6. Generate a public domain. Railway terminates **HTTPS**; `trust proxy` is enabled, so secure
   cookies work. Do **not** expose the Postgres service publicly; the app reaches it over the
   private network.

Locally, the production image can be tried with `docker compose --profile app up -d --build`
(http://localhost:3000).

---

## 9. Verification status

Verified during the independent remediation on 2026-12-06:

* Backend and frontend TypeScript checks and production builds pass. The backend build was run
  twice with the existing incremental cache, and `dist/main.js` was verified after both runs.
* **7 test suites and 66 tests pass** against the isolated PostgreSQL `workops_test` database.
  The development `workops` database was not used by the tests.
* The new scheduling migration was applied through the pg fallback runner. Standard Prisma
  `migrate deploy` still fails on this Windows host, so Linux/Docker migration execution remains
  unverified.
* Production dependency audits report **0 vulnerabilities** for both applications.
* The built production process started successfully. Health returned 200, SPA refresh returned the
  React application, unauthenticated work orders returned 401, and company-admin login returned 200.
* Docker is not installed, so the image was not built. No hosted deployment was created, and visual
  desktop/mobile browser inspection was not available.

## 10. Known limitations

* Rate limiting uses in-memory storage. Use proxy-level limits or shared throttler storage when
  running multiple application replicas.
* The backend development/test dependency tree reports 21 moderate glob/minimatch advisories.
  Production dependencies report 0. npm's proposed remediation requires breaking major-toolchain
  changes, so no forced downgrade/upgrade was applied.
* The Dockerfile has not been built locally (no Docker available).
* No user/company management UI (accounts come from the seed); no deletion endpoints. Deletes are
  intentionally restricted by FKs.
* Deactivating a technician does not automatically unassign their open work orders.
* JWTs cannot be revoked before expiry, though deactivation takes effect immediately because the
  user is reloaded on each request. There are no refresh tokens; the session ends after `JWT_EXPIRES_IN`.
* List endpoints use offset pagination (fine at this scale). Search uses `ILIKE` with no trigram indexes.
* The antd bundle is ~1 MB minified (~330 KB gzip); route-level code splitting would reduce the first load.

## 11. AI assistance disclosure

This project was initially implemented with an AI coding assistant (Claude, by Anthropic) working
in the local environment from the written specification. The assistant wrote the schema,
migrations, backend, frontend, tests and documentation. A subsequent independent audit and
remediation used Kimi Code to repair the build and scheduling rules, add rate limiting and cookie
validation, expand tests, and update this documentation. Design decisions are explained here and
in `docs/DATABASE.md`. All generated code should be reviewed like any other contribution.

## 12. Actual development time

The initial PostgreSQL implementation took about **45 minutes** of wall-clock time (18:27–19:12).
The subsequent independent audit and remediation took about **26 minutes** (20:16–20:42 on
2026-12-06), including the expanded regression suite, repeated builds and production-process checks. Docker execution and a
hosted deployment were not performed.
