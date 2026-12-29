import apiClient from "../../services/apiClient.js";

function getErrorMessage(error) {
  return error.response?.data?.error?.message ?? "Could not reach Cloudly. Check your connection and try again.";
}

async function requestUser(request) {
  try {
    const response = await request;
    return response.data.user;
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}

export function registerAccount({ name, email, password }) {
  return requestUser(apiClient.post("/api/auth/register", { name, email, password }));
}

export function loginAccount({ email, password }) {
  return requestUser(apiClient.post("/api/auth/login", { email, password }));
}

export function getCurrentUser() {
  return requestUser(apiClient.get("/api/auth/me"));
}

export async function logoutAccount() {
  try {
    await apiClient.post("/api/auth/logout");
  } catch (error) {
    throw new Error(getErrorMessage(error));
  }
}
