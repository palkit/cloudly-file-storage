import { ApiError } from "../../utils/api-error.js";
import {
  deleteFile,
  findDuplicateCandidates,
  getAnalytics,
  getDashboardSummary,
  getFile,
  getFileActivity,
  issuePrivateDownload,
  issuePrivatePreview,
  listFiles,
  listDuplicateGroups,
  listStarredFiles,
  listTrashedFiles,
  moveFileToFolder,
  permanentlyDeleteFile,
  publicFile,
  reportPrivateDownloadComplete,
  restoreFile,
  setFileStarred,
} from "./file.service.js";
import { parseAnalyticsDays, parseFileFolderId, parseFileListQuery } from "./file.validation.js";
import { parseParentId } from "../folders/folder.validation.js";

function validateObjectId(value, label) {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new ApiError(400, "ID_INVALID", `${label} identifier is invalid.`);
}

export async function dashboard(request, response) {
  response.status(200).json({ dashboard: await getDashboardSummary(request.auth.userId) });
}

export async function analytics(request, response) {
  const days = parseAnalyticsDays(request.query.days);
  const topPage = Number(request.query.topPage ?? 1);
  if (!Number.isSafeInteger(topPage) || topPage < 1 || topPage > 100_000) throw new ApiError(400, "PAGINATION_INVALID", "Page must be a positive integer.");
  response.status(200).json({ analytics: await getAnalytics(request.auth.userId, days, topPage) });
}

export async function list(request, response) {
  response.status(200).json(await listFiles(request.auth.userId, { ...parseFileListQuery(request.query), folderId: parseFileFolderId(request.query) }));
}

export async function starred(request, response) {
  response.status(200).json(await listStarredFiles(request.auth.userId));
}

export async function trash(request, response) {
  response.status(200).json(await listTrashedFiles(request.auth.userId, Number(request.query.page ?? 1)));
}

export async function duplicates(request, response) {
  response.status(200).json(await listDuplicateGroups(request.auth.userId));
}

export async function duplicateCheck(request, response) {
  const input = {
    fileName: typeof request.query.name === "string" ? request.query.name.trim().slice(0, 255) : "",
    size: Number(request.query.size),
    mimeType: typeof request.query.mimeType === "string" ? request.query.mimeType.toLowerCase() : "application/octet-stream",
  };
  if (!input.fileName || !Number.isSafeInteger(input.size) || input.size < 1 || input.mimeType.length > 255) {
    throw new ApiError(400, "DUPLICATE_CHECK_INVALID", "File name, size, or type is invalid.");
  }
  response.status(200).json({ candidates: await findDuplicateCandidates(request.auth.userId, input) });
}

export async function star(request, response) {
  validateObjectId(request.params.fileId, "File");
  if (typeof request.body?.isStarred !== "boolean") throw new ApiError(400, "STAR_STATE_INVALID", "Star state must be true or false.");
  response.status(200).json({ file: await setFileStarred(request.auth.userId, request.params.fileId, request.body.isStarred) });
}

export async function restore(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json({ file: await restoreFile(request.auth.userId, request.params.fileId) });
}

export async function permanentlyRemove(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json({ file: await permanentlyDeleteFile(request.auth.userId, request.params.fileId) });
}

export async function move(request, response) {
  validateObjectId(request.params.fileId, "File");
  const folderId = parseParentId(request.body?.folderId);
  response.status(200).json({ file: await moveFileToFolder(request.auth.userId, request.params.fileId, folderId) });
}

export async function read(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json({ file: publicFile(await getFile(request.auth.userId, request.params.fileId)) });
}

export async function remove(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json({ file: await deleteFile(request.auth.userId, request.params.fileId) });
}

export async function requestDownload(request, response) {
  validateObjectId(request.params.fileId, "File");
  const grant = await issuePrivateDownload(request.auth.userId, request.params.fileId, request.requestId);
  response.status(200).json(grant);
}

export async function requestPreview(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json(await issuePrivatePreview(request.auth.userId, request.params.fileId));
}

export async function completeDownload(request, response) {
  validateObjectId(request.params.fileId, "File");
  validateObjectId(request.params.grantId, "Download grant");
  const result = await reportPrivateDownloadComplete(
    request.auth.userId,
    request.params.fileId,
    request.params.grantId,
    request.requestId,
  );
  response.status(200).json(result);
}

export async function activity(request, response) {
  validateObjectId(request.params.fileId, "File");
  response.status(200).json({ activity: await getFileActivity(request.auth.userId, request.params.fileId) });
}
