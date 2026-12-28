import prisma from "../db/prisma.js";

export default async function isInsideFolder(folderId, topId) {
  let id = folderId;

  while (id) {
    if (id === topId) return true;
    const folder = await prisma.folder.findUnique({
      where: { id },
    });
    id = folder.parentId;
  }

  return false;
}
