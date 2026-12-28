import prisma from "../db/prisma.js";

export default async function findOwnFile(req) {
  const id = Number(req.params.fileId);
  if (!Number.isInteger(id)) return null;

  const file = await prisma.file.findUnique({
    where: { id, userId: req.user.id },
  });

  return file;
}
