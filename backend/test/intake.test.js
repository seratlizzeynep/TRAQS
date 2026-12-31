import { test } from "node:test";
import { crc32 } from "node:zlib";
import assert from "node:assert/strict";
import { chunk } from "../src/intake/extract.js";
import { parseDrafts } from "../src/intake/service.js";
import { setup } from "./helpers.js";

// a one-page PDF with the given line of text ("" = a page without any text, like a scan)
function pdf(line) {
  const stream = line ? `BT /F1 12 Tf 72 720 Td (${line}) Tj ET` : "";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => { const at = body.length; body += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${body}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}

const withApp = (options, fn) => async () => {
  const c = await setup(options);
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    await fn(c, p);
  } finally { c.close(); }
};

const send = async (c, p, bytes, filename = "doc.txt") => {
  const started = await c.post(`/projects/${p.id}/intake`, { filename, content: Buffer.from(bytes).toString("base64") });
  assert.equal(started.status, 202, JSON.stringify(started.body));
  for (let i = 0; i < 200; i++) {
    const job = (await c.get(`/intake/${started.body.id}`)).body;
    if (job.status !== "running") return job;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("the intake did not finish");
};

const DRAFT = { heading: "Dose limit", text: "The pump shall reject a dose above the limit.", level: "SR", confidence: 0.8 };
let prompts = [];
let queued = [];
const model = async (prompt) => { prompts.push(prompt); return { model: "fake", text: `Here:\n${JSON.stringify([DRAFT, { heading: "" }])}` }; };

test("drafts from a text and from a PDF go to the queue and create no object", withApp({ generate: model, onDrafts: async (pid, drafts) => queued.push([pid, drafts.length]) }, async (c, p) => {
  prompts = []; queued = [];
  const job = await send(c, p, "Doz sınırı aşılırsa pompa uyarmalıdır.");
  assert.equal(job.status, "done");
  assert.deepEqual(job.result.drafts, [{ ...DRAFT, part: 1 }]);
  assert.equal(job.result.model, "fake");
  assert.match(prompts[0], /aşılırsa/);
  await send(c, p, pdf("The pump shall alarm."), "spec.pdf");
  assert.match(prompts[1], /The pump shall alarm\./);
  assert.deepEqual(queued, [[p.id, 1], [p.id, 1]]);
  assert.equal(c.db.prepare("SELECT COUNT(*) n FROM objects").get().n, 0);
}));

test("a scanned PDF and a binary file give a note and no drafts", withApp({ generate: model }, async (c, p) => {
  prompts = [];
  assert.equal((await send(c, p, pdf(""), "scan.pdf")).result.reason, "scanned");
  assert.equal((await c.get(`/projects/${p.id}/intake`)).body[0].filename, "scan.pdf");
  assert.match((await send(c, p, Buffer.from([0, 255, 1]), "x.bin")).result.note, /Only PDF/);
  assert.equal(prompts.length, 0);
}));

const down = async () => { throw new Error("connect ECONNREFUSED"); };

test("without the model the run fails with 'model unavailable' and changes nothing", withApp({ generate: down, onDrafts: async () => assert.fail("nothing to queue") }, async (c, p) => {
  const job = await send(c, p, "The pump shall alarm.");
  assert.equal(job.status, "failed");
  assert.equal(job.error, "model unavailable");
  assert.equal(job.result, null);
}));

test("only writers may use the intake; a bad request is refused", withApp({ generate: model }, async (c, p) => {
  const viewer = await c.as({ [p.id]: "viewer" });
  assert.equal((await viewer.post(`/projects/${p.id}/intake`, { filename: "a.txt", content: "YQ==" })).status, 403);
  assert.equal((await c.post(`/projects/${p.id}/intake`, { filename: "a.txt" })).status, 422);
  const large = await send(c, p, "x ".repeat(200_000)); // above the usual body limit of the API
  assert.equal(large.status, "done");
  assert.equal(large.result.parts, 40);
  assert.ok(large.result.parts_not_read > 0);
}));

test("chunks stay within the size and lose no word; a wrong answer is not a draft list", () => {
  const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
  const parts = chunk(text, 100);
  assert.ok(parts.every((x) => x.length <= 100));
  assert.equal(parts.join(" "), text);
  assert.equal(parseDrafts("I cannot help"), null);
  assert.deepEqual(parseDrafts("[]"), []);
});

test("manual mode gives the text of the document without asking the model", withApp({ generate: async () => assert.fail("not asked") }, async (c, p) => {
  const started = await c.post(`/projects/${p.id}/intake`, { filename: "a.txt", content: Buffer.from("Pump notes. It must alarm.").toString("base64"), mode: "manual" });
  assert.equal(started.body.status, "done");
  assert.deepEqual(started.body.result, { mode: "manual", text: "Pump notes. It must alarm.", drafts: [], cut: false });
  assert.equal((await c.post(`/projects/${p.id}/intake`, { filename: "a.txt", content: "YQ==", mode: "x" })).status, 422);
}));

// a .docx is a zip; this one holds only the three parts a reader needs, stored without compression
function docx(line) {
  const files = {
    "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${line}</w:t></w:r></w:p></w:body></w:document>`,
  };
  const local = [], central = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const n = Buffer.from(name), data = Buffer.from(body), crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(offset, 42);
    local.push(head, n, data); central.push(entry, n);
    offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(3, 8); end.writeUInt16LE(3, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}

test("a Word document is read, another zip is refused, and a run can be deleted", withApp({}, async (c, p) => {
  const manual = async (bytes) => (await c.post(`/projects/${p.id}/intake`, { filename: "a.docx", content: bytes.toString("base64"), mode: "manual" })).body;
  const run = await manual(docx("Pompa uyarı vermelidir."));
  assert.equal(run.result.text, "Pompa uyarı vermelidir.");
  assert.equal((await manual(Buffer.from("PK\u0003\u0004 not a document"))).result.reason, "unsupported");
  assert.equal((await c.del(`/intake/${run.id}`)).status, 204);
  assert.equal((await c.get(`/intake/${run.id}`)).status, 404);
}));

test("a document can be renamed and the work on it saved; the list shows how far it is", withApp({}, async (c, p) => {
  const run = (await c.post(`/projects/${p.id}/intake`, { filename: "spec.v2.txt", content: Buffer.from("It must alarm.").toString("base64"), mode: "manual" })).body;
  assert.equal(run.name, "spec.v2");
  assert.equal(run.items, null);
  const item = { heading: "Alarm", text: "It must alarm.", level: "SR", picked: true, added: true, hand: true, junk: 1 };
  const saved = (await c.patch(`/intake/${run.id}`, { name: " Alarms ", items: [item, { ...item, added: false, level: "x" }] })).body;
  assert.equal(saved.name, "Alarms");
  assert.equal(saved.items[0].junk, undefined);
  assert.equal(saved.items[1].level, "");
  const [row] = (await c.get(`/projects/${p.id}/intake`)).body;
  assert.deepEqual([row.name, row.total, row.added], ["Alarms", 2, 1]);
  assert.equal((await c.patch(`/intake/${run.id}`, { name: " " })).status, 422);
  assert.equal((await c.patch(`/intake/${run.id}`, { items: "x" })).status, 422);
  const viewer = await c.as({ [p.id]: "viewer" });
  assert.equal((await viewer.patch(`/intake/${run.id}`, { name: "x" })).status, 403);
}));
