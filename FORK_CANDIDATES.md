# Fork and PR candidate catalog

Status: active research list. One idea has been ported so far — the Gemini
pre-setup close retry from devendrati’s fork (see below). Everything else is not
implemented. Reviewed 2026-12-26 against upstream `saadkamal/opensky` base
`987c88b` and the public PR/fork state at that time. Fork branches are hundreds
of commits behind and include rebrands or unrelated work; reimplement small
pieces on the current base instead of merging a fork branch.

## Recommendation key

- **Watch** — valuable, but owned by upstream or not ready.
- **Candidate** — reimplement or study if it fits our voice/gateway/local-AI scope.
- **Already upstream** — present in our base; no port needed.
- **Skip** — unrelated, conflicting with local-first, or too broad/outdated.

## Upstream PRs (open on 2026-12-26)

| PR                                                                                                                | Author               | Status / scope                                                                                             | Why it might matter                                                                                                                                                                                  | Decision                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#871](https://github.com/saadkamal/opensky/pull/871) — Let an AI behind an API key correct each bad reply once   | DeputyFifeofMayberry | Draft. `app/chat-completions.js`, `chat-stream.js`, `openai.js`, `realtime.js`, `zoom.js`; extensive tests | Directly relevant to OpenCode Go/custom gateways: recovers from empty, cut-off or malformed replies once without repairing/executing them; after a usable reply the next mistake gets its own chance | **Watch**: highest-value item for our model path. Too invasive to copy while draft; review again when marked ready or upstream merges it. Could then validate with our gateway tests and OpenCode Go `deepseek-v4.1-flash`. |
| [#873](https://github.com/saadkamal/opensky/pull/873) — A real scroll on a web page ends with “Did that work?”    | saadkamal            | Open. `app/controls/outcome.js`, `test/action-outcomes.test.js`                                            | Improves scroll verification on real pages (column walk fallback + 20% spread threshold so images/ads loading don’t hide a real scroll)                                                              | **Watch (upstream-owned)**: bug fix in the maintainer’s area. Take upstream when merged; don’t duplicate.                                                                                                                   |
| [#850](https://github.com/saadkamal/opensky/pull/850) — Cookie consent ask + voice “Allow” for unreadable buttons | saadkamal            | Open. Approval rules (`commands.js`, `controls/cost.js`, `guard.js`), docs/tests                           | Clarifies that accepting cookies isn’t accepting terms and allows spoken “Allow” on pictured but unreadable buttons                                                                                  | **Watch (upstream-owned)**: directly changes the ASK rules and security text; prefer upstream’s version. Review our voice approval path if/when it lands.                                                                   |
| [#826](https://github.com/saadkamal/opensky/pull/826) — COSMIC (Pop!_OS) Wayland portal support                   | ravikiran-pro        | Draft. New `app/cosmic.py` + GNOME/portal tweaks, Python tests                                             | Better Linux desktop coverage                                                                                                                                                                        | **Skip** for this Windows-focused fork unless we later target Linux desktops. Maintainer plans their own implementation per PR notes.                                                                                       |

## Fork ideas

### devendratiwaritech-max/copy-from-saadkamal (11 ahead, 638 behind; rebranded “Yodha”)

| Idea / commit                                                                                                                                      | What it does                                                                                                                                                             | Relevance / risk                                                                                                                                          | Decision                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Speak final replies aloud](https://github.com/devendratiwaritech-max/copy-from-saadkamal/commit/5fb3f36e)                                         | Calls browser `speechSynthesis` in the bar on status/reply text                                                                                                          | Superseded by our local Piper/SAPI voices, reply filtering, stop controls, renderer AEC and Voice settings                                                | **Already covered by our fork**                                                                                                                                               |
| [Stream Gemini Live audio replies](https://github.com/devendratiwaritech-max/copy-from-saadkamal/commit/3ae420ac)                                  | Decodes streamed Gemini PCM chunks and schedules WebAudio `BufferSource`s in the bar (`outputContext`, `outputTime`, cancel on reset); adds Gemini speech language codes | Could reuse our `SpeechPlayer` / renderer AEC approach if we add live Gemini/OpenAI audio playback. Separate feature, not needed for local spoken replies | **Candidate** (reimplement on current Gemini wire code if live-voice output is wanted)                                                                                        |
| [Retry transient Gemini setup disconnects](https://github.com/devendratiwaritech-max/copy-from-saadkamal/commit/444eae9c)                          | Retries the Gemini Live websocket setup for a set of transient close codes (1000/1001/1006/1011–1014) before setup completes                                             | Small reliability idea for Gemini Live users; check current `gemini.js` behavior first because fork predates many upstream Gemini fixes                   | **Ported** on top of current `gemini.js`: one retry for transient close codes before setup completes, with no replay after setup or on established sessions; two tests added. |
| [Release failed screen captures and let the next request retry](https://github.com/devendratiwaritech-max/copy-from-saadkamal/commit/727dbe1c)     | Cleans up a failed `getDisplayMedia` attempt so a retry isn’t blocked                                                                                                    | Current base `bar.js` already has careful capture state/release and newer tests around failed opens; likely superseded                                    | **Already upstream / verify diff first**                                                                                                                                      |
| [Accept the exact pixel Windows chose at fractional display scales](https://github.com/devendratiwaritech-max/copy-from-saadkamal/commit/e353d6d1) | Pointer position check accepts the pixel Electron returns at 125–175% scaling                                                                                            | Current base `app/input-guard.js` has `alignWindowsPointer` + `dipToScreenPoint` with the same intent and tests                                           | **Already upstream**                                                                                                                                                          |
| F1–F12 shortcut keys / reply copy / transient fixes                                                                                                | Hotkey parsing and small UI ideas                                                                                                                                        | Current `hotkey.js` already parses F1–F24; copy button and branded voice controls are cosmetic/rebrand                                                    | **No port needed**                                                                                                                                                            |
| Google search / Yodha branding / cloud controls                                                                                                    | Adds branded tools and cloud search                                                                                                                                      | Conflicts with local-first/privacy scope and adds external data flows                                                                                     | **Skip**                                                                                                                                                                      |

### Rublev13/Open-Sky-Next (40 ahead, 516 behind; rebranded “Open Sky Next”)

Huge diverged branch with many bundled commits; not cleanly cherry-pickable.
Potentially interesting pieces from commit summaries and file review:

| Idea                                                           | What it does                                                                                  | Relevance / risk                                                                                                                                                                                   | Decision                                       |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Local model discovery / LM Studio integration                  | Expands local-server discovery and setup (LM Studio/Ollama), local gateway/vision adjustments | Aligns with low-token/local-model goal, but the commit mixes many features and a rebrand; reimplementing a small LM Studio discovery probe on current `connections.js` would be safer than copying | **Candidate (future, small reimplementation)** |
| Local Russian STT (GigaAM native component)                    | Bundles a Russian speech-recognition server and tests                                         | Separate native binary and language-specific UX; our Piper picker can already use Russian Piper voices for output. Only relevant if we need local Russian input beyond Whisper                     | **Skip for now / study if needed**             |
| MCP controls, calculator, window commands, installer workflows | New local action surfaces and packaging/CI                                                    | Broad product expansion, not part of our voice/gateway/PTT scope; would require new security approvals and design review                                                                           | **Skip**                                       |

### huowangque/opensky (17 ahead, 509 behind)

| Idea / commit                                                                                  | What it does                                                                                                                                                                    | Relevance / risk                                                                                                                                                                     | Decision                                                                     |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [Drag and press-and-hold mouse actions](https://github.com/huowangque/opensky/commit/0c6d3bb6) | Adds `drag` action with `x2/y2` and duration for press-and-hold; touches the action schema, cost/approval rules, pointer/native drivers, guard, question/review, i18n and tests | Genuinely useful desktop capability (sliders, drag-and-drop, creative apps), but high-risk input path and a large schema/approval change; must be reimplemented against current base | **Candidate (research, high effort)** only if drag actions become a priority |
| Safe `open_file` document action                                                               | New file-open action and stop hints                                                                                                                                             | Could help open documents in desktop apps, but expands the action allowlist and security model; fork is far behind                                                                   | **Candidate (research)** if a concrete user need appears                     |
| Chinese Whisper hints / cloud speech APIs                                                      | Language-specific recognition hints and optional cloud STT                                                                                                                      | Cloud speech conflicts with our local-only speech goal; i18n hints could be studied separately                                                                                       | **Skip cloud speech; maybe borrow hints later**                              |
| Speed up Windows snapshots, DeepSeek thinking, target-change details, paused input             | Windows latency tuning and model/UX changes                                                                                                                                     | Much of this area is addressed by current upstream (e.g. `chat-stream.js` event/total caps and reasoning history; newer Windows helpers/guard tests)                                 | **Already upstream / verify before any port**                                |

### farazkayan/OpenSky-Next (44 ahead, 518 behind; rebranded Open Sky Next)

| Idea                                                                                                             | What it does                                                                             | Relevance / risk                                                                                                                                       | Decision                                                                      |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| AgentSession + screen history management                                                                         | New agent session object and screenshot history                                          | Could improve multi-step context, but is a large architectural change built on an old base                                                             | **Skip / study only**                                                         |
| Serialized held-input cleanup ([commit](https://github.com/farazkayan/OpenSky-Next/commit/a7ca40a9) and related) | Queues button/key releases and awaits cleanup before relaunch; tests failure/concurrency | Reliability idea for stuck keys after failed input/relaunch on Windows; compare with current upstream input guard and Windows helpers before borrowing | **Candidate (small/medium reliability review)** if stuck-input issues surface |
| Gemini/high-level session changes, translations, cleanup fixes                                                   | Large old branch                                                                         | Superseded by current upstream in many places; fork is too far behind                                                                                  | **Skip wholesale**                                                            |

### Henri178/GhostCursor (16 ahead, 0 behind? separate product add-on)

A separate C#/Office “GhostCursor” layer on Opensky (`ghost/` folder; host-reply focus
handling, editable chart/preview experiments). Mostly outside voice and gateway
scope; read only if we explore Office document previews. **Skip for now.**

### Other scanned forks

- **raffaalkauts/kaededive** — theme/rename + open-app allowlist. **Skip**
  (not voice/gateway; open-app allowlist would need security review).
- **TPSGroup-ti/opensky** — unrelated FastAPI “Sky Island” code. **Skip**.

## Already in our upstream base (no port needed)

- SSE stream limits: `app/chat-stream.js` already separates a 16 MB total stream
  cap from a 1 MB single-event cap (`maxBytes` / `maxEvent`) for long thinking
  responses.
- Fractional-scale Windows pointer verification: `app/input-guard.js`
  `alignWindowsPointer` already accepts the exact pixel Windows round-trips at
  125–175% scaling.
- Hotkey parsing for F1–F24 and the base Windows/mac shortcut guards in
  `app/hotkey.js`.
- DeepSeek `reasoning_content` history replay and `chat-completions` streaming
  protections are already covered by upstream code/tests in this base.
- Our fork’s Piper/SAPI spoken replies and `Ctrl+Alt+Space` PTT supersede the
  older fork speech/PTT ideas.

## Evaluation checklist before porting anything

1. Diff the source commit against current upstream, not its old fork base.
2. Check license/provenance and whether the idea is already upstream.
3. Write a failing test on our base first; keep the existing fake drivers/inputs.
4. Security/privacy review: any new network call or file/input capability needs
   explicit opt-in, documented data flow, approvals and cancellation paths.
5. Add translations for ko/zh-Hans/zh-Hant and run `npm run check` plus
   clean-desktop smoke for desktop changes.
6. Record the decision here when a candidate is ported or rejected.
