import bcrypt from "bcrypt";
import User from "../users/user.model.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { validateLogin, validateRegistration } from "./auth.validation.js";

const PASSWORD_HASH_ROUNDS = 12;

export function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    storageUsed: user.storageUsed,
    storageReserved: user.storageReserved,
    storageLimit: user.storageLimit,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function registerAccount(payload) {
  const { name, email, password } = validateRegistration(payload);
  const existingUser = await User.exists({ email });
  if (existingUser) {
    throw new ApiError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists.");
  }

  const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
  try {
    const user = await User.create({
      name,
      email,
      passwordHash,
      storageUsed: 0,
      storageReserved: 0,
      storageLimit: env.userStorageLimitBytes,
    });
    return toPublicUser(user);
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists.");
    }
    throw error;
  }
}

export async function authenticateAccount(payload) {
  const { email, password } = validateLogin(payload);
  const user = await User.findOne({ email }).select("+passwordHash");
  const matches = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!matches) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  return { user: toPublicUser(user), userId: String(user._id) };
}

export async function getAccountById(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(401, "AUTH_UNAUTHORIZED", "Your session is no longer valid. Please sign in again.");
  }

  return toPublicUser(user);
}
