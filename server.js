const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const next = require("next");

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = express();
  const httpServer = http.createServer(server);
  const io = new Server(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] },
  });

  const rooms = {};   // { roomId: code }
  const chats = {};   // { roomId: [ { username, message } ] }
  const users = {};   // { roomId: [username] }

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join-room", ({ roomId, username }) => {
      socket.join(roomId);
      console.log(`${username || socket.id} joined room ${roomId}`);

      // Track users
      if (!users[roomId]) users[roomId] = [];
      if (!users[roomId].includes(username)) users[roomId].push(username);

      // Broadcast updated users list
      io.to(roomId).emit("users-update", users[roomId]);

      // System join message
      const systemMsg = { username: "system", message: `${username} joined the room.` };
      if (!chats[roomId]) chats[roomId] = [];
      chats[roomId].push(systemMsg);
      io.to(roomId).emit("chat-message", systemMsg);

      // Send existing code
      if (rooms[roomId]) {
        socket.emit("code-update", { code: rooms[roomId], username: "system" });
      }

      // Send chat history
      if (chats[roomId]) {
        socket.emit("chat-history", chats[roomId]);
      }
    });

    // Handle code changes
    socket.on("code-change", ({ roomId, code, username }) => {
      rooms[roomId] = code;
      socket.to(roomId).emit("code-update", { code, username });
    });

    // Handle chat messages
    socket.on("chat-message", ({ roomId, username, message }) => {
      if (!chats[roomId]) chats[roomId] = [];
      const msgObj = { username, message };
      chats[roomId].push(msgObj);
      io.to(roomId).emit("chat-message", msgObj);
    });

    socket.on("disconnecting", () => {
      // Remove user from all rooms
      const roomIds = Object.keys(socket.rooms).filter((r) => r !== socket.id);
      roomIds.forEach((roomId) => {
        if (!users[roomId]) return;
        users[roomId] = users[roomId].filter((u) => u !== socket.username);
        io.to(roomId).emit("users-update", users[roomId]);

        // Optionally broadcast system leave message
        const systemMsg = { username: "system", message: `${socket.username || "A user"} left the room.` };
        if (!chats[roomId]) chats[roomId] = [];
        chats[roomId].push(systemMsg);
        io.to(roomId).emit("chat-message", systemMsg);
      });
    });
  });

  server.use((req, res) => handle(req, res));

  httpServer.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
  });
});
