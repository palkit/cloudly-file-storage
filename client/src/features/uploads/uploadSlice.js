import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  items: [],
  config: { maxFileSizeBytes: 104857600, chunkSizeBytes: 10485760, concurrency: 3 },
};

const uploadSlice = createSlice({
  name: "uploads",
  initialState,
  reducers: {
    setUploadConfig(state, action) { state.config = { ...state.config, ...action.payload }; },
    uploadAdded(state, action) { state.items.unshift(action.payload); },
    uploadPatched(state, action) {
      const item = state.items.find((entry) => entry.id === action.payload.id);
      if (item) Object.assign(item, action.payload.patch);
    },
    uploadRemoved(state, action) { state.items = state.items.filter((item) => item.id !== action.payload); },
    uploadsRestored(state, action) {
      const existing = new Set(state.items.map((item) => item.sessionId).filter(Boolean));
      for (const item of action.payload) if (!existing.has(item.sessionId)) state.items.push(item);
    },
  },
});

export const { setUploadConfig, uploadAdded, uploadPatched, uploadRemoved, uploadsRestored } = uploadSlice.actions;
export default uploadSlice.reducer;
