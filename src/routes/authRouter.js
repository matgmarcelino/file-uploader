import { Router } from "express";
import {
  createUser,
  logIn,
  logOut,
  showLogIn,
  showSignUp,
} from "../controllers/authController.js";
import { signUpRules } from "../validators/authValidator.js";

const authRouter = Router();

authRouter.get("/sign-up", showSignUp);
authRouter.post("/sign-up", signUpRules, createUser);
authRouter.get("/log-in", showLogIn);
authRouter.post("/log-in", logIn);
authRouter.post("/log-out", logOut);

export default authRouter;
