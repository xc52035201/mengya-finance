import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./App.css";

// Global error handler for debugging black screen
window.addEventListener("error", (e) => {
  const err = e.error || e;
  const msg = `[FE-ERROR] ${err.message || err}\n${err.stack || ""}`.slice(0, 500);
  fetch("/api/ai/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "LOG:" + msg }),
  }).catch(() => {});
  // Also log to a visible element
  const div = document.createElement("pre");
  div.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:99999;background:red;color:white;padding:12px;font-size:12px;white-space:pre-wrap;word-break:break-all";
  div.textContent = msg;
  document.body.appendChild(div);
});

// ===== PWA: 注册 Service Worker =====
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById("app")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
