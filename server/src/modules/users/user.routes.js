import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { getStorage } from "./user.controller.js";

const userRouter = Router();
userRouter.use(requireAuth);
userRouter.get("/me/storage", getStorage);

export default userRouter;
