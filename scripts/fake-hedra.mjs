// A stand-in for Hedra's API, to exercise the live path (upload, submit, poll, download)
// without a key or a bill. Checks each request against Hedra's published input schema.
// usage: node scripts/fake-hedra.mjs [port]   then: npx convex env set HEDRA_API_URL http://127.0.0.1:8787
//        and HEDRA_API_KEY fake:key
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const port = Number(process.argv[2] ?? 8787), base = `http://127.0.0.1:${port}`;
const jobs = new Map(), schemas = new Map();
let n = 0, clip = 0;
const schema = async (m) => {
  if (!schemas.has(m)) schemas.set(m, (await (await fetch(`https://api.hedra.com/v3/models/${m}`)).json()).input_schema);
  return schemas.get(m);
};
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const send = (code, data) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  const fail = (code, message) => { console.log("REJECTED", message); send(code, { error: { code: "INVALID_ARGUMENT", message, retryable: false } }); };
  if (req.url.startsWith("/out/")) return res.writeHead(200, { "Content-Type": req.url.endsWith("mp4") ? "video/mp4" : "image/jpeg" }).end(readFileSync(`public/${req.url.slice(5)}`));
  if (!/^Key .+:.+/.test(req.headers.authorization ?? "")) return send(401, { error: { code: "UNAUTHORIZED", message: "no key" } });
  if (req.url === "/files") { console.log("file", body.length); return send(200, { url: `${base}/up/${++n}`, expires_at: "" }); }
  const model = req.url.match(/^\/models\/(.+)$/)?.[1];
  if (model) {
    const { input, idempotency_key } = JSON.parse(body), s = await schema(model);
    const missing = (s.required ?? []).filter((k) => !(k in input)), extra = Object.keys(input).filter((k) => !(k in s.properties));
    const wrong = Object.entries(input).filter(([k, v]) => s.properties[k]?.enum && !s.properties[k].enum.includes(v)).map(([k]) => k);
    if (missing.length || extra.length || wrong.length || !idempotency_key) return fail(400, `${model}: ${JSON.stringify({ missing, extra, wrong })}`);
    const id = `job_${++n}`, kind = s.properties.start_image ? "video" : s.properties.text ? "voice" : "image";
    // The second clip fails once with a retryable error, to prove the automatic retry.
    jobs.set(id, { polls: 0, kind, fail: kind === "video" && ++clip === 2 });
    console.log(model, id); return send(200, { job_id: id });
  }
  const [, id, status] = req.url.match(/^\/jobs\/([^/]+)(\/status)?$/) ?? [];
  const job = jobs.get(id);
  if (!job) return fail(404, `no route ${req.url}`);
  if (status) job.polls++;
  const state = job.polls < 2 ? "IN_PROGRESS" : job.fail ? "FAILED" : "COMPLETED";
  if (status) return send(200, { status: state, progress: job.polls / 2 });
  const file = job.kind === "image" ? "presenters/malachi.jpg" : `example/turn-${job.kind === "video" ? 6 : 1}.mp4`;
  send(200, { job_id: id, status: state, error: job.fail ? { code: "UNAVAILABLE", message: "busy", retryable: true } : null,
    outputs: job.fail ? [] : [{ status: "COMPLETED", url: `${base}/out/${file}`, asset_id: `asset_${id}`, duration_ms: 8786 }] });
}).listen(port, "127.0.0.1", () => console.log(`fake Hedra on ${base}`));
