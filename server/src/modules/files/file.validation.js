import { ApiError } from "../../utils/api-error.js";
import { parseParentId } from "../folders/folder.validation.js";

const SORT_FIELDS = new Set(["name", "date", "size"]);
const MIME_GROUPS = new Set(["image", "video", "audio", "document", "other"]);

export function parseFileListQuery(query = {}) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? 20);
  const sortBy = query.sortBy ?? "date";
  const sortOrder = query.sortOrder ?? "desc";
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  const type = query.type ?? "all";

  if (!Number.isInteger(page) || page < 1 || page > 100_000) {
    throw new ApiError(400, "PAGINATION_INVALID", "Page must be a positive integer.");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ApiError(400, "PAGINATION_INVALID", "Page size must be between 1 and 100.");
  }
  if (!SORT_FIELDS.has(sortBy) || !["asc", "desc"].includes(sortOrder)) {
    throw new ApiError(400, "SORT_INVALID", "Sort option is invalid.");
  }
  if (type !== "all" && !MIME_GROUPS.has(type)) {
    throw new ApiError(400, "FILE_FILTER_INVALID", "File type filter is invalid.");
  }
  return { page, pageSize, sortBy, sortOrder, search, type };
}

export function parseFileFolderId(query = {}) {
  return parseParentId(query.folderId);
}

export function parseAnalyticsDays(value) {
  const days = Number(value ?? 30);
  if (!Number.isInteger(days) || days < 7 || days > 90) {
    throw new ApiError(400, "ANALYTICS_RANGE_INVALID", "Analytics range must be between 7 and 90 days.");
  }
  return days;
}
