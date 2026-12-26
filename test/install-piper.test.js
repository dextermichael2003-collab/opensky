const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("node:http");
const { once } = require("node:events");
const {
  defaultHome,
  parseArgs,
  sha256File,
  downloadFile,
  installFrom,
} = require("../scripts/install-piper");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "opensky-piper-"));

test("default destination follows Opensky's user data folder and env", () => {
  const home = path.join("C:", "Users", "sample");
  assert.equal(
    defaultHome({
      platform: "win32",
      env: { APPDATA: "C:\\Users\\sample\\AppData\\Roaming" },
      home,
    }),
    path.join("C:\\Users\\sample\\AppData\\Roaming", "Opensky"),
  );
  assert.equal(
    defaultHome({
      platform: "darwin",
      env: {},
      home: "/Users/sample",
    }),
    path.join("/Users/sample", "Library", "Application Support", "Opensky"),
  );
  assert.equal(
    defaultHome({
      platform: "linux",
      env: { XDG_CONFIG_HOME: "/home/sample/.config" },
      home: "/home/sample",
    }),
    path.join("/home/sample/.config", "Opensky"),
  );
  assert.equal(
    defaultHome({
      platform: "linux",
      env: { OPENSKY_SPEECH_HOME: "/srv/voice" },
      home: "/home/sample",
    }),
    path.resolve("/srv/voice"),
  );
  assert.deepEqual(parseArgs(["--from", "a", "--home", "b"]), {
    from: path.resolve("a"),
    home: path.resolve("b"),
    help: false,
  });
  assert.equal(parseArgs(["--help"]).help, true);
  assert.throws(() => parseArgs(["--from"]));
  assert.throws(() => parseArgs(["--unknown"]));
});

test("local copy brings Piper and only voice files, then verifies the layout", () => {
  const source = temp();
  const home = temp();
  try {
    const nested = path.join(source, "piper", "piper");
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, "piper.exe"), "binary");
    fs.writeFileSync(path.join(nested, "espeak-ng.dll"), "runtime");
    fs.mkdirSync(path.join(source, "voices"), { recursive: true });
    fs.writeFileSync(path.join(source, "voices", "voice-a.onnx"), "model");
    fs.writeFileSync(path.join(source, "voices", "voice-a.onnx.json"), "{}");
    fs.writeFileSync(path.join(source, "voices", "notes.txt"), "ignore");
    const result = installFrom(source, home, "win32");
    assert.equal(result.home, home);
    assert.equal(result.voices, 2);
    assert.equal(result.exe, path.join(home, "piper", "piper", "piper.exe"));
    assert.equal(fs.readFileSync(result.exe, "utf8"), "binary");
    assert.equal(
      fs.readFileSync(path.join(home, "voices", "voice-a.onnx"), "utf8"),
      "model",
    );
    assert.equal(
      fs.readFileSync(
        path.join(home, "piper", "piper", "espeak-ng.dll"),
        "utf8",
      ),
      "runtime",
    );
    assert.throws(() => installFrom(temp(), home, "win32"), /No piper folder/);
  } finally {
    fs.rmSync(source, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("downloads verify SHA-256, clean bad files and skip matching files", async () => {
  const dir = temp();
  const body = Buffer.from("verified speech bytes");
  const sha256 = crypto.createHash("sha256").update(body).digest("hex");
  let requests = 0;
  const server = createServer((_req, res) => {
    requests++;
    res.end(requests === 1 ? body : "wrong bytes");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const url = "http://127.0.0.1:" + server.address().port + "/voice";
    const file = path.join(dir, "voice.onnx");
    assert.equal(
      await downloadFile(url, file, { sha256, size: body.length }),
      true,
    );
    assert.deepEqual(fs.readFileSync(file), body);
    assert.equal(await sha256File(file), sha256);
    assert.equal(
      await downloadFile(url, file, { sha256, size: body.length }),
      false,
    );
    assert.equal(requests, 1);
    const second = path.join(dir, "voice-bad.onnx");
    await assert.rejects(
      () => downloadFile(url, second, { sha256 }),
      /Checksum mismatch/,
    );
    assert.equal(fs.existsSync(second), false);
    assert.equal(fs.existsSync(second + ".part"), false);
    assert.equal(requests, 2);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
