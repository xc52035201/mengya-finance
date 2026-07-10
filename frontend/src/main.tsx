import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./App.css";

// Vite define 注入的全局变量
declare const __API_BASE__: string;

// Cloudflare Pages 部署时，API 请求自动加上 Railway 地址
if (typeof __API_BASE__ !== "undefined" && __API_BASE__) {
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (typeof input === "string" && input.startsWith("/api/")) {
      input = __API_BASE__ + input;
    } else if (input instanceof Request && input.url.startsWith("/api/")) {
      // 如果是 Request 对象，创建一个新的
      const req = input.clone();
      Object.defineProperty(req, "url", { value: __API_BASE__ + req.url });
      return origFetch(req, init);
    }
    return origFetch(input, init);
  } as typeof fetch;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
