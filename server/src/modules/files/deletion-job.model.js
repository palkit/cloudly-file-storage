import mongoose from "mongoose";

const itemSchema = new mongoose.Schema({
  kind: { type: String, enum: ["file", "folder"], required: true },
  id: { type: mongoose.Schema.Types.ObjectId, required: true },
  state: { type: String, enum: ["pending", "done", "failed"], default: "pending" },
  attempts: { type: Number, default: 0 },
  error: { type: String, default: "" },
}, { _id: false });

const jobSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  mode: { type: String, enum: ["trash", "permanent"], required: true },
  items: { type: [itemSchema], required: true },
  state: { type: String, enum: ["queued", "running", "completed", "partial"], default: "queued", index: true },
  availableAt: { type: Date, default: Date.now, index: true },
  leaseUntil: Date,
  leaseToken: String,
  finishedAt: Date,
}, { timestamps: true });

jobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });
export default mongoose.model("DeletionJob", jobSchema);
