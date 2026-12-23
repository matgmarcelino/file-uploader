// Prisma CLI settings (prisma generate, migrate, studio). The app itself does
// not read this file; it connects through src/db.js.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Read from .env. Left unset is fine for `prisma generate` (e.g. during
    // npm install), which doesn't connect to the database.
    url: process.env.DATABASE_URL,
  },
});
