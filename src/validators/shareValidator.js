import { body } from "express-validator";

export const shareRules = [
  body("days")
    .isInt({ min: 1, max: 30 })
    .withMessage("Days must be a whole number from 1 to 30.")
    .toInt(),
];
