import prisma from "../db/prisma.js";

export default async function loadFile(req, res, next) {
  const fileId = Number(req.params.fileId);
  if (!Number.isInteger(fileId)) {
    return res.status(404).send("File not found.");
  }

  const file = await prisma.file.findUnique({
    where: { id: fileId, userId: req.user.id },
  });

  if (!file) {
    return res.status(404).send("File not found.");
  }

  req.file = file;
  return next();
}
