import apiClient from "./apiClient.js";

export async function getHealth() {
  const response = await apiClient.get("/api/health");
  return response.data;
}
