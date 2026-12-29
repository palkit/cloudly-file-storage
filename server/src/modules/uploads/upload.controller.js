import { ApiError } from "../../utils/api-error.js";
import {
  abortUpload,
  completeUpload,
  createPartUrls,
  getUploadSession,
  getUploadedParts,
  listUploadSessions,
  startUpload,
} from "./upload.service.js";
import { validatePartNumbers, validateUploadInput } from "./upload.validation.js";

export async function initiateUpload(request, response) {
  const input = validateUploadInput(request.body);
  const idempotencyKey = request.get("idempotency-key") ?? null;
  if (idempotencyKey && !/^[a-f\d-]{36}$/i.test(idempotencyKey)) {
    throw new ApiError(400, "IDEMPOTENCY_KEY_INVALID", "Upload request identifier is invalid.");
  }
  const upload = await startUpload(request.auth.userId, input, idempotencyKey);
  response.status(201).json({ upload });
}

export async function listUploads(request, response) {
  const uploads = await listUploadSessions(request.auth.userId);
  response.status(200).json({ uploads });
}

export async function readUpload(request, response) {
  const upload = await getUploadSession(request.auth.userId, request.params.sessionId);
  response.status(200).json({ upload });
}

export async function listParts(request, response) {
  const parts = await getUploadedParts(request.auth.userId, request.params.sessionId);
  response.status(200).json({ parts });
}

export async function presignParts(request, response) {
  const upload = await getUploadSession(request.auth.userId, request.params.sessionId);
  const totalParts = Math.ceil(upload.fileSize / upload.chunkSize);
  const partNumbers = validatePartNumbers(request.body, totalParts);
  const result = await createPartUrls(request.auth.userId, request.params.sessionId, partNumbers);
  response.status(200).json(result);
}

export async function complete(request, response) {
  const file = await completeUpload(request.auth.userId, request.params.sessionId);
  response.status(200).json({ file });
}

export async function abort(request, response) {
  const result = await abortUpload(request.auth.userId, request.params.sessionId);
  response.status(200).json({ upload: result });
}

export function validateRouteId(request, _response, next) {
  if (!/^[a-f\d]{24}$/i.test(request.params.sessionId)) {
    return next(new ApiError(400, "UPLOAD_ID_INVALID", "Upload session identifier is invalid."));
  }
  return next();
}
