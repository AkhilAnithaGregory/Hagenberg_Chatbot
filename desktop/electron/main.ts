import { app, BrowserWindow, clipboard, ipcMain, shell } from "electron";
import { spawn, ChildProcess } from "node:child_process";
import path from "node:path";

const isDevelopment = !app.isPackaged;
app.setName("Hagenberg Campus IT Assistant");
const backendPort = Number(process.env.HAGENBERG_BACKEND_PORT || "8765");
const backendUrl = `http://127.0.0.1:${backendPort}`;
let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let startupError: string | null = null;
let backendStartupPromise: Promise<void> | null = null;

function backendLaunchDetails() {
  if (app.isPackaged) {
    const executable = process.platform === "win32" ? "backend-service.exe" : "backend-service";
    return {
      command: path.join(process.resourcesPath, "backend-service", executable),
      args: [],
      cwd: process.resourcesPath,
    };
  }

  const projectRoot = path.resolve(__dirname, "../..");
  const backendDir = path.join(projectRoot, "backend");
  const python = process.env.HAGENBERG_PYTHON ||
    (process.platform === "win32"
      ? path.join(projectRoot, ".venv", "Scripts", "python.exe")
      : path.join(projectRoot, ".venv", "bin", "python"));
  return {
    command: python,
    args: ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(backendPort)],
    cwd: backendDir,
  };
}

async function checkBackend(): Promise<boolean> {
  try {
    const response = await fetch(`${backendUrl}/health`, {
      signal: AbortSignal.timeout(1800),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function setStartupError(message: string) {
  startupError = message;
  mainWindow?.webContents.send("assistant:startup-error", message);
}

async function launchBackend() {
  if (await checkBackend()) return;

  const launch = backendLaunchDetails();
  try {
    backendProcess = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      env: {
        ...process.env,
        HAGENBERG_DATA_DIR: path.join(app.getPath("userData"), "backend-data"),
        PYTHONUNBUFFERED: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown startup error";
    setStartupError(`Could not start the Python backend: ${detail}`);
    return;
  }

  let recentOutput = "";
  backendProcess.stdout?.on("data", (chunk: Buffer) => {
    recentOutput = `${recentOutput}${chunk.toString()}`.slice(-3000);
  });
  backendProcess.stderr?.on("data", (chunk: Buffer) => {
    recentOutput = `${recentOutput}${chunk.toString()}`.slice(-3000);
  });
  backendProcess.once("error", (error) => {
    setStartupError(`Could not start the Python backend: ${error.message}`);
  });
  backendProcess.once("exit", (code) => {
    if (code !== null && code !== 0 && !startupError) {
      const message = recentOutput.includes("No such file")
        ? "The Python backend is missing. Run the setup instructions and try again."
        : "The Python backend stopped unexpectedly. Check the setup and backend logs.";
      setStartupError(message);
    }
  });

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (await checkBackend()) {
      startupError = null;
      return;
    }
    if (startupError) return;
    if (backendProcess.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  if (!startupError) {
    setStartupError(
      "The Python backend did not become ready. Check the Python dependencies and backend setup.",
    );
  }
}

async function startBackend() {
  if (await checkBackend()) return;
  if (backendStartupPromise) return backendStartupPromise;
  backendStartupPromise = launchBackend();
  try {
    await backendStartupPromise;
  } finally {
    backendStartupPromise = null;
  }
}

async function requestBackend(pathname: string, options?: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 130_000);
  try {
    return await fetch(`${backendUrl}${pathname}`, {
      ...options,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("The assistant took too long to respond. Please try again.");
    }
    throw new Error("Cannot connect to the local assistant backend. Check its status and retry.");
  } finally {
    clearTimeout(timeout);
  }
}

ipcMain.handle("assistant:health", async () => {
  if (startupError) return { backend: { available: false, error: startupError } };
  try {
    const response = await requestBackend("/health");
    return await response.json();
  } catch (error) {
    return {
      backend: {
        available: false,
        error: error instanceof Error ? error.message : "Backend is not available",
      },
    };
  }
});

ipcMain.handle("assistant:config", async () => {
  const response = await requestBackend("/config");
  if (!response.ok) throw new Error("Could not read the assistant configuration.");
  return response.json();
});

ipcMain.handle("assistant:chat", async (_event, input: unknown) => {
  if (!input || typeof input !== "object") throw new Error("Invalid chat request.");
  const request = input as { question?: unknown; history?: unknown };
  if (
    typeof request.question !== "string" ||
    !request.question.trim() ||
    request.question.length > 2000
  ) {
    throw new Error("Enter a question of 1–2000 characters.");
  }
  if (!Array.isArray(request.history) || request.history.length > 8) {
    throw new Error("Invalid conversation history.");
  }
  const history = request.history.map((entry) => {
    if (
      !entry ||
      typeof entry !== "object" ||
      !["user", "assistant"].includes(entry.role) ||
      typeof entry.content !== "string" ||
      !entry.content.trim() ||
      entry.content.length > 4000
    ) {
      throw new Error("Invalid conversation history.");
    }
    return { role: entry.role, content: entry.content };
  });
  if (!(await checkBackend())) {
    await startBackend();
  }
  if (!(await checkBackend())) {
    throw new Error(startupError || "The Python backend is not ready. Check service status and retry.");
  }
  const response = await requestBackend("/chat", {
    method: "POST",
    body: JSON.stringify({ question: request.question.trim(), history }),
  });
  const payload = await response.json();
  if (!response.ok) {
    const detail = typeof payload.detail === "string" ? payload.detail : "The assistant request failed.";
    throw new Error(detail);
  }
  return payload;
});

ipcMain.handle("assistant:copy", async (_event, text: unknown) => {
  if (typeof text !== "string" || text.length > 50_000) {
    throw new Error("Invalid text to copy.");
  }
  clipboard.writeText(text);
});

ipcMain.handle("assistant:open-external", async (_event, value: unknown) => {
  if (typeof value !== "string") throw new Error("Invalid link.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid link.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only web links can be opened.");
  }
  await shell.openExternal(url.toString());
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: "#f6f7fb",
    title: "Hagenberg Campus IT Assistant",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (isDevelopment) {
    void mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, target) => {
    const allowed = isDevelopment
      ? target.startsWith("http://127.0.0.1:5173/")
      : target.startsWith("file://");
    if (!allowed) event.preventDefault();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  if (startupError) setStartupError(startupError);
}

void app.whenReady().then(() => {
  createWindow();
  void startBackend();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  backendProcess?.kill();
  backendProcess = null;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
