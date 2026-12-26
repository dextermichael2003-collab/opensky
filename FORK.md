# Opensky customization fork

**Status: under active development and testing.** This fork
(`dextermichael2003-collab/opensky`) adds local features to
[saadkamal/opensky](https://github.com/saadkamal/opensky). Expect rough edges;
the features are being tested in the fork before anything is offered upstream.
No upstream pull request, issue or announcement has been sent for these changes.
An unsigned Windows x64 prerelease test package is available for early
feedback at
[`v0.9.17-unsigned-preview`](https://github.com/dextermichael2003-collab/opensky/releases/tag/v0.9.17-unsigned-preview);
see [SIGNING.md](SIGNING.md) for signing and stable-release prerequisites.

## What is added

| Feature                                                                                                                                                                           | Where it lives                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| OpenCode Go support in the custom OpenAI-compatible gateway: a stable `x-opencode-session` header for model listing and chat, sent only to `https://opencode.ai/inference/go/...` | `app/opencode.js`, `app/vercel.js`, `app/chat-completions.js`, `app/connections.js`, `app/main.js` |
| Local spoken replies with Piper, played as WebAudio inside Opensky’s bar so Chromium echo cancellation keeps full-duplex listening clear                                          | `app/tts.js`, `app/speech-player.js`, `app/bar.js`, `app/settings.js`, `app/main.js`               |
| Voice settings in Settings → Voice: enable, engine, Piper voice, Speaker ID, speed, sentence pause, volume, SAPI voice/rate fallback, Test voice and Stop                         | `app/settings.js`, `app/options.js`, `app/ui.css`                                                  |
| Second global shortcut `Ctrl+Alt+Space` for push-to-talk (starts or stops listening, cutting speech first). `Ctrl+Space` still opens the text prompt                              | `app/hotkey.js`, `app/main.js`, `app/bar.js`                                                       |
| Local speech provisioning script (pinned Piper 1.2.0 Windows x64 build + `en_US-libritts_r-medium` voice, SHA-256 checked), or copy from an existing Piper/voices folder          | `scripts/install-piper.js`                                                                         |

The upstream private local model on this computer (Qwen3-VL 2B) and “Your own
server” connections (for example Ollama on the LAN) are unchanged and remain
available when you want to avoid paid cloud models. Spoken replies themselves
add no cloud calls: Piper or Windows SAPI runs on this computer.

If you previously used separate companion helpers (a loopback OpenCode relay, a
speech bridge/voice panel, or a `Ctrl+Alt+Space` helper), turn those Startup
entries off before testing this fork. Otherwise the old PTT helper can own
`Ctrl+Alt+Space`, and the old speech bridge can play replies a second time. These
pieces are native here.

## Spoken replies

### 1. Add Piper and a voice

On Windows x64, download the pinned Piper build and voice into Opensky’s user
data folder (about 100 MB):

```powershell
node scripts/install-piper.js
```

The script checks these SHA-256 digests before keeping a file:

- Piper release zip: `f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea`
- Piper executable: `96f3da3811151580073e40bb4dd20eb0fb8115f5f5f76e2fb54282b3edfa5c1f`
- `en_US-libritts_r-medium.onnx`: `10bb85e071d616fcf4071f369f1799d0491492ab3c5d552ec19fb548fac13195`
- `en_US-libritts_r-medium.onnx.json`: `b471dc60d2d8335e819c393d196d6fbf792817f40051257b269878505bc9afb3`

If you already have a `piper/` folder and a `voices/` folder, copy them instead
(this is the portable path on macOS/Linux too):

```powershell
node scripts/install-piper.js --from C:\path\to\folder
```

`--from` copies `piper/` and voice files (`*.onnx` with their `.onnx.json`) into
the same locations. `--home <folder>` writes somewhere else; to make Opensky use
that folder, set `OPENSKY_SPEECH_HOME` before starting it. The default
destination is Opensky’s user data folder (`%APPDATA%\Opensky` on Windows).

The repository does not commit Piper binaries or voice models.

### 2. Turn it on

Restart Opensky, open **Settings → Voice**, and turn on **Speak replies**.

- **Piper** settings: Piper voice, Speaker ID (shown for multi-speaker voices
  such as `en_US-libritts_r-medium`, 0–903), Speed (0.5–2.0×), Sentence pause
  (0–1.5 s), and Volume.
- **Windows SAPI fallback**: used when Piper is missing on Windows, or when you
  choose **Windows voice**. It has a Windows voice name (blank means the system
  default) and Speaking rate (−10 to +10), plus Volume. SAPI audio is also
  generated to a temporary WAV and played through Opensky’s renderer.
- **Test voice** speaks a short sample; **Stop** cuts it off. Changes apply to
  the next reply.

Spoken replies read final answer replies (`kind: "reply"`), not every status
line or built-in “Done” action. To keep spoken answers to one or two short
sentences, set **Settings → More → Instructions** to something like:

> Keep replies to one or two short sentences. Do not read code blocks or URLs aloud.

### 3. Full-duplex behaviour

The bar’s microphone stays on while a reply is spoken. The reply WAV is sent as
decoded audio to Opensky’s own renderer and played through WebAudio, so
Chromium’s `echoCancellation` on the microphone can cancel it from the capture
stream. Starting another request, pressing **Stop**, opening Settings, typing in
the bar, or pressing the push-to-talk shortcut cuts the current speech. Each
reply replaces the previous one.

Temporary WAVs live in `<user data>/tts-tmp` (or `$OPENSKY_SPEECH_HOME/tts-tmp`)
and are deleted after reading; older leftovers are pruned after 15 minutes.
Reply text is passed to the local speech process on stdin and is not logged.
The only data sent to the bar is the generated audio bytes for playback.

## Push-to-talk: `Ctrl+Alt+Space`

- **`Ctrl+Space`** keeps its upstream meaning: open the bar for typing (or
  start listening when “Start listening when Opensky opens” is on).
- **`Ctrl+Alt+Space`** cuts any playing reply, opens the bar and starts voice
  capture. Press it again while listening to stop the microphone. If Opensky is
  already listening during a full-duplex reply, it stops listening.
- If `Ctrl+Alt+Space` is already taken, or the main shortcut had to fall back to
  it, Settings → Voice shows that push-to-talk is unavailable instead of
  claiming it works. On GNOME/Wayland-only sessions app shortcuts are not
  registered, so this shortcut is unavailable there too.
- If you are not set up yet, push-to-talk opens setup; if no AI is configured
  yet, it opens the AI setup page.

## OpenCode Go without a relay

Before this fork, Opensky used a loopback relay on `127.0.0.1:8790` that added
`x-opencode-session` to requests. The fork now does that itself:

1. Open **Settings → Your AI → Switch**, choose **Connect your own server**
   (or use the setup flow).
2. Enter the base URL `https://opencode.ai/inference/go/openai/v1`, paste your
   OpenCode Go key, fetch or type the model (for example `deepseek-v4.1-flash`),
   and press **Continue** / **Connect**.
3. Changing the base URL clears the previously saved key by design, so paste the
   key for this address when switching from the old relay URL.

The session id is generated once, stored in `<user data>/opencode-session`, and
sent only as `x-opencode-session` to `https://opencode.ai` on the two OpenCode
Go v1 paths (`/inference/go/openai/v1` or `/inference/go/v1`), including `/models`,
model tests and `/chat/completions`. It is not an API key and is never sent to
other custom servers. Loopback/relay URLs keep working unchanged (without this
header added by Opensky), and HTTP or non-default ports never receive it.

## Verification and current limits

- Unit and integration tests live in `test/opencode.test.js`, `test/tts.test.js`,
  `test/speech-player.test.js`, `test/hotkey.test.js` and
  `test/install-piper.test.js`, alongside the existing Opensky checks.
- `npm run check` passes on the development machine (1745 tests: 1734 passed,
  11 skipped, 0 failures; Prettier clean), including the Gemini pre-setup
  retry tests and the fork-pointed updater URL tests.
- Real Piper 1.2.0 (`en_US-libritts_r-medium`, speaker 5) and Windows SAPI both
  synthesized valid RIFF WAVs on the development machine.
- `npm run smoke` passes end-to-end (exit 0) when a tiny Windows helper brings
  the smoke bar window to the foreground once before the practice Tab handoff;
  without that helper it times out at the synthetic focus handoff here, and the
  untouched upstream commit fails identically. Treat the helper as a test-host
  workaround and still validate smoke on a normal interactive desktop or CI.
- An unpacked Windows build (`dist/win-unpacked`) was produced from this
  checkout by reusing the installed 0.9.17 whisper/llama/control binaries;
  package verification passed. It is unsigned and not a release artifact.
- A full Windows package test build (`dist/release-test`, built from
  `f439e68` with `--win --x64 --publish never` and the dev app ID override
  `app.opensky.desktop.dev`) produced `Opensky-0.9.17-win-x64.zip`
  (230,769,158 bytes, SHA-256
  `a5cbd3440ac1b3dbf8a9bffe0b2145ba3c846fda11f0c7c6329e72f121b27d86`) and
  `Opensky-0.9.17-win-x64-Setup.exe` (192,416,189 bytes, SHA-256
  `fb1c5971230ca11dcd971aa4117348d2c7f68aed1bd7353102231a2313fe3979`), plus
  `latest.yml` and the blockmap. `Get-AuthenticodeSignature` reports
  `NotSigned`: no signing certificate is configured. These are local test
  artifacts, not a published release.
- Packaging caveat (development laptop, Node 26, electron-builder 26.18.1):
  the default NSIS `makensis.cmd` entrypoint failed with `unterminated string
  parsing line at <command line>:42` on the quoted `VIAddVersionKey`
  arguments. Pointing `ELECTRON_BUILDER_NSIS_DIR` at a legacy-layout copy of
  the NSIS 3.12 bundle (bundle root plus the real `Bin\makensis.exe`) makes
  electron-builder invoke the compiler directly, and the build then succeeds.
  No repository files were changed for this host workaround.
- Release prerequisites before any public binary: provide a Windows
  code-signing certificate (`CSC_LINK`/`CSC_KEY_PASSWORD` or the Windows cert
  store) and set `publisherName` to that certificate's publisher; choose and
  confirm a fork-specific `appId` rather than shipping upstream's
  `app.opensky.desktop`; publish a stable GitHub release with the installer,
  zip, `latest.yml` and blockmap. Update checks and package publish metadata
  point at `dextermichael2003-collab/opensky` (`f439e68`). An unsigned
  prerelease (`v0.9.17-unsigned-preview`, tagged at `f8d63a7`) is published
  with only the Setup.exe and zip for early testing; the updater ignores
  prereleases and non-semver tags. See [SIGNING.md](SIGNING.md) for signing
  options and verification steps.
- Live checks in that unpacked build (2026-12-26): Settings → Voice rendered;
  **Speak replies** enabled; Piper voice, Speaker ID, speed, pause and volume
  controls shown; **Test voice** played and completed; changing Speaker ID and
  Volume persisted and restored through the UI; `Ctrl+Alt+Space` started
  listening (~3.2 s cold) and stopped it; a typed native OpenCode Go request
  (`deepseek-v4.1-flash`) returned and spoke its reply; a quiet full-duplex
  request returned and spoke “full duplex confirmed.” while the bar stayed
  listening for 10 s afterwards with no self-trigger; and
  `<user data>/opencode-session` was created. An earlier run produced an extra
  reply when someone at the computer spoke during the test; a quiet rerun
  produced no echo.
- Still to verify before wider sharing: signed installer/release packaging,
  a clean interactive smoke pass, and real macOS/Linux runs. Raw
  `npm run smoke` was retried without the helper on 2026-12-26 and still timed
  out at the same Setup focus handoff on the automation desktop. The unsigned
  Windows prerelease remains a development preview until signing and release
  checks are complete. SAPI was verified by real WAV synthesis on Windows
  rather than through the Settings preview.
- Automated Piper download/extract is Windows x64 only; macOS/Linux need a
  manually installed Piper and `--from`. SAPI is Windows-only.

## Community PR and fork scan (2026-12-26)

I checked the open upstream PRs and active forks before deciding what to borrow.
The only idea ported so far is the small Gemini pre-setup close retry from
devendrati’s fork; the rest are not copied. A fuller catalog with links,
effort/risk notes and port/watch/skip recommendations is in
[FORK_CANDIDATES.md](FORK_CANDIDATES.md).

- **Open upstream PRs:** `#873` (saadkamal, real scrolls ending with “Did that
  work?”), `#871` (DeputyFifeofMayberry, draft: let an API-key/custom-server AI
  correct each bad reply once), `#850` (saadkamal, cookie consent and voice
  approval), `#826` (ravikiran-pro, draft: COSMIC Wayland portal). `#873`,
  `#850` and `#826` are upstream bug/platform work best left to their authors.
  **`#871` is the most relevant to our OpenCode Go gateway** because it
  improves recovery from cut-off/empty replies, but it touches the streaming
  core and is still a draft; revisit it when it is ready.
- **`devendratiwaritech-max/copy-from-saadkamal`** (11 commits ahead, 638
  behind): “Speak final replies aloud” uses browser `speechSynthesis` in the
  bar. Our fork supersedes that with local Piper/SAPI voices, reply-only
  filtering, stop controls and renderer playback. Its separate “Stream Gemini
  Live audio replies” uses the bar’s WebAudio context for live model audio,
  which is a possible idea if live-voice audio support is added later.
- **`Rublev13/Open-Sky-Next`** (40 ahead, 516 behind): a rebranded fork with
  local Russian STT (GigaAM), LM Studio/local-model discovery, MCP controls and
  many platform changes. Our Piper voice picker already accepts any installed
  Piper voice; local model discovery is worth reimplementing as a small
  standalone feature if wanted, not cherry-picking from this diverged branch.
- **`huowangque/opensky`** (17 ahead, 509 behind): cloud speech APIs, DeepSeek
  thinking, Windows action changes. Cloud speech conflicts with this fork’s
  local-first speech goal and much of the Windows work predates current
  upstream fixes; skip for now.
- **`farazkayan/OpenSky-Next`** (44 ahead, 518 behind) and
  **`Henri178/GhostCursor`**: general agent-session/input redesigns and
  Office-preview/Cursor experiments. Too broad or outside the voice/gateway
  scope; revisit later if needed.
- **`raffaalkauts/kaededive`** and **`TPSGroup-ti/opensky`**: theme/rename and
  unrelated FastAPI work; not relevant.

Upstream focus (until 31 December 2026) is bug fixes; these are fork
customizations and are not being submitted upstream yet.
