import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
import { authTokenOptions } from "../modules/auth/auth-cookie.js";

export function requireAuth(request, _response, next) {
  const token = request.cookies?.[env.authCookieName];
  if (!token) {
    return next(new ApiError(401, "AUTH_REQUIRED", "Sign in to continue."));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret, authTokenOptions);
    if (typeof payload !== "object" || typeof payload.sub !== "string") {
      throw new Error("Invalid token subject");
    }
    request.auth = { userId: payload.sub };
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return next(new ApiError(401, "AUTH_TOKEN_EXPIRED", "Your session expired. Please sign in again."));
    }
    return next(new ApiError(401, "AUTH_UNAUTHORIZED", "Your session is invalid. Please sign in again."));
  }
}
