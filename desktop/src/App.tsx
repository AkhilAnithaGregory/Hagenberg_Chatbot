import { AlertTriangle, ArrowUp, BookOpen, Check, ChevronDown, LoaderCircle, MonitorCog, PanelLeftClose, RotateCw, Sparkles, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MessageBubble from "./components/MessageBubble";
import Sidebar from "./components/Sidebar";
import StatusCard from "./components/StatusCard";
import type { ChatMessage, ChatThread, ServiceHealth } from "./types";

const STORAGE_KEY = "hagenberg-assistant.chats.v1";
const THEME_KEY = "hagenberg-assistant.theme.v1";
const WELCOME = "Hello! I'm your Hagenberg Campus IT Assistant. How can I help you today?";

function makeThread(): ChatThread {
  return {
    id: crypto.randomUUID(),
    title: "New conversation",
    messages: [],
    updatedAt: Date.now(),
  };
}

function readThreads(): ChatThread[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (item): item is ChatThread =>
        item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        Array.isArray(item.messages) &&
        typeof item.updatedAt === "number",
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [threads, setThreads] = useState<ChatThread[]>(readThreads);
  const [activeId, setActiveId] = useState(() => readThreads()[0]?.id || "");
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) === "dark");
  const [dialog, setDialog] = useState<"settings" | "about" | null>(null);
  const [configuration, setConfiguration] = useState<{ model: string; embedding_model: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [statusOpen, setStatusOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const currentThread = useMemo(
    () => threads.find((thread) => thread.id === activeId) || null,
    [threads, activeId],
  );
  const messages = currentThread?.messages || [];

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
  }, [threads]);

  useEffect(() => {
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isSending]);

  const refreshHealth = useCallback(async () => {
    try {
      const state = await window.campusAssistant.health();
      setHealth(state);
      setStartupError(state.backend?.error || null);
    } catch {
      setHealth({ backend: { available: false, error: "Could not reach the local backend." } });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = window.setInterval(() => void refreshHealth(), 8000);
    const unsubscribe = window.campusAssistant.onStartupError(setStartupError);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [refreshHealth]);

  useEffect(() => {
    void window.campusAssistant.config().then(setConfiguration).catch(() => undefined);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        newChat();
      }
      if (event.key === "Escape") setDialog(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function newChat() {
    const thread = makeThread();
    setThreads((previous) => [thread, ...previous]);
    setActiveId(thread.id);
    setDraft("");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  function clearConversation() {
    if (!currentThread || isSending) return;
    updateThread(currentThread.id, (thread) => ({
      ...thread,
      title: "New conversation",
      messages: [],
      updatedAt: Date.now(),
    }));
  }

  function updateThread(threadId: string, update: (thread: ChatThread) => ChatThread) {
    setThreads((previous) => previous.map((thread) => (thread.id === threadId ? update(thread) : thread)));
  }

  async function sendMessage() {
    const question = draft.trim();
    if (!question || isSending) return;
    const thread = currentThread || makeThread();
    if (!currentThread) {
      setThreads((previous) => [thread, ...previous]);
      setActiveId(thread.id);
    }
    const priorHistory = thread.messages
      .filter((message) => !message.error && (message.role === "user" || message.role === "assistant"))
      .slice(-8)
      .map(({ role, content }) => ({ role, content }));
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: question,
      createdAt: Date.now(),
    };
    updateThread(thread.id, (current) => ({
      ...current,
      title: current.messages.length === 0 ? question.slice(0, 42) : current.title,
      messages: [...current.messages, userMessage],
      updatedAt: Date.now(),
    }));
    setDraft("");
    setIsSending(true);

    try {
      const response = await window.campusAssistant.ask(question, priorHistory);
      updateThread(thread.id, (current) => ({
        ...current,
        messages: [
          ...current.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: response.answer,
            sources: response.sources,
            createdAt: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      }));
      void refreshHealth();
    } catch (error) {
      updateThread(thread.id, (current) => ({
        ...current,
        messages: [
          ...current.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: error instanceof Error ? error.message : "The assistant could not complete the request.",
            error: true,
            createdAt: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      }));
      void refreshHealth();
    } finally {
      setIsSending(false);
    }
  }

  const ready = health?.ready === true;

  return (
    <div className={`app-shell ${sidebarOpen ? "" : "sidebar-collapsed"}`}>
      {sidebarOpen && (
        <Sidebar
          threads={[...threads].sort((a, b) => b.updatedAt - a.updatedAt)}
          activeId={activeId}
          dark={dark}
          onNewChat={newChat}
          onSelect={setActiveId}
          onToggleTheme={() => setDark((value) => !value)}
          onSettings={() => setDialog("settings")}
          onAbout={() => setDialog("about")}
        />
      )}

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button sidebar-toggle" onClick={() => setSidebarOpen((open) => !open)} aria-label="Toggle sidebar">
              <PanelLeftClose size={18} />
            </button>
            <div className="breadcrumb"><span>IT Helpdesk</span><ChevronDown size={14} /></div>
          </div>
          {!!messages.length && (
            <button className="icon-button clear-chat-button" onClick={clearConversation} disabled={isSending} title="Clear conversation">
              <Trash2 size={15} />
              <span>Clear</span>
            </button>
          )}
          <button
            className={`connection-pill ${ready ? "connected" : "disconnected"}`}
            onClick={() => setStatusOpen((open) => !open)}
            aria-expanded={statusOpen}
          >
            <span className="connection-dot" />
            {ready ? "All systems ready" : "Setup required"}
            <ChevronDown size={14} />
          </button>
          {statusOpen && (
            <div className="status-popover">
              <StatusCard health={health} loading={healthLoading} startupError={startupError} />
              <button className="refresh-status" onClick={() => void refreshHealth()}>
                <RotateCw size={14} /> Refresh status
              </button>
            </div>
          )}
        </header>

        <section className="conversation">
          {messages.length === 0 ? (
            <div className="welcome-panel">
              <div className="welcome-icon"><Sparkles size={25} /></div>
              <p className="eyebrow">YOUR CAMPUS IT COMPANION</p>
              <h1>Ask campus IT</h1>
              <p className="welcome-copy">{WELCOME} Ask about campus IT services and get answers grounded in official Hagenberg documents.</p>
              {!ready && (
                <div className="setup-notice">
                  <AlertTriangle size={17} />
                  <span>
                    The assistant needs setup before it can answer. Check the service status above for details.
                  </span>
                  <button onClick={() => setDialog("settings")}>Setup guide</button>
                </div>
              )}
              <div className="suggestion-grid">
                <button onClick={() => setDraft("How can I connect to the campus Wi-Fi?")}>
                  <span className="suggestion-icon"><WifiIcon /></span>
                  <span><strong>Campus Wi-Fi</strong><small>Get connected to the campus network</small></span>
                </button>
                <button onClick={() => setDraft("How do I get help with my campus account?")}>
                  <span className="suggestion-icon"><MonitorCog size={19} /></span>
                  <span><strong>Campus account</strong><small>Find help with sign-in and access</small></span>
                </button>
                <button onClick={() => setDraft("Where can I find IT support?")}>
                  <span className="suggestion-icon"><BookOpen size={19} /></span>
                  <span><strong>IT support</strong><small>Find support information and services</small></span>
                </button>
              </div>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((message) => <MessageBubble key={message.id} message={message} />)}
              {isSending && (
                <div className="message-row assistant-row pending-message">
                  <div className="message-avatar assistant-avatar"><span>H</span></div>
                  <div className="message-content">
                    <div className="message-author">Hagenberg Assistant</div>
                    <div className="typing-indicator"><span /><span /><span /></div>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </section>

        <footer className="composer-wrap">
          {startupError && (
            <div className="inline-warning"><AlertTriangle size={14} />{startupError}</div>
          )}
          <div className="composer">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask a question about campus IT…"
              rows={1}
              maxLength={2000}
              disabled={isSending}
              aria-label="Your question"
            />
            <button
              className="send-button"
              onClick={() => void sendMessage()}
              disabled={isSending || !draft.trim()}
              aria-label="Send message"
            >
              {isSending ? <LoaderCircle className="spin" size={18} /> : <ArrowUp size={19} />}
            </button>
          </div>
          <div className="composer-hint">Enter to send · Shift + Enter for a new line</div>
        </footer>
      </main>

      {dialog && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialog(null);
        }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close icon-button" onClick={() => setDialog(null)} aria-label="Close dialog"><X size={19} /></button>
            {dialog === "settings" ? (
              <>
                <div className="modal-icon"><MonitorCog size={21} /></div>
                <h2 id="modal-title">Assistant settings</h2>
                <p className="modal-description">This assistant runs locally on this computer. No cloud API key is required.</p>
                <div className="settings-list">
                  <div><span>Chat model</span><strong>{configuration?.model || health?.ollama?.model || "Loading…"}</strong></div>
                  <div><span>Embedding model</span><strong>{configuration?.embedding_model || "sentence-transformers/all-MiniLM-L6-v2"}</strong></div>
                  <div><span>Ollama service</span><strong>{health?.ollama?.reachable ? "Running" : "Not detected"}</strong></div>
                  <div><span>Document database</span><strong>{health?.database?.ready ? "Ready" : "Not indexed"}</strong></div>
                </div>
                <div className="setup-steps">
                  <strong>Getting started</strong>
                  <ol>
                    <li>Install and start <a href="https://ollama.com/download" onClick={(event) => {
                      event.preventDefault();
                      void window.campusAssistant.openExternal("https://ollama.com/download");
                    }}>Ollama</a>.</li>
                    <li>Download the configured model in Terminal: <code>ollama pull {health?.ollama?.model || "qwen3:latest"}</code>.</li>
                    <li>Ask your administrator to add the official campus IT documents and prepare the document database.</li>
                    <li>Restart the assistant, then refresh service status.</li>
                  </ol>
                  <p>Ollama and Qwen are not bundled or downloaded automatically. The embedding model is also separate and may need to download from Hugging Face the first time you ask a question; connect to the internet first unless it has already been cached.</p>
                </div>
                <button className="modal-primary" onClick={() => { setDialog(null); void refreshHealth(); }}>
                  <RotateCw size={15} /> Refresh service status
                </button>
              </>
            ) : (
              <>
                <div className="modal-icon"><span className="about-mark">H</span></div>
                <h2 id="modal-title">Hagenberg Campus IT Assistant</h2>
                <p className="modal-description">A local, document-grounded assistant for IT questions at FH Upper Austria, Campus Hagenberg.</p>
                <div className="about-note"><Check size={16} /> Answers are generated from the campus documents available to this installation.</div>
                <p className="about-version">Version 1.0.0 · Runs locally with Ollama and Qwen</p>
                <button className="modal-primary" onClick={() => setDialog(null)}>Done</button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function WifiIcon() {
  return <span className="wifi-glyph">◔</span>;
}
