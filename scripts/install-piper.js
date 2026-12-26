#!/usr/bin/env node
// Provision the local Piper voice used for Opensky's spoken replies.
// Nothing here runs during npm install. The app also works without it and
// falls back to Windows SAPI, or stays silent where no local voice exists.
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { findPiper } = require("../app/tts");

const PIPER_URL =
  "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip";
const PIPER_SHA256 =
  "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea";
const PIPER_SIZE = 22477236;
const PIPER_EXE_SHA256 =
  "96f3da3811151580073e40bb4dd20eb0fb8115f5f5f76e2fb54282b3edfa5c1f";
const VOICE_ID = "en_US-libritts_r-medium";
const VOICE_URL =
  "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/libritts_r/medium/";
const VOICE_FILES = [
  {
    name: VOICE_ID + ".onnx",
    size: 78580914,
    sha256: "10bb85e071d616fcf4071f369f1799d0491492ab3c5d552ec19fb548fac13195",
  },
  {
    name: VOICE_ID + ".onnx.json",
    size: 20123,
    sha256: "b471dc60d2d8335e819c393d196d6fbf792817f40051257b269878505bc9afb3",
  },
];

function defaultHome({
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  const configured =
    typeof env.OPENSKY_SPEECH_HOME === "string"
      ? env.OPENSKY_SPEECH_HOME.trim()
      : "";
  if (configured) return path.resolve(configured);
  if (platform === "win32")
    return path.join(
      env.APPDATA || path.join(home, "AppData", "Roaming"),
      "Opensky",
    );
  if (platform === "darwin")
    return path.join(home, "Library", "Application Support", "Opensky");
  return path.join(
    env.XDG_CONFIG_HOME || path.join(home, ".config"),
    "Opensky",
  );
}

function parseArgs(args) {
  const options = { from: "", home: "", help: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--from" || arg === "--home") {
      const value = args[++i];
      if (!value) throw Error(arg + " needs a folder.");
      options[arg.slice(2)] = path.resolve(value);
    } else {
      throw Error("Unknown option: " + arg);
    }
  }
  return options;
}

function usage() {
  return [
    "Adds Piper and a local voice for Opensky's spoken replies.",
    "",
    "Usage:",
    "  node scripts/install-piper.js [--home <folder>]",
    "  node scripts/install-piper.js --from <folder> [--home <folder>]",
    "",
    "With no --from, downloads the pinned Piper 1.2.0 Windows x64 build and",
    "the " + VOICE_ID + " voice, checking SHA-256 before using them.",
    "With --from, copies piper/ and voices/ from an existing installation.",
    "On macOS and Linux use --from with a Piper and voice folder you installed.",
    "",
    "The default destination is Opensky's user data folder, or",
    "OPENSKY_SPEECH_HOME when set. --home overrides that for one run.",
  ].join("\n");
}

async function sha256File(file) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function matches(file, sha256, size) {
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return false;
    if (size && stat.size !== size) return false;
    return !sha256 || (await sha256File(file)) === sha256;
  } catch {
    return false;
  }
}

async function downloadFile(
  url,
  file,
  { sha256, size, fetchImpl = fetch, log = () => {} } = {},
) {
  if (await matches(file, sha256, size)) return false;
  const part = file + ".part";
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.rm(part, { force: true });
  log("Downloading " + path.basename(file) + "…");
  const response = await fetchImpl(url, {
    headers: { "user-agent": "opensky-piper-installer/1" },
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  try {
    if (!response.ok || !response.body)
      throw Error("Download failed (HTTP " + response.status + "): " + url);
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(part));
    if ((await sha256File(part)) !== sha256)
      throw Error("Checksum mismatch for " + path.basename(file) + ".");
    if (size && (await fs.promises.stat(part)).size !== size)
      throw Error("Unexpected size for " + path.basename(file) + ".");
    await fs.promises.rename(part, file);
  } catch (error) {
    await fs.promises.rm(part, { force: true });
    throw error;
  }
  log("Saved " + path.basename(file));
  return true;
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...options,
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(Error(path.basename(command) + " exited with " + code + "."));
    });
  });
}

async function extractZip(
  zip,
  destination,
  { platform = process.platform } = {},
) {
  await fs.promises.mkdir(destination, { recursive: true });
  if (platform === "win32") {
    const root = process.env.SystemRoot || process.env.windir || "C:\\Windows";
    const powershell = path.join(
      root,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    await run(
      powershell,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Expand-Archive -LiteralPath $env:OPENSKY_PIPER_ZIP -DestinationPath $env:OPENSKY_PIPER_DEST -Force",
      ],
      {
        env: {
          ...process.env,
          OPENSKY_PIPER_ZIP: zip,
          OPENSKY_PIPER_DEST: destination,
        },
      },
    );
    return;
  }
  await run("unzip", ["-q", "-o", zip, "-d", destination]);
}

function copyVoices(source, target) {
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) return 0;
  fs.mkdirSync(target, { recursive: true });
  let copied = 0;
  for (const name of fs.readdirSync(source)) {
    const id = name.endsWith(".onnx.json")
      ? name.slice(0, -".onnx.json".length)
      : name.endsWith(".onnx")
        ? name.slice(0, -".onnx".length)
        : "";
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(id)) continue;
    fs.copyFileSync(path.join(source, name), path.join(target, name));
    copied++;
  }
  return copied;
}

function installFrom(from, home, platform = process.platform) {
  const source = path.join(from, "piper");
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory())
    throw Error("No piper folder found under " + from + ".");
  const exe = findPiper([source], platform);
  if (!exe) throw Error("No Piper executable found under " + source + ".");
  fs.mkdirSync(home, { recursive: true });
  const target = path.join(home, "piper");
  fs.cpSync(source, target, { recursive: true, force: true });
  const copied = copyVoices(
    path.join(from, "voices"),
    path.join(home, "voices"),
  );
  if (!copied)
    throw Error(
      "No Piper voices found under " + path.join(from, "voices") + ".",
    );
  const installed = findPiper([target], platform);
  if (!installed)
    throw Error("Piper was copied but its executable was not found.");
  return { exe: installed, voices: copied, home };
}

async function installDownload(
  home,
  {
    platform = process.platform,
    arch = process.arch,
    fetchImpl = fetch,
    log = () => {},
  } = {},
) {
  if (platform !== "win32" || arch !== "x64") {
    throw Error(
      "Automatic download supports Windows x64. Install Piper from its release and pass --from <folder>.",
    );
  }
  const exe = path.join(home, "piper", "piper.exe");
  if (!(await matches(exe, PIPER_EXE_SHA256))) {
    const zip = path.join(os.tmpdir(), "opensky-piper-" + process.pid + ".zip");
    try {
      await downloadFile(PIPER_URL, zip, {
        sha256: PIPER_SHA256,
        size: PIPER_SIZE,
        fetchImpl,
        log,
      });
      log("Extracting Piper…");
      await extractZip(zip, home, { platform });
    } finally {
      await fs.promises.rm(zip, { force: true });
    }
  }
  if (!(await matches(exe, PIPER_EXE_SHA256))) {
    throw Error("Piper was extracted but its executable failed verification.");
  }
  for (const file of VOICE_FILES)
    await downloadFile(
      VOICE_URL + file.name,
      path.join(home, "voices", file.name),
      {
        sha256: file.sha256,
        size: file.size,
        fetchImpl,
        log,
      },
    );
  return { exe, voices: VOICE_FILES.length, home };
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(usage());
    return 0;
  }
  const home = options.home || defaultHome();
  console.log("Installing local speech into " + home);
  const result = options.from
    ? installFrom(options.from, home)
    : await installDownload(home, { log: (line) => console.log(line) });
  console.log("Piper ready: " + result.exe);
  console.log("Voices: " + result.voices);
  console.log("Turn on Settings → Voice → Speak replies in Opensky.");
  return 0;
}

module.exports = {
  PIPER_URL,
  PIPER_SHA256,
  PIPER_SIZE,
  PIPER_EXE_SHA256,
  VOICE_ID,
  VOICE_URL,
  VOICE_FILES,
  defaultHome,
  parseArgs,
  usage,
  sha256File,
  downloadFile,
  extractZip,
  installFrom,
  installDownload,
  main,
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
