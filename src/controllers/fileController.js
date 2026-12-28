import storage from "../config/storage.js";
import prisma from "../db/prisma.js";
import deleteFileHelper from "../helpers/deleteFile.js";
import findOwnFile from "../helpers/findOwnFile.js";
import getDownloadUrl from "../helpers/getDownloadUrl.js";
import renderFiles from "../helpers/renderFiles.js";

export async function showFiles(req, res) {
  return renderFiles(req, res);
}

export async function createFile(req, res) {
  if (req.uploadError) {
    return renderFiles(req, res, [{ msg: req.uploadError }]);
  }

  const folderId = req.folder?.id ?? null;

  const { error } = await storage.upload(req.file.filename, req.file.buffer, {
    contentType: req.file.mimetype,
  });
  if (error) throw error;

  try {
    await prisma.file.create({
      data: {
        originalName: req.file.originalname,
        storedName: req.file.filename,
        type: req.file.mimetype,
        size: req.file.size,
        userId: req.user.id,
        folderId,
      },
    });
  } catch (err) {
    await storage.remove([req.file.filename]);
    throw err;
  }

  res.redirect(folderId ? `/folders/${folderId}` : "/files");
}

export async function showFile(req, res) {
  const file = await findOwnFile(req);
  return file
    ? res.status(200).render("file", { user: req.user, file })
    : res.status(404).send("File not found.");
}

export async function downloadFile(req, res) {
  const file = await findOwnFile(req);
  if (!file) return res.status(404).send("File not found.");
  res.redirect(await getDownloadUrl(file));
}

export async function deleteFile(req, res) {
  const file = req.file;
  await deleteFileHelper(file);
  res.redirect(file.folderId ? `/folders/${file.folderId}` : "/files");
}
