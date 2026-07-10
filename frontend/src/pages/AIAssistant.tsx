import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";

/** 单条消息 */
interface Message {
  role: "user" | "assistant";
  content: string;
}

/** 持仓摘要 */
interface PositionSummary {
  stock_name: string;
  stock_code: string;
  position_size: number;
  avg_cost: number;
  current_price: number | null;
  floating_pnl: number | null;
  total_pnl: number | null;
}

/** 大盘数据 */
interface MarketIndex {
  name: string;
  price: number | string;
  change: number | string;
  changePct: number | string;
}

const STORAGE_KEY = "ai_chat_messages";
const MAX_HISTORY = 100;

// ---- localStorage 持久化 ----
function loadMessages(): Message[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function saveMessages(msgs: Message[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(msgs.slice(-MAX_HISTORY)));
  } catch {
    /* quota exceeded — 清旧数据 */
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(msgs.slice(-20)));
    } catch {}
  }
}

export default function AIAssistant() {
  // ---- 状态 ----
  const [messages, setMessages] = useState<Message[]>(() => loadMessages());
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [positions, setPositions] = useState<PositionSummary[]>([]);
  const [market, setMarket] = useState<MarketIndex[]>([]);
  const [showContext, setShowContext] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  // ---- 加载初始数据 ----
  useEffect(() => {
    fetch("/api/stats")
      .then((r) => r.json())
      .then((d) => {
        if (d?.stock_performance) setPositions(d.stock_performance);
      })
      .catch(() => {});
    fetch("/api/market")
      .then((r) => r.json())
      .then((d) => {
        if (d?.data) setMarket(d.data);
      })
      .catch(() => {});
  }, []);

  // ---- 自动滚到底 ----
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ---- 持久化消息 ----
  useEffect(() => {
    saveMessages(messages);
  }, [messages]);

  // ---- 预设问题 ----
  const presets = [
    { label: "📊 分析我的持仓", prompt: "帮我全面分析一下我目前的持仓情况和盈亏表现，给出操作建议" },
    { label: "📈 看三孚股份", prompt: "帮我分析三孚股份(603938)的技术面和基本面" },
    { label: "📰 今日市场热点", prompt: "今天A股市场有什么热点？有哪些板块在涨？" },
    { label: "🔍 今日复盘点评", prompt: "帮我点评一下我今天操作的得失" },
  ];

  const handlePreset = (p: string) => {
    setSelectedPreset(p);
    setInput(p);
  };

  // ---- 停止生成 ----
  const stopGeneration = () => {
    abortController?.abort();
    setStreaming(false);
  };

  // ---- 新增消息（不含 flow） ----
  const addMessage = (role: "user" | "assistant", content: string) => {
    setMessages((prev) => [...prev, { role, content }]);
  };

  // ---- 追加流式内容 ----
  const appendToLast = (content: string) => {
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last && last.role === "assistant") {
        copy[copy.length - 1] = { ...last, content: last.content + content };
      }
      return copy;
    });
  };

  // ---- 发送消息 ----
  const send = async () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    setSelectedPreset("");

    // 添加用户消息
    addMessage("user", text);

    // 构建 messages 数组
    const chatHistory = [...messages, { role: "user" as const, content: text }];

    // 准备发送
    const controller = new AbortController();
    setAbortController(controller);
    setStreaming(true);

    // 占位 AI 回复
    addMessage("assistant", "");

    try {
      const res = await fetch("/api/ai/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: chatHistory }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        appendToLast("⚠️ AI 服务暂不可用，请检查后端。");
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6);
            if (data === "[DONE]") break;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                appendToLast(parsed.content);
              } else if (parsed.error) {
                appendToLast(`\n\n⚠️ 错误: ${parsed.error}`);
              }
            } catch {
              /* ignore partial JSON */
            }
          }
        }
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        appendToLast("⚠️ 连接中断，请重试。");
      }
    }
    setStreaming(false);
    setAbortController(null);
  };

  // ---- 清空对话 ----
  const clearChat = () => {
    if (messages.length <= 1) return;
    if (!confirm("确定清空所有对话记录？")) return;
    setMessages([]);
    localStorage.removeItem(STORAGE_KEY);
  };

  // ---- 颜色工具 ----
  const color = (n: number | null | undefined) =>
    n !== null && n !== undefined ? (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)") : undefined;

  return (
    <div className="ai-page">
      {/* 顶部标题栏 */}
      <div className="ai-header">
        <h2 className="page-title" style={{ margin: 0 }}>
          🤖 AI 投资分析师
          <span className="badge">DeepSeek · 联网搜索 · 实时行情</span>
        </h2>
        <div className="ai-header-actions">
          <button
            className={`btn btn-outline btn-sm ${showContext ? "active" : ""}`}
            onClick={() => setShowContext(!showContext)}
          >
            📊 数据面板
          </button>
          <button className="btn btn-outline btn-sm" onClick={clearChat}>
            🗑️ 清空对话
          </button>
        </div>
      </div>

      {/* 双栏布局 */}
      <div className="ai-layout">
        {/* 侧边：数据面板 */}
        {showContext && (
          <div className="ai-context-panel">
            {/* 大盘 */}
            {market.length > 0 && (
              <div className="ai-panel-section">
                <div className="ai-panel-title">📊 大盘行情</div>
                {market.map((idx, i) => (
                  <div className="ai-panel-row" key={i}>
                    <span className="ai-panel-label">{idx.name}</span>
                    <span className="ai-panel-value">{idx.price}</span>
                    <span
                      className="ai-panel-change"
                      style={{ color: Number(idx.changePct) > 0 ? "var(--up)" : Number(idx.changePct) < 0 ? "var(--down)" : "var(--flat)" }}
                    >
                      {Number(idx.changePct) > 0 ? "+" : ""}
                      {idx.changePct}%
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* 持仓 */}
            {positions.length > 0 && (
              <div className="ai-panel-section">
                <div className="ai-panel-title">📈 持仓一览</div>
                {positions
                  .filter((p) => p.position_size > 0)
                  .slice(0, 8)
                  .map((p) => (
                    <div className="ai-panel-row" key={p.stock_code}>
                      <span className="ai-panel-label">
                        {p.stock_name}
                        <span className="ai-panel-code">{p.stock_code}</span>
                      </span>
                      <span className="ai-panel-value">
                        {p.current_price ? `¥${p.current_price.toFixed(2)}` : "-"}
                      </span>
                      <span
                        className="ai-panel-change"
                        style={{ color: color(p.floating_pnl) }}
                      >
                        {p.floating_pnl !== null
                          ? `${p.floating_pnl > 0 ? "+" : ""}¥${Math.abs(p.floating_pnl).toLocaleString()}`
                          : "-"}
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {/* 预设提问 */}
            <div className="ai-panel-section">
              <div className="ai-panel-title">💡 快捷提问</div>
              {presets.map((p) => (
                <button
                  key={p.label}
                  className={`ai-preset-btn ${selectedPreset === p.prompt ? "active" : ""}`}
                  onClick={() => handlePreset(p.prompt)}
                >
                  {p.label}
                </button>
              ))}
              <div style={{ marginTop: 8, borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                <button
                  className="ai-preset-btn"
                  style={{ color: "var(--gold)", fontWeight: 600 }}
                  onClick={() => {
                    addMessage("user", "📋 全面复盘分析");
                    const controller = new AbortController();
                    setAbortController(controller);
                    setStreaming(true);
                    addMessage("assistant", "");
                    fetch("/api/ai/review-summary", { method: "POST" })
                      .then(r => r.json())
                      .then(d => {
                        setMessages(prev => {
                          const copy = [...prev];
                          const last = copy[copy.length - 1];
                          if (last && last.role === "assistant") {
                            copy[copy.length - 1] = { ...last, content: d.reply || "⚠️ 分析失败" };
                          }
                          return copy;
                        });
                      })
                      .catch(() => {
                        setMessages(prev => {
                          const copy = [...prev];
                          const last = copy[copy.length - 1];
                          if (last && last.role === "assistant") {
                            copy[copy.length - 1] = { ...last, content: "⚠️ 复盘服务暂时不可用" };
                          }
                          return copy;
                        });
                      })
                      .finally(() => setStreaming(false));
                  }}
                >
                  📋 全面复盘分析
                  <span style={{ fontSize: 10, marginLeft: 4, color: "var(--text-dim)", fontWeight: 400 }}>思考模型</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 主聊天区 */}
        <div className="chat-container">
          <div className="chat-messages">
            {/* 欢迎信息 */}
            {messages.length === 0 && (
              <div className="chat-welcome">
                <div className="chat-welcome-icon">🤖</div>
                <h3>AI 投资分析师</h3>
                <p>
                  我是你的专属 A股投资分析师，已接入你的持仓数据和实时行情。
                  <br />
                  可以问我任何投资相关的问题，我会联网搜索最新市场动态并给出分析。
                </p>
                <div className="chat-welcome-presets">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setInput(p.prompt);
                        handlePreset(p.prompt);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`chat-msg ${m.role}`}>
                <div className="chat-avatar">
                  {m.role === "assistant" ? "🤖" : "👤"}
                </div>
                <div className="bubble">
                  {m.role === "assistant" ? (
                    <ReactMarkdown>{m.content || (streaming && i === messages.length - 1 ? "" : "")}</ReactMarkdown>
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            ))}

            {/* 生成中指示 */}
            {streaming && messages[messages.length - 1]?.content === "" && (
              <div className="chat-msg assistant">
                <div className="chat-avatar">🤖</div>
                <div className="bubble">
                  <span className="chat-typing">
                    <span className="chat-dot">·</span>
                    <span className="chat-dot">·</span>
                    <span className="chat-dot">·</span>
                  </span>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* 输入框 */}
          <div className="chat-input-row">
            <input
              placeholder="输入你的问题，例如：分析我的三孚股份持仓..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !streaming && send()}
              disabled={streaming}
            />
            {streaming ? (
              <button className="btn btn-danger" onClick={stopGeneration}>
                ⏹ 停止
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={send}
                disabled={!input.trim()}
              >
                发送
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
