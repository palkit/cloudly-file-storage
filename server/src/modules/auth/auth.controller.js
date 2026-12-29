import { clearAuthCookie, setAuthCookie } from "./auth-cookie.js";
import {
  authenticateAccount,
  getAccountById,
  registerAccount,
} from "./auth.service.js";

export async function register(request, response) {
  const user = await registerAccount(request.body);
  setAuthCookie(response, user.id);
  response.status(201).json({ user });
}

export async function login(request, response) {
  const { user, userId } = await authenticateAccount(request.body);
  setAuthCookie(response, userId);
  response.status(200).json({ user });
}

export function logout(_request, response) {
  clearAuthCookie(response);
  response.status(200).json({ message: "Logged out." });
}

export async function getMe(request, response) {
  const user = await getAccountById(request.auth.userId);
  response.status(200).json({ user });
}
