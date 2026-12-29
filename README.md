# Cloudly

Cloudly is a full-stack cloud drive and secure file-sharing portfolio app. It uses React, Redux Toolkit, Vite, Express, MongoDB, and Cloudflare R2. The browser sends file bytes directly to R2 using short-lived S3-compatible multipart URLs; MongoDB stores metadata and lifecycle state only.

## Features

- Cookie-based registration, login, logout, and session restoration.
- Protected dashboard with real storage and download analytics.
- Multipart uploads with a 100 MiB file limit, 10 MiB parts, three concurrent part requests, bounded retries, pause, resume, cancel, and refresh recovery.
- Owner-scoped file search, filtering, sorting, pagination, download, sharing, and deletion.
- Nested folders, breadcrumbs, grid/list layouts, folder-safe moves, photo counts, uploads into selected folders, and folder-subtree ZIP downloads.
- Multi-select file downloads as ZIP archives; archive parts stream from R2 directly in the browser and keep the regular download grant/completion tracking.
- Lazy image/PDF thumbnails and authenticated short-lived previews for images, PDF, video, audio, and small plain-text files.
- Password-protected, expiring, revocable, and one-grant share links.
- Folder subtree sharing with nested public browsing and per-request scope checks.
- Atomic storage reservations, idempotent quota transitions, stale-session cleanup, and periodic reconciliation.
- 10 GiB configurable default quota, with a safe startup migration for users still on the previous default.
- Vercel and Render deployment templates. No deployment or external service changes are performed by this repository.

## Requirements and local run

Use Node.js 20.19+ or 22.12+ and npm. MongoDB must be a replica set; MongoDB Atlas is suitable because quota and lifecycle updates use transactions. Create the private R2 bucket and API token yourself, then set backend values in `server/.env`.

Keep existing `server/.env` and `client/.env.local` files. For a new checkout, copy the example files and fill placeholders locally; never commit real values.

```sh
cd server
npm ci
npm run dev
```

```sh
cd client
npm ci
npm run dev
```

The API defaults to `http://localhost:5001` and Vite to `http://localhost:5173`. `client/.env.example` contains the local API base URL. Liveness is `/api/health`, readiness is `/api/health/ready`, and safe upload settings are exposed at `/api/config`.

## Verification

```sh
cd server
npm test
npm run verify:auth
npm run verify:cloudly
npm run verify:r2-config
```

```sh
cd client
npm test
npm run build
```

`verify:cloudly` uses real MongoDB transactions with mocked R2 methods. It does not contact R2. `verify:r2-config` initializes the SDK client locally and does not make a storage request or print credentials. No live R2 upload has been run as part of these checks.

## Routes

- `/` product landing page
- `/register`, `/login`
- `/dashboard` storage and analytics overview
- `/files` upload zone and file management
- `/s/:token` public share page

See [API design](docs/API_DESIGN.md), [architecture](docs/ARCHITECTURE.md), [database design](docs/DATABASE_DESIGN.md), [upload flow](docs/UPLOAD_FLOW.md), [deployment steps](docs/DEPLOYMENT.md), and the [development roadmap](docs/DEVELOPMENT_ROADMAP.md).
