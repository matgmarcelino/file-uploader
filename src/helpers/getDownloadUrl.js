import storage from "../config/storage.js";

export default async function getDownloadUrl(file) {
  const { data, error } = await storage.createSignedUrl(file.storedName, 60, {
    download: file.originalName,
  });
  if (error) throw error;

  return data.signedUrl;
}
