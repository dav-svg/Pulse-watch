const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const helmet = require("helmet");
const path = require("path");

const app = express();
const server = http.createServer(app);

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", "wss:", "https:"],
      mediaSrc: ["'self'", "blob:"],
      imgSrc: ["'self'", "data:"],
      upgradeInsecureRequests: null
    }
  }
}));
app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (_req, res) => {
  res.json({ app: "Pulse Watch", status: "online" });
});

const io = new Server(server, {
  maxHttpBufferSize: 100_000,
  transports: ["websocket", "polling"]
});

const validRoom = (value) =>
  typeof value === "string" && /^[0-9]{6}$/.test(value);

io.on("connection", (socket) => {
  console.log("Connected:", socket.id);

  socket.on("join-room", async (data, callback) => {
    const reply = typeof callback === "function" ? callback : () => {};
    const roomId = data && data.roomId;

    if (!validRoom(roomId)) {
      return reply({ success: false, message: "Enter a valid six-digit pairing code." });
    }

    if (socket.data.roomId === roomId) {
      return reply({ success: true, message: "Already in this room." });
    }

    // Leave a previous room before joining another one.
    if (socket.data.roomId) {
      const oldRoom = `pulse:${socket.data.roomId}`;
      socket.to(oldRoom).emit("peer-left");
      await socket.leave(oldRoom);
      delete socket.data.roomId;
    }

    const room = `pulse:${roomId}`;
    const existing = io.sockets.adapter.rooms.get(room);

    if (existing && existing.size >= 2) {
      return reply({ success: false, message: "That room already has two phones. Use a new code." });
    }

    await socket.join(room);
    socket.data.roomId = roomId;

    const count = io.sockets.adapter.rooms.get(room)?.size || 1;

    if (count === 2) {
      socket.to(room).emit("peer-joined");
    }

    console.log(`Room ${roomId}: ${count} phone(s)`);
    reply({
      success: true,
      message: count === 1 ? "Waiting for the second phone…" : "Second phone joined.",
      waitingForPeer: count === 1
    });
  });

  // WebRTC signalling only: audio itself travels peer-to-peer, not through this server.
  for (const eventName of ["webrtc-offer", "webrtc-answer", "ice-candidate"]) {
    socket.on(eventName, (payload) => {
      const roomId = socket.data.roomId;
      if (!roomId || !payload || typeof payload !== "object") return;
      socket.to(`pulse:${roomId}`).emit(eventName, payload);
    });
  }

  socket.on("leave-room", async () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    socket.to(`pulse:${roomId}`).emit("peer-left");
    await socket.leave(`pulse:${roomId}`);
    delete socket.data.roomId;
    console.log(`Left room ${roomId}`);
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (roomId) socket.to(`pulse:${roomId}`).emit("peer-left");
    console.log("Disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Pulse Watch listening on port ${PORT}`);
});
