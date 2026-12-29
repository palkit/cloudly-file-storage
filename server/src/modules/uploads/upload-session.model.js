import mongoose from "mongoose";

const uploadedPartSchema = new mongoose.Schema(
  {
    partNumber: { type: Number, required: true, min: 1, max: 10000 },
    etag: { type: String, required: true, trim: true },
    size: { type: Number, required: true, min: 0 },
    updatedAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false },
);

const uploadSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "File",
      required: true,
    },
    folderId: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null },
    objectKey: { type: String, required: true, trim: true },
    r2UploadId: { type: String, default: null, trim: true },
    idempotencyKey: { type: String, default: null, select: false, maxlength: 80 },
    fileName: { type: String, required: true, trim: true, maxlength: 255 },
    fileSize: { type: Number, required: true, min: 1 },
    chunkSize: { type: Number, required: true, min: 1 },
    uploadedParts: { type: [uploadedPartSchema], default: [] },
    status: {
      type: String,
      enum: ["initiating", "active", "completing", "completed", "aborting", "aborted", "failed", "expired"],
      default: "initiating",
      required: true,
    },
    reservationState: {
      type: String,
      enum: ["reserved", "converted", "released"],
      default: "reserved",
      required: true,
    },
    expiresAt: { type: Date, default: null },
    failureCode: { type: String, default: null, maxlength: 80 },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

uploadSessionSchema.index({ userId: 1, status: 1, updatedAt: -1 });
uploadSessionSchema.index({ fileId: 1, status: 1 });
uploadSessionSchema.index({ expiresAt: 1 });
uploadSessionSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const UploadSession = mongoose.model("UploadSession", uploadSessionSchema);

export default UploadSession;
