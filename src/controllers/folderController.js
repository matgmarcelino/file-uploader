import { validationResult } from "express-validator";
import prisma from "../db/prisma.js";
import deleteFile from "../helpers/deleteFile.js";
import findFilesInside from "../helpers/findFilesInside.js";
import renderFiles from "../helpers/renderFiles.js";

export async function createFolder(req, res) {
  const { name } = req.body;
  const user = req.user;
  const parentId = req.folder?.id;

  const errors = validationResult(req);
  if (!errors.isEmpty()) return renderFiles(req, res, errors.array());

  await prisma.folder.create({
    data: {
      name,
      parentId,
      userId: user.id,
    },
  });

  res.redirect(parentId ? `/folders/${parentId}` : "/files");
}

export async function showFolder(req, res) {
  return renderFiles(req, res);
}

export async function renameFolder(req, res) {
  const { name } = req.body;
  const folderId = req.folder?.id;

  const errors = validationResult(req);
  if (!errors.isEmpty()) return renderFiles(req, res, errors.array());

  await prisma.folder.update({
    where: { id: Number(folderId) },
    data: { name },
  });

  res.redirect(folderId ? `/folders/${folderId}` : "/files");
}

export async function deleteFolder(req, res) {
  const files = await findFilesInside(req.folder.id);
  const parentId = req.folder.parentId;
  await prisma.folder.delete({ where: { id: req.folder.id } });

  const results = await Promise.allSettled(files.map((f) => deleteFile(f)));
  for (const r of results) if (r.status === "rejected") console.error(r.reason);

  return res.redirect(parentId ? `/folders/${parentId}` : "/files");
}
