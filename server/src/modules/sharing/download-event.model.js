import mongoose from "mongoose";

const downloadEventSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "File",
      required: true,
    },
    shareLinkId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ShareLink",
      default: null,
    },
    grantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DownloadEvent",
      default: null,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["grant_requested", "client_reported_complete", "grant_failed"],
      required: true,
    },
    requestId: { type: String, default: null, maxlength: 100 },
    occurredAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: false },
);

downloadEventSchema.index({ fileId: 1, occurredAt: -1 });
downloadEventSchema.index({ shareLinkId: 1, occurredAt: -1 });
downloadEventSchema.index({ ownerId: 1, occurredAt: -1 });
downloadEventSchema.index(
  { grantId: 1, type: 1 },
  { unique: true, partialFilterExpression: { grantId: { $type: "objectId" } } },
);

const DownloadEvent = mongoose.model("DownloadEvent", downloadEventSchema);

export default DownloadEvent;
