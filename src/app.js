import "dotenv/config";
import "./config/passport.js";
import path from "node:path";
import express from "express";
import passport from "passport";
import sessionMiddleware from "./config/session.js";
import authRouter from "./routes/authRouter.js";

const PORT = process.env.PORT || 5147;
const IS_PROD = process.env.NODE_ENV === "production";

const app = express();

app.set("views", path.join(import.meta.dirname, "views"));
app.set("view engine", "ejs");
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(sessionMiddleware);
app.use(passport.session());
if (IS_PROD) app.set("trust proxy", 1);

app.get("/", (req, res) => {
  const user = req.user;
  return res.render("index", { user });
});
app.get("/visits", (req, res) => {
  if (!req.session.count) req.session.count = 0;
  req.session.count++;
  res.status(200).send(req.session.count);
});

app.use(authRouter);

app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(`Listening to port ${PORT}...`);
});
