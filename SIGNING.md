# Windows signing and release checklist

**Current state (2026-12-26):** this fork is **unsigned**. An unsigned Windows
x64 prerelease test build is published at
[`v0.9.17-unsigned-preview`](https://github.com/dextermichael2003-collab/opensky/releases/tag/v0.9.17-unsigned-preview)
for early feedback. It is marked prerelease so the updater ignores it, and
`Get-AuthenticodeSignature` reports `NotSigned`. No code-signing certificate
exists in the Windows current-user or local-machine certificate stores on the
development laptop. This file records what is needed when signing is set up.

## 1. Choose how to sign

- **Azure Trusted Signing** (`win.azureSignOptions` in electron-builder): cloud
  signing without shipping a `.pfx`. Requires a Microsoft Entra ID account with
  access to a Trusted Signing account and certificate profile. Configure
  `endpoint`, `certificateProfileName`, `codeSigningAccountName`, and
  `publisherName` in `build.win.azureSignOptions`; authenticate with Azure
  Identity environment credentials (for example a service principal), never a
  committed secret. electron-builder defaults the timestamp to
  `http://timestamp.acs.microsoft.com` and digest to `SHA256`. Check Azure's
  current eligibility and pricing before creating resources.
- **CA-issued OV/EV certificate as a `.pfx`** (`win.signtoolOptions`): set
  `WIN_CSC_LINK` (or `CSC_LINK`) to the certificate path, URL, or base64 data,
  and `WIN_CSC_KEY_PASSWORD` (or `CSC_KEY_PASSWORD`) to its password in the
  build environment only. For an EV certificate on a hardware token, install it
  in the Windows certificate store and set
  `win.signtoolOptions.certificateSubjectName` or `certificateSha1`; otherwise
  use a cloud/HSM-backed custom `win.signtoolOptions.sign` hook if the token
  cannot be exported. `signingHashAlgorithms` defaults to
  `["sha1", "sha256"]`; a SHA-256-only certificate/build can use
  `["sha256"]`.
- **OSS signing programs / self-signed certificates:** SignPath Foundation or
  similar programs may be available if the fork meets their current
  eligibility criteria. A self-signed certificate is useful only for local
  tests and does not remove SmartScreen warnings for other people.

Do not commit a certificate, password, token, HSM PIN, or signing script
secret. Prefer CI secrets or environment variables on the build machine.

## 2. Fork-specific identifiers and publisher names

Before building a signed release, decide and verify these in `package.json`:

1. **App ID:** the fork still carries upstream's `build.appId`
   (`app.opensky.desktop`). A signed public fork should use a distinct ID
   (for example `app.opensky.desktop.fork`) so installing it does not collide
   with or replace upstream Opensky. Existing test packages used the temporary
   CLI override `app.opensky.desktop.dev`; test an upgrade/fresh install after
   changing the ID.
2. **Signing publisher:** current `build.publish.publisherName`
   (`["Dexter Michael"]`) is a placeholder and is written into
   `resources/app-update.yml` for updater signature checks. Set
   `build.win.signtoolOptions.publisherName` (or
   `build.win.azureSignOptions.publisherName`) to the certificate's exact
   common name/subject publisher, and keep `build.publish.publisherName` in
   sync. The value must match the signed installer so update verification
   succeeds.
3. **Update metadata:** update checks and publish metadata already point at
   `dextermichael2003-collab/opensky`; stable updater releases need valid
   semver tags (`vX.Y.Z`), a non-prerelease GitHub release, and release assets
   named like `Opensky-X.Y.Z-win-x64-Setup.exe` plus `latest.yml`. The updater
   ignores prereleases and non-semver tags.

## 3. Build and verify a signed test package

Set signing variables in the shell/CI without printing them, then build to a
fresh output directory with `--publish never` first:

```powershell
$env:ELECTRON_BUILDER_NSIS_DIR = "C:\path\to\legacy-layout-nsis-3.12" # if the NSIS .cmd wrapper fails as in FORK.md
npx electron-builder --win --x64 --publish never --config.directories.output=dist/release-signed
```

Verify before publishing:

- `Get-AuthenticodeSignature` reports `Valid` for `Opensky-<version>-win-x64-Setup.exe`
  and for the packaged `Opensky.exe` (and the helper executables/DLLs covered
  by `win.signExts`). Check the signer subject matches the configured
  publisher and that a timestamp is present.
- If available, run `signtool verify /pa /v <file>` as a second check.
- Run `npm run check`; run `npm run smoke` on a normal interactive desktop.
- Install on a clean Windows profile/VM, verify Voice settings, local
  Piper/SAPI speech, `Ctrl+Alt+Space`, and update verification.
- Confirm `latest.yml` and `resources/app-update.yml` contain the matching
  `publisherName`, and record artifact sizes/SHA-256 hashes.

## 4. Stable release step

Publish the signed installer, zip, `latest.yml`, and blockmap as assets on a
non-prerelease GitHub release with a valid semver tag. Never upload
`builder-debug.yml` or local build logs (they contain local paths). Keep the
existing `v0.9.17-unsigned-preview` prerelease clearly marked unsigned, or
remove it only after a signed build replaces it and users have been told.
