const test = require("node:test");
const assert = require("node:assert/strict");
const { SpeechPlayer } = require("../app/speech-player");

const encoded = (text) => Buffer.from(text, "utf8").toString("base64");
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fakeAudio({ pending = false, failDecode = false } = {}) {
  const contexts = [];
  const pendingDecodes = [];
  class FakeContext {
    constructor() {
      this.state = "suspended";
      this.resumed = 0;
      this.destination = { name: "destination" };
      this.sources = [];
      this.gains = [];
      this.decoded = null;
      contexts.push(this);
    }
    async resume() {
      this.resumed++;
      this.state = "running";
    }
    decodeAudioData(bytes) {
      if (failDecode) return Promise.reject(Error("bad audio"));
      this.decoded = Buffer.from(bytes);
      if (!pending) return Promise.resolve({ decoded: true });
      return new Promise((resolve) => {
        pendingDecodes.push(resolve);
      });
    }
    createBufferSource() {
      const source = {
        buffer: null,
        started: false,
        stopped: 0,
        disconnected: 0,
        onended: null,
        connect(to) {
          this.to = to;
        },
        start() {
          this.started = true;
        },
        stop() {
          this.stopped++;
        },
        disconnect() {
          this.disconnected++;
        },
      };
      this.sources.push(source);
      return source;
    }
    createGain() {
      const gain = {
        gain: { value: 0 },
        connected: null,
        disconnected: 0,
        connect(to) {
          this.connected = to;
        },
        disconnect() {
          this.disconnected++;
        },
      };
      this.gains.push(gain);
      return gain;
    }
  }
  return {
    FakeContext,
    contexts,
    finish: (value = { decoded: true }) => {
      for (const resolve of pendingDecodes.splice(0)) resolve(value);
    },
  };
}

test("plays audio through a resumed context, volume gain and destination", async () => {
  const fake = fakeAudio();
  const player = new SpeechPlayer(fake.FakeContext);
  assert.equal(await player.play(encoded("hello"), 0.55), true);
  assert.equal(fake.contexts.length, 1);
  const context = fake.contexts[0];
  assert.equal(context.resumed, 1);
  assert.equal(context.decoded.toString(), "hello");
  const [source] = context.sources;
  const [gain] = context.gains;
  assert.equal(source.started, true);
  assert.deepEqual(source.buffer, { decoded: true });
  assert.equal(source.to, gain);
  assert.equal(gain.connected, context.destination);
  assert.equal(gain.gain.value, 0.55);
  assert.equal(await player.play(encoded("again"), 5), true);
  assert.equal(fake.contexts.length, 1);
  assert.equal(source.stopped, 1);
  assert.equal(context.gains[1].gain.value, 1);
  assert.equal(await player.play(encoded("quiet"), -2), true);
  assert.equal(context.gains[2].gain.value, 0);
  player.stop();
  assert.equal(context.sources[2].stopped, 1);
  assert.equal(context.gains[2].disconnected, 1);
  assert.equal(await player.play(encoded("default")), true);
  assert.equal(context.gains[3].gain.value, 1);
});

test("Stop or a newer reply cancels a pending decode without starting stale audio", async () => {
  const fake = fakeAudio({ pending: true });
  const player = new SpeechPlayer(fake.FakeContext);
  const pending = player.play(encoded("old"), 0.8);
  await tick();
  player.stop();
  fake.finish();
  assert.equal(await pending, false);
  assert.equal(fake.contexts[0].sources.length, 0);

  const second = fakeAudio({ pending: true });
  const player2 = new SpeechPlayer(second.FakeContext);
  const first = player2.play(encoded("first"), 0.8);
  await tick();
  const next = player2.play(encoded("second"), 0.8);
  await tick();
  second.finish();
  assert.equal(await first, false);
  assert.equal(await next, true);
  assert.equal(second.contexts[0].sources.length, 1);
  assert.equal(second.contexts[0].sources[0].started, true);
});

test("invalid audio and missing WebAudio fail quietly", async () => {
  assert.equal(await new SpeechPlayer(undefined).play("", 1), false);
  const failed = fakeAudio({ failDecode: true });
  assert.equal(
    await new SpeechPlayer(failed.FakeContext).play(encoded("bad"), 1),
    false,
  );
  assert.equal(
    await new SpeechPlayer(undefined).play(encoded("no context"), 1),
    false,
  );
});
