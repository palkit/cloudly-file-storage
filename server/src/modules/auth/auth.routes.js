import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { getMe, login, logout, register } from "./auth.controller.js";

const authRouter = Router();

authRouter.post("/register", requireTrustedOrigin, register);
authRouter.post("/login", requireTrustedOrigin, login);
authRouter.post("/logout", requireTrustedOrigin, logout);
authRouter.get("/me", requireAuth, getMe);

export default authRouter;
