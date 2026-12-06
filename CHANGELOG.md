# Changelog

## 0.3.0 - 2026-12-06

- `present` tool: pulls a file or URL (`uri` param), sniffs the mime type, and
  renders inline in the transcript as a custom session entry excluded from the
  model context. Images render via the terminal graphics protocol (converted
  to PNG on Kitty terminals); text/code as syntax-highlighted lines; markdown
  as rendered markdown.
- Presented markdown expands `![alt](path)` citations into real Image
  components; relative paths resolve against the presented file's directory.
  Unresolvable citations stay literal text.
- When rendering isn't possible (terminal without graphics support, failed
  pull, text too large), falls back to a clickable OSC 8 URI and shows the
  `title` as alt text, <img>-style.
- Rendered content carries the `customMessageBg` background.
