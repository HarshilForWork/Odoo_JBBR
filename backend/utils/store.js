// Shares the in-memory database between server instances through Upstash Redis.
// Everything is wiped TTL after it was first seeded, then re-seeded with the demo content.
// ponytail: every request is serialised and every write re-uploads the whole database.
// Fine for a demo; use a real database (MONGODB_URI) if it gets traffic.
const crypto = require("crypto");
const mongoose = require("mongoose");
const setupAdmin = require("./admin");
const mock = require("./mock");

const { KV_REST_API_URL: URL, KV_REST_API_TOKEN: TOKEN } = process.env;
const TTL = Number(process.env.DATA_TTL_SECONDS || 2 * 60 * 60) * 1000;
const [DATA, VERSION, LOCK, IMAGE] = ["stackit:data", "stackit:version", "stackit:lock", "stackit:img:"];
const { EJSON } = mongoose.mongo.BSON;

const redis = async (...command) => {
  const response = await fetch(URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(command),
  });
  const { result, error } = await response.json();
  if (error) throw new Error(`Redis: ${error}`);
  return result;
};

let version = null; // the snapshot this instance holds
let expiresAt = 0;
let images = new Set(); // image ids already in Redis

// Images are stored one per key, to keep the snapshot small
const collections = () => Object.values(mongoose.models).map((m) => m.collection).filter((c) => c.collectionName !== "images");
const imageDocs = () => mongoose.models.Image.collection;

const clear = () => Promise.all([...collections(), imageDocs()].map((c) => c.deleteMany({})));

async function push() {
  const data = {};
  for (const c of collections()) data[c.collectionName] = await c.find().toArray();

  const current = new Set((await imageDocs().distinct("_id")).map(String));
  for (const id of current) {
    if (images.has(id)) continue;
    const doc = await imageDocs().findOne({ _id: new mongoose.Types.ObjectId(id) });
    await redis("SET", IMAGE + id, EJSON.stringify(doc, { relaxed: false }), "PXAT", expiresAt);
  }
  for (const id of images) if (!current.has(id)) await redis("DEL", IMAGE + id);

  const next = crypto.randomUUID();
  await redis("SET", DATA, EJSON.stringify({ expiresAt, images: [...current], data }, { relaxed: false }), "PXAT", expiresAt);
  await redis("SET", VERSION, next, "PXAT", expiresAt);
  images = current;
  version = next;
}

async function load(latest) {
  const snapshot = EJSON.parse(await redis("GET", DATA), { relaxed: false });
  await clear();
  for (const c of collections()) {
    const docs = snapshot.data[c.collectionName];
    if (docs?.length) await c.insertMany(docs);
  }
  for (const id of snapshot.images) {
    const doc = await redis("GET", IMAGE + id);
    if (doc) await imageDocs().insertOne(EJSON.parse(doc, { relaxed: false }));
  }
  expiresAt = Number(snapshot.expiresAt);
  images = new Set(snapshot.images);
  version = latest;
}

async function lock() {
  const owner = crypto.randomUUID();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await redis("SET", LOCK, owner, "NX", "PX", 30000)) {
      return () =>
        redis("EVAL", "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, LOCK, owner);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Busy, try again");
}

// Brings this instance up to date, seeding the demo content if the data has expired
async function pull(locked) {
  const latest = await redis("GET", VERSION);
  if (latest && latest === version) return;
  if (latest) return load(latest);
  const release = locked ? null : await lock();
  try {
    if (release && (await redis("GET", VERSION))) return await pull(true);
    await clear();
    images = new Set();
    expiresAt = Date.now() + TTL;
    await setupAdmin();
    await mock();
    await push();
  } finally {
    await release?.();
  }
}

// One job at a time per instance, so a reload never lands in the middle of a request
let tail = Promise.resolve();
const queue = () => {
  let done;
  const turn = tail;
  tail = new Promise((r) => (done = r));
  return turn.then(() => done);
};

const sync = async () => {
  const done = await queue();
  try {
    await pull();
  } finally {
    done();
  }
};

async function middleware(req, res, next) {
  // Reading a question counts a view, so it is a write too
  const write = !["GET", "HEAD", "OPTIONS"].includes(req.method) || /^\/api\/questions\/[a-f0-9]{24}$/i.test(req.baseUrl + req.path);
  const done = await queue();
  let release;
  const finish = async () => {
    await release?.().catch(() => {});
    release = null;
    done();
  };
  try {
    if (write) release = await lock();
    await pull(write);
  } catch (error) {
    await finish();
    return res.status(503).json({ message: error.message });
  }
  // Save before answering, so the next request sees the change on any instance
  const end = res.end.bind(res);
  res.end = (...args) => {
    (write ? push() : Promise.resolve())
      .catch((error) => console.error("Save failed:", error.message))
      .then(finish)
      .then(() => end(...args));
    return res;
  };
  next();
}

module.exports = { enabled: Boolean(URL && TOKEN), middleware, sync };
