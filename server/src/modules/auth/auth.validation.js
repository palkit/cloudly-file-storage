import { ApiError } from "../../utils/api-error.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readEmail(value) {
  if (typeof value !== "string") {
    throw new ApiError(400, "EMAIL_REQUIRED", "Enter a valid email address.");
  }

  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ApiError(400, "EMAIL_INVALID", "Enter a valid email address.");
  }

  return email;
}

export function validateRegistration(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new ApiError(400, "NAME_INVALID", "Name must be between 2 and 80 characters.");
  }

  const email = readEmail(body.email);
  const password = body.password;
  const passwordBytes = typeof password === "string" ? Buffer.byteLength(password, "utf8") : 0;
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    passwordBytes > 72 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    throw new ApiError(
      400,
      "PASSWORD_WEAK",
      "Password must be at least 8 characters, include a letter and a number, and fit within 72 UTF-8 bytes.",
    );
  }

  return { name, email, password };
}

export function validateLogin(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  const email = readEmail(body.email);
  const password = body.password;
  if (typeof password !== "string" || password.length === 0 || Buffer.byteLength(password, "utf8") > 72) {
    throw new ApiError(400, "PASSWORD_REQUIRED", "Enter your password.");
  }

  return { email, password };
}
