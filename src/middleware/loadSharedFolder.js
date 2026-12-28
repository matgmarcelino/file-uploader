import prisma from "../db/prisma.js";
import isInsideFolder from "../helpers/isInsideFolder.js";

export default async function loadSharedFolder(req, res, next) {
  const folderId = Number(req.params.folderId);
  if (!folderId || !Number.isInteger(folderId)) {
    return res.status(404).send("No folder found.");
  }

  const folder = await prisma.folder.findUnique({
    where: { id: folderId },
  });
  if (!folder || !(await isInsideFolder(folderId, req.shareLink.folderId))) {
    return res.status(404).send("No folder found.");
  }

  req.sharedFolder = folder;
  return next();
}
