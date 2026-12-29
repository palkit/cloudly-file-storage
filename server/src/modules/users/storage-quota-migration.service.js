import { env, LEGACY_DEFAULT_USER_STORAGE_LIMIT_BYTES } from "../../config/env.js";
import User from "./user.model.js";

export async function migrateLegacyDefaultStorageLimits() {
  const result = await User.updateMany(
    {
      $or: [
        { storageLimit: LEGACY_DEFAULT_USER_STORAGE_LIMIT_BYTES },
        { storageLimit: { $exists: false } },
      ],
    },
    { $set: { storageLimit: env.userStorageLimitBytes } },
  );
  return result.modifiedCount ?? result.nModified ?? 0;
}
