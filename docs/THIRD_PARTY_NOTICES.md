# Third-party notices

Initial audit: 2026-11-06. Revalidated on 2026-12-03: 107 packages, zero undeclared licenses and zero unsupported license identifiers.

## Vendored source

- `vendor/codex-chatgpt-web/src`: derived from `miuuyy/codex-chatgpt-web` version 5.0.8, MIT. The preserved license is in `vendor/codex-chatgpt-web/LICENSE`; snapshot details are in `vendor/codex-chatgpt-web/PROVENANCE.md`.

## Direct runtime dependencies

| Package | Resolved version | License |
|---|---:|---|
| `@modelcontextprotocol/sdk` | 1.32.2 | MIT |
| `ajv` | 8.20.0 | MIT |
| `ajv-formats` | 3.0.1 | MIT |
| `chromium-bidi` | 12.1.0 | Apache-2.0 |
| `fflate` | 0.8.3 | MIT |
| `playwright-core` | 1.63.0 | Apache-2.0 |
| `tiktoken` | 1.0.22 | MIT |
| `turndown` | 7.2.0 | MIT |
| `turndown-plugin-gfm` | 1.0.2 | MIT |
| `zod` | 4.4.3 | MIT |

The installed dependency graph was audited by `bun run license:audit` on 2026-11-06: 107 packages, 0 undeclared licenses and 0 unsupported license identifiers. Its declared SPDX families are MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause and ISC. Standalone executables bundle production dependency code and ship a generated `THIRD_PARTY_LICENSE_TEXTS.txt` collected from the installed package distributions.

## Root project license

The Router Web root project is licensed under **MIT, Copyright 2026 Flávio
Ferreira Pestana**. The root `LICENSE` and `package.json` declare this choice.
It does not replace the preserved MIT notice for
`vendor/codex-chatgpt-web` or the notices and license texts for the 107 audited
dependencies.
