import { configureStore } from "@reduxjs/toolkit";
import appReducer from "../features/app/appSlice.js";
import authReducer from "../features/auth/authSlice.js";
import uploadReducer from "../features/uploads/uploadSlice.js";

export const store = configureStore({
  reducer: {
    app: appReducer,
    auth: authReducer,
    uploads: uploadReducer,
  },
});
