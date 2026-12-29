import test from "node:test";
import assert from "node:assert/strict";
import User from "../src/modules/users/user.model.js";
import { DEFAULT_USER_STORAGE_LIMIT_BYTES, LEGACY_DEFAULT_USER_STORAGE_LIMIT_BYTES, env } from "../src/config/env.js";
import { migrateLegacyDefaultStorageLimits } from "../src/modules/users/storage-quota-migration.service.js";

test("the configurable default storage quota is 10 GiB", () => {
  assert.equal(DEFAULT_USER_STORAGE_LIMIT_BYTES, 10 * 1024 * 1024 * 1024);
  const user = new User({ name: "Quota Test", email: "quota@example.test", passwordHash: "not-a-real-password-hash" });
  assert.equal(user.storageLimit, env.userStorageLimitBytes);
  assert.equal(user.storageUsed, 0);
  assert.equal(user.storageReserved, 0);
});

test("legacy quota migration changes only default and missing limits", async (t) => {
  let filter;
  let update;
  t.mock.method(User, "updateMany", async (receivedFilter, receivedUpdate) => {
    filter = receivedFilter;
    update = receivedUpdate;
    return { modifiedCount: 2 };
  });

  assert.equal(await migrateLegacyDefaultStorageLimits(), 2);
  assert.deepEqual(filter, {
    $or: [
      { storageLimit: LEGACY_DEFAULT_USER_STORAGE_LIMIT_BYTES },
      { storageLimit: { $exists: false } },
    ],
  });
  assert.deepEqual(update, { $set: { storageLimit: env.userStorageLimitBytes } });
  assert.equal(Object.hasOwn(update.$set, "storageUsed"), false);
  assert.equal(Object.hasOwn(update.$set, "storageReserved"), false);
});
