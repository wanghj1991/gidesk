# Git Desktop

A lightweight, IntelliJ-style Git desktop client for Windows, built with **Tauri 2 + React 19 + Rust**.

Git Desktop brings the workflow of the IDEA Git tool window to a standalone app: grouped local changes, side-by-side Monaco diffs, a full commit graph with branch lanes, and per-branch pull / push / merge / delete — without the weight of a full IDE.

> **Note:** The UI is currently in Simplified Chinese only. An English UI is on the roadmap.

## Screenshots

| Changes & diff (light) | Commit history (dark) |
| --- | --- |
| ![Changes view](changes-light.png) | ![Commit history](log-dark.png) |

*Screenshots show demo data (`?demo` preview mode).*

## Features

- **Local changes** — files grouped into Conflicted / Staged / Unstaged / Untracked, with tri-state group checkboxes and per-group staging. File-name-first rows with full path hints and rename display (`old → new`).
- **Monaco diff viewer** — side-by-side diffs powered by Monaco Editor, with change-block count and previous / next diff navigation.
- **Commit history** — topological commit graph with SVG branch lanes, per-branch / all-branches scopes, paging, and full-history filtering by subject, author, email or hash prefix. Commit details show metadata, refs, changed files and per-file diffs.
- **Branch management** — local / remote branch pane with ahead / behind counts and instant search; right-click to pull, push, merge into the current branch, or delete (with optional remote deletion and a two-step confirmed force delete).
- **Multi-repository** — keep a list of repositories, switch instantly, and per-repo tab / filter state is remembered.
- **Project files** — lazy-loaded file tree of the whole working directory (including ignored / untracked files), repo-wide file-name search, and read-only Monaco viewing with syntax highlighting.
- **Themes** — dark, light and high-contrast themes; Monaco follows along.
- **Draggable layout** — resizable split panes everywhere, with persisted ratios and double-click reset.
- **Git output panel** — every operation's raw Git output is shown, so nothing happens silently.

## Why the system Git CLI?

The Rust backend shells out to your installed `git` instead of embedding libgit2. That means hooks, credential managers (GCM), LFS and config behave exactly like they do on your command line — no surprises.

## Requirements

- Windows 10 / 11 (x64)
- [Git for Windows](https://git-scm.com/download/win) on `PATH`
- [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (preinstalled on most systems; the installer bootstraps it if missing)

## Build from source

Prerequisites:

- [Node.js](https://nodejs.org/) 20+
- [Rust](https://rustup.rs/) (stable, MSVC toolchain)
- Visual Studio Build Tools 2022 with the *Desktop development with C++* workload

```bash
npm install

# Run in development (Vite + Tauri)
npm run tauri dev

# Build a Windows NSIS installer
npm run tauri build
```

The installer is produced under `src-tauri/target/release/bundle/nsis/`.

> The installer is unsigned, so Windows SmartScreen may warn on first run.

### Browser preview (no Rust needed)

```bash
npm run dev
# open http://localhost:1420/?demo
```

`?demo` loads mock data so you can explore the UI without a real repository.

## Tech stack

| Layer | Stack |
| --- | --- |
| Shell | Tauri 2 (Rust) |
| Frontend | React 19, TypeScript, Zustand 5, Vite |
| Editor / diff | Monaco Editor |
| Git | System `git` CLI (`status --porcelain=v2`, `log --topo-order`, …) |

## Roadmap

- [ ] English UI / i18n
- [ ] Stash and partial (hunk-level) staging
- [ ] Merge conflict editor and merge / rebase abort
- [ ] Interactive rebase

## License

[Apache License 2.0](LICENSE)