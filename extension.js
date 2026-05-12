// Typing While LLM Thinks — VSCode extension entry
// Hybrid trigger: manual commands/keybindings + local HTTP signals from Claude Code hooks.

const vscode = require("vscode");
const http = require("http");
const path = require("path");
const fs = require("fs");

let panel = null;            // vscode.WebviewPanel | null
let server = null;           // http.Server | null
let lastTerminal = null;     // vscode.Terminal | null
let outputChan = null;       // diagnostic logging

function log(msg) {
  if (!outputChan) return;
  outputChan.appendLine(`[${new Date().toISOString()}] ${msg}`);
}

/* ---------- webview lifecycle ---------- */

function openPanel(context, { reveal = true, preserveFocus = true } = {}) {
  if (panel) {
    if (reveal) panel.reveal(vscode.ViewColumn.Beside, preserveFocus);
    return panel;
  }
  panel = vscode.window.createWebviewPanel(
    "typingTrainer",
    "Typing Trainer",
    { viewColumn: vscode.ViewColumn.Beside, preserveFocus },
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, "media"))],
    }
  );

  const mediaDir = path.join(context.extensionPath, "media");
  const html = fs.readFileSync(path.join(mediaDir, "trainer.html"), "utf8");
  const scriptUri = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaDir, "trainer.js")));
  const styleUri  = panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaDir, "trainer.css")));
  const cfg = vscode.workspace.getConfiguration("typingTrainer");

  panel.webview.html = html
    .replace("{{SCRIPT_URI}}", String(scriptUri))
    .replace("{{STYLE_URI}}",  String(styleUri))
    .replace("{{WORD_LANG}}",  cfg.get("wordLanguage", "mixed"));

  panel.onDidDispose(() => { panel = null; });

  panel.webview.onDidReceiveMessage((msg) => {
    if (msg?.type === "ready") {
      log("Webview ready");
    } else if (msg?.type === "focusRequested") {
      doRefocus();
    }
  });

  return panel;
}

function postToPanel(message) {
  if (panel) panel.webview.postMessage(message);
}

/* ---------- start / stop trainer ---------- */

function startTrainer(context, reason = "manual") {
  // remember whichever terminal is currently active so we can refocus it later
  if (vscode.window.activeTerminal) lastTerminal = vscode.window.activeTerminal;

  // when trainer starts we WANT focus on the panel so keys go to the trainer
  openPanel(context, { reveal: true, preserveFocus: false });
  postToPanel({ type: "llm:start", reason });
  log(`Trainer started (${reason})`);
}

function stopTrainer(reason = "manual") {
  postToPanel({ type: "llm:stop", reason });
  log(`Trainer stopped (${reason})`);
  doRefocus();
}

function notifyTrainer(reason = "notification") {
  // Claude Code Notification hook means input is needed — same as stop.
  postToPanel({ type: "llm:stop", reason });
  doRefocus();
}

function doRefocus() {
  const mode = vscode.workspace.getConfiguration("typingTrainer").get("refocusOnStop", "terminal");
  if (mode === "none") return;
  if (mode === "terminal") {
    if (lastTerminal) {
      try { lastTerminal.show(true); return; } catch (_) {}
    }
    vscode.commands.executeCommand("workbench.action.terminal.focus");
    return;
  }
  if (mode === "editor") {
    vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
  }
}

/* ---------- HTTP server ---------- */

function startHttpServer(context) {
  const cfg = vscode.workspace.getConfiguration("typingTrainer");
  if (!cfg.get("enableHttpServer", true)) return;
  const port = cfg.get("httpPort", 9785);

  if (server) { try { server.close(); } catch (_) {} server = null; }

  server = http.createServer((req, res) => {
    // only accept localhost
    const remote = req.socket.remoteAddress || "";
    if (!remote.includes("127.0.0.1") && !remote.includes("::1")) {
      res.writeHead(403); res.end("forbidden"); return;
    }
    if (req.method !== "POST") {
      res.writeHead(405); res.end("method not allowed"); return;
    }
    if (req.url === "/llm/start") {
      startTrainer(context, "hook:UserPromptSubmit");
      res.writeHead(200); res.end("ok");
    } else if (req.url === "/llm/stop") {
      stopTrainer("hook:Stop");
      res.writeHead(200); res.end("ok");
    } else if (req.url === "/llm/notify") {
      notifyTrainer("hook:Notification");
      res.writeHead(200); res.end("ok");
    } else {
      res.writeHead(404); res.end("not found");
    }
  });
  server.on("error", (err) => {
    log(`HTTP server error: ${err.message}`);
    vscode.window.showWarningMessage(
      `Typing Trainer: could not bind HTTP port ${port} (${err.code}). Manual keybindings still work.`
    );
  });
  server.listen(port, "127.0.0.1", () => {
    log(`Listening on http://127.0.0.1:${port}`);
  });
}

function stopHttpServer() {
  if (server) {
    try { server.close(); } catch (_) {}
    server = null;
  }
}

/* ---------- activate / deactivate ---------- */

function activate(context) {
  outputChan = vscode.window.createOutputChannel("Typing Trainer");
  log("Activated");

  context.subscriptions.push(
    vscode.commands.registerCommand("typingTrainer.openPanel", () => openPanel(context, { reveal: true })),
    vscode.commands.registerCommand("typingTrainer.start",     () => startTrainer(context, "manual")),
    vscode.commands.registerCommand("typingTrainer.stop",      () => stopTrainer("manual")),
    vscode.commands.registerCommand("typingTrainer.toggle",    () => {
      // toggle: if trainer is currently active (panel exists and recently started), stop. Otherwise start.
      if (!panel) { startTrainer(context, "manual"); return; }
      // ask the webview
      postToPanel({ type: "llm:toggle" });
    })
  );

  // react to terminal focus to remember a Claude Code terminal
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTerminal(t => { if (t) lastTerminal = t; })
  );
  if (vscode.window.activeTerminal) lastTerminal = vscode.window.activeTerminal;

  // restart HTTP server on relevant config changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration("typingTrainer.httpPort") ||
          e.affectsConfiguration("typingTrainer.enableHttpServer")) {
        stopHttpServer();
        startHttpServer(context);
      }
    })
  );

  startHttpServer(context);
}

function deactivate() {
  stopHttpServer();
  if (panel) { try { panel.dispose(); } catch (_) {} }
}

module.exports = { activate, deactivate };
