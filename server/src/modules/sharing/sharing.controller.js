import { ApiError } from "../../utils/api-error.js";
import {
  createShareLink,
  createSharedDownload,
  createSharedPreview,
  createFolderShareLink,
  getPublicShare,
  getSharedFolderContents,
  getSharedFolderDownloadManifest,
  listFolderShareLinks,
  listOwnedShareLinks,
  listShareLinks,
  reportSharedDownloadComplete,
  revokeShareLink,
} from "./sharing.service.js";
import { parseShareListQuery, validateShareCreation, validateShareToken } from "./sharing.validation.js";

function validateId(value, label) {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new ApiError(400, "ID_INVALID", `${label} identifier is invalid.`);
}

export async function create(request, response) {
  validateId(request.params.fileId, "File");
  const share = await createShareLink(request.auth.userId, request.params.fileId, validateShareCreation(request.body));
  response.status(201).json({ share });
}

export async function createFolder(request, response) {
  validateId(request.params.folderId, "Folder");
  const share = await createFolderShareLink(request.auth.userId, request.params.folderId, validateShareCreation(request.body));
  response.status(201).json({ share });
}

export async function listFolder(request, response) {
  validateId(request.params.folderId, "Folder");
  response.status(200).json({ shares: await listFolderShareLinks(request.auth.userId, request.params.folderId) });
}

export async function list(request, response) {
  validateId(request.params.fileId, "File");
  response.status(200).json({ shares: await listShareLinks(request.auth.userId, request.params.fileId) });
}

export async function listMine(request, response) {
  response.status(200).json(await listOwnedShareLinks(request.auth.userId, parseShareListQuery(request.query)));
}

export async function revoke(request, response) {
  validateId(request.params.shareId, "Share link");
  response.status(200).json({ share: await revokeShareLink(request.auth.userId, request.params.shareId) });
}

export async function publicInfo(request, response) {
  const token = validateShareToken(request.params.token);
  response.status(200).json(await getPublicShare(token));
}

export async function publicContents(request, response) {
  const token = validateShareToken(request.params.token);
  if (request.body?.password !== undefined && typeof request.body.password !== "string") {
    throw new ApiError(400, "SHARE_PASSWORD_INVALID", "Password is invalid.");
  }
  if (request.body?.folderId !== undefined && !/^[a-f\d]{24}$/i.test(request.body.folderId)) {
    throw new ApiError(400, "ID_INVALID", "Folder identifier is invalid.");
  }
  response.status(200).json(await getSharedFolderContents(token, request.body?.folderId, request.body?.password));
}

export async function publicDownloadManifest(request, response) {
  const token = validateShareToken(request.params.token);
  if (request.body?.password !== undefined && typeof request.body.password !== "string") {
    throw new ApiError(400, "SHARE_PASSWORD_INVALID", "Password is invalid.");
  }
  if (request.body?.folderId !== undefined && !/^[a-f\d]{24}$/i.test(request.body.folderId)) {
    throw new ApiError(400, "ID_INVALID", "Folder identifier is invalid.");
  }
  response.status(200).json(await getSharedFolderDownloadManifest(token, request.body?.folderId, request.body?.password));
}

export async function publicPreview(request, response) {
  const token = validateShareToken(request.params.token);
  if (request.body?.password !== undefined && typeof request.body.password !== "string") {
    throw new ApiError(400, "SHARE_PASSWORD_INVALID", "Password is invalid.");
  }
  if (request.body?.fileId !== undefined) validateId(request.body.fileId, "File");
  response.status(200).json(await createSharedPreview(token, request.body?.password, request.body?.fileId));
}

export async function download(request, response) {
  const token = validateShareToken(request.params.token);
  if (request.body?.password !== undefined && typeof request.body.password !== "string") {
    throw new ApiError(400, "SHARE_PASSWORD_INVALID", "Password is invalid.");
  }
  if (request.body?.fileId !== undefined) validateId(request.body.fileId, "File");
  const result = await createSharedDownload(token, request.body?.password, request.requestId, request.body?.fileId);
  response.status(200).json(result);
}

export async function reportComplete(request, response) {
  const token = validateShareToken(request.params.token);
  if (typeof request.body?.grantId !== "string") throw new ApiError(400, "DOWNLOAD_GRANT_INVALID", "Download grant is invalid.");
  response.status(200).json(await reportSharedDownloadComplete(token, request.body.grantId, request.requestId));
}
