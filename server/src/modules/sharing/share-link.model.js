import mongoose from "mongoose";

const shareLinkSchema = new mongoose.Schema(
  {
    resourceType: { type: String, enum: ["file", "folder"], default: "file", required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: "File", default: null },
    folderId: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    tokenHash: { type: String, required: true, unique: true, select: false },
    passwordHash: { type: String, default: null, select: false },
    expiresAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true, required: true },
    downloadCount: { type: Number, min: 0, default: 0, required: true },
    maxDownloads: { type: Number, min: 1, default: null },
    disabledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

shareLinkSchema.index({ ownerId: 1, createdAt: -1 });
shareLinkSchema.index({ fileId: 1, isActive: 1 });
shareLinkSchema.index({ folderId: 1, isActive: 1 });

const ShareLink = mongoose.model("ShareLink", shareLinkSchema);

export default ShareLink;
