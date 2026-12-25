import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { assertLocalEndpoint } from "./local-only.js";

const config = loadConfig();

// Refuse to start with a public endpoint. A name that does not resolve yet (model server
// still starting) is allowed here; every request checks again.
try {
  await assertLocalEndpoint(config.llmUrl);
} catch (err) {
  if (err.code !== "ENOTFOUND" && err.code !== "EAI_AGAIN") {
    console.error(err.message);
    process.exit(1);
  }
}

createApp(config).listen(config.port, config.host, () =>
  console.log(`TRAQS AI service on ${config.host}:${config.port}, model ${config.model} at ${config.llmUrl}`)
);
