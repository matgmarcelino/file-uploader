// Checks that your app can use your Supabase bucket, and that it's private.
//
//   node scripts/check-storage.js
//
// It uploads one tiny file, reads it back and deletes it. It never prints your
// key, so the output is safe to paste in a chat.

import "dotenv/config";
import { spawnSync } from "node:child_process";

let failed = 0;

function check(name, passed, hint) {
  console.log(`  ${passed ? "PASS" : "FAIL"}  ${name}`);
  if (!passed) failed++;
  if (!passed && hint) console.log(`        ${hint}`);
  return passed;
}

// The old style of key is a token that says which role it has.
function isSecretKey(key = "") {
  if (key.startsWith("sb_secret_")) return true;
  try {
    const body = Buffer.from(key.split(".")[1], "base64url").toString();
    return JSON.parse(body).role === "service_role";
  } catch {
    return false;
  }
}

function hasNoPath(url) {
  try {
    return new URL(url).pathname === "/";
  } catch {
    return false;
  }
}

const git = (...args) => spawnSync("git", args, { encoding: "utf8" });

async function run() {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

  console.log("\nYour .env");
  check(
    "SUPABASE_URL is your project's address",
    hasNoPath(url),
    "It should look like https://abcdefgh.supabase.co, with nothing after it.",
  );
  check(
    "SUPABASE_SECRET_KEY is a secret key",
    isSecretKey(key),
    "It should start with sb_secret_. The publishable one can't upload here.",
  );
  if (git("rev-parse", "--is-inside-work-tree").status === 0) {
    check(
      "git ignores .env",
      git("check-ignore", "-q", ".env").status === 0 &&
        git("ls-files", ".env").stdout.trim() === "",
      "Your keys are in there. Add .env to .gitignore before you commit.",
    );
  }
  if (failed) return;

  console.log("\nYour bucket");
  const { default: storage } = await import("../src/config/storage.js");
  if (
    !check(
      "src/config/storage.js exports the bucket",
      typeof storage?.upload === "function",
      'The default export should be the client\'s .storage.from("files").',
    )
  ) {
    return;
  }

  const name = `check_${Date.now()}.txt`;
  const text = "a tiny test file";

  const upload = await storage.upload(name, text);
  if (!check("you can upload to it", !upload.error, upload.error?.message))
    return;

  try {
    const copy = await storage.download(name);
    check(
      "you get the same file back",
      !copy.error && (await copy.data.text()) === text,
      copy.error?.message,
    );

    const { publicUrl } = storage.getPublicUrl(name).data;
    check(
      "it's private, so the file has no public address",
      !(await fetch(publicUrl)).ok,
      "Anyone with the address can open your files. Make the bucket private.",
    );
  } finally {
    const removed = await storage.remove([name]);
    check(
      "you can delete from it",
      removed.data?.length === 1,
      removed.error?.message,
    );
  }
}

await run();
console.log(failed ? `\n${failed} still failing.\n` : "\nEverything passes.\n");
