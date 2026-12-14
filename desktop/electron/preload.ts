import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("campusAssistant", {
  ask: (question: string, history: Array<{ role: "user" | "assistant"; content: string }>) =>
    ipcRenderer.invoke("assistant:chat", { question, history }),
  health: () => ipcRenderer.invoke("assistant:health"),
  config: () => ipcRenderer.invoke("assistant:config"),
  copy: (text: string) => ipcRenderer.invoke("assistant:copy", text),
  openExternal: (url: string) => ipcRenderer.invoke("assistant:open-external", url),
  onStartupError: (callback: (message: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message);
    ipcRenderer.on("assistant:startup-error", listener);
    return () => ipcRenderer.removeListener("assistant:startup-error", listener);
  },
});
