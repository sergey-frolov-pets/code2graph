# Code2Graph Diagram Skill for Agents

You can produce diagram images without any LLM call at render time. The
Code2Graph render API turns diagram source code into SVG or PNG.

## Workflow

1. **Get a prompt.** Call `GET /prompts` to list languages and guide pages.
   To pick a page for a user request: `GET /prompts/{lang}?request=<user request>`.
   To fetch a concrete page: `GET /prompts/{lang}/{pageId}`.
   The response contains a ready-made system-style `prompt` for the diagram language.
2. **Generate the source.** Use the prompt above as guidance and write the
   diagram source code (PlantUML, Mermaid, GraphML, Wiremark, D2, Structurizr).
3. **Render the image.** Build a URL and fetch it — the response is a binary
   SVG or PNG image:

   ```
   GET /render/{lang}/{encodedSource}.{ext}?token=<TOKEN>
   ```

## Source encoding

`{encodedSource}` is the UTF-8 diagram source, compressed with raw DEFLATE
(level 9) and encoded as base64url **without padding** (`+`→`-`, `/`→`_`,
strip `=`). Example (Node.js):

```js
import { deflateRawSync } from "node:zlib";
const encoded = deflateRawSync(Buffer.from(source, "utf8"), { level: 9 })
  .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
```

Python equivalent: `base64.urlsafe_b64encode(zlib.compress(source.encode(), 9)).rstrip(b"=")`
(`zlib.compress` produces raw deflate by default).

## Parameters and limits

- `{lang}`: one of `plantuml`, `mermaid`, `graphml`, `wiremark`, `d2`, `structurizr`.
- `{ext}`: `svg` or `png`.
- `token` (query param, required): one of the server tokens (`RENDER_API_TOKENS`).
- Total URL length must not exceed 8192 bytes — keep sources compact.
- Wiremark sources must use the `Wireframe #... frame` DSL, not sequence syntax.

## Error responses

Errors are JSON: `{ "error": { "code", "message" } }`.

| Status | Code | Meaning |
|---|---|---|
| 400 | bad_request | unsupported protocol |
| 401 | unauthorized | missing or invalid token |
| 404 | not_found / prompt_not_resolved | unknown page or no matching guide page |
| 413 | url_too_large | URL exceeds 8192 bytes |
| 415 | unsupported_language / unsupported_format | bad `{lang}` or `{ext}` |
| 422 | bad_source | source not decodable or empty |
| 502 | render_failed | renderer error (see message) |

## Rules for agents

- Always fetch the prompt first; do not invent diagram syntax from memory.
- Reply to the user with the image (or its URL) plus a short explanation.
- If the request does not match any guide page, browse `GET /prompts/{lang}`
  and pick the closest page id explicitly.
