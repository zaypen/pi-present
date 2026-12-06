# Changelog

## 0.1.0 - 2026-12-06

Initial release.

- Markdown transformer: `![alt](path)` citations render inline via the
  terminal graphics protocol (display-only; context keeps the citation).
- `present` tool: pulls a file or URL, sniffs the mime type, renders images
  via the graphics protocol and text/code as markdown with syntax
  highlighting above the editor.
- OSC 8 URI fallback when rendering isn't possible (no graphics support,
  failed pull, text over 200 KB).
- `/hide-present` command to clear the widget.