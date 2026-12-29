import apiClient from "../../services/apiClient.js";
import axios from "axios";

// Presigned R2 requests deliberately use a separate client with cookies disabled.
export const r2Client = axios.create({ withCredentials: false, timeout: 120000 });

export async function initiateUpload(file, idempotencyKey, folderId = null) {
  const { data } = await apiClient.post("/api/v1/uploads", { fileName: file.name, size: file.size, mimeType: file.type || "application/octet-stream", folderId }, { headers: { "Idempotency-Key": idempotencyKey } });
  return data.upload;
}
export async function getUploadSessions() {
  const { data } = await apiClient.get("/api/v1/uploads");
  return data.uploads;
}
export async function getParts(sessionId) {
  const { data } = await apiClient.get(`/api/v1/uploads/${sessionId}/parts`);
  return data.parts;
}
export async function presignParts(sessionId, partNumbers) {
  const { data } = await apiClient.post(`/api/v1/uploads/${sessionId}/parts/presign`, { partNumbers });
  return data.urls;
}
export async function completeUpload(sessionId) {
  const { data } = await apiClient.post(`/api/v1/uploads/${sessionId}/complete`);
  return data.file;
}
export async function cancelUpload(sessionId) {
  return apiClient.delete(`/api/v1/uploads/${sessionId}`);
}

