import mongoose from "mongoose";

const folderSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  nameKey: { type: String, required: true, maxlength: 120 },
}, { timestamps: true });

folderSchema.index({ ownerId: 1, parentId: 1, nameKey: 1 }, { unique: true });
folderSchema.index({ ownerId: 1, parentId: 1, name: 1 });

const Folder = mongoose.model("Folder", folderSchema);
export default Folder;
