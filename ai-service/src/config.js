// Settings of the AI service, read from the environment.
export function loadConfig(env = process.env) {
  return {
    llmUrl: (env.TRAQS_LLM_URL || "http://localhost:11434/v1").replace(/\/+$/, ""),
    model: env.TRAQS_LLM_MODEL || "qwen2.5:1.5b",
    timeoutMs: Number(env.TRAQS_LLM_TIMEOUT_MS) || 30000,
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT) || 8001,
  };
}
