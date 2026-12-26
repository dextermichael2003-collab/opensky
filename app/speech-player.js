// Plays spoken replies in Opensky's own renderer. Chromium's echo cancellation
// can then remove the reply from the listening microphone stream, so the bar
// stays ready for the next request while it talks.
class SpeechPlayer {
  constructor(AudioContext = globalThis.AudioContext) {
    this.AudioContext = AudioContext;
    this.context = null;
    this.source = null;
    this.gain = null;
    this.token = 0;
  }

  stop() {
    this.token++;
    const source = this.source;
    const gain = this.gain;
    this.source = this.gain = null;
    if (source) {
      try {
        source.stop();
      } catch {
        // It may already have finished.
      }
      try {
        source.disconnect();
      } catch {
        // A disconnected source has nothing left to release.
      }
    }
    try {
      gain?.disconnect();
    } catch {
      // A disconnected gain has nothing left to release.
    }
  }

  async play(audio, volume = 1) {
    if (typeof audio !== "string" || !audio) return false;
    this.stop();
    const token = this.token;
    try {
      if (!this.AudioContext) return false;
      if (!this.context) this.context = new this.AudioContext();
      const context = this.context;
      if (context.state === "suspended") await context.resume();
      if (token !== this.token) return false;
      const binary = atob(audio);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const buffer = await context.decodeAudioData(bytes.buffer);
      if (token !== this.token) return false;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      const amount = Number(volume);
      gain.gain.value = Number.isFinite(amount)
        ? Math.max(0, Math.min(1, amount))
        : 1;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => {
        if (this.source !== source) return;
        this.source = null;
        this.gain = null;
        try {
          gain.disconnect();
        } catch {
          // The context may have been closed meanwhile.
        }
      };
      this.source = source;
      this.gain = gain;
      source.start();
      return true;
    } catch {
      return false;
    }
  }
}

if (typeof module !== "undefined") module.exports = { SpeechPlayer };
