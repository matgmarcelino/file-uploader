import prisma from "../db/prisma.js";

export default async function renderFiles(req, res, errors) {
  const folderId = req.folder?.id ?? null;

  const folders = await prisma.folder.findMany({
    where: { userId: req.user.id, parentId: folderId },
    include: { _count: { select: { files: true, children: true } } },
    orderBy: { name: "asc" },
  });

  const shareLinks = folderId
    ? await prisma.shareLink.findMany({
        where: { folderId, expiresAt: { gt: new Date() } },
        orderBy: { expiresAt: "asc" },
      })
    : [];

  const files = await prisma.file.findMany({
    where: { userId: req.user.id, folderId },
    orderBy: { uploadedAt: "desc" },
  });

  res.status(errors ? 400 : 200).render("files", {
    user: req.user,
    currentFolder: req.folder,
    files,
    folders,
    errors,
    shareLinks,
  });
}
