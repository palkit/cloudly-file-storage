import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFound } from "./middleware/not-found.js";
import { requestContext } from "./middleware/request-context.js";
import authRouter from "./modules/auth/auth.routes.js";
import fileRouter from "./modules/files/file.routes.js";
import folderRouter from "./modules/folders/folder.routes.js";
import healthRouter from "./modules/health/health.routes.js";
import sharingRouter from "./modules/sharing/sharing.routes.js";
import uploadRouter from "./modules/uploads/upload.routes.js";
import userRouter from "./modules/users/user.routes.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(requestContext);
app.use(helmet());
app.use(
  cors({
    origin: env.allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api", healthRouter);
app.use("/api/auth", authRouter);
// Mount the public share routes before the private file router's requireAuth guard.
app.use("/api/v1", sharingRouter);
app.use("/api/v1", folderRouter);
app.use("/api/v1", fileRouter);
app.use("/api/v1/uploads", uploadRouter);
app.use("/api/v1/users", userRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
