import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";

export function requireTrustedOrigin(request, _response, next) {
  const origin = request.get("origin");
  if (!origin || !env.allowedOrigins.includes(origin)) {
    return next(new ApiError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed."));
  }

  return next();
}
