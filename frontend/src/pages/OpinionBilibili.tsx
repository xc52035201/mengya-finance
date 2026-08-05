import { useState, useEffect } from "react";
import AnalysisHistory from "../components/AnalysisHistory";

const STORAGE_KEY = "opinion_bilibili";
const PLATFORM = "bilibili";
const PLATFORM_LABEL = "B站";

export default function OpinionBilibili() {
  const [rawText, setRawText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showCompare, setShowCompare] = useState(false);
  const [compareResult, setCompareResult] = useState<string | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [otherCache, setOtherCache] = useState<{ douyin: string | null; wechat: string | null }>({ douyin: null, wechat: null });

  // 从后端数据库恢复（优先），无则回退 localStorage（兼容旧数据）
  useEffect(() => {
    let mounted = true;
    const loadFromServer = async () => {
      try {
        const r = await fetch(`/api/opinion/entries/${PLATFORM}`);
        const d = await r.json();
        if (mounted && d?.raw_text) {
          setRawText(d.raw_text);
          // 同步到 localStorage 作为缓存
          localStorage.setItem(STORAGE_KEY, d.raw_text);
          return;
        }
      } catch {}
      // 回退：localStorage 旧数据
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (mounted && saved) setRawText(saved);
      } catch {}
    };
    loadFromServer();

    // 读取其他平台文本（服务器优先，localStorage 回退）
    const loadOthers = async () => {
      const others: { douyin: string | null; wechat: string | null } = { douyin: null, wechat: null };
      try {
        const [rd, rw] = await Promise.all([
          fetch("/api/opinion/entries/douyin").then((r) => r.json()),
          fetch("/api/opinion/entries/wechat").then((r) => r.json()),
        ]);
        others.douyin = rd?.raw_text || null;
        others.wechat = rw?.raw_text || null;
      } catch {}
      if (mounted && !others.douyin) {
        try { others.douyin = localStorage.getItem("opinion_douyin"); } catch {}
      }
      if (mounted && !others.wechat) {
        try { others.wechat = localStorage.getItem("opinion_wechat"); } catch {}
      }
      if (mounted) setOtherCache(others);
    };
    loadOthers();
    return () => { mounted = false; };
  }, []);

  // 保存文本到后端 + localStorage 双写
  const persistText = async (text: string) => {
    try { localStorage.setItem(STORAGE_KEY, text); } catch {}
    try {
      await fetch("/api/opinion/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: PLATFORM, raw_text: text }),
      });
    } catch {}
  };

  const handleAnalyze = async () => {
    if (!rawText.trim()) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      await persistText(rawText);
      const r = await fetch("/api/opinion/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: PLATFORM, raw_text: rawText }),
      });
      const d = await r.json();
      const res = d.result || "⚠️ 无返回结果";
      setResult(res);
      // 自动保存分析结果到历史记录
      if (d.result) {
        try {
          await fetch("/api/analysis-records", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              analysis_type: "opinion",
              platform: PLATFORM,
              title: `${PLATFORM_LABEL}观点分析 - ${new Date().toISOString().slice(0, 10)}`,
              input_summary: rawText.slice(0, 500),
              result: d.result,
            }),
          });
        } catch {}
      }
    } catch {
      setError("❌ 请求失败，请检查网络或后端服务");
    }
    setLoading(false);
  };

  const openCompare = async () => {
    setShowCompare(true);
    setCompareResult(null);
    setCompareLoading(true);
    await persistText(rawText);

    const douyinText = otherCache.douyin || "";
    const wechatText = otherCache.wechat || "";
    const bilibiliText = rawText;

    try {
      const r = await fetch("/api/opinion/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ douyin_text: douyinText, wechat_text: wechatText, bilibili_text: bilibiliText }),
      });
      const d = await r.json();
      const res = d.result || "⚠️ 无返回结果";
      setCompareResult(res);
      // 对比结果也自动保存
      if (d.result) {
        try {
          await fetch("/api/analysis-records", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              analysis_type: "compare",
              platform: PLATFORM,
              title: `三平台对比分析 - ${new Date().toISOString().slice(0, 10)}`,
              input_summary: `抖音${douyinText.length}字 / 公众号${wechatText.length}字 / ${PLATFORM_LABEL}${bilibiliText.length}字`,
              result: d.result,
            }),
          });
        } catch {}
      }
    } catch {
      setCompareResult("❌ 对比分析请求失败");
    }
    setCompareLoading(false);
  };

  const cacheStatus = (text: string | null) => {
    if (!text) return <span style={{ color: "var(--text-dim)" }}>暂无缓存</span>;
    return (
      <span style={{ color: "var(--success)" }}>
        ✅ 已缓存 ({text.slice(0, 20).replace(/\n/g, " ")}...)
      </span>
    );
  };

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">📺 B站观点</h2>
      </div>

      {/* 输入区 */}
      <div className="review-form" style={{ marginBottom: 20 }}>
        <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 8 }}>
          打开B站UP主主页，复制视频标题和简介粘贴到此处
        </p>
        <textarea
          style={{
            width: "100%",
            minHeight: 140,
            background: "var(--bg-input)",
            border: "1px solid var(--border)",
            borderRadius: 4,
            padding: 10,
            color: "var(--text)",
            fontFamily: "inherit",
            fontSize: 13,
            resize: "vertical",
          }}
          placeholder={
            "示例：粘贴B站UP主视频标题和简介\n" +
            "UP主：XXX\n" +
            "视频1：A股下周看好什么板块...\n" +
            "视频2：大盘调整到位了吗..."
          }
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="flex-between" style={{ marginTop: 12 }}>
          <button
            className="btn btn-primary"
            onClick={handleAnalyze}
            disabled={loading || !rawText.trim()}
          >
            {loading ? "分析中..." : "🤖 AI分析"}
          </button>
          <button
            className="btn btn-outline"
            onClick={openCompare}
            disabled={compareLoading}
          >
            🔄 三平台对比分析
          </button>
        </div>
      </div>

      {/* 错误提示 */}
      {error && (
        <div
          className="review-card"
          style={{ cursor: "default", color: "var(--down)", marginBottom: 20 }}
        >
          {error}
        </div>
      )}

      {/* 分析结果 */}
      {loading && (
        <div
          className="review-card"
          style={{ cursor: "default", textAlign: "center", padding: "24px" }}
        >
          <div style={{ fontSize: 28, marginBottom: 8 }}>⏳</div>
          <div style={{ color: "var(--text-dim)" }}>AI 分析中，请稍候...</div>
        </div>
      )}

      {result && !loading && (
        <div
          className="review-card"
          style={{
            cursor: "default",
            lineHeight: 1.8,
            fontSize: 14,
            whiteSpace: "pre-wrap",
            marginBottom: 20,
          }}
        >
          {result}
        </div>
      )}

      {!result && !loading && !error && (
        <div
          className="import-area"
          style={{ cursor: "default", padding: "40px 20px", marginBottom: 20 }}
        >
          <div style={{ fontSize: 32, marginBottom: 12 }}>📺</div>
          <div style={{ fontSize: 14, color: "var(--text-dim)" }}>
            把B站财经UP主的视频标题粘贴到上方文本框，点「AI分析」即可生成观点分析报告
          </div>
        </div>
      )}

      {/* 三平台缓存状态 */}
      <div
        className="review-card"
        style={{ cursor: "default", fontSize: 13, lineHeight: 2, marginBottom: 20 }}
      >
        <div style={{ fontWeight: 600, marginBottom: 6, color: "var(--text-secondary)" }}>
          📦 三平台缓存状态（已存服务器，换设备不丢）
        </div>
        <div>
          <span style={{ color: "var(--text-dim)", marginRight: 8 }}>📺 B站:</span>
          <span style={{ color: "var(--success)" }}>✅ 当前页面</span>
        </div>
        <div>
          <span style={{ color: "var(--text-dim)", marginRight: 8 }}>🎵 抖音:</span>
          {cacheStatus(otherCache.douyin)}
        </div>
        <div>
          <span style={{ color: "var(--text-dim)", marginRight: 8 }}>📱 公众号:</span>
          {cacheStatus(otherCache.wechat)}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6 }}>
          💡 先分别在三页中粘贴内容并点击「AI分析」保存数据，再点击「三平台对比分析」即可跨平台对比
        </div>
      </div>

      {/* 历史分析记录 */}
      <div style={{ marginTop: 4 }}>
        <div className="section-title">📜 历史分析记录</div>
        <AnalysisHistory platform={PLATFORM} limit={10} />
      </div>

      {/* 对比分析弹窗 */}
      {showCompare && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0,0,0,0.6)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={() => setShowCompare(false)}
        >
          <div
            style={{
              background: "var(--bg-card)",
              borderRadius: 8,
              padding: 24,
              maxWidth: 800,
              width: "90%",
              maxHeight: "85vh",
              overflowY: "auto",
              position: "relative",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-between" style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>🔄 三平台对比分析</h3>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setShowCompare(false)}
              >
                ✕ 关闭
              </button>
            </div>

            {compareLoading && (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>⏳</div>
                <div style={{ color: "var(--text-dim)" }}>AI 对比分析中...</div>
              </div>
            )}

            {compareResult && (
              <div
                className="review-card"
                style={{
                  cursor: "default",
                  lineHeight: 1.8,
                  fontSize: 14,
                  whiteSpace: "pre-wrap",
                }}
              >
                {compareResult}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
