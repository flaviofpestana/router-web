# Release provenance and privacy boundary

## Multiplatform package

The current release builds the Router Web core and ChatGPT bridge from this repository for Windows x64, Linux x64, macOS arm64, and macOS x64. Each package carries both installers, the root AGPL-3.0-only license, third-party notices, the unchanged vendored MIT license and provenance, and a SHA-256 index covering every other file in the package.

The [`v0.1.0` source tag](https://github.com/flaviofpestana/router-web/tree/v0.1.0) identifies the corresponding source, vendored code, dependency lockfile and build scripts for the AGPL packages. Build and verify it with `bun install --frozen-lockfile`, `bun run package:standalone` and `bun run verify:standalone`. The repository and release draft are private at this stage. When distributing binaries, provide recipients equivalent access to the corresponding source. Modified versions offered for remote interaction must also offer their corresponding source to those users under AGPL section 13.

The standalone build applies the existing Playwright CDP patch and makes its package and browser metadata statically discoverable. It embeds the tiktoken WASM through Bun's file loader for the bridge. These are local build adjustments to the installed dependencies and do not replace their license or the vendored bridge snapshot.

## Historical verification on 2026-12-03

Gitleaks 8.30.1 returned zero findings for the local release snapshot, history and both standalone bridge packages. The root MIT license is included. Git excludes the Bun cache and host-specific smoke scripts. Each package passed four SHA-256 checks. Remote CI remains a release step.

## Included release surface

- Router Web TypeScript source, tests, scripts and public documentation.
- Vendored `codex-chatgpt-web` 5.0.8-derived source with its MIT license and provenance record.
- `bun.lock` and package manifests for reproducible dependency resolution.
- Standalone Windows x64 and Linux x64 ChatGPT bridge binaries produced by `scripts/package-standalone.ts` with Bun 1.4.2.
- Production dependencies bundled into each compiled bridge, with collected package license texts beside the executable.

## Explicitly excluded

- `.env` files and access tokens.
- Browser cookies, storage state, profiles, chat history and login sessions.
- `~/.router-web`, `~/.openclaw`, dedicated Chrome profiles and local databases.
- Developer-specific `scripts/start-core.ps1`, runtime logs, build output and `node_modules` from the repository working copy.

Standalone packages create and use their runtime home only on the target machine. `ROUTER_WEB_CHATGPT_WEB_HOME` defaults to `~/.router-web/chatgpt-web`; that directory must never be committed or copied into a release archive.

## Build evidence

On 2026-11-05, `bun run package:standalone` built both targets with Bun 1.4.2 (349 modules per target). The packaging script emitted a per-target `RELEASE-MANIFEST.json` and `SHA256SUMS`; all four entries in each checksum file passed `sha256sum -c`.

Gitleaks v8.30.1 scanned the current 183-file candidate source surface on 2026-11-06 and found 0 leaks. The current Git history contains 1 commit and also scanned with 0 findings. The regenerated Linux x64 and Windows x64 standalone package directories each contain 13 files and scanned with 0 findings; their four checksum-covered release files each passed `sha256sum -c` 4/4. Scanner image digest: `sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f`.

The installed dependency graph contained 107 packages and passed the license audit with 0 undeclared and 0 unsupported identifiers. This historical build used MIT for the root project, copyright 2026 Flávio Ferreira Pestana.

## 2026-12-01 verification update

The current Router Web test root is `tests/` through `bunfig.toml`; vendored
reference repositories in `work/` are intentionally excluded from the official
suite. The local Bun runtime used for this verification was 1.4.0: typecheck
passed and 187 tests across 24 files passed. Standalone Windows x64 and Linux
x64 packages were regenerated, each with 13 files, a manifest and SHA256SUMS.

Request observability now allowlists only routing metadata under a propagated
`x-request-id`. It deliberately excludes request/response content, credentials,
cookies and tool arguments. A full Gitleaks scan could not be repeated on this
machine because neither the executable nor its container runtime is installed;
this remains a required release gate before publication.

## 2026-12-02 release update

The root `LICENSE` and `package.json` now both declare MIT. The standalone
packages were regenerated with the same root license recorded in each release
manifest; all four checksum-covered files verified in each Windows x64 and
Linux x64 package. A fresh tracked-file audit found no profiles, sessions,
conversation databases, captures or credential artifacts. The only
environment-file-shaped tracked path is the intentionally public
`.env.example` template, which contains no credential assignment.

The local environment did not have a dedicated Gitleaks executable or a
container runtime available for another signature-based scan. A sanitised
static scan reported only four generic heuristic candidates in vendored source;
it did not print values and did not match direct credential patterns. Run a
current Gitleaks scan in CI or a prepared release environment before public
publication.
