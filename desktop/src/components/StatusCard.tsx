import { AlertCircle, CheckCircle2, LoaderCircle, Wifi } from "lucide-react";
import type { ServiceHealth } from "../types";

interface StatusCardProps {
  health: ServiceHealth | null;
  loading: boolean;
  startupError: string | null;
}

export default function StatusCard({ health, loading, startupError }: StatusCardProps) {
  const items = [
    {
      label: "Python backend",
      ready: health?.backend?.available === true,
      detail: startupError || health?.backend?.error,
    },
    {
      label: "Ollama",
      ready: health?.ollama?.reachable === true,
      detail: health?.ollama?.reachable ? "Running locally" : health?.ollama?.error || "Not running",
    },
    {
      label: health?.ollama?.model || "Qwen model",
      ready: health?.ollama?.model_available === true,
      detail: health?.ollama?.model_available ? "Installed" : "Not installed",
    },
    {
      label: "Document database",
      ready: health?.database?.ready === true,
      detail: health?.database?.ready
        ? `${health.database.documents.toLocaleString()} text chunks`
        : health?.database?.error || "Not indexed",
    },
  ];

  return (
    <div className="status-card">
      <div className="status-card-heading">
        <Wifi size={15} />
        <span>Local services</span>
        {loading && <LoaderCircle className="spin" size={14} />}
      </div>
      {items.map((item) => (
        <div className="status-line" key={item.label}>
          <span className={`status-indicator ${item.ready ? "ready" : "not-ready"}`}>
            {item.ready ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          </span>
          <span className="status-line-copy">
            <strong>{item.label}</strong>
            <small>{item.detail || "Unavailable"}</small>
          </span>
        </div>
      ))}
    </div>
  );
}
