import { useState, useEffect } from "react";

type Platform = "bilibili" | "douyin" | "wechat";

interface LocalTexts {
  bilibili: string;
  douyin: string;
  wechat: string;
}

const PLATFORM_LABELS: Record<Platform, string> = {
  bilibili: "B站观点",
  douyin: "抖音观点",
  wechat: "公众号观点",
};

const PLATFORM_ICONS: Record<Platform, string> = {
  bilibili: "📺",
  douyin: "🎵",
  wechat: "📱",
};

const LOCAL_STORAGE_KEYS: Record<Platform, string> = {
  bilibili: "opinion_bilibili_text",
  douyin: "opinion_douyin_text",
  wechat: "opinion_wechat_text",
};

export default function AIGuide() {
  // 当前选中的平台（用于查看详情）
  const [activePlatform, setActivePlatform] = useState<Platform>("bilibili");
  // 勾选哪些平台参与分析
  const [checkedPlatforms, setCheckedPlatforms] = useState<Set<Platform>>(
    new Set(["bilibili", "douyin", "wechat"])
  );
  // 本地存储的观点文本
  const [localTexts, setLocalTexts] = useState<LocalTexts>({
    bilibili: "",
    douyin: "",
    wechat: "",
  });
  // 编辑中的文本
  const [editingText, setEditingText] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 从 localStorage 读取观点数据
  useEffect(() => {
    try {
      const texts: LocalTexts = { bilibili: "", douyin: "", wechat: "" };
      (Object.keys(LOCAL_STORAGE_KEYS) as Platform[]).forEach((p) => {
        const val = localStorage.getItem(LOCAL_STORAGE_KEYS[p]);
        if (val) texts[p] = val;
      });
      setLocalTexts(texts);
      setEditingText(texts["bilibili"]);
    } catch {
      // ignore
    }
  }, []);

  // 切换平台时更新编辑框内容
  const switchPlatform = (p: Platform) => {
    setActivePlatform(p);
    setEditingText(localTexts[p]);
  };

  // 保存编辑的文本到 localStorage 和状态
  const saveText = () => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS[activePlatform], editingText);
      setLocalTexts((prev) => ({ ...prev, [activePlatform]: editingText }));
    } catch {
      // ignore
    }
  };

  // 切换勾选
  const toggleChecked = (p: Platform) => {
    setCheckedPlatforms((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const generateGuide = async () => {
    setLoading(true);
    setError("");
    setResult("");

    // 构建请求参数
    const params: Record<string, any> = {};
    (Object.keys(LOCAL_STORAGE_KEYS) as Platform[]).forEach((p) => {
      const key = LOCAL_STORAGE_KEYS[p];
      const paramName = `${p}_text`;
      params[paramName] = checkedPlatforms.has(p) ? localTexts[p] : "";
    });
    // 额外标记哪些平台被启用
    params.use_douyin = checkedPlatforms.has("douyin");
    params.use_wechat = checkedPlatforms.has("wechat");
    params.use_bilibili = checkedPlatforms.has("bilibili");

    try {
      const res = await fetch("/api/ai/guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else {
        setResult(data.result || data.reply || JSON.stringify(data));
      }
    } catch (e: any) {
      setError(e?.message || "请求失败，请检查后端服务");
    }
    setLoading(false);
  };

  const textLen = localTexts[activePlatform]?.length || 0;
  const editLen = editingText.length;

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">
          🎯 操作指南
          <span className="badge">综合观点+交易+复盘</span>
        </h2>
      </div>

      <p style={{ color: "var(--text-secondary)", marginBottom: 20, fontSize: 13, lineHeight: 1.7 }}>
        综合您的观点数据（B站/抖音/公众号）、交易记录和复盘记录，由AI生成个性化的操作指南建议。
        请先选择参与分析的平台来源，并确保观点内容已录入。
      </p>

      {/* 三平台切换按钮 */}
      <div className="guide-toggle-row">
        {(Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => {
          const isActive = activePlatform === p;
          const isChecked = checkedPlatforms.has(p);
          const hasData = localTexts[p].length > 0;
          return (
            <button
              key={p}
              className={`guide-toggle-btn ${isActive ? "active" : ""}`}
              onClick={() => switchPlatform(p)}
              style={{
                borderColor: isChecked ? (isActive ? "var(--accent)" : "var(--down)") : undefined,
                opacity: isChecked ? 1 : 0.5,
              }}
            >
              {PLATFORM_ICONS[p]} {PLATFORM_LABELS[p]}
              <span className="guide-badge">
                {hasData ? `${localTexts[p].length}字` : "空"}
              </span>
            </button>
          );
        })}
      </div>

      {/* 勾选参与分析的平台 */}
      <div style={{ marginBottom: 16, display: "flex", gap: 20, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--text-dim)", fontWeight: 600 }}>✅ 选择参与分析的来源：</span>
        {(Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => (
          <label
            key={p}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              cursor: "pointer",
              fontSize: 13,
              color: checkedPlatforms.has(p) ? "var(--text)" : "var(--text-dim)",
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={checkedPlatforms.has(p)}
              onChange={() => toggleChecked(p)}
              style={{ accentColor: "var(--accent)", width: 16, height: 16, cursor: "pointer" }}
            />
            {PLATFORM_ICONS[p]} {PLATFORM_LABELS[p]}
            {localTexts[p].length > 0 && (
              <span style={{ fontSize: 11, color: "var(--down)" }}>✓ 有数据</span>
            )}
          </label>
        ))}
      </div>

      {/* 当前选中平台的文本编辑区 */}
      <div className="review-form" style={{ marginBottom: 16 }}>
        <div className="flex-between" style={{ marginBottom: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
            {PLATFORM_ICONS[activePlatform]} {PLATFORM_LABELS[activePlatform]} 内容
            <span style={{ fontWeight: 400, fontSize: 11, marginLeft: 8, color: "var(--text-dim)" }}>
              {editLen} 字
            </span>
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setEditingText(localTexts[activePlatform]);
              }}
              disabled={editingText === localTexts[activePlatform]}
            >
              ↩ 重置
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={saveText}
              disabled={editingText === localTexts[activePlatform]}
            >
              💾 保存
            </button>
          </div>
        </div>
        <textarea
          placeholder={`请输入${PLATFORM_LABELS[activePlatform]}的内容...`}
          value={editingText}
          onChange={(e) => setEditingText(e.target.value)}
          style={{ minHeight: 150, width: "100%" }}
        />
      </div>

      {/* 已保存的文本概览 */}
      <div style={{ marginBottom: 16, display: "flex", gap: 12, flexWrap: "wrap" }}>
        {(Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => (
          <div
            key={p}
            className="stat-card"
            style={{
              flex: 1,
              minWidth: 160,
              borderColor: checkedPlatforms.has(p) ? "var(--down)" : "var(--border)",
              opacity: checkedPlatforms.has(p) ? 1 : 0.5,
            }}
          >
            <div className="stat-label">
              {PLATFORM_ICONS[p]} {PLATFORM_LABELS[p]}
              {checkedPlatforms.has(p) ? " ✅" : " ⛔"}
            </div>
            <div className="stat-value" style={{ fontSize: 20, color: localTexts[p] ? "var(--text)" : "var(--text-dim)" }}>
              {localTexts[p] ? `${localTexts[p].length} 字` : "无数据"}
            </div>
          </div>
        ))}
      </div>

      {/* 生成按钮 */}
      <button
        className="btn btn-primary"
        onClick={generateGuide}
        disabled={loading}
        style={{ marginTop: 4, padding: "10px 28px", fontSize: 14 }}
      >
        {loading ? "⏳ 生成中..." : "🎯 生成操作指南"}
      </button>

      {error && (
        <div className="analysis-result" style={{ color: "var(--up)", borderColor: "var(--up)" }}>
          ⚠️ {error}
        </div>
      )}

      {result && !error && (
        <div className="analysis-result">
          {result}
        </div>
      )}
    </div>
  );
}
