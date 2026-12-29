# Cloudly database design

MongoDB stores account identity, file metadata, multipart lifecycle, share policy, and download activity. Object bytes remain in private Cloudflare R2. Every owner operation filters by both resource ID and owner ID.

## Collections and indexes

### User

- `name`, normalized unique `email`, bcrypt `passwordHash` (excluded by default)
- `storageUsed`, `storageReserved`, `storageLimit` in bytes
- New account default `storageLimit`: 10 GiB (`10737418240` bytes), configurable with `USER_STORAGE_LIMIT_BYTES`
- timestamps
- unique `{ email: 1 }`

Invariant: `storageUsed + storageReserved <= storageLimit`. Reservation uses an atomic conditional `$expr` update inside a transaction, so concurrent starts cannot both spend the same remaining quota.

At API startup, an idempotent migration changes only users whose stored limit is the previous 500 MiB product default (or missing) to the configured limit. It updates no custom limit and leaves `storageUsed` and `storageReserved` unchanged. Reconciliation continues to repair only used/reserved counters and does not rewrite per-user limits.

### File

- `userId`, safe user-visible `originalName`, generated unique UUID-based `objectKey`, declared/reconciled `mimeType`, byte `size`
- nullable `folderId` reference; `null` means drive root
- `status`: `uploading | processing | ready | trashed | deleting | deleted | failed`; Trash keeps the R2 object and quota until permanent deletion
- `isStarred`: per-user favorite flag, default `false`
- `uploadDate`, timestamps
- unique `{ objectKey: 1 }`, `{ userId: 1, status: 1, uploadDate: -1 }`, `{ userId: 1, originalName: 1 }`

Only ready files can be shared or downloaded. `objectKey` is never returned by API serializers. Used quota counts ready/deleting file records until deletion finalizes.

### Folder

- `ownerId`, nullable `parentId`, display `name`, normalized sibling-uniqueness key `nameKey`, timestamps
- unique `{ ownerId: 1, parentId: 1, nameKey: 1 }`; listing index `{ ownerId: 1, parentId: 1, name: 1 }`
- Hierarchy is represented by parent references. Move operations walk the target ancestry and reject moving a folder under itself or a descendant. Deletion is limited to empty folders.

### UploadSession

- `userId`, `fileId`, nullable `folderId`, `objectKey`, R2 `r2UploadId`, original `fileName`, `fileSize`, and `chunkSize`
- `uploadedParts`: `{ partNumber, etag, size, updatedAt }`; server refreshes this from R2 ListParts
- `status`: `initiating | active | completing | completed | aborting | aborted | failed | expired`
- `reservationState`: `reserved | converted | released`
- `expiresAt`, `completedAt`, safe `failureCode`, timestamps
- indexes `{ userId: 1, status: 1, updatedAt: -1 }`, `{ fileId: 1, status: 1 }`, `{ expiresAt: 1 }`

There is no TTL deletion on this collection. Cleanup must first abort R2 multipart state and release quota. Refresh recovery asks the user to reselect the same local file and confirms exact filename and size.

### ShareLink

- `resourceType` (`file` or `folder`), one `fileId` or `folderId`, and `ownerId`
- unique hidden `tokenHash` (SHA-256 digest); raw token is returned only at creation
- hidden optional bcrypt `passwordHash`
- nullable `expiresAt`, `isActive`, `downloadCount`, nullable `maxDownloads`, `disabledAt`, timestamps
- indexes `{ ownerId: 1, createdAt: -1 }`, `{ fileId: 1, isActive: 1 }`, `{ folderId: 1, isActive: 1 }`

Existing ShareLink documents without `resourceType` are read as file shares through the schema default. Folder shares authorize only files whose current ancestor chain includes the shared root.

`maxDownloads` counts issued grants. One-time links set it to one; they do not claim a transfer completed.

### DownloadEvent

- `fileId`, optional `shareLinkId`, optional `grantId`, `ownerId`
- `type`: `grant_requested | client_reported_complete | grant_failed`
- `requestId`, `occurredAt`
- indexes by file/date, share/date, owner/date; unique partial `{ grantId: 1, type: 1 }` for idempotent completion reporting

A grant event means a URL was issued. `client_reported_complete` means the browser received the full blob and confirmed its byte size. It is a client signal, not an independent provider receipt.

## State and quota transactions

MongoDB transactions update User, File, and UploadSession together for reservation release, completion, and deletion. Transactions require a replica set (Atlas supports this). R2 operations happen outside transactions and use idempotent states with compensation/retry.

1. Start atomically increments `storageReserved`, creates File/UploadSession, then starts multipart upload.
2. Abort/expiry aborts R2 and moves the reservation to `released` once.
3. Completion sets File ready, changes `storageReserved -= size`, `storageUsed += verified size`, and marks the reservation `converted` once.
4. Moving a ready file to Trash changes metadata state only and revokes active links; restoring it returns it to ready. Permanent deletion claims `deleting`, removes the R2 object, then marks deleted and subtracts `storageUsed`.
5. The scheduler retries expired/ completing/deleting states and aggregates files plus reservation-bearing sessions to repair quota counters.

## Privacy and validation

Mongoose hides password/token hashes from default reads. Public file metadata never includes object keys or owner identifiers. Upload ETags and sizes in MongoDB are hints; completion refreshes R2 ListParts and checks expected contiguous layout plus HeadObject size. Route validation rejects malformed ObjectIds, oversized search strings, invalid sort/filter values, invalid dates, and invalid part numbers.
