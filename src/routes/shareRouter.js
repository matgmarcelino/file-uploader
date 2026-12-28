import { Router } from "express";
import { downloadFile, showShare } from "../controllers/shareController.js";
import loadSharedFile from "../middleware/loadSharedFile.js";
import loadSharedFolder from "../middleware/loadSharedFolder.js";
import loadShareLink from "../middleware/loadShareLink.js";

const shareRouter = Router();

shareRouter.get("/:linkId", loadShareLink, showShare);
shareRouter.get(
  "/:linkId/folders/:folderId",
  loadShareLink,
  loadSharedFolder,
  showShare,
);
shareRouter.get(
  "/:linkId/files/:fileId/download",
  loadShareLink,
  loadSharedFile,
  downloadFile,
);

export default shareRouter;
