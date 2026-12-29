import { ApiError } from "../../utils/api-error.js";
import User from "./user.model.js";

export async function getStorage(request, response) {
  const user = await User.findById(request.auth.userId).select("storageUsed storageReserved storageLimit");
  if (!user) throw new ApiError(401, "AUTH_UNAUTHORIZED", "Your session is no longer valid.");
  response.status(200).json({
    storage: {
      used: user.storageUsed,
      reserved: user.storageReserved,
      limit: user.storageLimit,
      available: Math.max(user.storageLimit - user.storageUsed - user.storageReserved, 0),
    },
  });
}
