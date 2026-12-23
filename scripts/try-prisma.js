import "dotenv/config";
import argon2 from "argon2";
import prisma from "../src/db/prisma.js";

const passwordHash = await argon2.hash("totally-real-password");

await deleteUser();

await prisma.user.create({
  data: {
    username: "mmarcelino",
    passwordHash,
  },
});
const user = await prisma.user.findUnique({
  where: { username: "mmarcelino" },
});
console.log(user);

await deleteUser();
await prisma.$disconnect();

async function deleteUser() {
  await prisma.user.deleteMany({
    where: { username: "mmarcelino" },
  });
}
