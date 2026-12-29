import apiClient from "../../services/apiClient.js";

export async function getDashboard() {
  const { data } = await apiClient.get("/api/v1/dashboard");
  return data.dashboard;
}

export async function getAnalytics(days = 14, topPage = 1) {
  const { data } = await apiClient.get("/api/v1/dashboard/analytics", { params: { days, topPage } });
  return data.analytics;
}

export async function getStorageSummary() {
  const { data } = await apiClient.get("/api/v1/users/me/storage");
  return data.storage;
}

export async function getFiles(params = {}) {
  const { data } = await apiClient.get("/api/v1/files", { params });
  return data;
}

export async function getFolders(params = {}) {
  const { data } = await apiClient.get("/api/v1/folders", { params });
  return data.folders;
}

export async function getFolder(folderId) {
  const { data } = await apiClient.get(`/api/v1/folders/${folderId}`);
  return data.folder;
}

export async function getFolderDownloadManifest(folderId) {
  const { data } = await apiClient.get(`/api/v1/folders/${folderId}/download-manifest`);
  return data;
}

export async function createFolder(name, parentId = null) {
  const { data } = await apiClient.post("/api/v1/folders", { name, parentId });
  return data.folder;
}

export async function renameFolder(folderId, name) {
  const { data } = await apiClient.patch(`/api/v1/folders/${folderId}`, { name });
  return data.folder;
}

export async function moveFolder(folderId, parentId = null) {
  const { data } = await apiClient.patch(`/api/v1/folders/${folderId}/location`, { parentId });
  return data.folder;
}

export async function deleteFolder(folderId) {
  const { data } = await apiClient.delete(`/api/v1/folders/${folderId}`);
  return data.folder;
}

export async function searchDrive(query) {
  const { data } = await apiClient.get("/api/v1/drive/search", { params: { q: query } });
  return data;
}

export async function moveFile(fileId, folderId = null) {
  const { data } = await apiClient.patch(`/api/v1/files/${fileId}/location`, { folderId });
  return data.file;
}

export async function requestFilePreview(fileId) {
  const { data } = await apiClient.post(`/api/v1/files/${fileId}/preview`);
  return data;
}

export async function deleteFile(fileId) {
  const { data } = await apiClient.delete(`/api/v1/files/${fileId}`);
  return data.file;
}

export async function queueDeletion(mode, items) {
  const { data } = await apiClient.post("/api/v1/deletion-jobs", { mode, items });
  window.dispatchEvent(new CustomEvent("cloudly:deletion-queued", { detail: data.job }));
  return data.job;
}

export async function getDeletionJobs() {
  const { data } = await apiClient.get("/api/v1/deletion-jobs");
  return data.jobs ?? [];
}

export async function getStarredFiles() {
  const { data } = await apiClient.get("/api/v1/files/starred");
  return data.files;
}

export async function setFileStarred(fileId, isStarred) {
  const { data } = await apiClient.patch(`/api/v1/files/${fileId}/star`, { isStarred });
  return data.file;
}

export async function getTrashedFiles() {
  const files = [];
  let page = 1;
  let totalPages = 1;
  do {
    const { data } = await apiClient.get("/api/v1/files/trash", { params: { page } });
    files.push(...(data.files ?? []));
    totalPages = data.pagination?.totalPages ?? 1;
    page += 1;
  } while (page <= totalPages);
  return files;
}

export async function restoreFile(fileId) {
  const { data } = await apiClient.post(`/api/v1/files/${fileId}/restore`);
  return data.file;
}

export async function permanentlyDeleteFile(fileId) {
  const { data } = await apiClient.delete(`/api/v1/files/${fileId}/permanent`);
  return data.file;
}

export async function getDuplicateGroups() {
  const { data } = await apiClient.get("/api/v1/files/duplicates");
  return data.groups;
}

export async function getDuplicateCandidates(file) {
  const { data } = await apiClient.get("/api/v1/files/duplicates/check", { params: { name: file.name, size: file.size, mimeType: file.type || "application/octet-stream" } });
  return data.candidates;
}

export async function requestFileDownload(fileId) {
  const { data } = await apiClient.post(`/api/v1/files/${fileId}/download`);
  return data;
}

export async function reportFileDownload(fileId, grantId) {
  return apiClient.post(`/api/v1/files/${fileId}/downloads/${grantId}/complete`);
}

export async function createShare(fileId, options) {
  const { data } = await apiClient.post(`/api/v1/files/${fileId}/shares`, options);
  return data.share;
}

export async function createFolderShare(folderId, options) {
  const { data } = await apiClient.post(`/api/v1/folders/${folderId}/shares`, options);
  return data.share;
}

export async function getShares(fileId) {
  const { data } = await apiClient.get(`/api/v1/files/${fileId}/shares`);
  return data.shares;
}

export async function getFolderShares(folderId) {
  const { data } = await apiClient.get(`/api/v1/folders/${folderId}/shares`);
  return data.shares;
}

export async function getOwnedShares(params = {}) {
  const { data } = await apiClient.get("/api/v1/shares", { params });
  return data;
}

export async function revokeShare(shareId) {
  const { data } = await apiClient.delete(`/api/v1/shares/${shareId}`);
  return data.share;
}

export async function fetchSharedInfo(token) {
  const { data } = await apiClient.get(`/api/v1/shared/${token}`);
  return data;
}

export async function requestSharedDownload(token, password, fileId) {
  const { data } = await apiClient.post(`/api/v1/shared/${token}/download`, { password, ...(fileId ? { fileId } : {}) });
  return data;
}

export async function requestSharedPreview(token, password, fileId) {
  const { data } = await apiClient.post(`/api/v1/shared/${token}/preview`, { password, ...(fileId ? { fileId } : {}) });
  return data;
}

export async function getSharedFolderContents(token, folderId, password) {
  const { data } = await apiClient.post(`/api/v1/shared/${token}/contents`, { password, ...(folderId ? { folderId } : {}) });
  return data;
}

export async function getSharedFolderDownloadManifest(token, folderId, password) {
  const { data } = await apiClient.post(`/api/v1/shared/${token}/download-manifest`, { password, ...(folderId ? { folderId } : {}) });
  return data;
}

export async function reportSharedDownload(token, grantId) {
  return apiClient.post(`/api/v1/shared/${token}/download-complete`, { grantId });
}

export function getApiError(error, fallback = "Something went wrong. Please try again.") {
  return error?.response?.data?.error?.message ?? error?.response?.data?.message ?? error?.message ?? fallback;
}
