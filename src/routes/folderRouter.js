import { Router } from "express";
import { createFile } from "../controllers/fileController.js";
import {
  createFolder,
  deleteFolder,
  renameFolder,
  showFolder,
} from "../controllers/folderController.js";
import { createShareLink } from "../controllers/shareController.js";
import loadFolder from "../middleware/loadFolder.js";
import requireAuth from "../middleware/requireAuth.js";
import uploadFile from "../middleware/uploadFile.js";
import { folderRules } from "../validators/folderValidator.js";
import { shareRules } from "../validators/shareValidator.js";

const folderRouter = Router();

folderRouter.use(requireAuth);

folderRouter.post("/", folderRules, createFolder);
folderRouter.post("/:folderId/folders", loadFolder, folderRules, createFolder);
folderRouter.post("/:folderId/files", loadFolder, uploadFile, createFile);
folderRouter.post("/:folderId/rename", folderRules, loadFolder, renameFolder);
folderRouter.post("/:folderId/delete", loadFolder, deleteFolder);
folderRouter.post("/:folderId/share", loadFolder, shareRules, createShareLink);
folderRouter.get("/:folderId", loadFolder, showFolder);

export default folderRouter;
