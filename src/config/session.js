import { PrismaSessionStore } from "@quixo3/prisma-session-store";
import session from "express-session";
import prisma from "../db/prisma.js";

export default session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000, // 1 Day
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  },
  store: new PrismaSessionStore(prisma, {
    checkPeriod: 5 * 60 * 1000, // 5 minutes
    dbRecordIdIsSessionId: true,
  }),
});
