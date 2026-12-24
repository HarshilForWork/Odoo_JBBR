// Check, with a fake Redis, that a failed save is never reported as success. Run: node store.test.js
const assert = require("assert");
process.env.KV_REST_API_URL = "http://fake";
process.env.KV_REST_API_TOKEN = "fake";

const keys = new Map();
let commits = true;
global.fetch = async (url, { body }) => {
  const [command, ...args] = JSON.parse(body);
  let result = null;
  if (command === "GET") result = keys.get(args[0]) ?? null;
  if (command === "SET" && !(args.includes("NX") && keys.has(args[0]))) result = keys.set(args[0], args[1]) && "OK";
  if (command === "EVAL" && args[1] === 1) result = Number(keys.delete(args[2]));
  if (command === "EVAL" && args[1] === 3) {
    const [, , , version, data, , , snapshot, next] = args;
    result = Number(commits);
    if (commits) keys.set(data, snapshot).set(version, next);
  }
  return { json: async () => ({ result }) };
};

const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const User = require("./models/User");
require("./models/Image");
const store = require("./utils/store");

(async () => {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("stackit"));
  const app = express();
  app.use("/api", store.middleware);
  app.post("/api/users", async (req, res) => {
    await User.create({ username: "temp", email: "temp@test.io", password: "secret1" });
    res.json({ ok: true });
  });
  app.get("/api/users", async (req, res) => res.json(await User.countDocuments()));
  const server = app.listen(0);
  // node:http, because fetch is faked above
  const call = (method) =>
    new Promise((resolve) => {
      http.request({ port: server.address().port, path: "/api/users", method }, (res) => {
        let text = "";
        res.on("data", (d) => (text += d)).on("end", () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
      }).end();
    });

  const seeded = (await call("GET")).body;
  commits = false;
  assert.equal((await call("POST")).status, 503, "failed save is reported");
  assert.equal((await call("GET")).body, seeded, "unsaved change is dropped");
  commits = true;
  assert.equal((await call("POST")).status, 200, "lock was released");
  assert.equal((await call("GET")).body, seeded + 1);

  console.log("store: all checks passed");
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
