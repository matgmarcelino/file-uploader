# Message board on Prisma: design

Date: 2026-12-21. Status: approved in conversation ("Sounds right, run it").

## Intent

Rebuild the app (its `src/` was deleted) as a small message board on top of the
two tables the user created by hand: `users` and `messages`. Every database query
goes through Prisma instead of hand-written SQL, so the database is defined in
one place (`prisma/schema.prisma`).

## Goals

- Home page lists every message, newest first: title, body, author, time. Anyone
  can read it.
- Logged in: a "New message" form (title + body), and a Delete button on your own
  messages. Logged out: Sign up / Log in links instead.
- Sign up, log in, log out as before: Argon2 (argon2id) password hashes,
  Passport local strategy, sessions stored in Postgres via connect-pg-simple.
- All queries through Prisma Client. Only raw SQL left: `/health`'s `SELECT 1`
  (via `prisma.$queryRaw`).
- Prisma owns the tables: `schema.prisma` + `prisma/migrations/`. A fresh clone
  gets the tables with `npm run db:setup`; table changes are made by editing
  `schema.prisma` and running `npm run db:migrate`.

## Non-goals

- Editing messages, pagination, roles/admins, private messages, styling beyond
  plain readable HTML.

## Anti-goals

- Destroying the user's existing tables or data (no `migrate reset`, no
  `db push --force-reset`).
- TypeScript or a build step (the template is plain JS ES modules; Prisma uses
  the `prisma-client-js` generator).

## Constraints

- Prisma 7.10.1, `prisma-client-js`, `@prisma/adapter-pg`; Node >= 24.2; ESM.
- Existing tables (database `matheus`, schema `public`, 0 rows):
  - `users(id int identity always PK, username text unique not null,
    password_hash text not null)`
  - `messages(id int identity always PK, title text not null, body text not
    null, created_at timestamptz not null default now(), user_id int not null
    references users(id) on delete cascade)`
- connect-pg-simple's `session` table does not exist yet. Its expected shape:
  `sid varchar PK, sess json not null, expire timestamp(6) not null`, index
  `IDX_session_expire` on `expire`.
- Tooling stays: Biome (JS/JSON), Prettier + ejs-lint (`.ejs`), `node --test`.

## Approaches

1. **Prisma migrations, baselined from the user's tables (chosen).** Introspect
   the tables into `schema.prisma`, record them as migration `0_init` and mark it
   applied on the existing database (no change to the tables), then add the
   session table as a normal second migration. One definition, versioned SQL
   files, `migrate deploy` for fresh clones and production.
2. `prisma db push`: no migration history; no safe way to evolve production
   data later.
3. Keep a hand-written `db/schema.sql`: tables defined twice (SQL and Prisma).

The user approved approach 1.

## Design

### Data (`prisma/schema.prisma`)

- `User` (`@@map("users")`): `id Int @id @default(autoincrement())`,
  `username String @unique`, `passwordHash String @map("password_hash")`,
  `messages Message[]`.
- `Message` (`@@map("messages")`): `id`, `title`, `body`,
  `createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)`,
  `userId Int @map("user_id")`,
  `author User @relation(fields: [userId], references: [id], onDelete: Cascade)`.
- `Session` (`@@map("session")`): matches connect-pg-simple's table exactly.
- Migrations: `0_init` (users, messages; marked applied on the existing DB),
  then `add_session`. connect-pg-simple runs with `createTableIfMissing: false`.
- Integer ids, so ids are plain JS numbers (safe to store in the session).

### Scripts (`package.json`)

- `db:setup` → `prisma migrate deploy` (apply committed migrations).
- `db:migrate` → `prisma migrate dev` (create + apply a migration after editing
  the schema; regenerates the client).
- `db:generate`, `db:studio`, `postinstall: prisma generate` unchanged.
- Removed: `db/schema.sql`, `scripts/db-setup.js`.

### Code (`src/`)

- `db.js`: one `pg.Pool` (from `DATABASE_URL`) and `prisma`
  (`new PrismaClient({ adapter: new PrismaPg(pool) })`), shared by Prisma and
  the session store.
- `auth.js`: `hashPassword`, `validateCredentials`, `requireLogin`,
  `createPassport({ prisma })` (look up by username / by id with
  `prisma.user.findUnique`; constant-time-ish failure via a dummy hash).
- `app.js`: `createApp({ prisma, sessionSecret, sessionStore })`, and starts the
  server when run directly.
- `views/`: `index` (message list + delete buttons), `new-message`, `register`,
  `login`, `error`, and `partials/` (head + nav, foot).

### Routes

| Route                       | Who       | What                                                        |
| --------------------------- | --------- | ----------------------------------------------------------- |
| `GET /`                     | anyone    | all messages, newest first, with author username            |
| `GET /messages/new`         | logged in | form                                                        |
| `POST /messages`            | logged in | validate, create, redirect to `/`                           |
| `POST /messages/:id/delete` | logged in | delete only if yours (`deleteMany` with `userId`), else 404 |
| `GET/POST /register`        | anyone    | sign up, then logged in, redirect to `/`                    |
| `GET/POST /login`           | anyone    | log in, redirect to `/`                                     |
| `POST /logout`              | anyone    | end session, redirect to `/`                                |
| `GET /health`               | anyone    | `SELECT 1` via Prisma; 200 or 503                           |

Logged-out visitors hitting a logged-in route are redirected to `/login`.

### Tests (`src/app.test.js`)

Route tests against a fake in-memory Prisma client (`user.create`,
`user.findUnique`, `message.findMany`, `message.create`, `message.deleteMany`,
`$queryRaw`), so no database is needed. Cover: home page lists messages; health
up/down; 404 and error pages; sign-up (hashing, validation, taken username via
`P2002`); login/logout; posting (validation, refused when logged out); deleting
your own message but not someone else's.

Real Prisma queries are checked once by hand against the database (sign up,
post, delete through the running app), and the test rows removed afterwards.

## Builder's calls (not discussed; easy to change)

- Validation: username 3-30 letters/digits/underscores, password 8-200 chars
  (as before); title 1-100 chars, body 1-2000 chars, both trimmed.
- The old `/account` and `/hello/:name` demo pages are dropped; the nav shows
  who is logged in. After sign-up/login you land on `/`.
- Deleting someone else's message, or a missing one, answers 404 (doesn't reveal
  which).
- Message bodies keep their line breaks (`white-space: pre-wrap`), HTML-escaped.
- Times are shown in the server's locale/time zone, with an ISO `datetime`
  attribute on `<time>`.
- A random `SESSION_SECRET` is appended to the user's `.env` (never printed).
