# Development

## Prerequisites

- [Node.js](https://nodejs.org) 20.19+ or 22.12+
- [pnpm](https://pnpm.io)
- [Rust](https://rustup.rs) (stable toolchain)
- macOS: Xcode Command Line Tools (`xcode-select --install`)
- Linux: `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`
- Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and WebView2 (preinstalled on Windows 11)

## Run and build

```bash
git clone https://github.com/coros-hq/inkwell.git
cd inkwell
pnpm install

pnpm tauri dev     # hot reload for the frontend, recompile on Rust changes
pnpm tauri build   # production bundles
pnpm test:e2e      # Playwright tests against a mocked Tauri bridge
```

Bundles are written under `src-tauri/target/release/bundle/` (`.app`/`.dmg` on macOS, `.deb`/`.rpm`/`.AppImage` on Linux, `.exe`/`.msi` on Windows).

On macOS, to update an existing installation, drag the new `.app` onto the old one in `/Applications` and click **Replace**.

## Tech stack

| Layer | Technology |
|---|---|
| Desktop shell | [Tauri v2](https://tauri.app) (Rust) |
| UI | React 19 + TypeScript |
| Styling | Tailwind CSS v3 |
| Editor | CodeMirror 6 |
| Canvas | HTML5 Canvas 2D (own engine, shapes drawn with Rough.js) |
| State | Zustand |
| Markdown | react-markdown, remark-gfm, rehype-highlight, KaTeX |
| Drag and drop | @dnd-kit |
| Sharing (optional) | Supabase (auth and Postgres with row-level security) |
| MCP server | Rust (JSON-RPC 2.0) |
| Build | Vite |

## Project layout

```
src/
  components/   UI, one folder per area (editor, layout, board, calendar, canvas, settings, ...)
  store/        Zustand stores
  lib/          vault files, export, sync, sharing, themes and other logic
  styles/       CSS variables and theme definitions
  types/        TypeScript interfaces
src-tauri/
  src/          Tauri commands and platform code
  mcp-server/   inkwell-mcp, the MCP server
  github-mcp/   a second workspace crate
e2e/            Playwright tests
supabase/       database schema and migrations for vault sharing
```

## Portable Windows build

The release zip holds `inkwell.exe` and a readme. A bare, uninstalled `inkwell.exe` (no `uninstall.exe` beside it, not under Program Files) in a release build is treated as portable: it keeps the web profile (settings, themes, shortcuts, sign-in), canvas and calendar data, and the suggested first vault (`data/Vault`) in a `data` folder beside the executable.

See `data_root` in `src-tauri/src/lib.rs`. The main window is created in `setup` (`"create": false` in `tauri.windows.conf.json`) so it can use the portable WebView2 profile folder, and every other window gets the same one. The frontend finds out through `src/lib/dataRoot.ts`. Set `INKWELL_DATA_DIR` to force a data location. Debug builds are never portable on their own.

## Claude Desktop (MCP) internals

The MCP server is built into the app: Claude Desktop launches `inkwell --mcp` on demand and talks to it over stdio. On launch, release builds add or refresh an `inkwell` entry in Claude Desktop's config (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS, `%APPDATA%\Claude\claude_desktop_config.json` on Windows, `~/.config/Claude/claude_desktop_config.json` on Linux). It can be turned off in **Settings → Claude**. Dev builds never touch the config on launch; use the Settings toggle to register one deliberately.

The server reads the active vault from `~/.inkwell/active-vault`, which inkwell writes whenever you open a vault.

A standalone binary is also available for other MCP clients:

```bash
cd src-tauri && cargo build --release -p inkwell-mcp
```

## ChatGPT server (no UI at the moment)

`src-tauri/src/chatgpt_mcp.rs` can serve the same tools over local HTTP. Its Settings screen was removed in v3.2.0, so there is currently no way to turn it on from the app. An install that had it enabled before still starts it on launch.
