import mongoose from "mongoose";
import { env } from "../../config/env.js";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    storageUsed: {
      type: Number,
      min: 0,
      default: 0,
      required: true,
    },
    storageReserved: {
      type: Number,
      min: 0,
      default: 0,
      required: true,
    },
    storageLimit: {
      type: Number,
      min: 0,
      default: () => env.userStorageLimitBytes,
      required: true,
    },
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);

export default User;
