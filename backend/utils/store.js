// Shares the in-memory database between server instances through Upstash Redis.
// Everything is wiped TTL after it was first seeded, then re-seeded with the demo content.
// ponytail: every request is serialised and every write re-uploads the whole database.
// Fine for a demo; use a real database (MONGODB_URI) if it gets traffic.
const crypto = require("crypto");
const mongoose = require("mongoose");
const setupAdmin = require("./admin");
const mock = require("./mock");
const { upload } = require("./upload");

const { KV_REST_API_URL: URL, KV_REST_API_TOKEN: TOKEN } = process.env;
const TTL = Number(process.env.DATA_TTL_SECONDS || 2 * 60 * 60) * 1000;
const PREFIX = process.env.REDIS_PREFIX || "stackit"; // tests use their own, so they never touch live data
const [DATA, VERSION, LOCK, IMAGE] = ["data", "version", "lock", "img:"].map((key) => `${PREFIX}:${key}`);
// Writes the snapshot only if we still hold the lock and nobody else has saved since we loaded
const COMMIT = `
if redis.call('get',KEYS[1]) ~= ARGV[1] or (redis.call('get',KEYS[2]) or '') ~= ARGV[2] then return 0 end
redis.call('set',KEYS[3],ARGV[3],'PXAT',ARGV[5])
redis.call('set',KEYS[2],ARGV[4],'PXAT',ARGV[5])
return 1`;
const { EJSON } = mongoose.mongo.BSON;

const redis = async (...command) => {
  const response = await fetch(URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10000),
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

// owner: the lock we hold. expected: the version our changes are based on
async function push(owner, expected) {
  const data = {};
  for (const c of collections()) data[c.collectionName] = await c.find().toArray();

  const current = new Set((await imageDocs().distinct("_id")).map(String));
  for (const id of current) {
    if (images.has(id)) continue;
    const doc = await imageDocs().findOne({ _id: new mongoose.Types.ObjectId(id) });
    await redis("SET", IMAGE + id, EJSON.stringify(doc, { relaxed: false }), "PXAT", expiresAt);
  }
  const next = crypto.randomUUID();
  const snapshot = EJSON.stringify({ expiresAt, images: [...current], data }, { relaxed: false });
  if (!(await redis("EVAL", COMMIT, 3, LOCK, VERSION, DATA, owner, expected, snapshot, next, expiresAt))) {
    throw new Error("Lost the lock before saving");
  }
  for (const id of images) if (!current.has(id)) await redis("DEL", IMAGE + id);
  images = current;
  version = next;
}

async function load(latest) {
  version = null; // stays unset if loading fails part way, so it is retried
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
      const release = () =>
        redis("EVAL", "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, LOCK, owner);
      return { owner, release };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Busy, try again");
}

// Brings this instance up to date, seeding the demo content if the data has expired
async function pull(held) {
  const latest = await redis("GET", VERSION);
  if (latest && latest === version) return;
  if (latest) return load(latest);
  const mine = held ? null : await lock();
  try {
    if (mine && (await redis("GET", VERSION))) return await pull(mine);
    version = null;
    await clear();
    images = new Set();
    expiresAt = Date.now() + TTL;
    await setupAdmin();
    await mock();
    await push((held || mine).owner, "");
  } finally {
    await mine?.release();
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

async function exclusive(req, res, next) {
  // Reading a question counts a view, so it is a write too
  const write = !["GET", "HEAD", "OPTIONS"].includes(req.method) || /^\/api\/questions\/[a-f0-9]{24}$/i.test(req.baseUrl + req.path);
  const done = await queue();
  let held;
  let timer;
  let expired = false;
  const finish = async () => {
    clearTimeout(timer);
    await held?.release().catch(() => {});
    held = null;
    done();
  };
  try {
    if (write) held = await lock();
    await pull(held);
  } catch (error) {
    await finish();
    return res.status(503).json({ message: error.message });
  }
  // A handler that never answers must not block everyone else
  timer = setTimeout(() => {
    expired = true;
    version = null;
    finish();
  }, 25000);
  // Save before answering. If that fails, say so and reload, rather than report success
  const end = res.end.bind(res);
  res.end = (...args) => {
    const save = async () => {
      if (!write) return;
      if (expired) throw new Error("Timed out");
      await push(held.owner, version);
    };
    save()
      .then(
        () => args,
        (error) => {
          console.error("Save failed:", error.message);
          version = null;
          const body = JSON.stringify({ message: "Could not save, please try again" });
          res.statusCode = 503;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Content-Length", Buffer.byteLength(body));
          return [body];
        }
      )
      .then(async (reply) => {
        await finish();
        end(...reply);
      });
    return res;
  };
  next();
}

function middleware(req, res, next) {
  // Older files on disk stream straight from express.static; they are not in the database
  if (req.baseUrl === "/uploads" && !/^\/[a-f0-9]{24}$/i.test(req.path)) return next();
  // Receive the whole upload first, so a slow client never holds the lock
  if (req.is("multipart/form-data")) return upload(req, res, () => exclusive(req, res, next));
  return exclusive(req, res, next);
}

module.exports = { enabled: Boolean(URL && TOKEN), middleware, sync };
