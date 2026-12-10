import React, { useState, useEffect, useRef } from "react";
import {
  Editor,
  EditorState,
  RichUtils,
  convertToRaw,
  convertFromRaw,
  ContentState,
} from "draft-js";
import { io } from "socket.io-client";
import { doc, setDoc, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";

const INITIAL_DOCS = [
  {
    id: "welcome-doc",
    title: "Product Roadmap & Notes",
    text: "Welcome to your Notion-like real-time workspace. Select any text and use the toolbar above to apply Bold, Italic, Underline, Headings, or Bullet Lists. All changes sync across tabs automatically.",
  },
  {
    id: "sprint-plan",
    title: "Sprint Planning",
    text: "1. Finalize Draft.js rich-text blocks\n2. Connect Firebase & Socket.io sync\n3. Deploy live workspace to Vercel",
  },
];

export default function App() {
  const [docs, setDocs] = useState(() => {
    const saved = localStorage.getItem("notion_workspace_docs");
    if (saved) return JSON.parse(saved);
    return INITIAL_DOCS.map((d) => ({
      id: d.id,
      title: d.title,
      raw: convertToRaw(ContentState.createFromText(d.text)),
      updatedAt: new Date().toLocaleTimeString(),
    }));
  });

  const [activeId, setActiveId] = useState(docs[0].id);
  const [title, setTitle] = useState(docs[0].title);
  const [editorState, setEditorState] = useState(() =>
    EditorState.createWithContent(convertFromRaw(docs[0].raw))
  );
  const [syncStatus, setSyncStatus] = useState("Synced locally + BroadcastChannel");
  const socketRef = useRef(null);
  const channelRef = useRef(null);
  const isRemoteUpdate = useRef(false);

  // Save to localStorage whenever docs update
  useEffect(() => {
    localStorage.setItem("notion_workspace_docs", JSON.stringify(docs));
  }, [docs]);

  // Real-time multi-tab + optional Socket.io & Firebase sync
  useEffect(() => {
    const channel = new BroadcastChannel("realtime-workspace-sync");
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const { docId, raw, newTitle } = event.data;
      if (docId === activeId) {
        isRemoteUpdate.current = true;
        if (newTitle !== undefined) setTitle(newTitle);
        if (raw) {
          setEditorState(EditorState.createWithContent(convertFromRaw(raw)));
        }
        setSyncStatus("Synced in real time");
      }
    };

    const serverUrl = process.env.REACT_APP_SOCKET_URL;
    if (serverUrl) {
      const socket = io(serverUrl);
      socketRef.current = socket;
      socket.emit("join-document", activeId);
      socket.on("receive-changes", ({ rawContent, title: remoteTitle }) => {
        isRemoteUpdate.current = true;
        if (remoteTitle !== undefined) setTitle(remoteTitle);
        if (rawContent) {
          setEditorState(EditorState.createWithContent(convertFromRaw(rawContent)));
        }
        setSyncStatus("Synced via Socket.io");
      });
    }

    let unsubscribeFirebase = null;
    if (db) {
      unsubscribeFirebase = onSnapshot(doc(db, "documents", activeId), (snap) => {
        if (snap.exists() && !snap.metadata.hasPendingWrites) {
          const data = snap.data();
          isRemoteUpdate.current = true;
          if (data.title) setTitle(data.title);
          if (data.raw) {
            setEditorState(
              EditorState.createWithContent(convertFromRaw(JSON.parse(data.raw)))
            );
          }
          setSyncStatus("Synced via Firebase");
        }
      });
    }

    return () => {
      channel.close();
      if (socketRef.current) socketRef.current.disconnect();
      if (unsubscribeFirebase) unsubscribeFirebase();
    };
  }, [activeId]);

  const persistDocument = async (nextEditorState, nextTitle) => {
    const raw = convertToRaw(nextEditorState.getCurrentContent());
    const now = new Date().toLocaleTimeString();

    setDocs((prev) =>
      prev.map((d) =>
        d.id === activeId ? { ...d, title: nextTitle, raw, updatedAt: now } : d
      )
    );

    if (isRemoteUpdate.current) {
      isRemoteUpdate.current = false;
      return;
    }

    channelRef.current?.postMessage({ docId: activeId, raw, newTitle: nextTitle });
    socketRef.current?.emit("send-changes", {
      docId: activeId,
      rawContent: raw,
      title: nextTitle,
    });

    if (db) {
      try {
        await setDoc(doc(db, "documents", activeId), {
          title: nextTitle,
          raw: JSON.stringify(raw),
          updatedAt: now,
        });
        setSyncStatus("Saved to Firebase");
      } catch {
        setSyncStatus("Saved locally");
      }
    } else {
      setSyncStatus(`Saved • ${now}`);
    }
  };

  const handleEditorChange = (nextState) => {
    setEditorState(nextState);
    persistDocument(nextState, title);
  };

  const handleTitleChange = (e) => {
    const nextTitle = e.target.value;
    setTitle(nextTitle);
    persistDocument(editorState, nextTitle);
  };

  const selectDoc = (d) => {
    setActiveId(d.id);
    setTitle(d.title);
    setEditorState(EditorState.createWithContent(convertFromRaw(d.raw)));
  };

  const createNewDoc = () => {
    const newDoc = {
      id: `doc-${Date.now()}`,
      title: "Untitled Page",
      raw: convertToRaw(ContentState.createFromText("Start typing your notes here...")),
      updatedAt: new Date().toLocaleTimeString(),
    };
    setDocs([newDoc, ...docs]);
    selectDoc(newDoc);
  };

  const toggleInline = (style) => {
    handleEditorChange(RichUtils.toggleInlineStyle(editorState, style));
  };

  const toggleBlock = (blockType) => {
    handleEditorChange(RichUtils.toggleBlockType(editorState, blockType));
  };

  const currentInline = editorState.getCurrentInlineStyle();
  const selection = editorState.getSelection();
  const currentBlock = editorState
    .getCurrentContent()
    .getBlockForKey(selection.getStartKey())
    .getType();

  return (
    <div className="min-h-screen flex bg-stone-950 text-stone-100">
      {/* Sidebar */}
      <aside className="w-64 bg-stone-900 border-r border-stone-800 p-4 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-400 tracking-tight">Workspace</span>
            <button
              onClick={createNewDoc}
              className="px-2.5 py-1 text-xs bg-amber-500 text-stone-950 font-semibold rounded hover:bg-amber-400"
            >
              + New Page
            </button>
          </div>
          <nav className="space-y-1">
            {docs.map((d) => (
              <button
                key={d.id}
                onClick={() => selectDoc(d)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm truncate transition ${
                  d.id === activeId
                    ? "bg-stone-800 text-amber-300 font-medium"
                    : "text-stone-400 hover:bg-stone-800/50 hover:text-stone-200"
                }`}
              >
                {d.title || "Untitled Page"}
              </button>
            ))}
          </nav>
        </div>
        <div className="text-xs text-stone-500 border-t border-stone-800 pt-3">
          Open this link in 2 tabs to test live real-time sync.
        </div>
      </aside>

      {/* Main Editor */}
      <main className="flex-1 flex flex-col max-w-4xl mx-auto p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-stone-800 pb-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "B", style: "BOLD", className: "font-bold" },
              { label: "I", style: "ITALIC", className: "italic" },
              { label: "U", style: "UNDERLINE", className: "underline" },
              { label: "Code", style: "CODE", className: "font-mono" },
            ].map((btn) => (
              <button
                key={btn.style}
                onMouseDown={(e) => {
                  e.preventDefault();
                  toggleInline(btn.style);
                }}
                className={`px-3 py-1.5 rounded text-xs border transition ${btn.className} ${
                  currentInline.has(btn.style)
                    ? "bg-amber-500 text-stone-950 border-amber-500"
                    : "bg-stone-900 text-stone-300 border-stone-700 hover:border-stone-500"
                }`}
              >
                {btn.label}
              </button>
            ))}
            <span className="mx-1 border-r border-stone-800" />
            {[
              { label: "H1", block: "header-one" },
              { label: "H2", block: "header-two" },
              { label: "Bullet List", block: "unordered-list-item" },
              { label: "Quote", block: "blockquote" },
            ].map((btn) => (
              <button
                key={btn.block}
                onMouseDown={(e) => {
                  e.preventDefault();
                  toggleBlock(btn.block);
                }}
                className={`px-3 py-1.5 rounded text-xs border transition ${
                  currentBlock === btn.block
                    ? "bg-amber-500 text-stone-950 border-amber-500 font-semibold"
                    : "bg-stone-900 text-stone-300 border-stone-700 hover:border-stone-500"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-emerald-400 bg-emerald-950/60 border border-emerald-800 px-3 py-1 rounded-full">
            {syncStatus}
          </span>
        </div>

        <input
          type="text"
          value={title}
          onChange={handleTitleChange}
          placeholder="Page Title..."
          className="text-3xl font-bold bg-transparent outline-none text-stone-100 placeholder-stone-600"
        />

        <div className="flex-1 bg-stone-900/60 border border-stone-800 rounded-xl p-6 min-h-[380px] text-stone-200 leading-relaxed focus-within:border-amber-500/50">
          <Editor
            editorState={editorState}
            onChange={handleEditorChange}
            placeholder="Write your notes or format text here..."
          />
        </div>
      </main>
    </div>
  );
}
