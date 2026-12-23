# node-template

A small message board written in plain JavaScript (ES modules). No build step.
Anyone can read the messages; people who sign up and log in can post, and
delete their own.

- **HTTP**: [Express 5](https://expressjs.com)
- **Views**: [EJS](https://ejs.co) templates in `src/views/`
- **Database**: PostgreSQL through [Prisma ORM 7](https://www.prisma.io/docs/orm).
  Tables are defined in `prisma/schema.prisma` and created by Prisma migrations;
  every query goes through the Prisma Client
- **Login**: [Passport](https://www.passportjs.org) (username + password via
  `passport-local`), [`express-session`](https://github.com/expressjs/session)
  with sessions stored in Postgres by
  [`connect-pg-simple`](https://github.com/voxpelli/node-connect-pg-simple),
  passwords hashed with [Argon2](https://github.com/ranisalt/node-argon2) (argon2id)

## Requirements

- Node.js 24.2 or newer (`node --version`)
- A PostgreSQL server (users, messages and sessions are stored there)

## Getting started

```bash
npm install              # install dependencies; also generates the Prisma Client
cp .env.example .env     # then set DATABASE_URL and SESSION_SECRET
npm run db:setup         # create the tables (applies prisma/migrations/)
npm run dev              # start on http://localhost:3000, restart on save
```

## Routes

| Route                       | What it does                                                 |
| --------------------------- | ------------------------------------------------------------ |
| `GET /`                     | All messages, newest first, with author and time             |
| `GET /messages/new`         | New-message form (logged-in users; others go to `/login`)    |
| `POST /messages`            | Posts a message: title 1-100 characters, message 1-2000      |
| `POST /messages/:id/delete` | Deletes the message if it's yours; 404 otherwise             |
| `GET/POST /register`        | Sign-up form; creates a user and logs them in                |
| `GET/POST /login`           | Login form                                                   |
| `POST /logout`              | Ends the session                                             |
| `GET /health`               | Runs `SELECT 1`; returns 200, or 503 if the database is down |

## Scripts

| Command               | What it does                                                         |
| --------------------- | -------------------------------------------------------------------- |
| `npm start`           | Run `src/app.js`                                                     |
| `npm run dev`         | Run and restart automatically when you save a file                   |
| `npm run db:setup`    | Apply the migrations in `prisma/migrations/` (fresh setups, servers) |
| `npm run db:migrate`  | After editing `prisma/schema.prisma`: create and apply a migration   |
| `npm run db:generate` | Rebuild the Prisma Client (`db:migrate` and `npm install` do it too) |
| `npm run db:studio`   | Browse and edit the data in Prisma Studio                            |
| `npm test`            | Run all `*.test.js` files with Node's built-in test runner           |
| `npm run lint`        | Find likely bugs with Biome; check `.ejs` template syntax            |
| `npm run format`      | Auto-format JS/JSON with Biome and `.ejs` with Prettier              |
| `npm run check`       | Lint + format check + tests (run before committing)                  |

## Project layout

```
src/
  app.js          entry point: Express app (routes, middleware, error pages)
                  and app.listen() to start the server
  app.test.js     route tests, using a fake Prisma client (no Postgres needed)
  auth.js         Passport setup, password hashing, requireLogin middleware
  db.js           the Prisma Client, and the pg pool it shares with sessions
  views/          EJS templates; partials/ holds the shared <head> and nav
prisma/
  schema.prisma   the tables: User, Message, Session
  migrations/     SQL for every table change, applied in order (commit these)
prisma.config.js  Prisma CLI settings (reads DATABASE_URL from .env)
.env.example      template for environment variables (copy to .env)
biome.json        lint + format settings (JS, JSON)
.prettierrc.json  format settings for .ejs templates
scripts/
  lint-ejs.js     syntax check for .ejs templates
```

## Things to know

- **The project uses ES modules** (`"type": "module"` in `package.json`), so use
  `import`/`export`, not `require`.
- **Relative imports need the file extension**: `import { prisma } from "./db.js";`
- **Adding a route**: add `app.get(...)`/`app.post(...)` in `src/app.js`, above the
  404 handler. Handlers can be `async`; if one throws, the error page is shown (500).
  Render a view with `res.render("name", data)`; JSON and form bodies are in `req.body`.
- **Querying**: routes use the `prisma` passed to `createApp`, for example
  `await prisma.message.findMany({ where: { userId }, orderBy: { createdAt: "desc" } })`.
  Fields use the schema's names (`createdAt`, `userId`), not the column names
  (`created_at`, `user_id`). See the
  [Prisma Client docs](https://www.prisma.io/docs/orm/prisma-client/queries/crud).
  For SQL that Prisma can't express, use ``prisma.$queryRaw`SELECT ... WHERE id = ${id}` ``:
  the `${}` values are sent as parameters, so they are safe.
- **Changing tables**: edit `prisma/schema.prisma`, then run
  `npm run db:migrate -- --name what_changed`. It writes the SQL to
  `prisma/migrations/`, applies it to your database and rebuilds the client.
  Commit the migration folder; on other machines and servers, `npm run db:setup`
  applies it. Don't change tables by hand (in psql, say): Prisma will notice the
  difference and offer to reset the database, which deletes its data. If you run
  `npx prisma migrate dev` yourself, run `npm run db:generate` afterwards
  (Prisma 7 no longer does that for you).
- **Tests use a fake Prisma client** (in `src/app.test.js`) that supports only
  the queries the app makes. When a route makes a new kind of query, add it to
  the fake too.
- **In templates, `<%= %>` escapes HTML and `<%- %>` does not.** Use `<%- %>` only
  for `include(...)` or HTML you trust.
- **Protecting a route**: add `requireLogin` from `./auth.js`:
  `app.get("/settings", requireLogin, handler)`. The logged-in user is
  `{ id, username }`: `req.user` in handlers and `locals.user` in templates
  (`undefined` when logged out).
- **In production**, set `NODE_ENV=production` so the session cookie is sent over
  HTTPS only. If a proxy or host handles HTTPS for you, also add
  `app.set("trust proxy", 1)` in `src/app.js`, or logins will silently fail.
- **CSRF**: the session cookie is `SameSite=Lax`, so browsers don't send it on
  form POSTs from other sites. Add CSRF tokens only if you need to support very
  old browsers or accept state-changing GET requests.
- **Secrets go in `.env`**, which git ignores. Put the variable names (without real values)
  in `.env.example` so others know what to set.
- **EJS templates are checked on save in VS Code.** Install the recommended
  extensions when prompted. Prettier formats `.ejs` files on save, and Run on Save
  runs `scripts/lint-ejs.js` on the saved file (errors show in the Output panel
  under "Run On Save"). Biome does not handle `.ejs` files.
