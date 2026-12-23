# Message Board on Prisma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the deleted `src/` as a message board (sign up, log in, post, delete your own) where every query goes through Prisma and Prisma migrations own the tables.

**Architecture:** Express 5 app built by `createApp({ prisma, sessionSecret, sessionStore })` so tests inject a fake Prisma client. `src/db.js` owns one `pg.Pool` shared by Prisma (via `@prisma/adapter-pg`) and connect-pg-simple. The user's hand-made tables are introspected and baselined as migration `0_init`; the session table is a second migration.

**Tech Stack:** Node >= 24.2 (ESM, plain JS), Express 5, EJS 7, Passport + passport-local, argon2, express-session + connect-pg-simple, Prisma 7.10.1 (`prisma-client-js`), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-message-board-design.md`

## Global Constraints

- No TypeScript, no build step; `"type": "module"`; relative imports include `.js`.
- Prisma 7.10.1, generator `prisma-client-js`, client imported from `@prisma/client`.
- Never reset or drop the user's tables (`users`, `messages`); no `migrate reset`, no `--force-reset`.
- Validation: username `/^[a-zA-Z0-9_]{3,30}$/`; password 8-200 chars; title 1-100 chars and body 1-2000 chars after `trim()`.
- Duplicate username detected by Prisma error code `P2002` → 409 "That username is taken."
- `npm run check` (Biome, ejs-lint, Prettier for `.ejs`, tests) must pass.
- Don't commit unless the user asks (repo is on `main`).

## Review Focus

1. Malformed message ids in `/messages/:id/delete` (`abc`, `1.5`, `99999999999` > int32) → 404, never a 500 from Prisma's Int validation. Test in Task 3.
2. Missing or whitespace-only form fields (`POST /messages` with no body, title `"   "`) → 400 with the form re-shown, never a crash on `undefined.trim()`. Test in Task 3.
3. HTML in titles/bodies/usernames (`<script>`) → escaped on the home page. Test in Task 3.
4. A session whose user was deleted from the database → treated as logged out, not a 500. Test in Task 2.
5. Logged-out `POST /messages/:id/delete` → redirect to `/login`, nothing deleted. Test in Task 3.

---

### Task 1: Prisma owns the tables

**Files:**

- Modify: `prisma/schema.prisma`, `package.json` (scripts), `.env` (append `SESSION_SECRET`)
- Create: `prisma/migrations/0_init/migration.sql`, `prisma/migrations/<timestamp>_add_session/migration.sql`, `prisma/migrations/migration_lock.toml`
- Delete: `db/schema.sql`, `scripts/db-setup.js`

**Interfaces:**

- Produces: Prisma models `User { id Int, username String, passwordHash String, messages Message[] }`, `Message { id Int, title String, body String, createdAt DateTime, userId Int, author User }`, `Session { sid String, sess Json, expire DateTime }`; scripts `db:setup` = `prisma migrate deploy`, `db:migrate` = `prisma migrate dev`.

- [ ] **Step 1:** `npx prisma db pull --print` and compare with the live tables (read-only). Write `schema.prisma` with `User`/`Message` mapped as in the spec (`@@map`, `@map`, `@db.Timestamptz(6)`, `onDelete: Cascade`).
- [ ] **Step 2:** Verify the schema matches the database: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` → exit 0 (empty diff).
- [ ] **Step 3:** Write `0_init/migration.sql` with `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script -o prisma/migrations/0_init/migration.sql`; mark it applied: `npx prisma migrate resolve --applied 0_init`.
- [ ] **Step 4:** Add the `Session` model (`sid String @id @db.VarChar`, `sess Json @db.Json`, `expire DateTime @db.Timestamp(6)`, `@@index([expire], map: "IDX_session_expire")`, `@@map("session")`); create and apply with `npx prisma migrate dev --name add_session` (fallback if non-interactive: `migrate diff --from-migrations ... --to-schema ... --script` into a new folder, then `migrate deploy`).
- [ ] **Step 5:** Verify: `npx prisma migrate status` → "Database schema is up to date"; `migrate diff --from-config-datasource --to-schema ... --exit-code` → 0; row counts still 0/0 and `users`/`messages` columns unchanged.
- [ ] **Step 6:** Update scripts, delete `db/schema.sql` and `scripts/db-setup.js`, append a random `SESSION_SECRET` (32 bytes hex) to `.env` without printing it.

### Task 2: App shell, auth, health (TDD)

**Files:**

- Create: `src/db.js`, `src/auth.js`, `src/app.js`, `src/app.test.js`, `src/views/partials/head.ejs`, `src/views/partials/foot.ejs`, `src/views/register.ejs`, `src/views/login.ejs`, `src/views/error.ejs`, `src/views/index.ejs` (placeholder list, filled in Task 3)

**Interfaces:**

- Consumes: Task 1 models.
- Produces: `db.js` → `export const pool: pg.Pool`, `export const prisma: PrismaClient`. `auth.js` → `hashPassword(password): Promise<string>`, `validateCredentials(username, password): string | null`, `createPassport({ prisma }): Passport`, `requireLogin(req, res, next)`. `app.js` → `createApp({ prisma, sessionSecret, sessionStore? }): express.Application`; `req.user` / `res.locals.user` = `{ id: number, username: string }`. Views receive `title` and `user`.
- Test fake: `createFakePrisma()` in `src/app.test.js` returning `{ users, messages, failWith(err|null), user: { create, findUnique }, message: { findMany, create, deleteMany }, $queryRaw }`, emulating `P2002` on duplicate username and `select`/`include` enough for the app's calls.

- [ ] **Step 1: Write failing tests** in `src/app.test.js`:
  - `GET /health` → 200 `{ status: "ok", database: "up" }`; with `failWith(new Error("connection refused"))` → 503.
  - Unknown route → 404 page containing "Not found"; malformed JSON POST → 400 page with `<h1>400</h1>`.
  - Sign-up `ada`/`correct horse` → 302 to `/`, stored hash matches `/^\$argon2id\$/`, home page shows "Logged in as <strong>ada</strong>".
  - Sign-up `bob`/`short` → 400 "at least 8 characters"; second `taken` → 409 "That username is taken".
  - Login wrong password → 401 "Wrong username or password"; unknown user → 401; right password → 302 `/` with `sid=` cookie; `POST /logout` → home no longer shows "Logged in as".
  - Review Focus 4: log in, delete that user from the fake, `GET /` with the old cookie → 200 and not logged in.
- [ ] **Step 2:** `npm test` → fails (cannot find `./app.js`).
- [ ] **Step 3:** Implement `db.js`, `auth.js`, `app.js` (routes: `/`, `/register`, `/login`, `/logout`, `/health`, 404, error handler; server start under `import.meta.main` with connect-pg-simple `{ pool, createTableIfMissing: false }` and SIGINT/SIGTERM shutdown), and the views. Nav: Home; logged in → "Logged in as <strong>name</strong>", New message, Log out (POST form); logged out → Log in, Sign up.
- [ ] **Step 4:** `npm test` → all pass; `npx biome check src` and `node scripts/lint-ejs.js` → clean.

### Task 3: Messages (TDD)

**Files:**

- Modify: `src/app.js`, `src/app.test.js`, `src/views/index.ejs`
- Create: `src/views/new-message.ejs`

**Interfaces:**

- Consumes: Task 2 `createApp`, `requireLogin`, fake Prisma.
- Produces: routes `GET /messages/new`, `POST /messages`, `POST /messages/:id/delete`. `index.ejs` receives `messages: Array<{ id, title, body, createdAt: Date, userId, author: { username } }>`.

- [ ] **Step 1: Write failing tests:**
  - Home lists messages newest first with title, body, author username.
  - Logged out: `GET /messages/new` and `POST /messages` → 302 `/login`, nothing created.
  - Logged in: valid post → 302 `/`, message appears with the author; title `"   "` → 400 "Title must be 1-100 characters"; body of 2001 chars → 400 "Message must be 1-2000 characters"; empty POST (no fields) → 400; the form re-shows the submitted title.
  - Review Focus 3: title `<script>alert(1)</script>` is rendered as `&lt;script&gt;`.
  - Delete: own → 302 `/`, gone; someone else's → 404 and still there; ids `abc`, `1.5`, `99999999999` → 404; logged out → 302 `/login` and still there (Review Focus 1, 5).
  - Delete button only on your own messages.
- [ ] **Step 2:** `npm test` → new tests fail.
- [ ] **Step 3:** Implement. List: `prisma.message.findMany({ orderBy: { createdAt: "desc" }, include: { author: { select: { username: true } } } })`. Create: `prisma.message.create({ data: { title, body, userId: req.user.id } })`. Delete: parse id with `/^\d+$/` and `<= 2147483647`, else 404; `prisma.message.deleteMany({ where: { id, userId: req.user.id } })`, `count === 0` → 404.
- [ ] **Step 4:** `npm test` → all pass; `npm run check` → exit 0.

### Task 4: Real database check and docs

**Files:**

- Modify: `README.md`, `.env.example` (comments only, if needed)

- [ ] **Step 1:** Start the app (`npm start`) against the real database; with curl: sign up a throwaway user, post a message, see it on `/`, delete it, `/health` → 200. Then delete the throwaway user (cascade removes its messages) and its session rows; confirm `users`/`messages` counts are back to 0.
- [ ] **Step 2:** Rewrite README: features, routes table, scripts (`db:setup`, `db:migrate`, `db:generate`, `db:studio`), layout, "Things to know" (Prisma queries, adding a table = edit `schema.prisma` + `npm run db:migrate`, migrations are committed).
- [ ] **Step 3:** `npm run check` → exit 0.
