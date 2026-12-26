const test = require("node:test");
const assert = require("node:assert/strict");
const { pushToTalk, registerPushToTalk, labels } = require("../app/hotkey");

function keyboard(options = {}) {
  const registered = new Map();
  return {
    registered,
    isRegistered: (value) =>
      registered.has(value) || !!options.taken?.has(value),
    register: (value, handler) => {
      if (options.fail) return false;
      if (options.throw) throw Error("invalid accelerator");
      if (registered.has(value)) return false;
      registered.set(value, handler);
      return true;
    },
  };
}

test("push-to-talk registers Control+Alt+Space without touching Ctrl+Space", () => {
  const shortcut = keyboard();
  let calls = 0;
  const toggled = () => calls++;
  assert.equal(registerPushToTalk(shortcut, toggled), true);
  assert.equal(pushToTalk, "Control+Alt+Space");
  assert.equal(shortcut.registered.has("Control+Alt+Space"), true);
  assert.equal(shortcut.registered.has("Control+Space"), false);
  shortcut.registered.get("Control+Alt+Space")();
  assert.equal(calls, 1);
  assert.deepEqual(labels(pushToTalk, "win32"), ["Ctrl", "Alt", "Space"]);
  assert.deepEqual(labels(pushToTalk, "darwin"), ["⌃", "⌥", "Space"]);
});

test("push-to-talk stays quiet when its keys are taken or registration fails", () => {
  const already = keyboard({ taken: new Set(["Control+Alt+Space"]) });
  assert.equal(
    registerPushToTalk(already, () => {}),
    false,
  );
  assert.equal(already.registered.size, 0);

  const fallback = keyboard({ taken: new Set(["Control+Alt+Space"]) });
  assert.equal(
    registerPushToTalk(fallback, () => {}, "Control+Shift+Space"),
    true,
  );
  assert.equal(fallback.registered.has("Control+Shift+Space"), true);

  const failed = keyboard({ fail: true });
  assert.equal(
    registerPushToTalk(failed, () => {}),
    false,
  );

  const threw = keyboard({ throw: true });
  assert.equal(
    registerPushToTalk(threw, () => {}),
    false,
  );

  const invalid = keyboard();
  assert.equal(registerPushToTalk(invalid, "not a callback"), false);
  assert.equal(
    registerPushToTalk(invalid, () => {}, ""),
    false,
  );
});
