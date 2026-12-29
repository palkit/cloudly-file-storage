import { ApiError } from "../../utils/api-error.js";

export function assertFolderOwner(folder, ownerId) {
  if (!folder || String(folder.ownerId) !== String(ownerId)) {
    throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  }
  return folder;
}

export function assertFolderMoveAllowed(sourceId, targetParentChain) {
  if (targetParentChain.some((id) => String(id) === String(sourceId))) {
    throw new ApiError(409, "FOLDER_CYCLE", "A folder cannot be moved inside itself or one of its descendants.");
  }
}

export function isWithinFolderScope(folderId, sharedFolderId, ancestorIds) {
  return String(folderId) === String(sharedFolderId) || ancestorIds.some((id) => String(id) === String(sharedFolderId));
}
