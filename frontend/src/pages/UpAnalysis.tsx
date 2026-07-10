import { useState, useEffect } from "react";

interface UpConfig {
  uids: string[];
  max_videos_per_up: number;
  enabled: boolean;
}

interface AnalysisData {
  report: string;
  fetch_time: string | null;
  analyze_time: string | null;
}

export default function UpAnalysis() {
  const [config, setConfig] = useState<UpConfig | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [editing, setEditing] = useState(false);
  const [editUids, setEditUids] = useState("");
  const [fetching, setFetching] = useState(false);
  const [msg, setMsg] = useState("");

  // 手动录入
  const [manualInput, setManualInput] = useState("");
  const [manualSending, setManualSending] = useState(false);

  useEffect(() => {
    fetch("/api/up/config").then(r => r.json()).then(setConfig);
    fetch("/api/up/analysis").then(r => r.json()).then(setAnalysis);
  }, []);

  const saveConfig = async () => {
    const uids = editUids.split("\n").map(s => s.trim()).filter(Boolean);
    const r = await fetch("/api/up/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uids }),
    });
    if (r.ok) {
      const d = await r.json();
      setConfig(d);
      setEditing(false);
      setMsg("✅ 配置已保存");
      setTimeout(() => setMsg(""), 3000);
    }
  };

  const fetchNow = async () => {
    setFetching(true);
    setMsg("⏳ 正在采集分析...");
    try {
      const r = await fetch("/api/up/fetch", { method: "POST" });
      const d = await r.json();
      if (d.ok) {
        setMsg("✅ 分析完成（如无视频数据请手动粘贴）");
      } else {
        setMsg("❌ 失败");
      }
      const a = await fetch("/api/up/analysis").then(r => r.json());
      setAnalysis(a);
    } catch {
      setMsg("❌ 请求失败");
    }
    setFetching(false);
  };

  const sendManual = async () => {
    if (!manualInput.trim()) return;
    setManualSending(true);
    setMsg("⏳ 分析中...");
    try {
      // 调用AI分析接口，手动输入作为上下文
      const r = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `请分析以下B站财经UP主的视频观点，给出市场分析和操作指南：\n\n${manualInput}\n\n请按结构：观点汇总 → 一致性分析 → 具体操作建议`,
        }),
      });
      const d = await r.json();
      if (d.reply) {
        setAnalysis({
          report: d.reply,
          fetch_time: new Date().toISOString(),
          analyze_time: new Date().toISOString(),
        });
        setMsg("✅ 分析完成");
        setManualInput("");
      }
    } catch {
      setMsg("❌ 分析失败");
    }
    setManualSending(false);
  };

  const timeStr = (t: string | null) => {
    if (!t) return "从未";
    return new Date(t).toLocaleString("zh-CN");
  };

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">📺 UP主市场观点</h2>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-outline" onClick={() => setEditing(!editing)}>
            {editing ? "✕ 关闭" : "⚙️ 管理UP主"}
          </button>
          <button className="btn btn-primary" onClick={fetchNow} disabled={fetching}>
            {fetching ? "采集中..." : "🔄 自动采集"}
          </button>
        </div>
      </div>

      {/* 管理面板 */}
      {editing && (
        <div className="review-form" style={{ marginBottom: 20 }}>
          <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 8 }}>
            每行一个UID，填你需要关注的B站UP主UID
          </p>
          <p style={{ fontSize: 12, color: "#e74c3c", marginBottom: 8 }}>
            ⚠️ 服务器无法直连B站API，需要用下面方式手动录入
          </p>
          <textarea
            style={{
              width: "100%", minHeight: 100, background: "var(--bg-input)",
              border: "1px solid var(--border)", borderRadius: 4, padding: 10,
              color: "var(--text)", fontFamily: "monospace", fontSize: 13, resize: "vertical",
            }}
            placeholder={"3537112695572818\n3493082215484049\n3706959876327428"}
            value={editUids}
            onChange={(e) => setEditUids(e.target.value)}
          />
          <div className="flex-between" style={{ marginTop: 12 }}>
            <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
              当前关注 {config?.uids?.length || 0} 个UP主
            </span>
            <button className="btn btn-primary" onClick={saveConfig}>💾 保存</button>
          </div>
        </div>
      )}

      {/* 手动录入 */}
      <div className="review-form" style={{ marginBottom: 20 }}>
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>
          📝 手动录入UP主观点
        </div>
        <p style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
          去B站打开UP主主页，复制视频标题和简介粘贴到此处，AI会自动分析
        </p>
        <textarea
          style={{
            width: "100%", minHeight: 120, background: "var(--bg-input)",
            border: "1px solid var(--border)", borderRadius: 4, padding: 10,
            color: "var(--text)", fontFamily: "inherit", fontSize: 13, resize: "vertical",
          }}
          placeholder={
            "示例格式：把UP主的视频标题和简介粘贴过来\n" +
            "UP主：XXX\n" +
            "视频1：A股下周看好什么板块...\n" +
            "视频2：大盘调整到位了吗..."
          }
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
        />
        <button
          className="btn btn-primary mt-12"
          onClick={sendManual}
          disabled={manualSending || !manualInput.trim()}
        >
          {manualSending ? "分析中..." : "🤖 AI分析"}
        </button>
      </div>

      {/* 状态信息 */}
      <div
        className="review-card"
        style={{ cursor: "default", marginBottom: 20, display: "flex", justifyContent: "space-between" }}
      >
        <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          🎯 跟踪UP主: <strong>{(config?.uids || []).length}</strong> 位
        </div>
        <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
          🕐 上次分析: {timeStr(analysis?.analyze_time)}
        </div>
      </div>

      {msg && (
        <div style={{ padding: "8px 16px", marginBottom: 12, fontSize: 13, color: "var(--text-secondary)" }}>
          {msg}
        </div>
      )}

      {/* 分析报告 */}
      {analysis?.report && analysis.report !== "暂无分析数据" ? (
        <div
          className="review-card"
          style={{ cursor: "default", lineHeight: 1.8, fontSize: 14, whiteSpace: "pre-wrap" }}
        >
          {analysis.report}
        </div>
      ) : (
        <div className="import-area" style={{ cursor: "default", padding: "40px 20px" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📺</div>
          <div style={{ fontSize: 14, color: "var(--text-dim)" }}>
            把B站UP主的视频标题粘贴到上方文本框，点「AI分析」即可生成市场观点报告
          </div>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
            每晚22:49和23:00自动尝试采集
          </div>
        </div>
      )}
    </div>
  );
}
