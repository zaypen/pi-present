# pi-present

Let the user read, the model doesn't pay.

Long coding sessions burn context on content the *user* needs to see: a
screenshot, a log dump, a generated diagram. `pi-present` surfaces that
content in the terminal while the model only ever receives a short text
reference — the bytes never enter the conversation.

Two surfaces, one purpose:

1. **Inline citations** — write `![alt](/path/to/image.png)` in a reply and
   the terminal draws the image inline, via the Kitty or iTerm2 graphics
   protocol. The session and the model keep the short citation string.
2. **The `present` tool** — point the model at a file or URL; it pulls the
   content, sniffs its mime type, and renders it above the editor:
   images through the graphics protocol, text/code as markdown with syntax
   highlighting. The tool result is a text summary only.

When rendering isn't possible — a terminal without graphics support for the
type, a failed pull, text larger than 200 KB — the tool falls back to a
clickable `file://` / `https://` URI (OSC 8 hyperlink) you can open yourself.

## Install

```bash
pi install npm:pi-present
# or from a local checkout
pi install ./pi-present
```

## Use

- Ask the model to "present the image at …" or "present https://…".
- Citations in prose (`![alt](path)`) render automatically when the terminal
  supports the graphics protocol (Kitty, Ghostty, WezTerm, Warp, iTerm2…).
- `/hide-present` clears the render widget.

## Limits

- The inline-citation transformer is synchronous, so it only renders local
  files (no URL fetching) and, on Kitty terminals, PNG only.
- Non-PNG images on Kitty-capable terminals fall back to the URI.
- Text over 200 KB falls back to the URI instead of flooding the widget.