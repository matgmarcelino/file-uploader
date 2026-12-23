import { body } from "express-validator";

export const signUpRules = [
  body("username")
    .trim()
    .isLength({ min: 3, max: 30 })
    .withMessage("Username must be between 3 and 30 characters.")
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage("Username must be only letters, digits, and underscores."),

  body("password")
    .isLength({ min: 15, max: 128 })
    .withMessage("Password must be between 15 and 128 characters."),

  body("confirmPassword")
    .custom((value, { req }) => value === req.body.password)
    .withMessage("Passwords don't match."),
];
