import "dotenv/config";
import { randomBytes } from "node:crypto";

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
}

const { env } = await import("../src/config/env.js");
const mongoose = (await import("mongoose")).default;
const bcrypt = (await import("bcrypt")).default;
const jwt = (await import("jsonwebtoken")).default;
const User = (await import("../src/modules/users/user.model.js")).default;
const File = (await import("../src/modules/files/file.model.js")).default;
const UploadSession = (await import("../src/modules/uploads/upload-session.model.js")).default;
const ShareLink = (await import("../src/modules/sharing/share-link.model.js")).default;
const DownloadEvent = (await import("../src/modules/sharing/download-event.model.js")).default;
const { default: app } = await import("../src/app.js");
const { authTokenOptions } = await import("../src/modules/auth/auth-cookie.js");

const email = `cloudly-auth-check-${randomBytes(12).toString("hex")}@example.invalid`;
const password = `Cloudly-${randomBytes(18).toString("hex")}9A`;
const origin = env.allowedOrigins[0];
const results = [];
let server;
let connected = false;
let failed = false;

function check(label, passed) {
  results.push(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) failed = true;
}

try {
  if (!env.mongoUri) throw new Error("MONGODB_URI is not configured");
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  connected = true;
  await Promise.all([
    User.init(),
    File.init(),
    UploadSession.init(),
    ShareLink.init(),
    DownloadEvent.init(),
  ]);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const headers = { origin, "content-type": "application/json" };

  const health = await fetch(`${baseUrl}/api/health`);
  const readiness = await fetch(`${baseUrl}/api/health/ready`);
  check("MongoDB connection, indexes, health, and readiness", health.status === 200 && readiness.status === 200);
  const publicConfig = await fetch(`${baseUrl}/api/config`).then((response) => response.json());
  check("public upload config exposes safe limits", publicConfig.upload?.maxFileSizeBytes === env.maxFileSizeBytes &&
    publicConfig.upload?.chunkSizeBytes === env.uploadChunkSizeBytes && publicConfig.upload?.concurrency === env.uploadConcurrency &&
    !Object.keys(publicConfig).some((key) => /r2|secret|token|credential/i.test(key)));
  const protectedDashboard = await fetch(`${baseUrl}/api/v1/dashboard`);
  check("dashboard rejects missing authentication cookie", protectedDashboard.status === 401);
  const publicShareRoute = await fetch(`${baseUrl}/api/v1/shared/${"A".repeat(32)}`);
  const publicShareBody = await publicShareRoute.json();
  check(`public share API route is mounted at its documented versioned path (HTTP ${publicShareRoute.status}, ${publicShareBody.error?.code ?? "no-error-code"})`, publicShareRoute.status === 404 &&
    publicShareBody.error?.code === "SHARE_UNAVAILABLE");
  const crossSiteShareGrant = await fetch(`${baseUrl}/api/v1/shared/${"A".repeat(32)}/download`, { method: "POST" });
  check("public share grants reject cross-origin form requests", crossSiteShareGrant.status === 403);

  const rejectedOrigin = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { origin: "https://invalid.example" },
  });
  check("auth mutations reject untrusted origins", rejectedOrigin.status === 403);

  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Cloudly Auth Check", email: ` ${email.toUpperCase()} `, password }),
  });
  const registrationBody = await registration.json();
  const registrationCookie = registration.headers.getSetCookie()[0] ?? "";
  const safeRegistrationUser = registrationBody.user?.email === email &&
    !("passwordHash" in registrationBody.user) && !("password" in registrationBody.user);
  check("registration normalizes email and returns a safe user", registration.status === 201 && safeRegistrationUser);
  check("registration sets an HttpOnly cookie with configured flags", /httponly/i.test(registrationCookie) &&
    new RegExp(`samesite=${env.authCookieSameSite}`, "i").test(registrationCookie) &&
    (!env.authCookieSecure || /; secure/i.test(registrationCookie)));
  check("CORS allows configured origin with credentials", registration.headers.get("access-control-allow-origin") === origin &&
    registration.headers.get("access-control-allow-credentials") === "true");

  const storedUser = await User.findOne({ email }).select("+passwordHash");
  check("password is bcrypt-hashed and quota counters are initialized", Boolean(storedUser) &&
    storedUser.passwordHash !== password && await bcrypt.compare(password, storedUser.passwordHash) &&
    storedUser.storageUsed === 0 && storedUser.storageReserved === 0 &&
    storedUser.storageLimit === env.userStorageLimitBytes);

  const duplicate = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST", headers, body: JSON.stringify({ name: "Cloudly Auth Check", email, password }),
  });
  check("duplicate registration is rejected", duplicate.status === 409);

  const weakPassword = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST", headers, body: JSON.stringify({ name: "Cloudly Auth Check", email: `weak-${email}`, password: "short" }),
  });
  check("weak password is rejected", weakPassword.status === 400);

  const invalidLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers, body: JSON.stringify({ email, password: "WrongPassword9" }),
  });
  const invalidLoginBody = await invalidLogin.json();
  check("invalid credentials return a generic 401", invalidLogin.status === 401 &&
    invalidLoginBody.error?.code === "INVALID_CREDENTIALS" &&
    invalidLoginBody.error?.message === "Email or password is incorrect.");

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers, body: JSON.stringify({ email, password }),
  });
  const loginBody = await login.json();
  const loginCookieHeader = login.headers.getSetCookie()[0] ?? "";
  const loginCookie = loginCookieHeader.split(";", 1)[0];
  check("valid login sets a cookie without returning JWT/hash", login.status === 200 && Boolean(loginCookie) &&
    !("token" in loginBody) && !("passwordHash" in (loginBody.user ?? {})));

  const unauthenticatedMe = await fetch(`${baseUrl}/api/auth/me`);
  const authenticatedMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: loginCookie } });
  const meBody = await authenticatedMe.json();
  check("/me rejects missing cookie and returns safe authenticated user", unauthenticatedMe.status === 401 &&
    authenticatedMe.status === 200 && meBody.user?.email === email && !("passwordHash" in (meBody.user ?? {})));

  const invalidJwt = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: `${env.authCookieName}=invalid-token` },
  });
  const expiredJwt = jwt.sign({ sub: String(storedUser._id) }, env.jwtSecret, {
    audience: authTokenOptions.audience,
    issuer: authTokenOptions.issuer,
    algorithm: "HS256",
    expiresIn: -1,
  });
  const expired = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: `${env.authCookieName}=${expiredJwt}` },
  });
  check("invalid and expired JWTs are rejected", invalidJwt.status === 401 && expired.status === 401);

  const logout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST", headers: { origin, cookie: loginCookie },
  });
  const clearCookie = logout.headers.getSetCookie()[0] ?? "";
  check("logout expires the authentication cookie", logout.status === 200 &&
    (/expires=thu,\s*01 jan 1970/i.test(clearCookie) || /max-age=0/i.test(clearCookie)));
} catch (error) {
  results.push(`FAIL verification setup (${error.name ?? "Error"})`);
  failed = true;
} finally {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (connected) {
    await User.deleteOne({ email }).catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
}

process.stdout.write(`${results.join("\n")}\n`);
if (failed) process.exitCode = 1;
