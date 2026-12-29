import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../../config/env.js";
import { assertR2Configured, getR2Client } from "../../config/r2-client.js";
import { ApiError } from "../../utils/api-error.js";

function mapStorageError(error) {
  const code = error?.name ?? error?.Code;
  if (code === "NoSuchKey" || code === "NotFound") {
    return new ApiError(404, "STORAGE_OBJECT_NOT_FOUND", "The stored file could not be found.");
  }
  if (code === "NoSuchUpload") {
    return new ApiError(404, "UPLOAD_NOT_FOUND", "The multipart upload is no longer available.");
  }
  if (code === "AccessDenied" || code === "InvalidAccessKeyId" || code === "SignatureDoesNotMatch") {
    return new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
  }
  return new ApiError(502, "STORAGE_OPERATION_FAILED", "The file storage operation could not be completed.");
}

function filenameDisposition(filename, disposition = "attachment") {
  const clean = String(filename ?? "download")
    .replace(/[\r\n\0]/g, "")
    .replace(/[\\/]/g, "_")
    .slice(0, 255) || "download";
  const asciiFallback = clean.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(clean).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function createR2Storage({ clientProvider = getR2Client, signer = getSignedUrl, bucket = () => env.r2BucketName } = {}) {
  async function send(command) {
    try {
      return await clientProvider().send(command);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw mapStorageError(error);
    }
  }

  return {
    assertConfigured: assertR2Configured,

    async initiateMultipart({ objectKey, mimeType }) {
      const result = await send(new CreateMultipartUploadCommand({
        Bucket: bucket(),
        Key: objectKey,
        ContentType: mimeType,
      }));
      if (!result.UploadId) throw new ApiError(502, "STORAGE_OPERATION_FAILED", "Storage did not return an upload session.");
      return result.UploadId;
    },

    async presignPart({ objectKey, uploadId, partNumber }) {
      try {
        return await signer(clientProvider(), new UploadPartCommand({
          Bucket: bucket(),
          Key: objectKey,
          UploadId: uploadId,
          PartNumber: partNumber,
        }), { expiresIn: env.presignedUrlTtlSeconds });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw mapStorageError(error);
      }
    },

    async listParts({ objectKey, uploadId }) {
      const parts = [];
      let marker;
      do {
        const response = await send(new ListPartsCommand({
          Bucket: bucket(),
          Key: objectKey,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }));
        for (const part of response.Parts ?? []) {
          parts.push({
            partNumber: part.PartNumber,
            etag: part.ETag,
            size: part.Size,
            updatedAt: part.LastModified ?? new Date(),
          });
        }
        marker = response.IsTruncated ? response.NextPartNumberMarker : undefined;
      } while (marker !== undefined);
      return parts;
    },

    async completeMultipart({ objectKey, uploadId, parts }) {
      return send(new CompleteMultipartUploadCommand({
        Bucket: bucket(),
        Key: objectKey,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: [...parts]
            .sort((left, right) => left.partNumber - right.partNumber)
            .map(({ partNumber, etag }) => ({ PartNumber: partNumber, ETag: etag })),
        },
      }));
    },

    async abortMultipart({ objectKey, uploadId }) {
      return send(new AbortMultipartUploadCommand({ Bucket: bucket(), Key: objectKey, UploadId: uploadId }));
    },

    async presignDownload({ objectKey, filename, mimeType }) {
      try {
        return await signer(clientProvider(), new GetObjectCommand({
          Bucket: bucket(),
          Key: objectKey,
          ResponseContentDisposition: filenameDisposition(filename),
          ...(mimeType ? { ResponseContentType: mimeType } : {}),
        }), { expiresIn: env.presignedUrlTtlSeconds });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw mapStorageError(error);
      }
    },

    async presignPreview({ objectKey, filename, mimeType }) {
      try {
        return await signer(clientProvider(), new GetObjectCommand({
          Bucket: bucket(),
          Key: objectKey,
          ResponseContentDisposition: filenameDisposition(filename, "inline"),
          ResponseContentType: mimeType,
        }), { expiresIn: env.presignedUrlTtlSeconds });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw mapStorageError(error);
      }
    },

    async headObject(objectKey) {
      const result = await send(new HeadObjectCommand({ Bucket: bucket(), Key: objectKey }));
      return {
        size: result.ContentLength,
        mimeType: result.ContentType ?? "application/octet-stream",
        etag: result.ETag ?? null,
        lastModified: result.LastModified ?? null,
      };
    },

    async deleteObject(objectKey) {
      return send(new DeleteObjectCommand({ Bucket: bucket(), Key: objectKey }));
    },
  };
}

export const r2Storage = createR2Storage();
