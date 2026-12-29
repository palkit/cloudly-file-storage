import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { parseParentId } from "../folders/folder.validation.js";

const MIME_TYPE_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i;

export function validateUploadInput(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  const rawName = typeof body.fileName === "string" ? body.fileName.trim() : "";
  const fileName = rawName.replace(/[\\/]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255);
  if (!fileName) throw new ApiError(400, "FILE_NAME_INVALID", "Choose a file with a valid name.");

  const size = body.size;
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new ApiError(400, "FILE_SIZE_INVALID", "File size must be a positive whole number of bytes.");
  }
  if (size > env.maxFileSizeBytes) {
    throw new ApiError(413, "FILE_TOO_LARGE", "This file exceeds the configured upload size limit.");
  }

  const mimeType = typeof body.mimeType === "string" && body.mimeType.trim()
    ? body.mimeType.trim().toLowerCase()
    : "application/octet-stream";
  if (mimeType.length > 255 || !MIME_TYPE_PATTERN.test(mimeType)) {
    throw new ApiError(400, "MIME_TYPE_INVALID", "File type is invalid.");
  }

  return { fileName, size, mimeType, folderId: parseParentId(body.folderId) ?? null };
}

export function validatePartNumbers(body = {}, totalParts) {
  if (!body || !Array.isArray(body.partNumbers) || body.partNumbers.length < 1 || body.partNumbers.length > env.uploadConcurrency) {
    throw new ApiError(400, "PART_NUMBERS_INVALID", `Request between 1 and ${env.uploadConcurrency} part numbers.`);
  }
  const values = body.partNumbers;
  if (values.some((part) => !Number.isInteger(part) || part < 1 || part > totalParts) || new Set(values).size !== values.length) {
    throw new ApiError(400, "PART_NUMBERS_INVALID", "One or more part numbers are invalid.");
  }
  return values;
}
