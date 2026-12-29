# Cloudly deployment preparation

This repository prepares deployment configuration; it does not create accounts, change settings, or deploy services.

## 1. MongoDB Atlas

1. Create a MongoDB Atlas cluster and database user in your account.
2. Allow network access from the API deployment. Prefer a restricted egress allowlist where available; do not leave broad access as a permanent production setting.
3. Copy the Atlas connection string into `MONGODB_URI` in the backend environment. The API needs a replica set because quota and lifecycle changes use transactions.
4. Confirm Render readiness at `/api/health/ready` after deployment.

Free cluster limits depend on the current Atlas offering and region. Check your Atlas project dashboard before choosing a production capacity.

## 2. Private Cloudflare R2 bucket

1. Create a bucket and keep public access disabled.
2. Create an R2 API token scoped to only the target bucket with object read/write permissions needed for multipart upload, listing, and delete.
3. Set backend variables `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_ENDPOINT`. Use endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` and keep it HTTPS.
4. R2 is S3-compatible; Cloudly configures AWS SDK v3 `S3Client` with region `auto`. A key or secret is never sent to the browser.
5. Run `npm run verify:r2-config` in `server/` to initialize and inspect the SDK setup without printing credentials or making an object request. This is not a live integration test.

### Bucket CORS

In the R2 bucket CORS settings, use exact origins for local development and the deployed frontend. Example shape (replace the deployed origin):

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:5173",
      "https://your-cloudly-app.vercel.app"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

`ETag` must be exposed so the browser can read each successful multipart PUT response. If an upload URL expires, the storage error response may not include CORS headers; the client should ask the API for a fresh URL on retry. Keep origins explicit and the bucket private. See the [R2 CORS guide](https://developers.cloudflare.com/r2/buckets/cors/).

### Incomplete multipart lifecycle

Add a bucket lifecycle rule to abort incomplete multipart uploads after one day. Cloudly's API scheduler also aborts expired sessions, but the rule protects against suspended or redeployed API instances. See [R2 object lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

## 3. Render API

`render.yaml` defines a Node web service rooted at `server/`, starts `npm start`, and uses `/api/health/ready` for health checks. It marks secrets and origins as `sync: false`; fill those in Render's environment UI when creating the Blueprint. Render supplies `PORT` at runtime; the server reads it.

Set:

- `CLIENT_ORIGIN` to the exact frontend origin. Comma-separated exact origins are supported for temporary staging if needed.
- `MONGODB_URI`, `JWT_SECRET` (random and at least 32 bytes), and the five R2 variables above.
- `NODE_ENV=production`, `AUTH_COOKIE_SECURE=true`, and `AUTH_COOKIE_SAME_SITE=none` when using separate Vercel and Render default domains.

Render's free web service can spin down after inactivity and has a cold start. It is suitable for a portfolio demo, not an always-on service. Cleanup and rate-limit memory are process-local; cleanup resumes on service start and R2 lifecycle rules provide backup multipart cleanup. See [Render health checks](https://render.com/docs/health-checks) and [free instance limitations](https://render.com/docs/free).

## 4. Vercel frontend

1. Import the Git repository and set project root to `client/`.
2. Use `npm run build` and output directory `dist` (Vite defaults).
3. Set build environment variable `VITE_API_URL` to the Render API origin, with no trailing path (for example `https://cloudly-api.onrender.com`).
4. Add the deployed Vercel origin to Render `CLIENT_ORIGIN` and the R2 bucket CORS `AllowedOrigins`.
5. `client/vercel.json` rewrites SPA routes such as `/dashboard`, `/files`, and `/s/:token` to `index.html`. See [Vercel's Vite guide](https://vercel.com/docs/frameworks/frontend/vite).

## 5. Cookie and CORS notes

The API uses credentialed CORS and an HttpOnly cookie. If frontend and API use unrelated default domains (`*.vercel.app` and `*.onrender.com`), they are cross-site. Production then requires `SameSite=None; Secure`, HTTPS, the exact frontend origin in CORS, and Axios `withCredentials: true`. Browser third-party-cookie policies can still block this arrangement.

For a more reliable production setup, attach custom HTTPS subdomains under the same registrable domain, such as `app.example.com` and `api.example.com`, and keep exact CORS origins. These hosts are same-site even though they are cross-origin. Validate cookie behavior in the browsers you support. Do not switch CORS to `*`; credentialed requests require explicit origins.

R2 browser traffic is separate and sends no API cookie. R2 bucket CORS must allow the frontend origin for direct PUT/GET and expose ETag.

## 6. Environment variables

Backend variables are listed in `server/.env.example`: `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `AUTH_COOKIE_SAME_SITE`, `AUTH_COOKIE_SECURE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`, `MAX_FILE_SIZE_BYTES`, `UPLOAD_CHUNK_SIZE_BYTES`, `USER_STORAGE_LIMIT_BYTES`, `UPLOAD_CONCURRENCY`, `PRESIGNED_URL_TTL_SECONDS`, `UPLOAD_SESSION_TTL_HOURS`, and `CLEANUP_INTERVAL_MS`. Client build variable: `VITE_API_URL`.

Never put backend values in `client/.env*` or commit actual secrets. Keep actual `server/.env` local and out of Git.

## 7. Run and verify

Local app: start API with `cd server && npm ci && npm run dev`; start client in another terminal with `cd client && npm ci && npm run dev`.

Before deployment, run `npm test`, `npm run verify:auth`, and `npm run verify:cloudly` in the server folder, then `npm test` and `npm run build` in the client folder. `verify:cloudly` mocks R2 and uses the configured MongoDB URI. These checks do not prove live R2 permissions, CORS, bucket policy, or real browser transfer behavior. Do a manual upload only after configuring R2 and CORS yourself.
