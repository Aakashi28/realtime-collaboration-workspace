const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// Document store for real-time persistence
const documents = {
  "welcome-doc": {
    id: "welcome-doc",
    title: "Product Roadmap & Meeting Notes",
    content: null,
    updatedAt: new Date().toISOString(),
  },
};

app.get("/health", (_req, res) => {
  res.json({ status: "ok", documentsCount: Object.keys(documents).length });
});

app.get("/api/documents", (_req, res) => {
  res.json(Object.values(documents));
});

io.on("connection", (socket) => {
  socket.on("join-document", (docId) => {
    socket.join(docId);
    if (!documents[docId]) {
      documents[docId] = {
        id: docId,
        title: "Untitled Note",
        content: null,
        updatedAt: new Date().toISOString(),
      };
    }
    socket.emit("load-document", documents[docId]);
  });

  socket.on("send-changes", ({ docId, rawContent, title }) => {
    if (documents[docId]) {
      if (rawContent !== undefined) documents[docId].content = rawContent;
      if (title !== undefined) documents[docId].title = title;
      documents[docId].updatedAt = new Date().toISOString();
    }
    socket.to(docId).emit("receive-changes", { rawContent, title });
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Real-time collaboration server running on port ${PORT}`);
});
