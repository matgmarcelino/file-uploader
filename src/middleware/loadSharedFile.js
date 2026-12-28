import prisma from "../db/prisma.js";
import isInsideFolder from "../helpers/isInsideFolder.js";

export default async function (req, res, next) {
  const fileId = Number(req.params.fileId);
  if (!fileId || !Number.isInteger(fileId)) {
    return res.status(404).send("File not found.");
  }

  const file = await prisma.file.findUnique({
    where: { id: fileId },
  });
  if (!file || !(await isInsideFolder(file.folderId, req.shareLink.folderId))) {
    return res.status(404).send("File not found.");
  }

  req.file = file;
  return next();
}
