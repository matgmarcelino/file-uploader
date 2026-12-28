// Checks folders against the running server, one step at a time.
// It stops at the first step that isn't working yet.
//
//   1. Start your server in one terminal:   npm run dev
//   2. Run this in a second terminal:       node scripts/check-folders.js
//
// It signs up two throwaway users and makes a few folders and files. At the end
// it deletes the users, and removes only those test files from your bucket.

import "dotenv/config";
import storage from "../src/config/storage.js";
import prisma from "../src/db/prisma.js";

const SITE = `http://localhost:${process.env.PORT || 5147}`;
const username = `check_${Date.now()}`;
const neighbor = `${username}_b`;
const password = "a-long-test-password";

// Every test file starts with this, so the cleanup only touches its own files.
const MARK = `test file from ${username}`;

let failedHere = 0;
let stoppedAt = null;
let serverAnswered = false;
let lastRequest = "";

function check(name, passed) {
  console.log(`  ${passed ? "PASS" : "FAIL"}  ${name}`);
  if (!passed) failedHere++;
}

async function step(name, run) {
  if (stoppedAt) return;
  console.log(`\n${name}`);
  failedHere = 0;
  await run();
  if (failedHere) stoppedAt = name;
}

// "/folders/" and "/folders" are the same address to Express, so also here.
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

const fields = (values) => new URLSearchParams(values);

function fileForm(name, type = "text/plain") {
  const form = new FormData();
  form.append("file", new Blob([MARK], { type }), name);
  return form;
}

// Signs up a user, logs them in, and gives back their cookie.
async function join(name) {
  await send("/sign-up", {
    form: fields({ username: name, password, confirmPassword: password }),
  });
  const { cookie } = await send("/log-in", {
    form: fields({ username: name, password }),
  });
  return cookie;
}

// The form on a page that sends to this address.
function findForm(page, action) {
  const forms = page.match(/<form[\s\S]*?<\/form>/g) ?? [];
  const actionOf = (html) => html.match(/action=["']([^"']*)["']/)?.[1];
  const form = forms.find((html) => trimSlash(actionOf(html)) === action) ?? "";
  return {
    posts: /method="post"/i.test(form),
    sendsFiles: form.includes('enctype="multipart/form-data"'),
    has: (input) => form.includes(`name="${input}"`),
  };
}

function linksTo(page, url) {
  const links = [...page.matchAll(/href=["']([^"']*)["']/g)];
  return links.some(([, href]) => trimSlash(href) === url);
}

const showsError = (res) =>
  res.status === 400 && /class="[^"]*error/.test(res.page);

const findFolder = (name) =>
  prisma.folder.findFirst({ where: { name, user: { username } } });

const findFile = (originalName) =>
  prisma.file.findFirst({ where: { originalName, user: { username } } });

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

try {
  const cookie = await join(username);
  const otherCookie = await join(neighbor);

  let photos; // a top-level folder
  let nested; // a folder inside it
  let url; // the address of the photos folder
  let leftInBucket = []; // what's still there after deleting it

  await step("Step 23: create and list folders", async () => {
    const stranger = await send("/folders", { form: fields({ name: "Nope" }) });
    check(
      "a logged-out visitor can't create one",
      stranger.goesTo === "/log-in",
    );

    const form = findForm((await send("/files", { cookie })).page, "/folders");
    check(
      "your page has a form that creates one",
      form.posts && form.has("name") && !form.sendsFiles,
    );

    const made = await send("/folders", {
      form: fields({ name: "Photos" }),
      cookie,
    });
    check(
      "creating a folder brings you back to /files",
      made.goesTo === "/files",
    );

    photos = await findFolder("Photos");
    check("it's saved with you as the owner", Boolean(photos));

    const main = await send("/files", { cookie });
    check("your page lists it", main.page.includes("Photos"));

    const theirs = await send("/files", { cookie: otherCookie });
    check(
      "another user can't see it",
      theirs.status === 200 && !theirs.page.includes("Photos"),
    );

    if (!photos) return;
    url = `/folders/${photos.id}`;

    // Put a folder and a file inside Photos, without going through your app.
    nested = await prisma.folder.create({
      data: { name: "Nested", userId: photos.userId, parentId: photos.id },
    });
    await storage.upload(`${username}_inside`, MARK);
    await prisma.file.create({
      data: {
        originalName: "inside.txt",
        storedName: `${username}_inside`,
        type: "text/plain",
        size: MARK.length,
        userId: photos.userId,
        folderId: photos.id,
      },
    });

    const again = await send("/files", { cookie });
    check(
      "the main page hides what's inside a folder",
      again.status === 200 &&
        !again.page.includes("Nested") &&
        !again.page.includes("inside.txt"),
    );
  });

  await step("Step 24: rules for folder names", async () => {
    const blank = await send("/folders", {
      form: fields({ name: "   " }),
      cookie,
    });
    check("a blank name is rejected with a message", showsError(blank));
    check("your folders are still listed", blank.page.includes("Photos"));

    const long = "x".repeat(101);
    const tooLong = await send("/folders", {
      form: fields({ name: long }),
      cookie,
    });
    check(
      "a 101-character name is rejected with a message",
      showsError(tooLong),
    );

    await send("/folders", { form: fields({ name: "  Music  " }), cookie });
    check(
      "spaces around a name are trimmed",
      Boolean(await findFolder("Music")),
    );

    const badUpload = await send("/files", {
      form: fileForm("page.html", "text/html"),
      cookie,
    });
    check(
      "a rejected upload still shows your folders",
      showsError(badUpload) && badUpload.page.includes("Photos"),
    );
  });

  await step("Step 25: open a folder", async () => {
    const main = await send("/files", { cookie });
    check("your page links to the folder", linksTo(main.page, url));

    const open = await send(url, { cookie });
    check(
      "the folder's page shows its name",
      open.status === 200 && open.page.includes("Photos"),
    );
    check(
      "it lists what's inside",
      open.page.includes("Nested") && open.page.includes("inside.txt"),
    );
    check(
      "it hides what isn't",
      open.status === 200 && !open.page.includes("Music"),
    );
    check("it links back to /files", linksTo(open.page, "/files"));

    const inner = await send(`/folders/${nested.id}`, { cookie });
    check("a subfolder links back to its parent", linksTo(inner.page, url));

    check(
      "another user gets a 404",
      (await send(url, { cookie: otherCookie })).status === 404,
    );
    check(
      "a made-up address gets a 404",
      (await send("/folders/abc", { cookie })).status === 404,
    );
  });

  await step("Step 26: folders inside folders", async () => {
    const form = findForm((await send(url, { cookie })).page, `${url}/folders`);
    check(
      "the folder's page has a form that creates folders there",
      form.posts && form.has("name") && !form.sendsFiles,
    );

    const made = await send(`${url}/folders`, {
      form: fields({ name: "Beach" }),
      cookie,
    });
    check("creating one brings you back to the folder", made.goesTo === url);
    check(
      "it's inside the right folder",
      (await findFolder("Beach"))?.parentId === photos.id,
    );

    const blank = await send(`${url}/folders`, {
      form: fields({ name: "" }),
      cookie,
    });
    check(
      "a blank name shows the message on the folder's page",
      showsError(blank) && blank.page.includes("Nested"),
    );

    const sneaky = await send(`${url}/folders`, {
      form: fields({ name: "Sneaky" }),
      cookie: otherCookie,
    });
    check(
      "another user can't add to your folder",
      sneaky.status === 404 &&
        (await prisma.folder.count({
          where: { name: "Sneaky", parentId: photos.id },
        })) === 0,
    );
  });

  await step("Step 27: upload into a folder", async () => {
    const form = findForm((await send(url, { cookie })).page, `${url}/files`);
    check(
      "the folder's page has a form that uploads there",
      form.posts && form.has("file") && form.sendsFiles,
    );

    const upload = await send(`${url}/files`, {
      form: fileForm("trip.txt"),
      cookie,
    });
    check("uploading brings you back to the folder", upload.goesTo === url);
    check(
      "the file is in the right folder",
      (await findFile("trip.txt"))?.folderId === photos.id,
    );

    const trip = await findFile("trip.txt");
    const details = await send(`/files/${trip?.id}`, { cookie });
    check(
      "the file's own page links back to its folder",
      linksTo(details.page, url),
    );

    const rejected = await send(`${url}/files`, {
      form: fileForm("page.html", "text/html"),
      cookie,
    });
    check(
      "a rejected upload shows the message on the folder's page",
      showsError(rejected) && rejected.page.includes("trip.txt"),
    );

    const before = (await savedFiles()).length;
    const sneaky = await send(`${url}/files`, {
      form: fileForm("sneaky.txt"),
      cookie: otherCookie,
    });
    check(
      "another user can't upload there, and nothing is saved",
      sneaky.status === 404 && (await savedFiles()).length === before,
    );
  });

  await step("Step 28: rename a folder", async () => {
    const form = findForm((await send(url, { cookie })).page, `${url}/rename`);
    check(
      "the folder's page has a form that renames it",
      form.posts && form.has("name") && !form.sendsFiles,
    );

    const renamed = await send(`${url}/rename`, {
      form: fields({ name: "Pictures" }),
      cookie,
    });
    check("renaming brings you back to the folder", renamed.goesTo === url);
    check(
      "the new name is saved",
      (await findFolder("Pictures"))?.id === photos.id,
    );

    const blank = await send(`${url}/rename`, {
      form: fields({ name: " " }),
      cookie,
    });
    check("a blank name is rejected with a message", showsError(blank));

    const sneaky = await send(`${url}/rename`, {
      form: fields({ name: "Hacked" }),
      cookie: otherCookie,
    });
    check(
      "another user can't rename it",
      sneaky.status === 404 && Boolean(await findFolder("Pictures")),
    );
  });

  await step("Step 29: delete a folder", async () => {
    const form = findForm((await send(url, { cookie })).page, `${url}/delete`);
    check("the folder's page has a form that deletes it", form.posts);

    const music = await findFolder("Music");
    const beach = await findFolder("Beach");
    await send(`/folders/${nested.id}/files`, {
      form: fileForm("deep.txt"),
      cookie,
    });
    await send(`/folders/${music.id}/files`, {
      form: fileForm("song.txt"),
      cookie,
    });

    const sneaky = await send(`${url}/delete`, {
      form: fields({}),
      cookie: otherCookie,
    });
    check(
      "another user can't delete it",
      sneaky.status === 404 && Boolean(await findFolder("Pictures")),
    );

    const child = await send(`/folders/${beach.id}/delete`, {
      form: fields({}),
      cookie,
    });
    check(
      "deleting a subfolder brings you back to its parent",
      child.goesTo === url,
    );

    const gone = await send(`${url}/delete`, { form: fields({}), cookie });
    check(
      "deleting a top-level folder brings you back to /files",
      gone.goesTo === "/files",
    );
    check(
      "everything inside it is gone from the database",
      !(await findFolder("Nested")) &&
        !(await findFile("trip.txt")) &&
        !(await findFile("deep.txt")),
    );
    check(
      "your other folders are untouched",
      Boolean(await findFolder("Music")) && Boolean(await findFile("song.txt")),
    );
    leftInBucket = await savedFiles();
  });

  await step("Step 34: delete from your bucket", async () => {
    const song = await findFile("song.txt");
    check(
      "the deleted folder's files are gone from your bucket, and only those",
      leftInBucket.length === 1 && leftInBucket[0] === song?.storedName,
    );
  });

  console.log(
    stoppedAt
      ? `\nStopped at ${stoppedAt[0].toLowerCase()}${stoppedAt.slice(1)}.\n`
      : "\nEverything passes.\n",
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
  } else if (!prisma.folder) {
    console.log(
      "\nPrisma Client doesn't know about folders yet. Run: npx prisma generate\n",
    );
  } else if (["P2021", "P2022"].includes(err.code)) {
    console.log(
      "\nYour database is missing the folder changes. Run: npx prisma migrate dev\n",
    );
  } else {
    throw err;
  }
} finally {
  const users = { username: { in: [username, neighbor] } };
  const rows = await prisma.file.findMany({ where: { user: users } });
  const names = new Set([
    ...(await savedFiles()),
    ...rows.map((file) => file.storedName),
  ]);
  if (names.size) await storage.remove([...names]);
  await prisma.user.deleteMany({ where: users });
  await prisma.$disconnect();
}
