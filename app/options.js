const { languageCode } = require("./languages");
const { pointerMode } = require("./input-guard");

// Settings apply one at a time, as soon as someone changes them. Each has its
// own check, so a window can't store anything else.
const flag = (value) => typeof value === "boolean";
const options = {
  voice: flag,
  autoListen: flag,
  localVoice: flag,
  speakReplies: flag,
  speechEngine: (value) => ["piper", "sapi"].includes(value),
  speechVoice: (value) =>
    typeof value === "string" &&
    (value === "" || /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(value)),
  speechSpeaker: (value) =>
    Number.isInteger(value) && value >= 0 && value <= 65535,
  speechSpeed: (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0.5 &&
    value <= 2,
  speechVolume: (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1,
  speechPause: (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1.5,
  speechNoiseScale: (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1.5,
  speechNoiseW: (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1.5,
  sapiVoice: (value) =>
    typeof value === "string" &&
    value.length <= 120 &&
    /^[A-Za-z0-9 ._-]*$/.test(value),
  sapiRate: (value) => Number.isInteger(value) && value >= -10 && value <= 10,
  slow: flag,
  shareControls: flag,
  oneWindow: flag,
  automaticUpdates: flag,
  reviewMode: (value) => ["matters", "all", "never"].includes(value),
  speed: (value) => ["", "priority", "ultrafast"].includes(value),
  pointerMode: (value) => value === pointerMode(value),
  language: (value) =>
    typeof value === "string" && languageCode(value) === value,
  preferences: (value) => typeof value === "string" && value.length <= 3000,
  show: (value) => ["bar", "dock", "both"].includes(value),
  setupStep: (value) =>
    typeof value === "string" && /^[a-z]{1,20}$/.test(value),
};
function setOption(config, name, value) {
  if (!Object.hasOwn(options, name) || !options[name](value))
    throw Error("That setting couldn’t be changed.");
  const next = { ...config, [name]: value };
  // This is their own choice now, so an update leaves it alone.
  if (name === "reviewMode") next.asksLess = true;
  return next;
}
module.exports = { setOption };
