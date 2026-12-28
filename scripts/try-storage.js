import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import storage from "../src/config/storage.js";

// upload some text as "hello.txt", and throw if there's an error
// download it, and print the text
// remove it
async function uploadFile() {
  const contents = await readFile(path.join("examples", "hello.txt"));
  const { error } = await storage.upload("hello.txt", contents, {
    contentType: "text/plain",
  });
  if (error) throw error;
}

async function downloadFile() {
  const { data, error } = await storage.download("hello.txt");
  if (error) throw error;

  const buffer = Buffer.from(await data.arrayBuffer());
  await writeFile(path.join("examples", "hello_download.txt"), buffer);
}

async function deleteFile() {
  const { error } = await storage.remove(["hello.txt"]);
  if (error) throw error;
}

await uploadFile();
await downloadFile();
await deleteFile();
console.log("Successfully uploaded file.");
