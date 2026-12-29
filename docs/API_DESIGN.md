# Cloudly API

All responses are JSON except direct browser-to-R2 transfers. Errors use `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. The API does not accept file bytes, store signed URLs, or return R2 keys. Private routes authenticate the HttpOnly JWT cookie and scope resources by owner.

## Health and public configuration

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness |
| GET | `/api/health/ready` | Readiness including MongoDB connection |
| GET | `/api/config` | Public upload limits and concurrency; no secret configuration |

## Authentication and storage

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Register and set the HttpOnly session cookie |
| POST | `/api/auth/login` | Sign in and set the session cookie |
| POST | `/api/auth/logout` | Clear the cookie |
| GET | `/api/auth/me` | Restore current session |
| GET | `/api/v1/users/me/storage` | Used, reserved, limit, and available bytes |

## Dashboard and files

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/dashboard` | File totals, quota, recent files, grant and completion totals |
| GET | `/api/v1/dashboard/analytics?days=14` | Daily download grants, top files, recent uploads (7–90 days) |
| GET | `/api/v1/files` | Owned ready files with `page`, `pageSize`, `search`, `type`, `sortBy`, `sortOrder` |
| GET | `/api/v1/files/starred` | List the signed-in user's starred files |
| GET | `/api/v1/files/trash` | List files in the signed-in user's Trash |
| GET | `/api/v1/files/duplicates` | Group possible duplicates by case-insensitive name, size, and MIME type |
| GET | `/api/v1/files/duplicates/check?name=...&size=...&mimeType=...` | Check for existing metadata matches before upload; does not compare file contents |
| GET | `/api/v1/files/:fileId` | Owned safe file metadata |
| PATCH | `/api/v1/files/:fileId/star` | Set an owned ready file's `isStarred` state |
| GET | `/api/v1/files/:fileId/activity` | File-level grants and client-reported completions |
| PATCH | `/api/v1/files/:fileId/location` | Move an owned ready file to a folder or the drive root |
| POST | `/api/v1/files/:fileId/preview` | Check ownership and return a short-lived inline preview URL for supported MIME types |
| DELETE | `/api/v1/files/:fileId` | Move a ready file to Trash and revoke its active share links; quota stays used |
| POST | `/api/v1/files/:fileId/restore` | Restore a trashed file to My Drive |
| DELETE | `/api/v1/files/:fileId/permanent` | Delete a trashed file's R2 object and release used quota |
| POST | `/api/v1/files/:fileId/download` | Validate file, head object, record grant, and return a short-lived GET URL |
| POST | `/api/v1/files/:fileId/downloads/:grantId/complete` | Idempotently record browser-confirmed transfer completion |

File query filters: `type=all|image|video|audio|document|other`, `sortBy=name|date|size`, `sortOrder=asc|desc`, and optional `folderId=root|<id>`. Without `folderId`, the legacy endpoint returns all owned files. Page size is 1–100. Safe metadata includes original name, MIME type, size, status, timestamps, and nullable folder ID; it omits object keys.

## Folders and drive search

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/folders?parentId=root|<id>` | List direct child folders; optional `search` filters names |
| GET | `/api/v1/folders?all=true` | List up to 500 owned folders for destination pickers |
| POST | `/api/v1/folders` | Create an owned folder; body has `name` and optional `parentId` |
| GET | `/api/v1/folders/:folderId` | Read owned folder metadata and breadcrumbs |
| GET | `/api/v1/folders/:folderId/download-manifest` | List safe metadata for ready files in the folder subtree, with relative archive paths |
| PATCH | `/api/v1/folders/:folderId` | Rename an owned folder |
| PATCH | `/api/v1/folders/:folderId/location` | Move a folder to an owned parent or the root; cycles are rejected |
| DELETE | `/api/v1/folders/:folderId` | Delete an empty folder; non-empty folders return `409 FOLDER_NOT_EMPTY` |
| GET | `/api/v1/drive/search?q=...` | Search owned file and folder names across the drive |

Folder IDs are owner-scoped. Upload initiation accepts optional `folderId`; the file metadata and upload session retain that destination while the browser still sends all bytes directly to R2.

## Multipart upload

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/uploads` | Validate metadata, reserve quota, create R2 multipart upload and records; accepts a UUID `Idempotency-Key` for safe request retries |
| GET | `/api/v1/uploads` | List the signed-in user's resumable sessions |
| GET | `/api/v1/uploads/:sessionId` | Read owned session metadata |
| GET | `/api/v1/uploads/:sessionId/parts` | Reconcile currently stored parts with R2 `ListParts` |
| POST | `/api/v1/uploads/:sessionId/parts/presign` | Presign a bounded list of part numbers |
| POST | `/api/v1/uploads/:sessionId/complete` | Verify R2 part numbers, ETags, sizes, complete and finalize idempotently |
| DELETE | `/api/v1/uploads/:sessionId` | Abort upload and release reservation safely |

Defaults are 100 MiB maximum file size, 10 MiB part size, 10 GiB account limit, three concurrent parts, 900-second URL expiry, and 24-hour upload-session expiry. `USER_STORAGE_LIMIT_BYTES` can override the account limit. The backend is authoritative. Part URLs are requested in batches no larger than configured concurrency. R2 `ListParts` is authoritative at resume and completion; browser state is a progress hint only.

## Sharing

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/v1/files/:fileId/shares` | Create a hashed-token link; optional password, expiry, and max grant count |
| GET | `/api/v1/files/:fileId/shares` | List owned links without returning raw tokens |
| POST | `/api/v1/folders/:folderId/shares` | Create a hashed-token link for the folder subtree |
| GET | `/api/v1/folders/:folderId/shares` | List links for an owned folder |
| GET | `/api/v1/shares?page=1&pageSize=20` | Paginate all links owned by the signed-in user with safe file/folder names; never returns raw tokens or token hashes |
| DELETE | `/api/v1/shares/:shareId` | Revoke an owned link |
| GET | `/api/v1/shared/:token` | Return safe file or folder metadata or generic unavailable response |
| POST | `/api/v1/shared/:token/contents` | Password-check and list a folder share's current folder, direct children, and files |
| POST | `/api/v1/shared/:token/download-manifest` | Password-check and list safe files beneath the current shared folder for ZIP download |
| POST | `/api/v1/shared/:token/preview` | Recheck link/password/scope and issue a short-lived inline URL |
| POST | `/api/v1/shared/:token/download` | Check link state/password/scope and issue a download grant; folder links include `fileId` |
| POST | `/api/v1/shared/:token/download-complete` | Record client-reported completion for a grant |

Password is submitted with each folder contents, preview, or download request; there is no independent unlock session. `oneTime: true` is a maximum of one issued file-download grant (not proof of completion). Failed public requests are rate-limited by IP in process memory. Tokens are random and only SHA-256 token digests are stored. Passwords use bcrypt. Expiry, revocation, file availability, folder ancestry, and grant limits are checked before issuing each new URL. Folder shares dynamically include ready files inside the shared subtree. Already issued R2 URLs remain valid until their short expiry.

## Trust and errors

Authenticated writes require an exact allowed `Origin`; CORS has explicit origins and credentials. Input validation uses allowlisted sort/filter values and bounded strings, numbers, IDs, and password lengths. Storage errors are mapped to safe codes without exposing provider responses. The API does not log credentials, share passwords, file contents, or presigned URL query strings.
