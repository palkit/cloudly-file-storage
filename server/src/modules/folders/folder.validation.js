import { ApiError } from "../../utils/api-error.js";

export function validateFolderName(value) {
  if (typeof value !== "string") throw new ApiError(400, "FOLDER_NAME_INVALID", "Enter a folder name.");
  const name = value.trim();
  if (!name || name.length > 120 || /[\/\\\u0000-\u001f\u007f]/.test(name) || name === "." || name === "..") {
    throw new ApiError(400, "FOLDER_NAME_INVALID", "Folder names must be 1–120 characters and cannot contain path separators.");
  }
  return name;
}

export function parseParentId(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "root" || value === "") return null;
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new ApiError(400, "FOLDER_ID_INVALID", "Folder identifier is invalid.");
  }
  return value;
}

export function parseFolderMoveBody(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "FOLDER_MOVE_INVALID", "Choose a valid destination folder.");
  }
  return { parentId: parseParentId(body.parentId) };
}
