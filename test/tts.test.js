const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const {
  Tts,
  DEFAULT_VOICE,
  cleanForSpeech,
  configSettings,
  speechDirs,
  findPiper,
  listVoices,
  resolveVoice,
  piperArgs,
  sapiArgs,
} = require("../app/tts");
const { setOption } = require("../app/options");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "opensky-tts-"));
const wav = (size = 64) => {
  const bytes = Buffer.alloc(size);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(size - 8, 4);
  bytes.write("WAVE", 8);
  return bytes;
};

function installVoice(home, id, speakers = 1) {
  const voices = path.join(home, "voices");
  fs.mkdirSync(voices, { recursive: true });
  fs.writeFileSync(path.join(voices, id + ".onnx"), "model");
  fs.writeFileSync(
    path.join(voices, id + ".onnx.json"),
    JSON.stringify({
      num_speakers: speakers,
      audio: { sample_rate: 22050 },
    }),
  );
}

function installPiper(home, nested = false, platform = process.platform) {
  const name = platform === "win32" ? "piper.exe" : "piper";
  const dir = nested
    ? path.join(home, "piper", "piper")
    : path.join(home, "piper");
  fs.mkdirSync(dir, { recursive: true });
  const exe = path.join(dir, name);
  fs.writeFileSync(exe, "binary");
  return exe;
}

function installPowerShell(root) {
  const exe = path.join(
    root,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, "binary");
  return exe;
}

function fakeSpawn(kind = "ok", bytes = wav()) {
  const calls = [];
  const spawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stderr = new PassThrough();
    child.killed = false;
    child.kill = () => {
      child.killed = true;
      setImmediate(() => child.emit("close", null));
    };
    const index = args.includes("-OutputPath")
      ? args.indexOf("-OutputPath") + 1
      : args.indexOf("--output_file") + 1;
    const output = args[index];
    const call = { command, args, options, input: "", child };
    calls.push(call);
    let received = "";
    child.stdin.on("data", (chunk) => (received += chunk.toString("utf8")));
    child.stdin.on("end", () => {
      call.input = received;
      if (kind === "ok") {
        if (output) fs.writeFileSync(output, bytes);
        setImmediate(() => child.emit("close", 0));
      } else if (kind === "fail") {
        setImmediate(() => child.emit("close", 1));
      }
    });
    return child;
  };
  return { spawn, calls };
}

test("speech text is cleaned for natural reading without code or marks", () => {
  assert.equal(cleanForSpeech(""), "");
  assert.equal(cleanForSpeech(null), "");
  assert.equal(
    cleanForSpeech(
      "**Hello** from [Opensky](https://example.com).\n- First\n- Second",
    ),
    "Hello from Opensky. First. Second",
  );
  assert.equal(
    cleanForSpeech("Read this:\n```js\nconsole.log(secret)\n```\nDone."),
    "Read this: a code block. Done.",
  );
  assert.equal(
    cleanForSpeech("1. One\n2. Two\nSee https://example.com/a."),
    "One. Two. See link.",
  );
  assert.equal(cleanForSpeech("## Title\nUse `code`."), "Title. Use code.");
  const long = "One two three. ".repeat(500);
  assert.ok(cleanForSpeech(long).length <= 4001);
});

test("voices and Piper are discovered from the user speech folder", () => {
  const home = temp();
  try {
    assert.deepEqual(listVoices(path.join(home, "voices")), []);
    installVoice(home, "zulu");
    installVoice(home, "alpha", 7);
    installVoice(home, "bad name");
    fs.writeFileSync(path.join(home, "voices", "missing.onnx"), "model");
    assert.deepEqual(listVoices(path.join(home, "voices")), [
      { id: "alpha", speakers: 7, sampleRate: 22050 },
      { id: "zulu", speakers: 1, sampleRate: 22050 },
    ]);
    assert.equal(
      resolveVoice("missing", listVoices(path.join(home, "voices"))),
      "alpha",
    );
    installVoice(home, DEFAULT_VOICE, 904);
    assert.equal(
      resolveVoice("missing", listVoices(path.join(home, "voices"))),
      DEFAULT_VOICE,
    );
    assert.equal(findPiper([path.join(home, "piper")], "win32"), "");
    const exe = installPiper(home, true, "win32");
    assert.equal(findPiper([path.join(home, "piper")], "win32"), exe);
    const dirs = speechDirs({
      userData: home,
      resourcesPath: path.join(home, "resources"),
      env: {},
    });
    assert.equal(dirs.home, path.resolve(home));
    assert.deepEqual(dirs.piperDirs, [
      path.join(home, "piper"),
      path.join(home, "resources", "piper"),
    ]);
    const other = temp();
    try {
      const override = speechDirs({
        userData: home,
        env: { OPENSKY_SPEECH_HOME: other },
      });
      assert.equal(override.home, path.resolve(other));
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("speech settings are whitelisted and bounded one at a time", () => {
  assert.deepEqual(setOption({ other: true }, "speechSpeed", 1.25), {
    other: true,
    speechSpeed: 1.25,
  });
  assert.deepEqual(setOption({}, "speechVoice", ""), { speechVoice: "" });
  assert.equal(setOption({}, "speechEngine", "sapi").speechEngine, "sapi");
  for (const [name, value] of [
    ["speakReplies", "yes"],
    ["speechEngine", "other"],
    ["speechVoice", "../voice"],
    ["speechVoice", "voice with spaces"],
    ["speechSpeaker", -1],
    ["speechSpeaker", 1.5],
    ["speechSpeaker", 65536],
    ["speechSpeed", 0.4],
    ["speechSpeed", 2.1],
    ["speechVolume", -0.1],
    ["speechVolume", 1.1],
    ["speechPause", -0.1],
    ["speechPause", 1.6],
    ["speechNoiseScale", 1.6],
    ["speechNoiseW", 1.6],
    ["sapiVoice", "bad\nvoice"],
    ["sapiRate", 11],
    ["sapiRate", -11],
  ])
    assert.throws(() => setOption({}, name, value), name + " " + value);
});

test("speech settings are bounded and invalid values fall back", () => {
  const settings = configSettings({
    speakReplies: true,
    speechEngine: "other",
    speechVoice: "../bad",
    speechSpeaker: 99999,
    speechSpeed: 9,
    speechVolume: "no",
    speechPause: -2,
    speechNoiseScale: 9,
    speechNoiseW: -1,
    sapiVoice: "bad\nvoice",
    sapiRate: 99,
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.engine, "piper");
  assert.equal(settings.voice, "");
  assert.equal(settings.speaker, 65535);
  assert.equal(settings.speed, 2);
  assert.equal(settings.volume, 0.9);
  assert.equal(settings.pause, 0);
  assert.equal(settings.noiseScale, 1.5);
  assert.equal(settings.noiseW, 0);
  assert.equal(settings.sapiVoice, "");
  assert.equal(settings.sapiRate, 10);
});

test("snapshot chooses Piper, SAPI or none from what is installed", () => {
  const home = temp();
  try {
    installVoice(home, DEFAULT_VOICE, 904);
    const missingHome = temp();
    const tts = new Tts({
      userData: home,
      platform: "win32",
      env: { SystemRoot: path.join(missingHome, "absent") },
    });
    try {
      let state = tts.snapshot({});
      assert.equal(state.activeEngine, "none");
      assert.equal(state.engineAvailable.piper, false);
      assert.equal(state.engineAvailable.sapi, false);
      assert.equal(state.voice, DEFAULT_VOICE);
      assert.equal(state.speakers, 904);
      const exe = installPiper(home, true, "win32");
      state = tts.snapshot({ speechSpeaker: 5000 });
      assert.equal(state.engineAvailable.piper, true);
      assert.equal(state.activeEngine, "piper");
      assert.equal(state.voice, DEFAULT_VOICE);
      assert.equal(state.speaker, 903);
      assert.equal(state.enabled, false);
      assert.equal(
        tts.snapshot({ speechVoice: DEFAULT_VOICE }).voice,
        DEFAULT_VOICE,
      );
      assert.ok(exe);
      installPowerShell(home);
      const nativeTts = new Tts({
        userData: home,
        platform: "win32",
        env: { SystemRoot: home },
      });
      state = nativeTts.snapshot({ speechEngine: "sapi" });
      assert.equal(state.engineAvailable.sapi, true);
      assert.equal(state.activeEngine, "sapi");
      fs.rmSync(path.join(home, "piper"), { recursive: true, force: true });
      state = nativeTts.snapshot({ speechEngine: "piper", speechSpeaker: 99 });
      assert.equal(state.engineAvailable.piper, false);
      assert.equal(state.activeEngine, "sapi");
      assert.equal(state.speaker, 99);
    } finally {
      fs.rmSync(missingHome, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Piper arguments and SAPI arguments are fixed and bounded", () => {
  const settings = configSettings({
    speechSpeed: 1.25,
    speechPause: 0.3,
    speechNoiseScale: 0.5,
    speechNoiseW: 0.7,
    speechSpeaker: 4,
    sapiRate: -3,
    sapiVoice: "Microsoft Zira Desktop",
  });
  const single = piperArgs({ id: "voice", speakers: 1 }, settings, {
    model: "model.onnx",
    config: "model.onnx.json",
    output: "out.wav",
  });
  assert.equal(single[single.indexOf("--length_scale") + 1], "0.800");
  assert.equal(single[single.indexOf("--sentence_silence") + 1], "0.300");
  assert.equal(single[single.indexOf("--noise_scale") + 1], "0.500");
  assert.equal(single[single.indexOf("--noise_w") + 1], "0.700");
  assert.equal(single.includes("--speaker"), false);
  assert.equal(single.at(-1), "--quiet");
  const multi = piperArgs({ id: "voice", speakers: 904 }, settings, {
    model: "model.onnx",
    config: "model.onnx.json",
    output: "out.wav",
  });
  assert.equal(multi[multi.indexOf("--speaker") + 1], "4");
  const win = sapiArgs("script.ps1", "out.wav", settings);
  assert.equal(win[0], "-NoProfile");
  assert.equal(win[win.indexOf("-File") + 1], "script.ps1");
  assert.equal(win[win.indexOf("-Rate") + 1], "-3");
  assert.equal(win[win.indexOf("-Voice") + 1], "Microsoft Zira Desktop");
});

test("Piper synthesis speaks cleaned text, applies volume and removes its WAV", async () => {
  const home = temp();
  try {
    installVoice(home, "alpha", 5);
    installPiper(home, true, "win32");
    const fake = fakeSpawn("ok");
    const played = [];
    let stops = 0;
    const tts = new Tts({
      userData: home,
      platform: "win32",
      env: {},
      spawn: fake.spawn,
      play: (audio) => played.push(audio),
      stopPlayback: () => stops++,
    });
    const result = await tts.speak(
      "**Hello** [there](https://example.com)\n```js\nsecret()\n```",
      {
        speechVoice: "alpha",
        speechSpeaker: 4,
        speechVolume: 0.55,
        speechSpeed: 1.5,
      },
    );
    assert.deepEqual(result, { spoken: true, engine: "piper" });
    assert.equal(stops, 1);
    assert.equal(played.length, 1);
    assert.equal(played[0].engine, "piper");
    assert.equal(played[0].volume, 0.55);
    assert.deepEqual(Buffer.from(played[0].audio, "base64"), wav());
    assert.equal(fake.calls.length, 1);
    const call = fake.calls[0];
    assert.equal(call.input, "Hello there. a code block");
    assert.equal(call.args[call.args.indexOf("--speaker") + 1], "4");
    assert.equal(
      call.args[call.args.indexOf("--model") + 1],
      path.join(home, "voices", "alpha.onnx"),
    );
    assert.equal(call.options.windowsHide, true);
    const output = call.args[call.args.indexOf("--output_file") + 1];
    assert.equal(fs.existsSync(output), false);
    assert.ok(call.options.cwd.endsWith("piper"));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Windows SAPI is the fallback and receives text on stdin", async () => {
  const home = temp();
  try {
    installVoice(home, DEFAULT_VOICE);
    installPowerShell(home);
    const fake = fakeSpawn("ok");
    const played = [];
    const tts = new Tts({
      userData: home,
      platform: "win32",
      env: { SystemRoot: home },
      spawn: fake.spawn,
      play: (audio) => played.push(audio),
    });
    const result = await tts.speak("Fallback **voice** works.", {
      speechEngine: "piper",
      sapiVoice: "Microsoft Zira Desktop",
      sapiRate: 2,
    });
    assert.deepEqual(result, { spoken: true, engine: "sapi" });
    assert.equal(played.length, 1);
    assert.equal(played[0].engine, "sapi");
    assert.equal(
      fake.calls[0].command,
      path.join(
        home,
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
    );
    assert.equal(fake.calls[0].input, "Fallback voice works.");
    assert.ok(fake.calls[0].args.some((arg) => arg.endsWith("tts-sapi.ps1")));
    assert.equal(
      fake.calls[0].args[fake.calls[0].args.indexOf("-Rate") + 1],
      "2",
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Stop, failures and empty speech never throw or play stale audio", async () => {
  const home = temp();
  try {
    installVoice(home, DEFAULT_VOICE);
    installPiper(home, true, "win32");
    const hanging = fakeSpawn("hang");
    const played = [];
    const tts = new Tts({
      userData: home,
      platform: "win32",
      env: {},
      spawn: hanging.spawn,
      play: (audio) => played.push(audio),
    });
    const speaking = tts.speak("Wait for me.", {});
    await new Promise((resolve) => setImmediate(resolve));
    tts.stop();
    assert.equal(hanging.calls[0].child.killed, true);
    assert.deepEqual(await speaking, { spoken: false, reason: "cancelled" });
    assert.equal(played.length, 0);

    const failing = fakeSpawn("fail");
    const logs = [];
    const broken = new Tts({
      userData: home,
      platform: "win32",
      env: {},
      spawn: failing.spawn,
      log: (message) => logs.push(message),
    });
    assert.deepEqual(await broken.speak("Fail quietly.", {}), {
      spoken: false,
      reason: "failed",
    });
    assert.deepEqual(logs, ["Speech failed."]);

    const missingRoot = temp();
    const missing = new Tts({
      userData: missingRoot,
      platform: "linux",
      env: {},
    });
    try {
      assert.deepEqual(await missing.speak("Nothing to hear.", {}), {
        spoken: false,
        reason: "unavailable",
      });
    } finally {
      fs.rmSync(missingRoot, { recursive: true, force: true });
    }
    const empty = new Tts({ userData: home, platform: "win32", env: {} });
    assert.deepEqual(await empty.speak(" ```\ncode\n``` ", {}), {
      spoken: false,
      reason: "empty",
    });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
