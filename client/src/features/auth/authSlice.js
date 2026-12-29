import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { getCurrentUser } from "./authService.js";

export const fetchCurrentUser = createAsyncThunk("auth/fetchCurrentUser", async () => {
  return getCurrentUser();
});

const authSlice = createSlice({
  name: "auth",
  initialState: {
    user: null,
    status: "loading",
    loading: false,
    error: null,
  },
  reducers: {
    authRequestStarted(state) {
      state.loading = true;
      state.error = null;
    },
    setAuthenticatedUser(state, action) {
      state.user = action.payload;
      state.status = "authenticated";
      state.loading = false;
      state.error = null;
    },
    setAuthError(state, action) {
      state.loading = false;
      state.error = action.payload;
    },
    clearAuthentication(state) {
      state.user = null;
      state.status = "unauthenticated";
      state.loading = false;
      state.error = null;
    },
  },
  extraReducers(builder) {
    builder
      .addCase(fetchCurrentUser.pending, (state) => {
        state.status = "loading";
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = "authenticated";
        state.loading = false;
        state.error = null;
      })
      .addCase(fetchCurrentUser.rejected, (state) => {
        state.user = null;
        state.status = "unauthenticated";
        state.loading = false;
        state.error = null;
      });
  },
});

export const {
  authRequestStarted,
  clearAuthentication,
  setAuthenticatedUser,
  setAuthError,
} = authSlice.actions;
export default authSlice.reducer;
