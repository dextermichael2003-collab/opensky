const { spawn: defaultSpawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const VOICE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const SAPI_VOICE = /^[A-Za-z0-9 ._-]{0,120}$/;
const DEFAULT_VOICE = "en_US-libritts_r-medium";
const MAX_SPEECH = 4000;
const TEMP_AGE = 15 * 60 * 1000;

function number(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bounded(value, low, high, fallback, digits = 3) {
  const parsed = Math.min(high, Math.max(low, number(value, fallback)));
  return Number(parsed.toFixed(digits));
}

// Configuration is spread across preferences.json, so keep the conversion and
// each bound here instead of trusting what a renderer or hand-edited file says.
function configSettings(config = {}) {
  const voice =
    typeof config.speechVoice === "string" && VOICE_ID.test(config.speechVoice)
      ? config.speechVoice
      : "";
  const sapiVoice =
    typeof config.sapiVoice === "string" &&
    SAPI_VOICE.test(config.sapiVoice.trim())
      ? config.sapiVoice.trim()
      : "";
  return {
    enabled: config.speakReplies === true,
    engine: config.speechEngine === "sapi" ? "sapi" : "piper",
    voice,
    speaker: Math.trunc(bounded(config.speechSpeaker, 0, 65535, 0, 0)),
    speed: bounded(config.speechSpeed, 0.5, 2, 1, 2),
    volume: bounded(config.speechVolume, 0, 1, 0.9, 3),
    pause: bounded(config.speechPause, 0, 1.5, 0.2, 3),
    noiseScale: bounded(config.speechNoiseScale, 0, 1.5, 0.667, 3),
    noiseW: bounded(config.speechNoiseW, 0, 1.5, 0.8, 3),
    sapiVoice,
    sapiRate: Math.trunc(bounded(config.sapiRate, -10, 10, 0, 0)),
  };
}

function speechDirs({ userData, resourcesPath, env = process.env } = {}) {
  const chosen =
    typeof env.OPENSKY_SPEECH_HOME === "string"
      ? env.OPENSKY_SPEECH_HOME.trim()
      : "";
  const home = path.resolve(chosen || userData || ".");
  const piperDirs = [path.join(home, "piper")];
  if (resourcesPath) piperDirs.push(path.join(resourcesPath, "piper"));
  return {
    home,
    piperDirs,
    voicesDir: path.join(home, "voices"),
    tempDir: path.join(home, "tts-tmp"),
  };
}

function isFile(fsImpl, file) {
  try {
    return fsImpl.statSync(file).isFile();
  } catch {
    return false;
  }
}

function findPiper(piperDirs, platform = process.platform, fsImpl = fs) {
  const names = platform === "win32" ? ["piper.exe"] : ["piper"];
  for (const dir of piperDirs) {
    if (!dir) continue;
    for (const name of names)
      for (const candidate of [
        path.join(dir, name),
        path.join(dir, "piper", name),
        path.join(dir, "bin", name),
      ])
        if (isFile(fsImpl, candidate)) return candidate;
  }
  return "";
}

function listVoices(dir, fsImpl = fs) {
  let entries;
  try {
    entries = fsImpl.readdirSync(dir);
  } catch {
    return [];
  }
  const voices = [];
  for (const name of entries) {
    if (!name.endsWith(".onnx")) continue;
    const id = name.slice(0, -5);
    if (!VOICE_ID.test(id)) continue;
    const model = path.join(dir, name);
    const config = model + ".json";
    if (!isFile(fsImpl, model) || !isFile(fsImpl, config)) continue;
    let meta = {};
    try {
      meta = JSON.parse(fsImpl.readFileSync(config, "utf8"));
    } catch {
      meta = {};
    }
    const speakers = Math.max(1, Math.trunc(number(meta?.num_speakers, 1)));
    const sampleRate = Math.max(
      0,
      Math.trunc(number(meta?.audio?.sample_rate, 0)),
    );
    voices.push({ id, speakers, sampleRate });
  }
  return voices.sort((a, b) => a.id.localeCompare(b.id));
}

function resolveVoice(configured, voices) {
  if (configured && voices.some((voice) => voice.id === configured))
    return configured;
  if (voices.some((voice) => voice.id === DEFAULT_VOICE)) return DEFAULT_VOICE;
  for (const id of [
    "en_US-lessac-high",
    "en_US-ryan-high",
    "en_US-hfc_male-medium",
  ])
    if (voices.some((voice) => voice.id === id)) return id;
  return voices[0]?.id || "";
}

function powershell(env = process.env) {
  const root = env.SystemRoot || env.windir || env.WINDIR || "C:\\Windows";
  return path.join(
    root,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
}

function sapiScript() {
  // PowerShell runs outside Electron and cannot read inside app.asar.
  return path
    .join(__dirname, "tts-sapi.ps1")
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
}

function cleanForSpeech(text) {
  let s = typeof text === "string" ? text : "";
  s = s.replace(/\r\n?/g, "\n");
  const outside = s.replace(/```[\s\S]*?```/g, " ").replace(/[\s*_`>#-]/g, "");
  if (!outside) return "";
  s = s.replace(/```[\s\S]*?```/g, " a code block ");
  s = s.replace(/`([^`]*)`/g, "$1");
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  s = s.replace(/https?:\/\/\S+/g, (url) => {
    const trailing = url.match(/[.,;:!?]+$/)?.[0] || "";
    return "link" + trailing;
  });
  s = s.replace(/\*\*|__|~~/g, "");
  s = s.replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?;:]|$)/g, "$1$2");
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  s = s.replace(/^\s*[-*•]\s+/gm, "");
  s = s.replace(/^\s*\d{1,2}[.)]\s+/gm, "");
  s = s.replace(/\n+/g, (match, offset, whole) =>
    /[.!?;:,]$/.test(whole.slice(0, offset).trimEnd()) ? " " : ". ",
  );
  s = s.replace(/\s+/g, " ");
  s = s.replace(/\.(?:\s*\.)+/g, ".");
  s = s.replace(/([.!?;:,])(?:\s*\.)+\s*/g, "$1 ");
  s = s.replace(/\s+([.,!?;:])/g, "$1");
  s = s.replace(/^[\s.,;:]+/, "").trim();
  if (s.length > MAX_SPEECH) {
    const cut = s.slice(0, MAX_SPEECH);
    const end = Math.max(
      cut.lastIndexOf(". "),
      cut.lastIndexOf("! "),
      cut.lastIndexOf("? "),
    );
    s = (
      end > MAX_SPEECH / 2 ? cut.slice(0, end + 1) : cut.trimEnd() + "…"
    ).trim();
  }
  return s;
}

function piperArgs(voice, settings, { model, config, output }) {
  const args = [
    "--model",
    model,
    "--config",
    config,
    "--output_file",
    output,
    "--length_scale",
    (1 / settings.speed).toFixed(3),
    "--noise_scale",
    settings.noiseScale.toFixed(3),
    "--noise_w",
    settings.noiseW.toFixed(3),
    "--sentence_silence",
    settings.pause.toFixed(3),
  ];
  if (voice.speakers > 1) args.push("--speaker", String(settings.speaker));
  args.push("--quiet");
  return args;
}

function sapiArgs(script, output, settings) {
  const args = [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    script,
    "-OutputPath",
    output,
    "-Rate",
    String(settings.sapiRate),
  ];
  if (settings.sapiVoice) args.push("-Voice", settings.sapiVoice);
  return args;
}

class Tts {
  constructor(options = {}) {
    this.userData = options.userData || "";
    this.resourcesPath = options.resourcesPath || "";
    this.platform = options.platform || process.platform;
    this.env = options.env || process.env;
    this.fs = options.fs || fs;
    this.spawn = options.spawn || defaultSpawn;
    this.play = options.play || (() => {});
    this.stopPlayback = options.stopPlayback || (() => {});
    this.log = options.log || (() => {});
    this.timeout = options.timeout ?? 60000;
    this.child = null;
    this.output = "";
    this.generation = 0;
  }

  dirs(env = this.env) {
    return speechDirs({
      userData: this.userData,
      resourcesPath: this.resourcesPath,
      env,
    });
  }

  snapshot(config = {}) {
    const settings = configSettings(config);
    const dirs = this.dirs();
    const voices = listVoices(dirs.voicesDir, this.fs);
    const piperAvailable =
      Boolean(findPiper(dirs.piperDirs, this.platform, this.fs)) &&
      voices.length > 0;
    const sapiAvailable =
      this.platform === "win32" && isFile(this.fs, powershell(this.env));
    const voiceId = resolveVoice(settings.voice, voices);
    const voice = voices.find((item) => item.id === voiceId) || null;
    let activeEngine = "none";
    if (settings.engine === "sapi" && sapiAvailable) activeEngine = "sapi";
    else if (piperAvailable) activeEngine = "piper";
    else if (sapiAvailable) activeEngine = "sapi";
    return {
      enabled: settings.enabled,
      engine: settings.engine,
      activeEngine,
      engineAvailable: {
        piper: piperAvailable,
        sapi: sapiAvailable,
      },
      voice: voiceId,
      speakers: voice?.speakers || 1,
      voices,
      speaker: Math.min(
        settings.speaker,
        Math.max(0, (voice?.speakers || 1) - 1),
      ),
      speed: settings.speed,
      volume: settings.volume,
      pause: settings.pause,
      sapiVoice: settings.sapiVoice,
      sapiRate: settings.sapiRate,
      home: dirs.home,
    };
  }

  stop() {
    this.generation++;
    if (this.child) {
      const child = this.child;
      this.child = null;
      try {
        child.kill();
      } catch {
        // The process may already have exited.
      }
    }
    if (this.output) {
      const output = this.output;
      this.output = "";
      try {
        this.fs.rmSync(output, { force: true });
      } catch {
        // The next synthesis recreates the temporary folder.
      }
    }
    this.stopPlayback();
  }

  discard(file, tempDir) {
    try {
      this.fs.rmSync(file, { force: true });
    } catch {
      // A temporary file that disappeared is already clean.
    }
    try {
      const cutoff = Date.now() - TEMP_AGE;
      for (const name of this.fs.readdirSync(tempDir)) {
        if (!/^speech-[-\w]+\.wav$/.test(name)) continue;
        const old = path.join(tempDir, name);
        if (old === file) continue;
        try {
          if (this.fs.statSync(old).mtimeMs < cutoff)
            this.fs.rmSync(old, { force: true });
        } catch {
          // Another cleanup may have removed it.
        }
      }
    } catch {
      // Nothing to prune yet.
    }
  }

  run(command, args, { cwd, input, token }) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = this.spawn(command, args, {
          cwd,
          env: this.env,
          windowsHide: true,
          stdio: ["pipe", "ignore", "pipe"],
        });
      } catch {
        reject(Error("Speech failed."));
        return;
      }
      this.child = child;
      let settled = false;
      let timer;
      const done = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        error ? reject(error) : resolve();
      };
      timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // It may have just finished.
        }
        done(Error("Speech timed out."));
      }, this.timeout);
      timer.unref?.();
      child.on("error", () => done(Error("Speech failed.")));
      child.stderr?.on("data", () => {});
      child.on("close", (code) => {
        if (token !== this.generation) return done(Error("Speech cancelled."));
        if (code === 0) return done();
        done(Error("Speech failed."));
      });
      try {
        if (child.stdin) {
          child.stdin.on("error", () => {});
          child.stdin.end(input, "utf8");
        }
      } catch {
        done(Error("Speech failed."));
      }
    });
  }

  async speak(text, config = {}) {
    const spokenText = cleanForSpeech(text);
    const state = this.snapshot(config);
    this.stop();
    const token = this.generation;
    if (!spokenText) return { spoken: false, reason: "empty" };
    if (state.activeEngine === "none")
      return { spoken: false, reason: "unavailable" };
    const dirs = this.dirs();
    const output = path.join(
      dirs.tempDir,
      `speech-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.wav`,
    );
    try {
      this.fs.mkdirSync(dirs.tempDir, { recursive: true });
    } catch {
      return { spoken: false, reason: "storage" };
    }
    this.output = output;

    const settings = configSettings(config);
    let command;
    let args;
    let cwd;
    if (state.activeEngine === "piper") {
      const exe = findPiper(dirs.piperDirs, this.platform, this.fs);
      const voice = state.voices.find((item) => item.id === state.voice);
      if (!exe || !voice) {
        this.discard(output, dirs.tempDir);
        this.output = "";
        return { spoken: false, reason: "unavailable" };
      }
      const model = path.join(dirs.voicesDir, voice.id + ".onnx");
      command = exe;
      cwd = path.dirname(exe);
      args = piperArgs(voice, settings, {
        model,
        config: model + ".json",
        output,
      });
    } else {
      command = powershell(this.env);
      args = sapiArgs(sapiScript(), output, settings);
    }

    try {
      await this.run(command, args, { cwd, input: spokenText, token });
      if (token !== this.generation)
        return { spoken: false, reason: "cancelled" };
      let wav;
      try {
        const stat = this.fs.statSync(output);
        if (!stat.isFile() || stat.size <= 44)
          return { spoken: false, reason: "empty" };
        wav = this.fs.readFileSync(output);
      } catch {
        return { spoken: false, reason: "empty" };
      }
      if (token !== this.generation)
        return { spoken: false, reason: "cancelled" };
      this.play({
        audio: wav.toString("base64"),
        volume: settings.volume,
        engine: state.activeEngine,
      });
      return { spoken: true, engine: state.activeEngine };
    } catch (error) {
      if (token !== this.generation)
        return { spoken: false, reason: "cancelled" };
      this.log(error?.message || "Speech failed.");
      return { spoken: false, reason: "failed" };
    } finally {
      this.discard(output, dirs.tempDir);
      if (this.output === output) this.output = "";
    }
  }
}

module.exports = {
  Tts,
  DEFAULT_VOICE,
  cleanForSpeech,
  configSettings,
  speechDirs,
  findPiper,
  listVoices,
  resolveVoice,
  powershell,
  piperArgs,
  sapiArgs,
};
