const express = require("express");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");
const mongoose = require("mongoose");
const { userFromToken } = require("./middleware/auth");
const setupAdmin = require("./utils/admin");
const store = require("./utils/store");
const Image = require("./models/Image");
const path = require("path");
require("dotenv").config();

if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required");
const origins = (process.env.CLIENT_URL || "http://localhost:3000,http://localhost:3001")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""));

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: origins,
    methods: ["GET", "POST"],
  },
});

// Middleware
app.use(
  cors({
    origin: origins,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Shared data when Upstash Redis is connected
if (store.enabled) app.use(["/api", "/uploads"], store.middleware);

// Uploaded images
app.get("/uploads/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return next();
  const image = await Image.findById(req.params.id).catch(() => null);
  if (!image) return res.sendStatus(404);
  res.set({
    "Content-Type": image.type,
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "cross-origin",
    // Short, so deleted images stop being served soon
    "Cache-Control": "public, max-age=3600",
  });
  res.send(image.data);
});
// Files uploaded before images moved into the database
app.use("/uploads", express.static("uploads"));

app.get("/health", (req, res) =>
  res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ db: mongoose.connection.readyState === 1 })
);

// Socket.IO Connection
io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("join-room", (questionId) => {
    socket.join(`question-${questionId}`);
  });

  // The user room is chosen from the token, never from a client-supplied id
  socket.on("join-user", async (token) => {
    if (store.enabled) await store.sync().catch(() => {});
    const user = await userFromToken(token).catch(() => null);
    if (!user || user.isBanned) return;
    for (const room of socket.rooms) if (room.startsWith("user-")) socket.leave(room);
    socket.join(`user-${user._id}`);
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

// Make io available to routes
app.locals.io = io;

// Routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/questions", require("./routes/questions"));
app.use("/api/answers", require("./routes/answers"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/announcements", require("./routes/announcements"));

// With Upstash Redis or no MONGODB_URI, the app runs on a throwaway in-memory database with mock data
const mock = store.enabled || !process.env.MONGODB_URI;
async function start() {
  let uri = process.env.MONGODB_URI;
  if (mock) {
    const { MongoMemoryServer } = require("mongodb-memory-server");
    uri = (await MongoMemoryServer.create()).getUri("stackit");
  }
  await mongoose.connect(uri);
  // Shared data is seeded by the store on the first request
  if (!store.enabled) {
    await setupAdmin();
    if (mock) await require("./utils/mock")();
  }
  const PORT = process.env.PORT || 5001;
  server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
