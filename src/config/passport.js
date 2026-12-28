import argon2 from "argon2";
import passport from "passport";
import { Strategy } from "passport-local";
import prisma from "../db/prisma.js";

passport.use(
  new Strategy(async (username, password, done) => {
    try {
      const user = await prisma.user.findUnique({
        where: { username },
        select: { id: true, passwordHash: true },
      });

      if (!user || !(await argon2.verify(user.passwordHash, password))) {
        return done(null, false, { message: "Wrong username or password." });
      }

      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }),
);

passport.serializeUser((user, done) => done(null, user.id));

passport.deserializeUser(async (id, done) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: { username: true, id: true },
    });

    return done(null, user ?? null);
  } catch (err) {
    return done(err);
  }
});
