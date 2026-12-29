# Manila (file-uploader)

A file storage web app written in plain JavaScript (ES modules), with no build
step. Sign up, upload files, organize them in nested folders, and share a folder
with anyone through a link that expires.

## Features

- Sign up, log in and log out with a username and password
- Upload, download and delete files: PNG, JPEG, PDF or plain text, up to 5 MB each
- Create, rename and delete folders, nested as deep as you like
- Share a folder, including everything inside it, through a link that lasts 1 to
  30 days. Visitors don't need an account

## Built with

- **HTTP**: [Express 5](https://expressjs.com)
- **Views**: [EJS](https://ejs.co) templates in `src/views/`
- **Database**: PostgreSQL through [Prisma ORM 7](https://www.prisma.io/docs/orm)
- **File storage**: a private [Supabase Storage](https://supabase.com/docs/guides/storage)
  bucket. [Multer](https://github.com/expressjs/multer) reads the uploads, and
  downloads use signed URLs that work for 60 seconds
- **Login**: [Passport](https://www.passportjs.org) (`passport-local`), with
  passwords hashed by [Argon2](https://github.com/ranisalt/node-argon2) and
  sessions stored in Postgres by
  [`prisma-session-store`](https://github.com/kleydon/prisma-session-store)
- **Validation**: [express-validator](https://express-validator.github.io)

## Requirements

- Node.js 24.2 or newer
- A PostgreSQL database
- A Supabase project with a **private** Storage bucket named `files`

## Getting started

```bash
npm install              # install dependencies; also generates the Prisma Client
cp .env.example .env     # then fill in the variables below
npm run db:setup         # create the tables
npm run dev              # start the server, restart on save
```

With the port from `.env.example`, the app runs at http://localhost:3000.

### Environment variables

| Variable              | What it is                                                        |
| --------------------- | ----------------------------------------------------------------- |
| `PORT`                | Port the server listens on (5147 if unset)                        |
| `DATABASE_URL`        | Postgres connection string                                        |
| `SESSION_SECRET`      | Long random value that signs the session cookie                   |
| `SUPABASE_URL`        | URL of your Supabase project                                      |
| `SUPABASE_SECRET_KEY` | Supabase secret key. It has full access, so keep it on the server |

`.env.example` doesn't list the two Supabase variables yet, so add them to your
`.env` yourself. To check that the bucket works and is private, run
`node scripts/check-storage.js`.

In production, set `NODE_ENV=production`. The session cookie is then sent over
HTTPS only, and the app trusts one proxy in front of it.

## Routes

| Route                                       | What it does                             |
| ------------------------------------------- | ---------------------------------------- |
| `GET /`                                     | Home page                                |
| `GET/POST /sign-up`                         | Create an account and log in             |
| `GET/POST /log-in`                          | Log in                                   |
| `POST /log-out`                             | Log out                                  |
| `GET /files`                                | Your top-level files and folders         |
| `POST /files`                               | Upload a file to the top level           |
| `GET /files/:fileId`                        | File details                             |
| `GET /files/:fileId/download`               | Download a file                          |
| `POST /files/:fileId/delete`                | Delete a file                            |
| `POST /folders`                             | Create a top-level folder                |
| `GET /folders/:folderId`                    | Contents of a folder                     |
| `POST /folders/:folderId/folders`           | Create a folder inside it                |
| `POST /folders/:folderId/files`             | Upload a file into it                    |
| `POST /folders/:folderId/rename`            | Rename it                                |
| `POST /folders/:folderId/delete`            | Delete it and everything inside          |
| `POST /folders/:folderId/share`             | Create a share link lasting 1 to 30 days |
| `GET /share/:linkId`                        | View a shared folder                     |
| `GET /share/:linkId/folders/:folderId`      | View a folder inside it                  |
| `GET /share/:linkId/files/:fileId/download` | Download a file from it                  |

The `/files` and `/folders` routes need a login and only reach your own items.
The `/share` routes are public and stop working when the link expires.

## Scripts

| Command               | What it does                                                       |
| --------------------- | ------------------------------------------------------------------ |
| `npm start`           | Run the server                                                     |
| `npm run dev`         | Run the server and restart it when you save a file                 |
| `npm run db:setup`    | Apply the migrations in `prisma/migrations/`                       |
| `npm run db:migrate`  | After editing `prisma/schema.prisma`: create and apply a migration |
| `npm run db:generate` | Rebuild the Prisma Client                                          |
| `npm run db:studio`   | Browse and edit the data in Prisma Studio                          |
| `npm run lint`        | Lint JS and JSON with Biome; check `.ejs` syntax                   |
| `npm run format`      | Format JS and JSON with Biome, `.ejs` with Prettier                |
| `npm run check`       | Lint and check formatting                                          |
| `npm run fix`         | Apply Biome's safe fixes and format everything                     |

There are no unit tests yet. Instead, these scripts check a running server. Start
it with `npm run dev`, then run one in a second terminal:

```bash
node scripts/check-auth.js
node scripts/check-files.js
node scripts/check-folders.js
node scripts/check-share.js
```

They use the database and bucket from your `.env`, and clean up the test users
and files they create.

## Project layout

```
src/
  app.js          entry point: sets up Express and starts the server
  config/         Passport, sessions and the Supabase bucket
  db/             the Prisma Client
  routes/         URLs, and the middleware each one uses
  controllers/    request handlers
  middleware/     login check, uploads, loading files, folders and share links
  validators/     form rules
  helpers/        shared functions
  views/          EJS templates; partials/ holds the shared parts
prisma/
  schema.prisma   the tables: User, File, Folder, ShareLink, Session
  migrations/     SQL for every table change, applied in order
scripts/          the check scripts above, and the EJS linter
```
