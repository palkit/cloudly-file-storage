# Upload, resume, sharing, and download flows

## Multipart upload lifecycle

1. The signed-in browser submits filename, MIME type, byte size, and an optional owned destination `folderId` to `POST /api/v1/uploads`. Omit `folderId` or send `null` for the drive root. It rejects obvious invalid sizes before making the request; the backend validates again.
2. A MongoDB transaction atomically reserves the full size under the user's quota and creates an `uploading` File plus `initiating` UploadSession with a server-generated UUID object key. The browser supplies a UUID idempotency key so retries of the same start request return its existing session. The backend creates the R2 multipart upload and marks the session active. If storage setup fails, it attempts to abort R2 and releases the reservation.
3. The API returns the session ID, configured chunk size, name, size, destination folder, and safe status. It returns no credentials or object key. The destination is stored on the File and UploadSession so a resumed upload keeps the same destination.
4. The client slices the File into 10 MiB pieces (only the last piece may be smaller), asks for presigned URLs for at most three part numbers, and sends PUT requests directly to R2. A separate Axios instance has `withCredentials: false`; no JWT cookie or API auth header goes to R2.
5. Progress uses Axios upload callbacks plus completed part sizes. Transient failures retry at most three times with exponential delays. Pause stops new work and aborts active browser requests. Cancel asks the backend to abort R2 and release quota.
6. On resume, the browser reselects the original local file. The UI checks its exact filename and size against the API session. It then fetches actual R2 `ListParts` state and uploads only missing parts. Redux progress is not used as authority.
7. On completion, the server reloads R2 parts and checks all expected part numbers, ETags, and exact sizes. It completes the R2 upload, checks final `HeadObject` size, and uses a MongoDB transaction to mark File ready, convert reserved quota to used quota, and mark UploadSession completed. Repeated completion returns the existing file without counting quota twice.
8. If R2 completion succeeds but metadata finalization fails, the session remains `completing`; the next completion or periodic reconciler uses `HeadObject` to finish safely. Expired sessions are aborted and released. The scheduler also repairs user quota counters from file/session records.

## Important upload behavior

- Zero-byte files, invalid names/MIME types, files above the configured maximum, out-of-range part numbers, and unowned sessions are rejected.
- Browser ETags are useful for display but cannot authorize completion. The server's `ListParts` is authoritative.
- Replacing an already uploaded part is safe because the server completes with the latest R2 ETag returned by ListParts.
- On refresh, active sessions appear in the upload queue as needing file re-selection. Cloudly checks name and size; same-name/same-size content identity is not cryptographically fingerprinted.
- S3 multipart requires all nonfinal parts to meet the provider minimum (5 MiB). Cloudly's 10 MiB configured chunk size satisfies that constraint.
- Express does not receive or buffer any upload bytes.
- Moving a ready file uses `PATCH /api/v1/files/:fileId/location`. Folder moves use `PATCH /api/v1/folders/:folderId/location`; the server checks ownership and prevents moving a folder beneath itself or a descendant.

## Private download flow

1. The browser requests a grant from the authenticated API.
2. The API checks file ownership and ready state, verifies object metadata with HeadObject, records `grant_requested`, and returns a short-lived presigned GET URL with sanitized Content-Disposition.
3. A separate cookie-free R2 Axios request reads the file as a Blob. After the browser confirms the received size matches, it triggers the local download and reports the grant as complete. Failed transfers are not marked complete.

For previews, the authenticated browser requests `POST /api/v1/files/:fileId/preview`. The backend allows a short list of safe browser formats and returns a short-lived inline URL. Unsupported formats remain downloadable. Text and CSV previews are limited to small files in the browser.

## Folder and selected ZIP downloads

The authenticated folder manifest at `GET /api/v1/folders/:folderId/download-manifest` returns safe metadata and relative paths for ready files in that owned subtree. The browser asks for a normal download grant per file, streams each short-lived R2 GET response directly into a ZIP, verifies its byte size, and reports completion. Selected file downloads use the same flow. A public folder share has a password-checked `POST /api/v1/shared/:token/download-manifest` endpoint and rechecks folder ancestry before returning the manifest. The API never proxies file bytes or exposes object keys.

## Public share flow

1. Owner creates a file share with `POST /api/v1/files/:fileId/shares` or a folder share with `POST /api/v1/folders/:folderId/shares`. Cloudly generates a high-entropy random token and stores only its SHA-256 digest. Optional passwords use bcrypt. Expiry and maximum grant count are persisted.
2. Visitor loads `/s/:token`; the API returns only safe file or shared-root information. Folder visitors can browse descendants with `POST /api/v1/shared/:token/contents`. Invalid, expired, revoked, exhausted, or unavailable links return a generic unavailable result.
3. Visitor requests a preview or download with the optional password. For folder shares, each requested file is checked to remain under the shared folder. The server checks current share state and atomically claims a download grant (for a one-time file link this is at most one), then returns a short-lived R2 URL.
4. After a complete Blob response with matching byte size, the page reports client completion. Link revocation blocks new grants. An already issued URL can work until its 15-minute expiry.

Public share info and download requests are rate-limited by IP in process memory. For deployments with multiple server instances, use an external shared limiter before increasing instance count.

## R2 browser CORS

Add a bucket CORS rule with exact frontend origins, `PUT`, `GET`, and `HEAD` methods, request headers needed for the browser upload (at minimum `Content-Type`), and `ETag` exposed to JavaScript. Do not use `*` as the allowed origin. See [deployment instructions](DEPLOYMENT.md) for the JSON shape and notes.
