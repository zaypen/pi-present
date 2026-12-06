/**
 * pi-present: let the user read, the model doesn't pay.
 *
 * Two surfaces, one purpose:
 *
 * 1. Markdown transformer: `![alt](path)` citations in message text are
 *    rewritten into raw terminal graphics escapes so the TUI renders them
 *    inline. Display-only: the session and model context keep the short
 *    citation.
 * 2. `present` tool: pulls a referenced file/URL, renders it in the widget
 *    area by sniffed mime type (images via the graphics protocol, text/code
 *    as markdown), or falls back to a clickable OSC 8 URI when rendering
 *    isn't possible. The tool result is a text summary; the pulled content
 *    never enters the model context.
 */

import { getLanguageFromPath, getMarkdownTheme, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { encodeITerm2, encodeKitty, getCapabilities, Image, Markdown, Text, VStack } from "@earendil-works/pi-tui";
import { readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Type } from "typebox";

const WIDGET_KEY = "present";

/** Text larger than this is not dumped into the widget; fall back to a URI. */
const MAX_TEXT_BYTES = 200_000;

const MIME_BY_EXT: Record<string, string> = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".webp": "image/webp",
	".bmp": "image/bmp",
};

// Magic-byte sniffing, no dependencies: the extension is never trusted.
function sniffMime(buf: Buffer): string | undefined {
	if (buf.length >= 8 && buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG") return "image/png";
	if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
	if (buf.length >= 3 && buf.subarray(0, 3).toString("latin1") === "GIF") return "image/gif";
	if (
		buf.length >= 12 &&
		buf.subarray(0, 4).toString("latin1") === "RIFF" &&
		buf.subarray(8, 12).toString("latin1") === "WEBP"
	)
		return "image/webp";
	if (buf.length >= 2 && buf.subarray(0, 2).toString("latin1") === "BM") return "image/bmp";
	return undefined;
}

/** Clickable OSC 8 hyperlink, works in any terminal without graphics support. */
function osc8(uri: string, label: string): string {
	return `\x1b]8;;${uri}\x1b\\${label}\x1b]8;;\x1b\\`;
}

function uriFor(ref: string | undefined): string {
	if (ref) return /^https?:\/\//.test(ref) ? ref : pathToFileURL(isAbsolute(ref) ? ref : resolve(ref)).href;
	return "";
}

// --- surface 1: inline citations in message text ---

const IMAGE_CITATION_RE = /!\[[^\]]*\]\(([^)\s]+)\)/g;
const citationCache = new Map<string, string | undefined>();

function encodedCitation(ref: string, images: "kitty" | "iterm2"): string | undefined {
	// The transformer must stay synchronous, so URLs are not fetched here.
	if (/^https?:\/\//.test(ref)) return undefined;
	let stat: ReturnType<typeof statSync>;
	try {
		stat = statSync(ref);
	} catch {
		return undefined;
	}
	const key = `${ref}:${stat.mtimeMs}:${stat.size}`;
	const cached = citationCache.get(key);
	if (cached !== undefined) return cached;
	let encoded: string | undefined;
	const mimeType = MIME_BY_EXT[extname(ref).toLowerCase()];
	// Kitty graphics only accepts PNG; iTerm2 accepts jpeg/gif natively.
	if (mimeType && (images === "iterm2" || mimeType === "image/png")) {
		const base64 = readFileSync(ref).toString("base64");
		encoded = images === "kitty" ? encodeKitty(base64, { moveCursor: false }) : encodeITerm2(base64, { name: ref });
	}
	citationCache.set(key, encoded);
	return encoded;
}

// --- surface 2: the present tool ---

const PresentParams = Type.Object({
	path: Type.Optional(Type.String({ description: "File to pull and render (image, code, or text)" })),
	url: Type.Optional(Type.String({ description: "URL to pull and render (image, code, or text)" })),
	title: Type.Optional(Type.String({ description: "Short label shown above the rendered content" })),
});

export default function present(pi: ExtensionAPI) {
	pi.registerMarkdownTransformer((markdown) => {
		const caps = getCapabilities();
		if (!caps?.images) return markdown;
		return markdown.replace(IMAGE_CITATION_RE, (match, ref: string) => encodedCitation(ref, caps.images!) ?? match);
	});

	pi.registerTool({
		name: "present",
		label: "Present",
		description:
			"Pull a referenced file or URL and render it inline in the terminal above the editor, so the user can read it without the content entering the conversation context. The type is decided by sniffing the content: images render via the terminal graphics protocol, text/code renders as markdown with syntax highlighting. When rendering isn't possible (terminal without graphics support for the type, pull failed, text too large), the result falls back to a clickable URI. The tool result is a text summary only.",
		parameters: PresentParams,

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			if (ctx.mode !== "tui") {
				return { content: [{ type: "text", text: "present is only available in TUI mode." }], details: {} };
			}
			if (!params.path && !params.url) {
				return { content: [{ type: "text", text: "Provide one of: path, url." }], details: {} };
			}

			let buf: Buffer;
			let label: string;
			if (params.path) {
				try {
					buf = await readFile(params.path);
				} catch (error) {
					return {
						content: [
							{
								type: "text",
								text: `Could not read ${params.path}: ${error instanceof Error ? error.message : String(error)}. URI: ${osc8(uriFor(params.path), params.path)}`,
							},
						],
						details: {},
					};
				}
				label = params.path;
			} else {
				try {
					const res = await fetch(params.url!);
					if (!res.ok) {
						return {
							content: [
								{ type: "text", text: `Fetch ${params.url} failed: HTTP ${res.status}. URI: ${osc8(uriFor(params.url), params.url!)}` },
							],
							details: {},
						};
					}
					buf = Buffer.from(await res.arrayBuffer());
				} catch (error) {
					return {
						content: [
							{
								type: "text",
								text: `Could not fetch ${params.url}: ${error instanceof Error ? error.message : String(error)}. URI: ${osc8(uriFor(params.url), params.url!)}`,
							},
						],
						details: {},
					};
				}
				label = params.url!;
			}

			const caps = getCapabilities();
			const mime = sniffMime(buf);
			const title = params.title ? new Text(params.title, 0, 0) : undefined;

			if (mime && caps?.images && (caps.images === "iterm2" || mime === "image/png")) {
				const base64 = buf.toString("base64");
				ctx.ui.setWidget(WIDGET_KEY, (_tui, theme) => {
					const image = new Image(
						base64,
						mime,
						{ fallbackColor: (s) => theme.fg("toolOutput", s) },
						{ maxWidthCells: 60, filename: label },
					);
					return title ? new VStack([title, image]) : image;
				});
				return {
					content: [
						{
							type: "text",
							text: `Rendered image ${label} (${buf.length} bytes, ${mime}) inline above the editor. Content was not added to the conversation context.`,
						},
					],
					details: { label, kind: "image", mime },
				};
			}

			if (mime || buf.length > MAX_TEXT_BYTES) {
				// Image the terminal can't draw, or text too big to dump: hand back a clickable URI.
				const reason = mime ? `terminal cannot render ${mime} inline` : `text too large (${buf.length} bytes)`;
				return {
					content: [
						{
							type: "text",
							text: `Not rendered inline (${reason}). Open it here: ${osc8(uriFor(params.path ?? params.url), label)}  The content was not added to the conversation context.`,
						},
					],
					details: { label, kind: "uri-fallback", reason },
				};
			}

			// Text/code: render as markdown; code files get a language fence for highlighting.
			const text = buf.toString("utf8");
			const language = params.path ? getLanguageFromPath(params.path) : undefined;
			const isMarkdown = /\.mdx?$/i.test(params.path ?? "");
			const markdownText = language && !isMarkdown ? `\`\`\`${language}\n${text}\n\`\`\`` : text;
			const markdown = new Markdown(markdownText, 0, 0, getMarkdownTheme());
			ctx.ui.setWidget(WIDGET_KEY, () => (title ? new VStack([title, markdown]) : markdown));
			return {
				content: [
					{
						type: "text",
						text: `Rendered text from ${label} (${buf.length} bytes) inline above the editor. Content was not added to the conversation context.`,
					},
				],
				details: { label, kind: "text" },
			};
		},
	});

	pi.registerCommand("hide-present", {
		description: "Clear the inline render widget",
		handler: async (_args, ctx) => {
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			ctx.ui.notify("Present widget cleared", "info");
		},
	});
}