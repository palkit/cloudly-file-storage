import { ApiError } from "../../utils/api-error.js";
import { createFolder, deleteFolder, getFolder, getFolderDownloadManifest, listFolders, moveFolder, parseFolderObjectId, renameFolder, searchDrive } from "./folder.service.js";
import { parseFolderMoveBody, parseParentId, validateFolderName } from "./folder.validation.js";

export async function list(request, response) {
  const parentId = parseParentId(request.query.parentId);
  const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
  const all = request.query.all === "true";
  response.status(200).json(await listFolders(request.auth.userId, { parentId, search, all }));
}

export async function create(request, response) {
  const parentId = parseParentId(request.body?.parentId);
  response.status(201).json({ folder: await createFolder(request.auth.userId, { name: validateFolderName(request.body?.name), parentId }) });
}

export async function read(request, response) {
  response.status(200).json({ folder: await getFolder(request.auth.userId, parseFolderObjectId(request.params.folderId)) });
}

export async function downloadManifest(request, response) {
  response.status(200).json(await getFolderDownloadManifest(request.auth.userId, parseFolderObjectId(request.params.folderId)));
}

export async function rename(request, response) {
  response.status(200).json({ folder: await renameFolder(request.auth.userId, parseFolderObjectId(request.params.folderId), request.body ?? {}) });
}

export async function move(request, response) {
  const id = parseFolderObjectId(request.params.folderId);
  const input = parseFolderMoveBody(request.body);
  response.status(200).json({ folder: await moveFolder(request.auth.userId, id, input.parentId) });
}

export async function remove(request, response) {
  response.status(200).json({ folder: await deleteFolder(request.auth.userId, parseFolderObjectId(request.params.folderId)) });
}

export async function search(request, response) {
  const query = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 100) : "";
  if (!query) throw new ApiError(400, "SEARCH_QUERY_REQUIRED", "Enter a name to search for.");
  response.status(200).json(await searchDrive(request.auth.userId, query));
}
