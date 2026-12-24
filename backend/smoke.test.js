// End-to-end check against a running server with a THROWAWAY database.
// Start it with ADMIN_EMAIL=admin@test.io ADMIN_PASSWORD=admin-pass-1
const assert = require("assert");
const { io } = require("socket.io-client");
const B = process.env.API_URL || "http://localhost:5001";
const n = Date.now() % 1e8;

const req = async (method, path, { token, json, form } = {}) => {
  const r = await fetch(B + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(json && { "Content-Type": "application/json" }) },
    body: form || (json && JSON.stringify(json)),
  });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body, headers: r.headers };
};
const listen = async (join) => {
  const socket = io(B, { transports: ["websocket"] });
  const events = [];
  socket.onAny((e) => events.push(e));
  await new Promise((r) => socket.on("connect", r));
  join(socket);
  return { socket, events };
};
const wait = () => new Promise((r) => setTimeout(r, 500));
const register = async (name) =>
  (await req("POST", "/api/auth/register", { json: { username: name, email: `${name}@test.io`, password: "secret1" } })).body;

(async () => {
  const a = await register(`a${n}`);
  const b = await register(`b${n}`);
  const A = a.token, T2 = b.token;

  // Run without MONGODB_URI: an unknown email is let in, a known one still needs its password
  const walkIn = { email: `w${n}@test.io`, password: "secret1" };
  assert.equal((await req("POST", "/api/auth/login", { json: walkIn })).status, 200, "walk-in");
  assert.equal((await req("POST", "/api/auth/login", { json: { ...walkIn, password: "wrong-pass" } })).status, 400, "wrong password");
  assert.equal((await req("POST", "/api/auth/login", { json: { username: "admin", password: "admin123" } })).status, 400, "backdoor");
  assert.equal((await req("POST", "/api/auth/login", { json: { email: { $ne: null }, password: "secret1" } })).status, 400, "injection");

  const html = (await req("POST", "/api/questions", { token: A, json: { title: "c", description: '<p class="fixed inset-0 ql-indent-1">x</p>' } })).body.question;
  assert.equal(html.description, '<p class="ql-indent-1">x</p>', "classes filtered");

  const alice = await listen((s) => s.emit("join-user", A));
  const spy = await listen((s) => s.emit("join-user", a.user.id));
  const feed = await listen(() => {});

  const form = new FormData();
  form.append("title", "C++ question");
  form.append("description", '<p class="ql-align-center">hi</p><img src=x onerror=alert(1)><script>x()</script>');
  form.append("tags", '["cpp"]');
  form.append("images", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "a.png");
  const q = (await req("POST", "/api/questions", { token: A, form })).body.question;
  assert.equal(q.description, '<p class="ql-align-center">hi</p>', "sanitized");

  // With two instances sharing Redis, the second sees the first's post, image and login token
  const B2 = process.env.API_URL_2;
  if (B2) {
    assert.equal((await fetch(`${B2}/api/questions/${q._id}`)).status, 200, "shared post");
    assert.equal((await fetch(B2 + q.images[0])).status, 200, "shared image");
    assert.equal((await fetch(`${B2}/api/auth/profile`, { headers: { Authorization: `Bearer ${A}` } })).status, 200, "shared login");
  }

  const image = await req("GET", q.images[0]);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/png");

  const svg = new FormData();
  svg.append("title", "svg");
  svg.append("description", "d");
  svg.append("images", new Blob(["<svg/>"], { type: "image/svg+xml" }), "a.svg");
  assert.equal((await req("POST", "/api/questions", { token: A, form: svg })).status, 400, "svg rejected");

  assert.equal((await req("GET", `/api/questions/${q._id}`)).body.question.editedAt, undefined, "not edited");
  assert.equal((await req("GET", "/api/questions?search=c%2B%2B")).status, 200, "regex chars");

  const room = await listen((s) => s.emit("join-room", q._id));
  await wait();
  const ans = async () => (await req("POST", "/api/answers", { token: T2, json: { content: "<p>a</p>", questionId: q._id } })).body.answer;
  const first = await ans(), second = await ans();
  await req("POST", `/api/answers/${first._id}/accept`, { token: A });
  const accepted = (await req("POST", `/api/answers/${second._id}/accept`, { token: A })).body.question;
  assert.equal(accepted.answers.filter((x) => x.isAccepted).length, 1, "one accepted");

  const open = (await req("GET", "/api/questions?sort=unanswered&limit=100")).body;
  assert(!open.questions.some((x) => x._id === q._id), "solved hidden");
  assert.equal(open.total, open.questions.length, "unanswered total");

  await wait();
  assert(alice.events.includes("new-notification"), "own notifications");
  assert(!spy.events.includes("new-notification"), "user id alone must not subscribe");
  assert(feed.events.includes("new-question"), "live question");
  assert(room.events.includes("new-answer"), "live answer");

  assert.equal((await req("DELETE", `/api/questions/${q._id}`, { token: A })).status, 200);
  assert.equal((await req("GET", `/api/answers/question/${q._id}`)).body.answers.length, 0, "no orphans");
  assert.equal((await req("GET", q.images[0])).status, 404, "image deleted with post");
  assert.equal((await req("POST", "/api/auth/register", { json: { username: "Admin", email: `x${n}@test.io`, password: "secret1" } })).status, 400, "reserved name");

  const admin = (await req("POST", "/api/auth/login", { json: { email: "admin@test.io", password: "admin-pass-1" } })).body;
  assert.equal(admin.user.role, "admin", "env admin");
  await req("PUT", `/api/admin/users/${b.user.id}/ban`, { token: admin.token, json: { isBanned: true, banReason: "x" } });
  assert.equal((await req("POST", "/api/questions", { token: T2, json: { title: "t", description: "d" } })).status, 403, "banned post");
  assert.equal((await req("POST", "/api/auth/login", { json: { email: b.user.email, password: "secret1" } })).status, 403, "banned login");

  const demoAdmin = (await req("POST", "/api/auth/login", { json: { email: "demo-admin@stackit.app", password: "demoadmin1234" } })).body;
  assert.equal(demoAdmin.user.role, "admin", "demo admin");
  const listed = (await req("GET", "/api/admin/users?limit=100", { token: demoAdmin.token })).body;
  assert(!JSON.stringify(listed).includes("@"), "demo admin sees no emails");
  assert.equal((await req("GET", `/api/admin/users?search=w${n}%40`, { token: demoAdmin.token })).body.users.length, 0, "no email search");
  const demoId = "1".padStart(24, "0");
  assert.equal((await req("PUT", `/api/admin/users/${demoId}/ban`, { token: demoAdmin.token, json: { isBanned: true, banReason: "x" } })).status, 400, "demo protected");

  await wait();
  const bobSocket = await listen((s) => s.emit("join-user", T2));
  await wait();
  assert(bobSocket.socket.connected);

  [alice, spy, feed, room, bobSocket].forEach((x) => x.socket.close());
  console.log("smoke: all checks passed");
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
