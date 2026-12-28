import prisma from "../db/prisma.js";

export default async function findFilesInside(folderId) {
  const files = [];
  let level = [Number(folderId)];

  while (level.length) {
    const found = await prisma.file.findMany({
      where: { folderId: { in: level } },
    });
    files.push(...found);

    const children = await prisma.folder.findMany({
      where: { parentId: { in: level } },
      select: { id: true },
    });

    level = children.map((folder) => folder.id);
  }

  return files;
}
