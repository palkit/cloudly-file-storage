import mongoose from "mongoose";

const fileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    folderId: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    objectKey: { type: String, required: true, unique: true, trim: true },
    mimeType: { type: String, required: true, trim: true, maxlength: 255 },
    size: { type: Number, required: true, min: 0 },
    isStarred: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: ["uploading", "processing", "ready", "trashed", "deleting", "deleted", "failed"],
      default: "uploading",
      required: true,
    },
    uploadDate: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);

fileSchema.index({ userId: 1, status: 1, uploadDate: -1 });
fileSchema.index({ userId: 1, originalName: 1 });

const File = mongoose.model("File", fileSchema);

export default File;
