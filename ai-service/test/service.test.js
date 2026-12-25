import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { assertLocalEndpoint } from "../src/local-only.js";

const listen = (server) => new Promise((r) => server.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${server.address().port}`)));

describe("AI service", () => {
  const seen = [];
  let mode = "ok";
  const fakeModel = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    seen.push({ url: req.url, body: raw && JSON.parse(raw) });
    if (mode === "slow") return;
    if (mode === "redirect") return res.writeHead(307, { location: "http://example.com/" }).end();
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === "/v1/models" ? { data: [{ id: "tiny" }] } : { choices: [{ message: { content: "answer" } }] }));
  });
  let app, url, llm;

  before(async () => {
    llm = `${await listen(fakeModel)}/v1`;
    app = createApp(loadConfig({ TRAQS_LLM_URL: llm, TRAQS_LLM_MODEL: "tiny", TRAQS_LLM_TIMEOUT_MS: "300" }));
    url = await listen(app);
  });
  after(() => {
    for (const s of [app, fakeModel]) { s.closeAllConnections(); s.close(); }
  });

  const post = (body, type = "application/json") =>
    fetch(`${url}/v1/generate`, { method: "POST", headers: { "content-type": type }, body });

  it("reports the model without running inference", async () => {
    seen.length = 0;
    const body = await (await fetch(`${url}/health`)).json();
    assert.deepEqual(body, { status: "ok", model: "tiny", llm: { reachable: true, model_available: true } });
    assert.deepEqual(seen.map((s) => s.url), ["/v1/models"]);
  });

  it("sends a prompt to the configured model", async () => {
    seen.length = 0;
    const res = await post(JSON.stringify({ prompt: "Check this", system: "Be brief" }));
    assert.deepEqual(await res.json(), { text: "answer", model: "tiny" });
    assert.equal(seen[0].body.model, "tiny");
    assert.deepEqual(seen[0].body.messages, [{ role: "system", content: "Be brief" }, { role: "user", content: "Check this" }]);
  });

  it("rejects bad requests without calling the model", async () => {
    seen.length = 0;
    assert.equal((await post("{}")).status, 422);
    assert.equal((await post("not json")).status, 400);
    assert.equal((await post('{"prompt":"x"}', "text/plain")).status, 415);
    assert.equal(seen.length, 0);
  });

  it("answers 504 when the model is too slow and 502 on a redirect", async () => {
    mode = "slow";
    assert.equal((await post('{"prompt":"x"}')).status, 504);
    mode = "redirect";
    assert.equal((await post('{"prompt":"x"}')).status, 502);
    mode = "ok";
  });

  it("accepts local endpoints only", async () => {
    for (const ok of ["http://localhost:11434/v1", "http://192.168.1.5/v1", "http://[::1]:8080/v1"]) await assertLocalEndpoint(ok);
    for (const bad of ["https://8.8.8.8/v1", "http://172.32.0.1/v1", "file:///etc/passwd"]) await assert.rejects(assertLocalEndpoint(bad));
  });
});
