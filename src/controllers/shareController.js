import { matchedData, validationResult } from "express-validator";
import prisma from "../db/prisma.js";
import getDownloadUrl from "../helpers/getDownloadUrl.js";
import renderFiles from "../helpers/renderFiles.js";

export async function createShareLink(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return renderFiles(req, res, errors.array());

  const { days } = matchedData(req);
  const daysInMilliseconds = days * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + daysInMilliseconds);
  const folder = req.folder;

  await prisma.shareLink.create({
    data: { expiresAt, folderId: folder.id },
  });

  res.redirect(`/folders/${folder.id}`);
}

export async function showShare(req, res) {
  const link = req.shareLink;
  const folder = req.sharedFolder ?? link.folder;

  const foldersInside = await prisma.folder.findMany({
    where: { parentId: folder.id },
    include: { _count: { select: { files: true, children: true } } },
    orderBy: { name: "asc" },
  });

  const filesInside = await prisma.file.findMany({
    where: { folderId: folder.id },
    orderBy: { uploadedAt: "desc" },
  });

  res.status(200).render("share", {
    user: req.user,
    link,
    folder,
    folders: foldersInside,
    files: filesInside,
  });
}

export async function downloadFile(req, res) {
  const file = req.file;
  if (!file) return res.status(404).send("File not found.");
  res.redirect(await getDownloadUrl(file));
}
