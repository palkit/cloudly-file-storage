import mongoose from "mongoose";

export async function connectToDatabase(uri) {
  if (!uri) return false;

  await mongoose.connect(uri);
  return true;
}

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

export async function disconnectFromDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
