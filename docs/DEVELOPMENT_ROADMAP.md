# Cloudly development roadmap

## Phase status

- **Phase 1 — foundation and documentation: complete.** React/Vite, Redux Toolkit, Express ES modules, MongoDB connection, health checks, and initial architecture docs.
- **Phase 2 — models and authentication: complete.** User, File, UploadSession, ShareLink, and DownloadEvent schemas; cookie-based registration/login/logout/session restoration; protected routes and centralized errors.
- **Phase 3 — R2 integration: complete in code.** AWS SDK v3 S3-compatible client, lazy credential configuration, multipart, presigning, ListParts, HeadObject, abort, completion, and deletion operations. Real R2 was not called in local checks.
- **Phase 4 — multipart lifecycle: complete.** Configurable validation, transactional quota reservation, ownership checks, R2 part reconciliation, idempotent completion, abort, and compensation.
- **Phase 5 — resumable browser uploads: complete.** Redux upload queue, direct R2 PUTs without cookies, 3-part concurrency, byte progress, bounded retry, pause/cancel/resume, refresh discovery, and local file re-selection with exact name/size matching.
- **Phase 6 — file dashboard: complete.** Live dashboard and storage metrics, search/filter/sort/pagination, drag/drop, direct downloads, sharing controls, and deletion reconciliation.
- **Phase 7 — sharing/downloads: complete.** Hashed random share tokens, bcrypt passwords, expiry, revocation, grant limits, download authorization, and client-reported completion.
- **Phase 8 — analytics/cleanup: complete.** MongoDB aggregation analytics, quota counter reconciliation, expired multipart cleanup, interrupted completion/deletion recovery, and a simple in-process scheduler.
- **Phase 9 — testing/security/deployment preparation: complete.** Node built-in tests, mocked-R2 MongoDB lifecycle verifier, frontend build and Redux tests, Vercel/Render templates, CORS/lifecycle runbook, and updated docs.

## Configurable defaults

Maximum file 100 MiB, part size 10 MiB, user quota 10 GiB (configurable), maximum simultaneous part PUTs 3, presigned URL TTL 900 seconds, upload-session TTL 24 hours, cleanup interval 15 minutes. All are backend environment settings; client display values come from the safe `/api/config` endpoint.

## Remaining operational boundaries

- A real R2 bucket, API token, and browser CORS rule must be configured by the project owner.
- The in-process cleanup timer can pause during service sleep/redeploy. R2's incomplete multipart lifecycle rule provides provider-side backup cleanup.
- Public rate limits are process-local, suitable for this single-instance portfolio deployment. Multi-instance coordination needs shared storage.
- The API does not scan the whole R2 bucket for objects without matching metadata. Lifecycle reconciliation covers recorded upload/delete transitions; any manual orphan investigation should compare the private bucket inventory against MongoDB before removing objects.
- Browsers must allow the authentication cookie. Vercel and Render default domains are cross-site; custom HTTPS subdomains under one registrable domain are more reliable.
- The browser confirms downloaded bytes and their size, but download completion remains client-reported analytics.

See [deployment steps](DEPLOYMENT.md) and the [API contract](API_DESIGN.md) for the current implementation.
