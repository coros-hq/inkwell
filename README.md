<div align="center">
  <img src="src/assets/inkwell-icon.svg" width="100" height="100" alt="inkwell logo" />

  <h1>inkwell</h1>
  <p>A local-first markdown note app for macOS, Windows and Linux.</p>

  <a href="https://github.com/coros-hq/inkwell/releases/latest"><img src="https://img.shields.io/badge/Download-latest_release-c47d2e?style=for-the-badge" alt="Download the latest release" /></a>

  [![Latest release](https://img.shields.io/github/v/release/coros-hq/inkwell?style=flat-square)](https://github.com/coros-hq/inkwell/releases/latest)
  ![License](https://img.shields.io/badge/license-MIT-c47d2e?style=flat-square)
  [![Discord](https://img.shields.io/badge/Discord-join_us-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/7TCdacuFuu)

  [Website](https://inkwell-website-five.vercel.app/)
</div>

![inkwell main window](docs/screenshots/hero.png)

## Why inkwell

- **Your files.** Notes are plain `.md` files in a vault folder you own.
- **No account needed.** It works offline; signing in is only for sharing a vault.
- **Works with Claude.** Claude Desktop can read and write your notes through MCP.
- **More than notes.** Kanban boards, a calendar and a canvas are built in (turn on calendar and canvas in Settings → Features).

## Themes

16 built-in themes, plus a theme editor for your own. Here are some of the dark ones; click to enlarge.

<table>
  <tr>
    <td align="center" width="33%"><a href="docs/screenshots/themes/midnight.png"><img src="docs/screenshots/themes/midnight.png" alt="inkwell in the Midnight theme" /></a><br /><sub>Midnight</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/ink.png"><img src="docs/screenshots/themes/ink.png" alt="inkwell in the Ink theme" /></a><br /><sub>Ink</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/solarized_osaka.png"><img src="docs/screenshots/themes/solarized_osaka.png" alt="inkwell in the Solarized Osaka theme" /></a><br /><sub>Solarized Osaka</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><a href="docs/screenshots/themes/forest.png"><img src="docs/screenshots/themes/forest.png" alt="inkwell in the Forest theme" /></a><br /><sub>Forest</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/dusk.png"><img src="docs/screenshots/themes/dusk.png" alt="inkwell in the Dusk theme" /></a><br /><sub>Dusk</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/catppuccin_mocha.png"><img src="docs/screenshots/themes/catppuccin_mocha.png" alt="inkwell in the Catppuccin Mocha theme" /></a><br /><sub>Catppuccin Mocha</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><a href="docs/screenshots/themes/gruvbox.png"><img src="docs/screenshots/themes/gruvbox.png" alt="inkwell in the Gruvbox theme" /></a><br /><sub>Gruvbox</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/noir_ember.png"><img src="docs/screenshots/themes/noir_ember.png" alt="inkwell in the Noir Ember theme" /></a><br /><sub>Noir Ember</sub></td>
    <td align="center" width="33%"><a href="docs/screenshots/themes/onyx.png"><img src="docs/screenshots/themes/onyx.png" alt="inkwell in the Onyx theme" /></a><br /><sub>Onyx</sub></td>
  </tr>
</table>

## Download

Get these from the [latest release](https://github.com/coros-hq/inkwell/releases/latest):

| Platform | File |
|---|---|
| macOS (Apple Silicon and Intel) | `inkwell_*_universal.dmg` |
| Windows installer | `inkwell_*_x64-setup.exe` |
| Windows portable (unzip and run; data stays beside it) | `inkwell_*_x64-portable.zip` |
| Linux (Debian, Ubuntu) | `inkwell_*_amd64.deb` |
| Linux (other) | `inkwell_*_amd64.AppImage` |

The builds are not signed with an Apple or Windows certificate:

- **macOS** blocks the first launch and may say the app is damaged. Move it to Applications, then run `xattr -cr /Applications/inkwell.app`.
- **Windows** may show "Windows protected your PC". Click **More info**, then **Run anyway**.

Installed copies check for updates. The portable build does not; replace `inkwell.exe` to update it.

## Use it with Claude

1. Install inkwell and [Claude Desktop](https://claude.ai/download).
2. Open inkwell and your vault. It adds itself to Claude Desktop (check **Settings → Claude**).
3. Restart Claude Desktop.

Claude can:

- **Notes:** list, search, read, create, overwrite, move and rename them
- **Calendar:** list, create, update and delete events
- **Boards:** create, rename and delete boards; create, edit, move, comment on and delete tasks

Claude can move and rename notes within the vault (never overwriting), but **cannot delete them** through these tools. Links written as `[[Note name]]` are not rewritten when a note moves.

### The `inkwell-note` skill

inkwell sends Claude a short set of rules over MCP (check the vault first, don't overwrite blindly, link notes, use charts and tables). For fuller guidance on writing, organizing and review workflows, install the skill:

- **Claude Desktop:** download `inkwell-note.zip` from the [docs](https://inkwell-website-five.vercel.app/docs/claude-mcp/) and upload it in **Settings → Capabilities → Skills**.
- **Claude Code:** the plugin adds only the skill, not the MCP server. Add the server too, pointing at the inkwell app with `--mcp` (it follows the vault open in the app):

  ```
  claude mcp add inkwell -- /Applications/inkwell.app/Contents/MacOS/inkwell --mcp
  /plugin marketplace add coros-hq/inkwell
  /plugin install inkwell-note@inkwell
  ```

  On Windows or Linux, use the path to the inkwell executable (or the `.AppImage`) instead.

Other MCP clients get the short rules automatically; the skill is Claude-specific.

Try asking:

- "Search my notes for the launch plan and summarise what is still open."
- "Turn the action items in my meeting note into tasks on my Work board."

<!-- TODO: add docs/screenshots/claude.png (Claude working with a vault), then uncomment:
![Claude working with inkwell](docs/screenshots/claude.png)
-->

## Features

**Writing**
- Markdown editor with live preview, `/` command menu and `@` note links
- Tables, tabs, charts, LaTeX math, code highlighting, alerts and video embeds
- Attachments, templates, focus mode and optional Vim mode

**Organising**
- Nested folders that match folders on disk, with drag and drop
- Folder tags, pinned notes, search (⌘K / Ctrl+K) and a command palette
- Trash with restore, backups and a warning when a file changed outside the app
- Quick note from anywhere with ⌘N / Ctrl+N

**Boards and calendar**
- Kanban boards with due dates, subtasks and comments
- Calendar with color-coded events you can drag between days

**Canvas** (optional)
- Shapes, pen, arrows, text, sticky notes and frames, with templates and export
- Optional brainstorm outline and mind map with XMind import and export

**Themes**
- 16 built-in themes, a theme editor and any installed font

**Export**
- Markdown, standalone HTML or PDF

**Sync and collaboration** (optional)
- Per-vault Git sync, and push or pull single notes to GitHub
- Share a vault by email or invite link as editor or viewer, with live presence
- Vaults you do not share are not uploaded to inkwell's sharing service

## Languages

The interface is available in English, French, Arabic (right-to-left), Simplified Chinese and Japanese. The translations other than English are drafts that no native speaker has reviewed yet. Pick one in Settings → Appearance → Language.

If you read one of these languages, corrections are very welcome: see [docs/i18n.md](docs/i18n.md).

## Build from source

See [docs/development.md](docs/development.md) for prerequisites, commands and internals, and [docs/releasing.md](docs/releasing.md) for the release process.

## Contributing

Pull requests are welcome. Please open an issue first for larger changes.

## Feedback

Tell us what is missing: start a [discussion](https://github.com/coros-hq/inkwell/discussions) or [open an issue](https://github.com/coros-hq/inkwell/issues/new/choose).

## License

[MIT](LICENSE)
