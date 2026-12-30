import axios from "axios";

const apiClient = axios.create({
  baseURL: "",
  timeout: 10_000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

export default apiClient;