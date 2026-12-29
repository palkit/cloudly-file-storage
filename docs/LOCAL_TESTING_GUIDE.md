# Cloudly local testing guide

This guide runs the existing app locally against MongoDB and a **private** Cloudflare R2 bucket. It does not upload file bytes through Express.

## 1. Configure local environments

Use Node.js and npm. The backend needs a MongoDB replica set because upload quota changes use transactions. MongoDB Atlas works; a standalone local `mongod` does not support these transactions.

Create `server/.env` from `server/.env.example` if it does not exist. If it already exists, preserve it and fill in the missing settings; do not replace it. Example values below are placeholders, not credentials:

```dotenv
NODE_ENV=development
PORT=5001
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb+srv://<db-user>:<url-encoded-password>@<cluster-host>/<database>?retryWrites=true&w=majority
JWT_SECRET=replace-with-your-own-random-secret-at-least-32-characters
JWT_EXPIRES_IN=7d
AUTH_COOKIE_SAME_SITE=lax
AUTH_COOKIE_SECURE=false

R2_ACCOUNT_ID=<account-id>
R2_ACCESS_KEY_ID=<bucket-scoped-token-access-key-id>
R2_SECRET_ACCESS_KEY=<bucket-scoped-token-secret>
R2_BUCKET_NAME=<private-bucket-name>
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com

MAX_FILE_SIZE_BYTES=104857600
UPLOAD_CHUNK_SIZE_BYTES=10485760
USER_STORAGE_LIMIT_BYTES=10737418240
UPLOAD_CONCURRENCY=3
PRESIGNED_URL_TTL_SECONDS=900
UPLOAD_SESSION_TTL_HOURS=24
CLEANUP_INTERVAL_MS=900000
```

`JWT_SECRET` must be at least 32 characters. Keep every `R2_*` value in the backend environment only. Create `client/.env.local` from `client/.env.example` if needed, with:

```dotenv
VITE_API_URL=http://localhost:5001
```

Open the app using `localhost` consistently. If you use `127.0.0.1` instead, update `CLIENT_ORIGIN` and the R2 CORS origin to that exact origin too.

The default quota is 10 GiB (`10737418240` bytes). On backend startup, Cloudly updates accounts that still have the old 500 MiB default, changing only `storageLimit`; used and reserved bytes stay intact. Custom limits are preserved. If your actual `server/.env` explicitly sets `USER_STORAGE_LIMIT_BYTES` to another value, change that setting yourself to `10737418240` to use 10 GiB. This guide does not replace your environment file.

## 2. Set up private R2 and browser CORS

1. In Cloudflare, create a bucket and keep public access disabled.
2. Create an R2 API token with Object Read & Write access scoped to this bucket. Put its access key ID and secret in `server/.env` only. Set the account ID, bucket name, and HTTPS S3 endpoint as above. Cloudly’s S3 client uses region `auto`.
3. Open that bucket’s **Settings → CORS Policy** and add this rule:

```json
[
  {
    "AllowedOrigins": ["http://localhost:5173"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

The origin must match exactly, including scheme and port, and must not have a trailing slash. `ETag` must be exposed so the browser can finish multipart uploads. If DevTools’ failed `OPTIONS` request lists additional `Access-Control-Request-Headers`, allow those exact headers too. Cloudflare notes that CORS changes can take about 30 seconds to propagate. See [Cloudflare R2 CORS](https://developers.cloudflare.com/r2/buckets/cors/) and [R2 S3-compatible API setup](https://developers.cloudflare.com/r2/get-started/s3/).

## 3. Start Cloudly

In terminal 1:

```sh
cd server
npm ci
npm run dev
```

In terminal 2:

```sh
cd client
npm ci
npm run dev
```

Open `http://localhost:5173`. Check `http://localhost:5001/api/health` for the API process and `http://localhost:5001/api/health/ready` for MongoDB readiness (`200` and `ready`). `GET /api/config` returns the safe upload limits the client uses; it does not expose R2 credentials.

## 4. Manual end-to-end checks

Use a throwaway account and non-sensitive test files. A file under 10 MiB checks a single-part upload; a file around 25 MiB checks multiple 10 MiB parts. The configured maximum is 100 MiB per file.

1. **Register and sign in:** open `/register`, create a throwaway account, then use `/login`. Confirm the dashboard opens. Refresh and check the session is restored. Log out and confirm a protected page returns to login.
2. **Create folders and albums:** open `/files`, create a folder and a nested folder, and open them through the breadcrumb. Upload a few image files into one folder. Confirm its image count appears and its grid shows image thumbnails. Rename and move a folder; confirm its files remain in that folder. A folder must be empty before it can be deleted.
3. **Upload a small file:** from the root or a chosen folder, choose **Upload files** or drag a file into the drop zone. Confirm the expanded upload queue opens automatically, the file appears in that destination without refreshing, and the completed queue entry clears itself after a short delay. Open a supported image, PDF, video, audio, or small text/CSV file to check its preview. Unsupported formats should offer download.
4. **Upload multipart data:** upload a file larger than 10 MiB. Confirm the queue completes. In DevTools → Network, part `PUT` requests should go directly to the R2 host; API requests use the app session, R2 requests do not.
5. **Pause, resume, and retry:** start another large upload, pause it from the upload queue, then resume. Confirm it finishes. If a part fails, fix the cause and use Retry; the server should issue fresh presigned URLs and reconcile existing R2 parts.
6. **Recover after refresh:** start a large upload and refresh while active. In the restored queue, select the original local file. Cloudly checks its exact name and size, asks R2 for uploaded-part state, and uploads missing parts. A different name or size should be rejected.
7. **Download:** use a file’s download action. Confirm the saved content and size match the original. Dashboard grant and completed-download counts are separate.
8. **Download a folder or selection:** open a folder and click **Download folder ZIP** to include its ready files and nested folders. Back in a file listing, select one or more file checkboxes and choose **Download selected ZIP**. Confirm the ZIP opens and contains the expected folder paths and files. Cloudly downloads each object directly from R2, verifies its size, and reports that file’s completion before adding it to the ZIP.
9. **Share a file or folder:** create a link from a file or folder’s share action. Add a password and expiry if desired. Copy the tokenized URL when it is first shown and open it in a private window. For a folder link, browse into a child folder and download one of its files. Check a wrong password is rejected; with the right password, preview/download works. Revoke the link and check it cannot grant new access. Previously issued R2 URLs remain valid until their short expiry.
10. **Trash, restore, permanent delete:** move a test file to Trash and confirm it leaves My Drive, its active share links are revoked, and its R2 object and used quota remain. Restore it and confirm it returns to My Drive. Move it to Trash again, permanently delete it, then verify the R2 object and MongoDB file record state and confirm used quota decreases. Empty folder deletion remains immediate; folders with files or child folders are rejected.
11. **Starred and duplicates:** star a file and confirm it appears under `/starred`; unstar it and confirm it disappears. Upload a file with the same name, size, and type and confirm Cloudly asks before uploading another copy. If accepted, it is stored as another file. Open `/duplicates`, review the possible match group, then move an extra copy to Trash. These matches are metadata based; files with different names are not detected as duplicates even when their contents match.

### Routes used by these checks

| Method and route | Purpose |
| --- | --- |
| `GET /api/health`, `GET /api/health/ready`, `GET /api/config` | API health, database readiness, safe upload config |
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Account and session |
| `GET /api/v1/users/me/storage` | Current quota values |
| `GET /api/v1/dashboard`, `GET /api/v1/dashboard/analytics?days=14` | Dashboard totals and download activity |
| `GET /api/v1/files`, `GET /api/v1/files/:fileId`, `GET /api/v1/files/:fileId/activity` | List, inspect, and view activity for owned files |
| `GET /api/v1/folders?parentId=root`, `POST /api/v1/folders`, `GET /api/v1/folders/:folderId`, `PATCH /api/v1/folders/:folderId`, `PATCH /api/v1/folders/:folderId/location`, `DELETE /api/v1/folders/:folderId` | List, create, inspect, rename, move, and delete empty folders |
| `GET /api/v1/folders/:folderId/download-manifest`, `POST /api/v1/shared/:token/download-manifest` | Get safe metadata and nested paths for an owned or shared folder ZIP |
| `GET /api/v1/drive/search?q=...` | Search file and folder names across the drive |
| `POST /api/v1/uploads`, `GET /api/v1/uploads` | Start an upload (POST includes an `Idempotency-Key` UUID header) and restore active sessions |
| `GET /api/v1/uploads/:sessionId`, `GET /api/v1/uploads/:sessionId/parts` | Inspect a session and reconcile R2 parts |
| `POST /api/v1/uploads/:sessionId/parts/presign` | Get part PUT URLs |
| `POST /api/v1/uploads/:sessionId/complete`, `DELETE /api/v1/uploads/:sessionId` | Finish or cancel an upload |
| `POST /api/v1/files/:fileId/download`, `POST /api/v1/files/:fileId/downloads/:grantId/complete` | Private download grant and completion report |
| `POST /api/v1/files/:fileId/preview`, `PATCH /api/v1/files/:fileId/location` | Preview supported files and move an owned file |
| `DELETE /api/v1/files/:fileId`, `POST /api/v1/files/:fileId/restore`, `DELETE /api/v1/files/:fileId/permanent` | Move to Trash, restore, or permanently delete an owned file |
| `GET /api/v1/files/starred`, `PATCH /api/v1/files/:fileId/star` | List and change starred state |
| `GET /api/v1/files/duplicates`, `GET /api/v1/files/duplicates/check?name=...&size=...&mimeType=...` | List possible duplicate groups and check upload metadata matches |
| `POST /api/v1/files/:fileId/shares`, `GET /api/v1/files/:fileId/shares`, `DELETE /api/v1/shares/:shareId` | Create, list, and revoke share links |
| `POST /api/v1/folders/:folderId/shares`, `GET /api/v1/folders/:folderId/shares` | Create and list folder share links |
| `GET /api/v1/shared/:token`, `POST /api/v1/shared/:token/contents`, `POST /api/v1/shared/:token/preview`, `POST /api/v1/shared/:token/download`, `POST /api/v1/shared/:token/download-complete` | Public share info, folder browsing, preview, download grant, and completion report |

Private routes require the HttpOnly session cookie. The browser sends file bytes directly to presigned R2 URLs; those requests do not use these API routes or the session cookie.

## 5. Verify quota in MongoDB

Cloudly also returns current quota at `GET /api/v1/users/me/storage`: `storage.used`, `storage.reserved`, `storage.limit`, and `storage.available`. In MongoDB Atlas Data Explorer, find your test account in `users` and inspect `storageUsed`, `storageReserved`, and `storageLimit`.

For `mongosh`, select your Cloudly database and use your test email:

```js
const user = db.users.findOne(
  { email: "<test-account-email>" },
  { email: 1, storageUsed: 1, storageReserved: 1, storageLimit: 1 }
);
user

db.files.find(
  { userId: user._id },
  { originalName: 1, size: 1, status: 1, uploadDate: 1 }
).sort({ uploadDate: -1 })

db.uploadsessions.find(
  { userId: user._id },
  { fileName: 1, fileSize: 1, status: 1, reservationState: 1, expiresAt: 1 }
).sort({ createdAt: -1 })
```

Expected limit: 10 GiB (`10737418240` bytes), unless overridden by `USER_STORAGE_LIMIT_BYTES`. While upload is active, the file size is added to `storageReserved`; after completion, reserved decreases and `storageUsed` increases by that size. Cancelling an active upload releases the reservation. Deleting a stored file reduces used storage after R2 deletion succeeds. Repeating completion or deletion should not double-change quota.

## 6. Common errors

- **`No Access-Control-Allow-Origin` / failed `OPTIONS` / `net::ERR_FAILED`:** check the CORS rule on the bucket named by `R2_BUCKET_NAME`, exact `http://localhost:5173` origin, `PUT` method, and requested headers. Allow the browser’s requested headers and wait about 30 seconds after saving. Never share a full presigned URL from DevTools because its query string is temporary authorization.
- **Upload reports missing ETag:** add `ETag` to `ExposeHeaders` in the bucket CORS rule.
- **API says storage is not configured, or R2 returns access denied:** check the five backend-only `R2_*` values, HTTPS endpoint/account ID, bucket name, and token scope. Do not put keys in client env or paste them into logs.
- **Presigned URL expired / intermittent R2 403:** URLs expire after `PRESIGNED_URL_TTL_SECONDS` (900 seconds by default). Retry the upload so Cloudly requests a fresh part URL. Do not reuse an old URL.
- **Login appears to succeed but protected calls fail:** use `localhost` for both tabs and API, set `CLIENT_ORIGIN=http://localhost:5173`, and keep local cookies at `AUTH_COOKIE_SAME_SITE=lax` and `AUTH_COOKIE_SECURE=false`. A `Secure` cookie will not work over local HTTP.
- **Readiness is `503`, transaction errors, or registration/upload fails in MongoDB:** check `MONGODB_URI` and database connectivity. Use Atlas or a local replica set, not a standalone MongoDB process.
- **Quota still displays a smaller limit:** check whether `server/.env` overrides `USER_STORAGE_LIMIT_BYTES`. Update that variable to `10737418240` if needed, then restart the backend. Startup migration only replaces records at the prior 500 MiB default and preserves used/reserved values and custom limits.
- **Upload fails before reaching R2:** check the backend terminal and API response for quota limit, 100 MiB file limit, invalid metadata, or expired/aborted session. A non-final multipart part must be at least 5 MiB; Cloudly’s default chunk is 10 MiB.

Never share credentials, cookies, or complete presigned URLs when asking for help. For R2 failures, the browser’s `OPTIONS` request and response headers are usually enough to diagnose CORS.
