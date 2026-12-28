// Checks uploading, downloading and deleting files against the running server.
//
//   1. Start your server in one terminal:   npm run dev
//   2. Run this in a second terminal:       node scripts/check-files.js
//
// It signs up two throwaway users and uploads a few test files. At the end it
// deletes the users, and removes only those test files from your bucket.

import "dotenv/config";
import { readdir, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import storage from "../src/config/storage.js";
import prisma from "../src/db/prisma.js";

const SITE = `http://localhost:${process.env.PORT || 5147}`;
const UPLOADS = "uploads";
const username = `check_${Date.now()}`;
const neighbor = `${username}_b`;
const password = "a-long-test-password";

// Every test file starts with this, so the cleanup only touches its own files.
const MARK = `test file from ${username}`;

let failed = 0;
let serverAnswered = false;
let lastRequest = "";
const uploadedNames = [];

function check(name, passed) {
  console.log(`  ${passed ? "PASS" : "FAIL"}  ${name}`);
  if (!passed) failed++;
}

// "/files/" and "/files" are the same address to Express, so also here.
const trimSlash = (url) => url?.replace(/(.)\/$/, "$1");

// Sends a request the way a browser would, but doesn't follow redirects.
async function send(url, { form, cookie } = {}) {
  const method = form ? "POST" : "GET";
  lastRequest = `${method} ${url}`;

  const res = await fetch(SITE + url, {
    method,
    body: form,
    headers: cookie ? { cookie } : {},
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  serverAnswered = true;

  return {
    status: res.status,
    goesTo: trimSlash(res.headers.get("location")),
    cookie: res.headers.get("set-cookie")?.split(";")[0],
    page: await res.text(),
  };
}

function fileForm(name, type, size = 0) {
  const form = new FormData();
  form.append("file", new Blob([MARK.padEnd(size, ".")], { type }), name);
  return form;
}

// Signs up a user, logs them in, and gives back their cookie.
async function join(name) {
  await send("/sign-up", {
    form: new URLSearchParams({
      username: name,
      password,
      confirmPassword: password,
    }),
  });
  const { cookie } = await send("/log-in", {
    form: new URLSearchParams({ username: name, password }),
  });
  return cookie;
}

const showsError = (res) =>
  res.status === 400 && /class="[^"]*error/.test(res.page);

function linksTo(page, url) {
  const links = [...page.matchAll(/href=["']([^"']*)["']/g)];
  return links.some(([, href]) => trimSlash(href) === url);
}

// Whether a page has a form that posts to this address.
function postsTo(page, url) {
  const forms = page.match(/<form[^>]*>/g) ?? [];
  return forms.some((form) => {
    const action = form.match(/action=["']([^"']*)["']/)?.[1];
    return /method="post"/i.test(form) && trimSlash(action) === url;
  });
}

// The names of the files in your bucket, newest first.
async function bucketNames() {
  const { data, error } = await storage.list("", {
    limit: 1000,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw error;
  return data.filter((item) => item.id).map((item) => item.name);
}

const { error: bucketError } = await storage.list("", { limit: 1 });
if (bucketError) {
  console.log(`\nYour bucket isn't working: ${bucketError.message}`);
  console.log("Run this to find out why: node scripts/check-storage.js\n");
  process.exit(1);
}
const namesBefore = new Set(await bucketNames());

// The files in your bucket that this script put there.
async function savedFiles() {
  const mine = [];
  for (const name of await bucketNames()) {
    if (namesBefore.has(name)) continue;
    const { data } = await storage.download(name);
    if (data && (await data.text()).startsWith(MARK)) mine.push(name);
  }
  return mine;
}

// The files this script put in uploads/, which should be none by now.
async function filesOnDisk() {
  const mine = [];
  for (const name of await readdir(UPLOADS).catch(() => [])) {
    const file = path.join(UPLOADS, name);
    const text = await readFile(file, "utf8").catch(() => "");
    if (text.startsWith(MARK)) mine.push(file);
  }
  return mine;
}

// Follows a download link and says what came back.
async function open(link) {
  if (!link?.startsWith("http")) return {};
  const res = await fetch(link, { signal: AbortSignal.timeout(20_000) });
  return {
    text: await res.text(),
    type: res.headers.get("content-type") ?? "",
    savedAs: res.headers.get("content-disposition") ?? "",
  };
}

// How many seconds a download link still works for.
function secondsLeft(link) {
  try {
    const token = new URL(link).searchParams.get("token");
    const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
    return exp - Date.now() / 1000;
  } catch {
    return Infinity;
  }
}

try {
  console.log("\nStep 14: only logged-in users");
  const stranger = await send("/files");
  check(
    "a logged-out visitor is sent to log in",
    stranger.goesTo === "/log-in",
  );

  const cookie = await join(username);
  const files = await send("/files", { cookie });
  check("a logged-in user can open /files", files.status === 200);

  console.log("\nStep 15: upload a file");
  check(
    "the form can send files",
    /<form[^>]*multipart\/form-data/i.test(files.page),
  );

  const sneaky = await send("/files", {
    form: fileForm("sneaky.txt", "text/plain"),
  });
  check(
    "a logged-out visitor can't upload",
    sneaky.goesTo === "/log-in" && (await savedFiles()).length === 0,
  );

  const upload = await send("/files", {
    form: fileForm("hello.txt", "text/plain"),
    cookie,
  });
  check("uploading brings you back to /files", upload.goesTo === "/files");
  const inBucket = await savedFiles();

  console.log("\nStep 16: limits");
  const tooBig = await send("/files", {
    form: fileForm("big.txt", "text/plain", 6 * 1024 * 1024),
    cookie,
  });
  check("a 6 MB file is rejected with a message", showsError(tooBig));

  const wrongType = await send("/files", {
    form: fileForm("page.html", "text/html"),
    cookie,
  });
  check("an HTML file is rejected with a message", showsError(wrongType));

  const nothing = await send("/files", { form: new FormData(), cookie });
  check("sending no file is rejected with a message", showsError(nothing));
  check(
    "rejected files aren't kept",
    (await savedFiles()).length === inBucket.length &&
      (await filesOnDisk()).length <= 1,
  );

  console.log("\nStep 18: save and list");
  const mine = await send("/files", { cookie });
  check("your page lists the file by name", mine.page.includes("hello.txt"));

  const otherCookie = await join(neighbor);
  const theirs = await send("/files", { cookie: otherCookie });
  check(
    "another user can't see it",
    theirs.status === 200 && !theirs.page.includes("hello.txt"),
  );

  console.log("\nStep 19: keep the list when an upload is rejected");
  check(
    "a rejected upload shows the message and your files",
    showsError(tooBig) && tooBig.page.includes("hello.txt"),
  );

  console.log("\nStep 20: a page for each file");
  const row = await prisma.file.findFirst({ where: { user: { username } } });
  const link = `/files/${row?.id}`;
  check("your list links to the file's page", linksTo(mine.page, link));

  const details = await send(link, { cookie });
  check(
    "the page shows the file's name",
    details.status === 200 && details.page.includes("hello.txt"),
  );
  check(
    "another user gets a 404",
    (await send(link, { cookie: otherCookie })).status === 404,
  );
  check(
    "a file that doesn't exist gets a 404",
    (await send(`/files/${(row?.id ?? 0) + 1000000}`, { cookie })).status ===
      404,
  );
  check(
    "a made-up address gets a 404",
    (await send("/files/abc", { cookie })).status === 404,
  );

  console.log("\nStep 21: download");
  const download = `${link}/download`;
  check("the page links to the download", linksTo(details.page, download));
  const blockedDownload = await send(download, { cookie: otherCookie });
  check("another user can't download it", blockedDownload.status === 404);

  // Looked up now, while the file still exists. Step 33 reports on it below.
  const { goesTo: downloadLink } = await send(download, { cookie });
  const copy = await open(downloadLink);
  const onDisk = await filesOnDisk();

  console.log("\nStep 31: delete a file");
  const press = { form: new URLSearchParams() };
  const findRow = (id) => prisma.file.findUnique({ where: { id: id ?? 0 } });
  check(
    "the file's page has a form that deletes it",
    postsTo(details.page, `${link}/delete`),
  );

  const blocked = await send(`${link}/delete`, {
    ...press,
    cookie: otherCookie,
  });
  const stillThere = (await savedFiles()).length === inBucket.length;
  check(
    "another user can't delete it",
    blocked.status === 404 && Boolean(await findRow(row?.id)) && stillThere,
  );

  // A second file, inside a folder.
  const { id: userId } = await prisma.user.findUnique({ where: { username } });
  const folder = await prisma.folder.create({
    data: { name: "Check", userId },
  });
  const folderUrl = `/folders/${folder.id}`;
  await send(`${folderUrl}/files`, {
    form: fileForm("inside.pdf", "application/pdf"),
    cookie,
  });
  const inside = await prisma.file.findFirst({
    where: { folderId: folder.id },
  });
  uploadedNames.push(row?.storedName, inside?.storedName);
  const pdf = await open(
    (await send(`/files/${inside?.id}/download`, { cookie })).goesTo,
  );

  const gone = await send(`${link}/delete`, { ...press, cookie });
  check("deleting it brings you back to /files", gone.goesTo === "/files");
  check("it's gone from the database", !(await findRow(row?.id)));
  const afterDelete = await savedFiles();

  const goneInside = await send(`/files/${inside?.id}/delete`, {
    ...press,
    cookie,
  });
  check(
    "deleting a file in a folder brings you back to that folder",
    goneInside.goesTo === folderUrl && !(await findRow(inside?.id)),
  );

  console.log("\nStep 33: files live in your bucket");
  check("the file is saved in your bucket", inBucket.length === 1);
  check(
    "nothing goes into uploads/ any more",
    inBucket.length === 1 && onDisk.length === 0,
  );
  check(
    "downloading sends you to a link",
    Boolean(downloadLink?.startsWith("http")),
  );
  check("the link gives you the same file back", copy.text === MARK);
  check(
    "it saves with its original name",
    /^attachment/.test(copy.savedAs) && copy.savedAs.includes("hello.txt"),
  );
  check(
    "a PDF is still a PDF in your bucket",
    /^application\/pdf/.test(pdf.type ?? ""),
  );
  check("the link runs out within an hour", secondsLeft(downloadLink) <= 3600);

  console.log("\nStep 34: delete from your bucket");
  check(
    "a deleted file is gone from your bucket, and your other file isn't",
    afterDelete.length === 1 && afterDelete[0] === inside?.storedName,
  );

  console.log(
    failed ? `\n${failed} still failing.\n` : "\nEverything passes.\n",
  );
} catch (err) {
  const lostServer = ["ECONNREFUSED", "ECONNRESET", "UND_ERR_SOCKET"].includes(
    err.cause?.code,
  );
  if (lostServer && !serverAnswered) {
    console.log(
      `\nNothing is running on ${SITE}. Start it with: npm run dev\n`,
    );
  } else if (lostServer) {
    console.log(`\nYour server crashed or hung up on ${lastRequest}.`);
    console.log("The error is in the terminal where it's running.\n");
  } else if (err.name === "TimeoutError") {
    console.log(`\nYour server never answered ${lastRequest}.`);
    console.log("Check for a missing next(), or a loop that never ends.\n");
  } else {
    throw err;
  }
} finally {
  const users = { username: { in: [username, neighbor] } };
  const rows = await prisma.file.findMany({ where: { user: users } });
  const names = [
    ...(await savedFiles()),
    ...rows.map((file) => file.storedName),
  ]
    .concat(uploadedNames)
    .filter(Boolean);
  if (names.length) await storage.remove([...new Set(names)]);
  for (const file of await filesOnDisk()) await unlink(file);
  await prisma.user.deleteMany({ where: users });
  await prisma.$disconnect();
}
