import { ApiError } from "../../utils/api-error.js";

export function validateShareCreation(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  let passwordHashInput = null;
  if (body.password !== undefined && body.password !== null && body.password !== "") {
    if (typeof body.password !== "string" || body.password.length < 8 || Buffer.byteLength(body.password, "utf8") > 72) {
      throw new ApiError(400, "SHARE_PASSWORD_INVALID", "Share password must be 8 to 72 UTF-8 bytes.");
    }
    passwordHashInput = body.password;
  }

  let expiresAt = null;
  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
    expiresAt = new Date(body.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date() || expiresAt.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) {
      throw new ApiError(400, "SHARE_EXPIRY_INVALID", "Choose an expiry date within the next year.");
    }
  }

  let maxDownloads = null;
  if (body.oneTime === true) {
    maxDownloads = 1;
  } else if (body.maxDownloads !== undefined && body.maxDownloads !== null && body.maxDownloads !== "") {
    const parsed = Number(body.maxDownloads);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      throw new ApiError(400, "SHARE_DOWNLOAD_LIMIT_INVALID", "Download limit must be between 1 and 1000.");
    }
    maxDownloads = parsed;
  }

  return { password: passwordHashInput, expiresAt, maxDownloads };
}

export function validateShareToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
    throw new ApiError(404, "SHARE_UNAVAILABLE", "This share link is unavailable.");
  }
  return token;
}

export function parseShareListQuery(query = {}) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? 20);
  if (!Number.isInteger(page) || page < 1 || page > 100_000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ApiError(400, "PAGINATION_INVALID", "Share page must be positive and page size must be between 1 and 100.");
  }
  return { page, pageSize };
}
