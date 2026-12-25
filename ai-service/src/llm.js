// Client for a local model server with an OpenAI-compatible API (Ollama, llama.cpp, vLLM, LM Studio).
import { assertLocalEndpoint } from "./local-only.js";

export class LlmError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(config, path, options, timeoutMs) {
  try {
    await assertLocalEndpoint(config.llmUrl);
    const res = await fetch(config.llmUrl + path, {
      ...options,
      redirect: "error", // a redirect could point outside the local network
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new LlmError(502, `model server answered ${res.status}`);
    return await res.json();
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (err.name === "TimeoutError") throw new LlmError(504, "model server did not answer in time");
    throw new LlmError(502, `model server is not reachable: ${err.cause?.message ?? err.message}`);
  }
}

// Lists the installed models; no inference.
export async function status(config) {
  try {
    const body = await call(config, "/models", {}, 3000);
    const names = (body.data ?? []).map((m) => m.id);
    return { reachable: true, model_available: names.includes(config.model) };
  } catch {
    return { reachable: false, model_available: false };
  }
}

export async function generate(config, { prompt, system }) {
  const messages = [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: prompt }];
  const body = await call(
    config,
    "/chat/completions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: config.model, messages, stream: false, temperature: 0.2 }),
    },
    config.timeoutMs
  );
  const text = body.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new LlmError(502, "model server sent an unexpected answer");
  return { text, model: config.model };
}
