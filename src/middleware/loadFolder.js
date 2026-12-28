import prisma from "../db/prisma.js";

export default async function loadFolder(req, res, next) {
  const folderId = Number(req.params.folderId);
  if (!Number.isInteger(folderId)) {
    return res.status(404).send("Folder not found.");
  }

  const folder = await prisma.folder.findUnique({
    where: { id: folderId, userId: req.user.id },
  });

  if (!folder) {
    return res.status(404).send("Folder not found.");
  }

  req.folder = folder;
  return next();
}
