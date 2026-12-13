import { deflateRawSync } from "node:zlib";
import { createRequestHandler } from "./src/server.js";

const h = createRequestHandler({ RENDER_API_TOKENS: "secret" });
const res: any = {
  status: 0,
  headers: {} as Record<string, string>,
  body: undefined as any,
  writeHead(s: number, hh: any) {
    this.status = s;
    Object.assign(this.headers, hh);
  },
  end(b?: any) {
    this.body = b;
  },
};
const enc = deflateRawSync(Buffer.from("client -> server: hello"))
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");
await h({ url: `/render/wiremark/${enc}.svg?token=secret`, headers: { host: "l" } } as any, res);
console.log(res.status, String(res.body?.toString?.() ?? res.body).slice(0, 400));
