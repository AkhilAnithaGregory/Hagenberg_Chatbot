import { Info, MessageSquare, Moon, Plus, Settings, Sun } from "lucide-react";
import type { ChatThread } from "../types";

interface SidebarProps {
  threads: ChatThread[];
  activeId: string;
  dark: boolean;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onToggleTheme: () => void;
  onSettings: () => void;
  onAbout: () => void;
}

export default function Sidebar({
  threads,
  activeId,
  dark,
  onNewChat,
  onSelect,
  onToggleTheme,
  onSettings,
  onAbout,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">H</div>
        <div className="brand-copy">
          <strong>Hagenberg</strong>
          <span>Campus IT Assistant</span>
        </div>
      </div>

      <button className="new-chat-button" onClick={onNewChat}>
        <Plus size={17} />
        <span>New chat</span>
        <kbd>⌘ K</kbd>
      </button>

      <div className="history-heading">YOUR CHATS</div>
      <nav className="thread-list" aria-label="Chat history">
        {threads.length === 0 && <p className="history-empty">Your conversations will appear here.</p>}
        {threads.map((thread) => (
          <button
            className={`thread-item ${thread.id === activeId ? "active" : ""}`}
            key={thread.id}
            onClick={() => onSelect(thread.id)}
            title={thread.title}
          >
            <MessageSquare size={15} />
            <span>{thread.title}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button className="sidebar-action" onClick={onToggleTheme}>
          {dark ? <Sun size={17} /> : <Moon size={17} />}
          <span>{dark ? "Light theme" : "Dark theme"}</span>
        </button>
        <button className="sidebar-action" onClick={onSettings}>
          <Settings size={17} />
          <span>Settings</span>
        </button>
        <button className="sidebar-action" onClick={onAbout}>
          <Info size={17} />
          <span>About</span>
        </button>
        <div className="campus-label">
          <span className="campus-dot" />
          <span>FH Upper Austria · Hagenberg</span>
        </div>
      </div>
    </aside>
  );
}
