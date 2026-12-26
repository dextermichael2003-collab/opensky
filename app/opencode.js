const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeBaseUrl } = require("./gateway-url");

// OpenCode Go accepts its OpenAI-compatible API under this host and path, but
// chat and model requests need a stable session header. Opensky's custom
// gateway normally has no per-provider headers, so keep the matching and the
// persisted value here. Never send this header to another address.
const HOST = "opencode.ai";
const ROOTS = new Set(["/inference/go/openai/v1", "/inference/go/v1"]);
const SESSION = /^[A-Za-z0-9_.:-]{8,96}$/;

function validSession(value) {
  return typeof value === "string" && SESSION.test(value.trim());
}

function newSession(randomBytes = (size) => crypto.randomBytes(size)) {
  return "ses_opensky_" + randomBytes(12).toString("hex");
}

function sessionFile(userData) {
  return path.join(userData, "opencode-session");
}

function session(userData) {
  if (typeof userData !== "string" || !userData) return newSession();
  const file = sessionFile(userData);
  try {
    if (fs.statSync(file).size <= 256) {
      const saved = fs.readFileSync(file, "utf8").trim();
      if (validSession(saved)) return saved;
    }
  } catch {
    // The first OpenCode Go request creates the file.
  }
  const created = newSession();
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(file, created + "\n", { mode: 0o600 });
  } catch {
    // A read-only data folder still gets a stable id for this process.
  }
  return created;
}

function isOpenCodeGo(address) {
  let url;
  try {
    url = new URL(normalizeBaseUrl(address));
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname === HOST &&
    !url.port &&
    ROOTS.has(url.pathname)
  );
}

function headers(address, userData) {
  return isOpenCodeGo(address)
    ? { "x-opencode-session": session(userData) }
    : {};
}

module.exports = {
  HEADER: "x-opencode-session",
  isOpenCodeGo,
  headers,
  session,
  sessionFile,
  newSession,
  validSession,
};
