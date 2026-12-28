import argon2 from "argon2";
import { validationResult } from "express-validator";
import passport from "passport";
import prisma from "../db/prisma.js";

export function showSignUp(req, res) {
  res.render("sign-up");
}

export async function createUser(req, res, next) {
  const { username, password } = req.body;

  const errors = validationResult(req);
  if (!errors.isEmpty())
    return res
      .status(400)
      .render("sign-up", { errors: errors.array(), username });

  const passwordHash = await argon2.hash(password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        username,
        passwordHash,
      },
    });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).render("sign-up", {
        errors: [{ msg: "That username is taken." }],
        username,
      });
    }
    throw err;
  }

  req.login(user, (err) => (err ? next(err) : res.redirect("/")));
}

export function showLogIn(req, res) {
  res.render("log-in");
}

export async function logIn(req, res, next) {
  passport.authenticate("local", (err, user, info) => {
    if (err) return next(err);
    if (!user)
      return res.status(401).render("log-in", {
        username: req.body.username,
        errors: [{ msg: info.message }],
      });

    req.login(user, (err) => (err ? next(err) : res.redirect("/")));
  })(req, res, next);
}

export function logOut(req, res, next) {
  req.logout((err) => (err ? next(err) : res.redirect("/")));
}
