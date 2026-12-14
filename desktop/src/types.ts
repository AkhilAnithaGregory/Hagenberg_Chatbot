export type ChatRole = "user" | "assistant";

export interface SourceReference {
  filename: string;
  page: number | null;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  sources?: SourceReference[];
  error?: boolean;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface ServiceHealth {
  backend?: { available: boolean; error?: string };
  database?: { ready: boolean; documents: number; error: string | null };
  ollama?: {
    reachable: boolean;
    model: string;
    model_available: boolean;
    error: string | null;
  };
  ready?: boolean;
}

declare global {
  interface Window {
    campusAssistant: {
      ask: (
        question: string,
        history: Array<{ role: ChatRole; content: string }>,
      ) => Promise<{ answer: string; sources: SourceReference[] }>;
      health: () => Promise<ServiceHealth>;
      config: () => Promise<{ model: string; embedding_model: string; retrieval_k: number }>;
      copy: (text: string) => Promise<void>;
      openExternal: (url: string) => Promise<void>;
      onStartupError: (callback: (message: string) => void) => () => void;
    };
  }
}
