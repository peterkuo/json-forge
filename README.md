# JSON Forge

100% local JSON formatter, validator, interactive tree explorer, JSONPath query tool, and TypeScript / YAML / CSV converter. Zero backend, zero ads, zero uploads, and offline-ready.

Official site (pending initial GitHub Pages deployment): `https://peterkuo.github.io/json-forge/`

## Features

- **Format, Minify & Sort Keys**: Choose 2 spaces, 4 spaces, or Tab indentation, sort object keys for clean diffs, undo transformations, open local `.json` / `.txt` files, or drag-and-drop directly onto the editor.
- **Line-Numbered Lint & Quick Fix**: Shows exact line and column, context snippet with a caret pointer, **Jump to error**, and a safe string-aware **Try quick fix** (strips BOM/comments, fixes single quotes, bare keys, trailing commas, and Python `True`/`False`/`None` literals).
- **Interactive Tree Explorer**: Expand/collapse nested nodes, filter keys or values live, lazy-batch huge arrays for smooth iOS Safari performance, and click any key to copy its JSONPath.
- **Safe JSONPath Evaluator**: Zero `eval` / `new Function` parser supporting `$`, dot & bracket notation, negative indices, slices (`[0:2]`), unions (`[0,2]`), wildcards (`*`), recursive descent (`..`), and filter expressions (`[?(@.price >= 18)]`).
- **TypeScript / YAML / CSV Converters**:
  - **TypeScript**: Infers nested interfaces, merges heterogeneous arrays with optional `?` fields, deduplicates identical shapes, supports `export`, `optional ?`, and `readonly`.
  - **YAML**: Emits clean YAML 1.2 with proper quoting for reserved words, numeric strings, and multiline block scalars (`|-`).
  - **CSV**: RFC 4180 compliant export with automatic array-of-objects discovery, nested object flattening toggle, `,` / `;` / `Tab` delimiters, and optional UTF-8 BOM for Excel.
- **Privacy First**: User JSON stays strictly in memory by default (optional opt-in draft persistence is OFF by default in **?**).

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/json-forge/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, user JSON, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release on open/reload. Installed Home Screen apps keep a separate copy and update only via **? → Check for updates and install**. Both modes work offline with their last complete cached copy.

Press `Ctrl+S` / `⌘S` or **? → Download offline HTML** to save a standalone, fixed-version `json-forge.html` file that runs even without internet access.

## Languages

Automatic mode uses the browser’s primary language (or English if unsupported). Full bilingual UI is provided for **English** and **Traditional Chinese**, with core labels in Simplified Chinese and Japanese plus standard template localization across 18 languages (`en`, `zh-TW`, `zh-CN`, `ja`, `ko`, `es`, `pt`, `fr`, `de`, `it`, `ru`, `tr`, `ar`, `hi`, `bn`, `id`, `vi`, `th`). Full 18-language translation of developer terms will be completed prior to exiting Beta.

## Version history

Expand **? → Version history** while online to inspect or download older fixed releases without affecting your current version.

## Development

Requires Node.js 22.15+ (or 24+) and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Open `http://127.0.0.1:4173/`. All 18 public directory display names live in `tools/directory-names.json`.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
