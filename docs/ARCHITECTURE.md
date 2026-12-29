# Cloudly architecture

Cloudly is one React single-page app, one Express API, and a MongoDB database. Cloudflare R2 stores file objects. The browser transfers bytes directly to R2 through individual presigned multipart URLs; Express handles metadata and control requests only.

## Runtime components

- **Client (`client/`)**: React JavaScript and Vite. React Router owns `/dashboard`, `/files`, and `/s/:token`. Redux Toolkit stores auth and shared upload queue state. Axios uses cookie credentials for the API; a separate Axios instance with `withCredentials: false` handles R2 PUT/GET requests. Tailwind, Lucide, and React Hot Toast provide UI styling and feedback.
- **API (`server/`)**: Express ES modules with feature modules for auth, users, folders, files, uploads, sharing, and health. Routes apply auth, origin, parameter, and rate-limit middleware. Controllers validate request shapes and format responses. Services coordinate database transitions and storage.
- **MongoDB Atlas**: user, file, upload-session, share-link, and download-event metadata. File bytes and raw share tokens are never stored here. Replica-set transactions protect quota transitions.
- **Cloudflare R2**: private objects and active multipart parts, accessed with AWS SDK v3 (`region: auto`). Server-generated UUID object keys do not contain original filenames.

## Request flows

### Authentication

The API signs a JWT and returns it only in the `HttpOnly` `cloudly_access_token` cookie. Redux holds safe user metadata, never the token. On startup, the client calls `GET /api/auth/me`. Cookie-authenticated mutation requests also require an exact `Origin` in `CLIENT_ORIGIN`; CORS uses the same explicit allowlist and credentials.

### Folder organization and upload destination

Folders are owner-scoped MongoDB records linked by `parentId`; files keep a nullable `folderId`. Folder creation validates the parent owner. Moves validate the destination owner and walk ancestry to reject cycles. Folder deletion is allowed only when there are no child folders or non-deleted files. File deletion moves metadata to `trashed`, keeps the R2 object and used quota, and revokes active shares; restore returns it to `ready`, while permanent deletion removes the object and releases quota. File stars are stored as a per-user metadata flag. Possible duplicates are advisory metadata matches by name, size, and MIME type, not content hashes. The upload initiation request accepts an optional folder ID and writes it on both the file record and upload session while preserving quota reservation and direct-to-R2 multipart transfer.

### Preview

The authenticated preview endpoint checks ownership and R2 object size, then returns a short-lived inline presigned GET URL for raster images, PDF, browser video/audio, or plain text/CSV. Private object keys remain server-side. Images and browser media load directly from R2; text previews are capped at 2 MiB in the client. PDF cards use a lazy native browser PDF viewer targeting page one; unsupported formats show metadata and a download action. Preview grants are not counted as completed downloads.

### Bulk downloads

An authenticated folder manifest returns safe file metadata and relative folder paths for the requested owned folder subtree. The browser requests a normal download grant per file, streams each object from its short-lived R2 URL into a ZIP archive, verifies received size, and reports that file's completion. Multi-select uses the same archive path. The API never proxies file bytes or returns object keys.

### Upload

1. Browser posts filename, declared MIME type, and size to the authenticated upload API.
2. A MongoDB transaction conditionally reserves quota and writes File and UploadSession records. The backend starts R2 multipart upload and marks the session active; failures abort the R2 session when possible and release quota.
3. Backend presigns numbered `UploadPart` requests. Browser slices the selected file and uploads directly with at most three active PUTs. The R2 Axios instance sends no JWT cookies or API auth headers.
4. Pause aborts active browser requests and stops scheduling. Resume reselects a local file, checks the saved name and size, then reconciles R2 `ListParts` and sends only missing parts. ETags exposed by R2 CORS are retained as hints; completion trusts the server's fresh R2 listing.
5. Completion checks contiguous part numbers, expected part sizes, ETags, and final `HeadObject` size. A transaction marks File ready, converts reserved bytes to used bytes, and marks session complete. Idempotent state guards prevent double accounting.

### Download and share

Private and public download requests check ready metadata and R2 object size before issuing a short-lived `GetObject` URL with a safe Content-Disposition filename. Share tokens are SHA-256 digests in MongoDB; optional passwords are bcrypt hashes. Folder links recheck the live share, password, folder ancestry, file ownership, and file readiness on each contents, preview, or download request. Revocation blocks new access; an already issued R2 URL works until its short expiry. A browser reports completion only after its direct R2 blob response arrives and matches the expected size. The event is explicitly client-reported; URL issuance is only a grant.

## Consistency and cleanup

R2 and MongoDB do not share a transaction. Upload sessions track `initiating`, `active`, `completing`, and terminal states plus `reservationState`. If R2 completion succeeds before MongoDB finalization, the completion reconciler checks `HeadObject` and finishes the database transaction. If R2 deletion succeeds before metadata finalization, the deleting-file reconciler retries the idempotent delete and commits quota/link changes. An interval scheduler aborts expired multipart uploads, resumes completing sessions, retries deletions, and repairs quota counters from aggregate File and UploadSession state. It runs within the API process; sleeping or redeployed free-tier instances defer work until the next start. The app does not scan the whole bucket to find objects without database records; operator-led inventory comparison is safer for this small service.

## Security boundaries

- R2 bucket remains private; bucket credentials exist only in backend environment variables.
- All private queries scope resource and owner together. Public share responses expose only safe filename, size, MIME type, and upload date.
- Public share inspection and download requests use IP-based in-memory rate limits. A multi-instance deployment needs a shared rate-limit store for globally coordinated limits; this project deliberately has no Redis dependency.
- Filename, MIME type, size, IDs, part numbers, sort/filter parameters, password length, and expiry are validated server-side. Search text is escaped before regex use.
- File download URLs expire after 900 seconds by default. A revoked share blocks new grants; already issued URLs remain usable until expiry.
- Logs contain request IDs and safe operation codes. They omit credentials, passwords, signed query strings, and file contents.

## Repository structure

```text
client/src/{app,features,layouts,pages,routes,services}/
server/src/{config,middleware,modules,utils}/
server/tests/                 # Node built-in unit tests
server/scripts/               # local verification scripts; R2 is mocked in verify:cloudly
docs/                         # API, architecture, database, upload, deployment, roadmap
```

## Deployment shape

Vercel hosts the static SPA. Render hosts the API. Atlas hosts MongoDB metadata. R2 hosts private objects. `client/vercel.json` provides history fallback; `render.yaml` prepares a free Node web service with readiness health checks and non-synced secret variables. Deployment steps and cookie/CORS details are in [DEPLOYMENT.md](DEPLOYMENT.md). No remote deployment is performed by the application code or verification scripts.
