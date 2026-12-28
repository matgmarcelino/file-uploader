import { Router } from "express";
import {
  createFile,
  deleteFile,
  downloadFile,
  showFile,
  showFiles,
} from "../controllers/fileController.js";
import loadFile from "../middleware/loadFile.js";
import requireAuth from "../middleware/requireAuth.js";
import uploadFile from "../middleware/uploadFile.js";

const fileRouter = Router();

fileRouter.use(requireAuth);

fileRouter.get("/", showFiles);
fileRouter.post("/", uploadFile, createFile);
fileRouter.get("/:fileId", showFile);
fileRouter.get("/:fileId/download", downloadFile);
fileRouter.post("/:fileId/delete", loadFile, deleteFile);

export default fileRouter;
