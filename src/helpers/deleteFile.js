import storage from "../config/storage.js";
import prisma from "../db/prisma.js";

export default async function deleteFile(file) {
  await prisma.file.deleteMany({ where: { id: file.id } });
  const { error } = await storage.remove([file.storedName]);
  if (error) throw error;
}
