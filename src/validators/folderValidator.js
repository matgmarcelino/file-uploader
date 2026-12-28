import { body } from "express-validator";

export const folderRules = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Name must not be empty.")
    .isLength({ max: 100 })
    .withMessage("Name can't be longer than 100 characters."),
];
