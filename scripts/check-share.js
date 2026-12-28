// Checks share links against the running server, one step at a time.
// It stops at the first step that isn't working yet.
//
//   1. Start your server in one terminal:   npm run dev
//   2. Run this in a second terminal:       node scripts/check-share.js
//
// It signs up two throwaway users and makes a few folders, files and links. At
// the end it deletes the users, and removes only those test files from your bucket.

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

const DAY = 24 * 60 * 60 * 1000;

try {
  const cookie = await join(username);
  const otherCookie = await join(neighbor);

  // Trips (shared) holds inside.txt and Nested. Nested holds deep.txt and Deeper.
  // Private sits next to Trips and holds secret.txt.
  const { id: userId } = await prisma.user.findUnique({ where: { username } });
  const newFolder = (name, parentId) =>
    prisma.folder.create({ data: { name, userId, parentId } });
  const newFile = async (originalName, folderId) => {
    const storedName = `${username}_${originalName}`;
    await storage.upload(storedName, `${MARK} ${originalName}`);
    return prisma.file.create({
      data: {
        originalName,
        storedName,
        type: "text/plain",
        size: 1,
        userId,
        folderId,
      },
    });
  };
  const trips = await newFolder("Trips");
  const nested = await newFolder("Nested", trips.id);
  const deeper = await newFolder("Deeper", nested.id);
  const secretFolder = await newFolder("Private");
  const inside = await newFile("inside.txt", trips.id);
  const deep = await newFile("deep.txt", nested.id);
  const secret = await newFile("secret.txt", secretFolder.id);

  const url = `/folders/${trips.id}`;
  const countLinks = () =>
    prisma.shareLink.count({ where: { folderId: trips.id } });
  const share = (days, as = cookie) =>
    send(`${url}/share`, { form: fields({ days }), cookie: as });
  const newLink = (folderId, expiresAt) =>
    prisma.shareLink.create({ data: { folderId, expiresAt } });

  await step("Step 36: make a share link", async () => {
    const form = findForm((await send(url, { cookie })).page, `${url}/share`);
    check(
      "the folder's page has a form that shares it",
      form.posts && form.has("days") && !form.sendsFiles,
    );

    const made = await share("7");
    check("sharing brings you back to the folder", made.goesTo === url);

    const link = await prisma.shareLink.findFirst({
      where: { folderId: trips.id },
    });
    const daysLeft = (link?.expiresAt - Date.now()) / DAY;
    check("a 7-day link runs out in 7 days", Math.abs(daysLeft - 7) < 0.01);

    const expired = await newLink(trips.id, new Date(Date.now() - DAY));
    const { page } = await send(url, { cookie });
    check("the folder's page links to it", linksTo(page, `/share/${link?.id}`));
    check(
      "it leaves out a link that ran out",
      linksTo(page, `/share/${link?.id}`) && !page.includes(expired.id),
    );
    check(
      "/files still works",
      (await send("/files", { cookie })).status === 200,
    );

    const before = await countLinks();
    const bad = [await share("0"), await share("9999"), await share("abc")];
    check(
      "0, 9999 and abc days are rejected with a message",
      bad.every(showsError) && (await countLinks()) === before,
    );

    const sneaky = await share("7", otherCookie);
    check(
      "another user can't share your folder",
      sneaky.status === 404 && (await countLinks()) === before,
    );
  });

  const link = await newLink(trips.id, new Date(Date.now() + DAY));
  const old = await newLink(trips.id, new Date(Date.now() - 1000));
  const shared = `/share/${link.id}`;

  await step("Step 37: open a share link", async () => {
    const { status, page } = await send(shared);
    check(
      "it opens without logging in",
      status === 200 && page.includes("Trips"),
    );
    check(
      "it lists what's inside",
      page.includes("Nested") && page.includes("inside.txt"),
    );
    check("it hides what isn't", status === 200 && !page.includes("Private"));
    check(
      "visitors can't change anything",
      status === 200 && !/action=["']\/(folders|files|share)/.test(page),
    );
    const member = await send(shared, { cookie: otherCookie });
    check(
      "it opens for someone else who's logged in",
      member.status === 200 && member.page.includes("inside.txt"),
    );

    const gone = await send(`/share/${old.id}`);
    check(
      "a link that ran out gets a 404",
      status === 200 && gone.status === 404 && !gone.page.includes("Trips"),
    );
    const madeUp = [
      await send(`/share/${crypto.randomUUID()}`),
      await send("/share/abc"),
    ];
    check(
      "a made-up link gets a 404",
      madeUp.every((res) => res.status === 404),
    );
  });

  const folderUrl = (folder, base = shared) => `${base}/folders/${folder.id}`;
  const fileUrl = (file, base = shared) => `${base}/files/${file.id}/download`;
  const nestedLink = await newLink(nested.id, new Date(Date.now() + DAY));
  const onlyNested = `/share/${nestedLink.id}`; // shares Nested, but not Trips
  const isMissing = async (url) => (await send(url)).status === 404;

  await step("Step 38: open folders inside the share", async () => {
    const top = await send(shared);
    check(
      "a subfolder's link stays inside the share",
      linksTo(top.page, folderUrl(nested)),
    );
    check("the shared folder has no way back up", !/>\s*Back/i.test(top.page));

    const sub = await send(folderUrl(nested));
    check(
      "the subfolder opens",
      sub.status === 200 && sub.page.includes("deep.txt"),
    );
    check(
      "it links back up, inside the share",
      linksTo(sub.page, shared) || linksTo(sub.page, folderUrl(trips)),
    );

    const lower = await send(folderUrl(deeper));
    check(
      "a folder two levels down opens, and links back up",
      lower.status === 200 && linksTo(lower.page, folderUrl(nested)),
    );

    const opens = sub.status === 200;
    check(
      "a folder next to the shared one gets a 404",
      opens && (await isMissing(folderUrl(secretFolder))),
    );
    check(
      "the folder above the shared one gets a 404",
      opens && (await isMissing(folderUrl(trips, onlyNested))),
    );
    check(
      "a made-up folder gets a 404",
      opens && (await isMissing(`${shared}/folders/abc`)),
    );
    check(
      "a subfolder gets a 404 once the link runs out",
      opens && (await isMissing(folderUrl(nested, `/share/${old.id}`))),
    );
  });

  await step("Step 39: download files from the share", async () => {
    const { page } = await send(shared);
    check("files have a download link", linksTo(page, fileUrl(inside)));

    const read = async (file) => {
      const { goesTo } = await send(fileUrl(file));
      return goesTo?.startsWith("http") ? (await fetch(goesTo)).text() : "";
    };
    const works = (await read(inside)).endsWith("inside.txt");
    check("you get the same file back", works);
    check(
      "it works from a subfolder too",
      (await read(deep)).endsWith("deep.txt"),
    );

    check(
      "a file outside the share gets a 404",
      works && (await isMissing(fileUrl(secret))),
    );
    check(
      "a file above the shared folder gets a 404",
      works && (await isMissing(fileUrl(inside, onlyNested))),
    );
    const loose = await newFile("loose.txt", null);
    check(
      "a file that isn't in any folder gets a 404",
      works && (await isMissing(fileUrl(loose))),
    );
    check(
      "a file gets a 404 once the link runs out",
      works && (await isMissing(fileUrl(inside, `/share/${old.id}`))),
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
  } else if (!prisma.shareLink) {
    console.log(
      "\nPrisma Client doesn't know about share links yet. Run: npx prisma generate\n",
    );
  } else if (["P2021", "P2022"].includes(err.code)) {
    console.log(
      "\nYour database is missing the share links table. Run: npx prisma migrate dev\n",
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
