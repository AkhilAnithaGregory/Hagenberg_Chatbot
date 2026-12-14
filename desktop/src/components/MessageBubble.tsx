import { Check, ChevronDown, ChevronUp, Copy, FileText, UserRound } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "../types";

interface MessageBubbleProps {
  message: ChatMessage;
}

export default function MessageBubble({ message }: MessageBubbleProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isAssistant = message.role === "assistant";

  async function copyAnswer() {
    try {
      await window.campusAssistant.copy(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className={`message-row ${isAssistant ? "assistant-row" : "user-row"}`}>
      <div className={`message-avatar ${isAssistant ? "assistant-avatar" : "user-avatar"}`}>
        {isAssistant ? <span>H</span> : <UserRound size={16} />}
      </div>
      <div className="message-content">
        <div className="message-author">{isAssistant ? "Hagenberg Assistant" : "You"}</div>
        <div className={`message-body ${message.error ? "error-message" : ""}`}>
          {isAssistant ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => (
                  <a
                    href={href}
                    onClick={(event) => {
                      event.preventDefault();
                      if (href && /^https?:\/\//i.test(href)) {
                        void window.campusAssistant.openExternal(href).catch(() => undefined);
                      }
                    }}
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          ) : (
            <p>{message.content}</p>
          )}
        </div>
        {isAssistant && !message.error && (
          <div className="message-tools">
            <button className="icon-button copy-button" onClick={() => void copyAnswer()} aria-label="Copy answer">
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            {!!message.sources?.length && (
              <div className="sources">
                <button
                  className="sources-toggle"
                  aria-expanded={sourcesOpen}
                  onClick={() => setSourcesOpen((open) => !open)}
                >
                  <FileText size={14} />
                  <span>{message.sources.length} source{message.sources.length === 1 ? "" : "s"}</span>
                  {sourcesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {sourcesOpen && (
                  <ul className="source-list">
                    {message.sources.map((source, index) => (
                      <li key={`${source.filename}-${source.page}-${index}`}>
                        <FileText size={14} />
                        <span>{source.filename}</span>
                        {source.page !== null && <span className="source-page">Page {source.page}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
