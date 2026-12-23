// Checks sign-up, log-in and log-out against the running server.
//
//   1. Start your server in one terminal:   npm run dev
//   2. Run this in a second terminal:       node scripts/check-auth.js
//
// It signs up a throwaway user, uses it, and deletes that user at the end.

import "dotenv/config";
import prisma from "../src/db/prisma.js";

const SITE = `http://localhost:${process.env.PORT || 5147}`;
const username = `check_${Date.now()}`;
const password = "a-long-test-password";

let failed = 0;

function check(name, passed) {
  console.log(`  ${passed ? "PASS" : "FAIL"}  ${name}`);
  if (!passed) failed++;
}

// Sends a request the way a browser would, but doesn't follow redirects.
async function send(path, { form, cookie } = {}) {
  const res = await fetch(SITE + path, {
    method: form ? "POST" : "GET",
    body: form ? new URLSearchParams(form) : undefined,
    headers: cookie ? { cookie } : {},
    redirect: "manual",
  });

  return {
    status: res.status,
    goesTo: res.headers.get("location"),
    cookie: res.headers.get("set-cookie")?.split(";")[0],
    page: await res.text(),
  };
}

try {
  console.log("\nSign-up");
  const signUp = await send("/sign-up", {
    form: { username, password, confirmPassword: password },
  });
  check("a new user can sign up", signUp.goesTo === "/log-in");

  console.log("\nStep 10: check the password");
  const right = await send("/log-in", { form: { username, password } });
  check("the right password is accepted", right.status < 400);

  const wrong = await send("/log-in", {
    form: { username, password: "not-the-password" },
  });
  check("a wrong password is rejected", wrong.status === 401);
  check(
    "the username is still filled in",
    wrong.page.includes(`value="${username}"`),
  );

  const nobody = await send("/log-in", {
    form: { username: `${username}_x`, password },
  });
  check(
    "an unknown username gets the same message",
    nobody.status === 401 && nobody.page.includes("Wrong username or password"),
  );

  console.log("\nStep 11: remember who logged in");
  check(
    "logging in sends you to the home page",
    right.status === 302 && right.goesTo === "/",
  );
  check("logging in gives you a cookie", Boolean(right.cookie));

  const home = await send("/", { cookie: right.cookie });
  check("the home page greets you by name", home.page.includes(username));

  console.log("\nStep 12: log out");
  const out = await send("/log-out", { form: {}, cookie: right.cookie });
  check(
    "logging out sends you to the home page",
    out.status === 302 && out.goesTo === "/",
  );

  const after = await send("/", { cookie: right.cookie });
  check("the old cookie stops working", !after.page.includes(username));

  console.log("\nStep 13: Passport");
  const visitor = await send("/visits");
  const loggedIn = await send("/log-in", {
    form: { username, password },
    cookie: visitor.cookie,
  });
  check(
    "logging in gives you a new session ID",
    Boolean(loggedIn.cookie) && loggedIn.cookie !== visitor.cookie,
  );

  console.log(
    failed ? `\n${failed} still failing.\n` : "\nEverything passes.\n",
  );
} catch (err) {
  if (err.cause?.code === "ECONNREFUSED") {
    console.log(
      `\nNothing is running on ${SITE}. Start it with: npm run dev\n`,
    );
  } else {
    throw err;
  }
} finally {
  await prisma.user.deleteMany({ where: { username } });
  await prisma.$disconnect();
}
