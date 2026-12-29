import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";

const TOKEN_ISSUER = "cloudly-api";
const TOKEN_AUDIENCE = "cloudly-client";

function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: env.authCookieSecure,
    sameSite: env.authCookieSameSite,
    path: "/",
  };
}

export function setAuthCookie(response, userId) {
  const token = jwt.sign(
    { sub: userId },
    env.jwtSecret,
    {
      algorithm: "HS256",
      audience: TOKEN_AUDIENCE,
      expiresIn: env.jwtExpiresIn,
      issuer: TOKEN_ISSUER,
    },
  );
  const expiryMs = (jwt.decode(token).exp * 1000) - Date.now();

  response.cookie(env.authCookieName, token, {
    ...baseCookieOptions(),
    maxAge: Math.max(expiryMs, 0),
  });
}

export function clearAuthCookie(response) {
  response.clearCookie(env.authCookieName, baseCookieOptions());
}

export const authTokenOptions = {
  algorithms: ["HS256"],
  audience: TOKEN_AUDIENCE,
  issuer: TOKEN_ISSUER,
};
