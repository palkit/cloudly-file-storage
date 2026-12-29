import { ApiError } from "../utils/api-error.js";

export function createRateLimiter({ windowMs, max, scope }) {
  const attempts = new Map();
  let lastPrune = Date.now();

  return function rateLimit(request, response, next) {
    const now = Date.now();
    const key = `${scope}:${request.ip ?? "unknown"}`;
    let record = attempts.get(key);
    if (!record || record.resetAt <= now) {
      record = { count: 0, resetAt: now + windowMs };
      attempts.set(key, record);
    }
    record.count += 1;

    if (now - lastPrune > windowMs) {
      for (const [entryKey, entry] of attempts) {
        if (entry.resetAt <= now) attempts.delete(entryKey);
      }
      lastPrune = now;
    }
    if (record.count > max) {
      const retryAfter = Math.ceil((record.resetAt - now) / 1000);
      response.setHeader("Retry-After", String(retryAfter));
      return next(new ApiError(429, "RATE_LIMITED", "Too many requests. Try again shortly."));
    }
    return next();
  };
}
