// A stand-in for VEED's API and AssemblyAI's text-to-speech, to exercise the live path
// without a key or a bill. Fetches the media it is sent, as VEED does.
// usage: node scripts/fake-veed.mjs [port]   then set, with npx convex env set:
//        VEED_API_URL and ASSEMBLYAI_TTS_URL http://127.0.0.1:8788, VEED_API_KEY vp_fake, ASSEMBLYAI_API_KEY fake
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const port = Number(process.argv[2] ?? 8788), base = `http://127.0.0.1:${port}`;
const SIZES = { "fabric-1.0": ["480p", "720p"], "fabric-2.0": ["720p", "1080p", "2k"] };
const jobs = new Map();
let clips = 0;
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
  const send = (status, data) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  const fail = (status, code, message) => { console.log("REJECTED", message); send(status, { error: { code, message, request_id: randomUUID() } }); };
  if (req.url === "/clip.mp4") return res.writeHead(200, { "Content-Type": "video/mp4" }).end(readFileSync("public/example/turn-6.mp4"));

  if (req.url === "/v1/speech") {
    const known = ["text", "voice_id", "model_id", "language", "encoding", "bit_rate", "sample_rate", "container", "stream"];
    const extra = Object.keys(body).filter((k) => !known.includes(k));
    if (!req.headers.authorization || !body.text || extra.length || !/^aai-[a-z]+$/.test(body.voice_id) || body.encoding !== "mp3")
      return fail(422, "invalid_parameter", `speech: ${JSON.stringify(body)}`);
    console.log("speech", body.voice_id, body.text.length);
    return res.writeHead(200, { "Content-Type": "audio/mpeg", "X-TTS-Audio-Duration-Ms": "8786" }).end(Buffer.alloc(20000, 1));
  }

  if (!/^Bearer vp_/.test(req.headers.authorization ?? "")) return fail(401, "unauthenticated", "no key");
  const [, , model, id] = req.url.split("/");
  if (!SIZES[model]) return fail(404, "not_found", `no route ${req.url}`);
  if (!id) {
    const extra = Object.keys(body).filter((k) => !["image_url", "audio_url", "resolution"].includes(k));
    if (extra.length || !SIZES[model].includes(body.resolution)) return fail(422, "invalid_request", JSON.stringify(body));
    const types = await Promise.all([body.image_url, body.audio_url].map(async (u) => (await fetch(u)).headers.get("content-type")));
    if (types.join() !== "image/jpeg,audio/mpeg") return fail(422, "invalid_request", `media was ${types}`);
    const job_id = randomUUID();
    // The second clip fails once, to prove the automatic retry.
    jobs.set(job_id, { polls: 0, broken: ++clips === 2 });
    console.log(model, body.resolution, "log off:", req.headers["x-veed-store-io"] === "0");
    return send(202, { data: { job_id, status: "PROCESSING", credits_estimated: 80 } });
  }
  const job = jobs.get(id);
  if (!job) return fail(404, "not_found", "no such job");
  if (++job.polls < 2) return send(200, { data: { job_id: id, status: "PROCESSING" } });
  if (job.broken) return send(200, { data: { job_id: id, status: "FAILED", error: { code: "generation_failed", message: "busy" } } });
  send(200, { data: { job_id: id, status: "COMPLETED", credits_charged: 80, result: { video: { url: `${base}/clip.mp4`, content_type: "video/mp4" } } } });
}).listen(port, "127.0.0.1", () => console.log(`fake VEED on ${base}`));
