const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  isOpenCodeGo,
  headers,
  session,
  newSession,
  sessionFile,
} = require("../app/opencode");
const { CustomGateway } = require("../app/vercel");
const { inspectServer } = require("../app/connections");

const root = "https://opencode.ai/inference/go/openai/v1";
const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), "opensky-oc-"));

test("only the OpenCode Go HTTPS roots receive its session header", () => {
  for (const address of [
    root,
    root + "/",
    root + "/chat/completions",
    "https://opencode.ai/inference/go/v1",
  ])
    assert.equal(isOpenCodeGo(address), true, address);
  for (const address of [
    "http://opencode.ai/inference/go/openai/v1",
    "http://127.0.0.1:8790/inference/go/openai/v1",
    "https://example.com/inference/go/openai/v1",
    "https://opencode.ai/inference/other",
    "https://opencode.ai.evil.example/inference/go/openai/v1",
    "https://opencode.ai@evil.example/inference/go/openai/v1",
    "https://opencode.ai/inference/go/openai/v1?key=1",
    "https://opencode.ai:8443/inference/go/openai/v1",
    "not a URL",
    "",
    undefined,
  ])
    assert.equal(isOpenCodeGo(address), false, String(address));
});

test("session ids are stable, valid and saved only where OpenCode Go uses them", () => {
  const dir = temporary();
  try {
    const first = session(dir);
    assert.match(first, /^ses_opensky_[0-9a-f]{24}$/);
    assert.equal(session(dir), first);
    assert.equal(fs.readFileSync(sessionFile(dir), "utf8").trim(), first);
    fs.writeFileSync(sessionFile(dir), "too short\n");
    const replaced = session(dir);
    assert.notEqual(replaced, "too short");
    assert.match(replaced, /^ses_opensky_[0-9a-f]{24}$/);
    assert.equal(fs.readFileSync(sessionFile(dir), "utf8").trim(), replaced);
    assert.equal(
      newSession(() => Buffer.from("0102030405060708090a0b0c", "hex")),
      "ses_opensky_0102030405060708090a0b0c",
    );
    assert.equal(headers(root, dir)["x-opencode-session"], replaced);
    const other = temporary();
    try {
      assert.deepEqual(headers("https://example.com/v1", other), {});
      assert.equal(fs.existsSync(sessionFile(other)), false);
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const callbacks = (answers, extra = {}) => ({
  model: "deepseek-v4.1-flash",
  preferences: "",
  arm() {},
  cancel() {},
  status() {},
  frame: async () => "picture",
  act: async () => {},
  done: (message) => answers.push(message),
  error: (message) => answers.push({ error: message }),
  ...extra,
});

test("custom gateway sends the session header only to OpenCode Go", async () => {
  const dir = temporary();
  try {
    const id = headers(root, dir)["x-opencode-session"];
    for (const [address, expected] of [
      [root, id],
      ["https://gateway.example.com/v1", undefined],
    ]) {
      const answers = [];
      const seen = [];
      const client = new CustomGateway(
        "secret-key",
        callbacks(answers, {
          baseUrl: address,
          opencodeSession: id,
        }),
        async (url, init) => {
          seen.push({ url, headers: init.headers });
          return Response.json({
            choices: [{ message: { content: "Hello there." } }],
          });
        },
      );
      await client.ask("Say hello");
      assert.deepEqual(answers, ["Hello there."]);
      assert.equal(seen.length, 1);
      assert.equal(seen[0].url, address + "/chat/completions");
      assert.equal(seen[0].headers.Authorization, "Bearer secret-key");
      assert.equal(seen[0].headers["x-opencode-session"], expected);
    }
    const answers = [];
    const client = new CustomGateway(
      "secret-key",
      callbacks(answers, { baseUrl: root }),
      async (_url, init) => {
        assert.equal(init.headers["x-opencode-session"], undefined);
        return Response.json({
          choices: [{ message: { content: "No session." } }],
        });
      },
    );
    await client.ask("Hi");
    assert.deepEqual(answers, ["No session."]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("server inspection forwards OpenCode Go headers to list and test requests", async () => {
  const dir = temporary();
  try {
    const id = headers(root, dir)["x-opencode-session"];
    const seen = [];
    const models = await inspectServer(
      root,
      "secret-key",
      async (url, init) => {
        seen.push({ url, headers: init.headers });
        if (url.endsWith("/models"))
          return Response.json({ data: [{ id: "deepseek-v4.1-flash" }] });
        return Response.json({
          choices: [{ message: { content: "red blue" } }],
        });
      },
      "",
      { "x-opencode-session": id },
    );
    assert.equal(models.models[0].id, "deepseek-v4.1-flash");
    assert.equal(models.models[0].sees, true);
    assert.equal(seen.length, 2);
    for (const request of seen) {
      assert.equal(request.headers.Authorization, "Bearer secret-key");
      assert.equal(request.headers["x-opencode-session"], id);
    }
    assert.ok(seen[0].url.endsWith("/models"));
    assert.ok(seen[1].url.endsWith("/chat/completions"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
