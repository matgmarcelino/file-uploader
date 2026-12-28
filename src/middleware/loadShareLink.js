import prisma from "../db/prisma.js";

export default async function loadShareLink(req, res, next) {
  const link = await prisma.shareLink.findUnique({
    where: { id: req.params.linkId, expiresAt: { gt: new Date() } },
    include: { folder: true },
  });

  if (!link) {
    return res.status(404).send("Link not found.");
  }

  req.shareLink = link;
  return next();
}
