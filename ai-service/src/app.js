// HTTP interface of the AI service. It runs inference only on an explicit request (PR-3)
// and neither stores nor logs prompts or answers.
import { createServer } from "node:http";
import { generate, status } from "./llm.js";

const MAX_BODY = 200_000;

async function readJson(req) {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) throw Object.assign(new Error("request is too large"), { status: 413 });
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("body is not valid JSON"), { status: 400 });
  }
}

export function createApp(config) {
  return createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === "GET" && req.url === "/health") {
        return send(200, { status: "ok", model: config.model, llm: await status(config) });
      }
      if (req.method === "POST" && req.url === "/v1/generate") {
        // requiring JSON stops other web pages from posting here without a CORS preflight
        if (!req.headers["content-type"]?.startsWith("application/json")) return send(415, { detail: "send application/json" });
        const { prompt, system } = (await readJson(req)) ?? {};
        if (typeof prompt !== "string" || !prompt.trim()) return send(422, { detail: "prompt is required" });
        if (system !== undefined && typeof system !== "string") return send(422, { detail: "system must be a string" });
        return send(200, await generate(config, { prompt, system }));
      }
      return send(404, { detail: "not found" });
    } catch (err) {
      return send(err.status ?? 500, { detail: err.status ? err.message : "internal error" });
    }
  });
}
