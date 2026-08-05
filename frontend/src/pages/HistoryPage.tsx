import { useState } from "react";
import AnalysisHistory from "../components/AnalysisHistory";

const TYPE_FILTERS = [
  { value: "", label: "全部" },
  { value: "opinion", label: "📺 观点分析" },
  { value: "compare", label: "🔄 对比分析" },
  { value: "review", label: "📝 复盘分析" },
  { value: "stock", label: "📈 个股分析" },
  { value: "assistant", label: "🤖 AI 助理" },
];

export default function HistoryPage() {
  const [typeFilter, setTypeFilter] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");

  const urlParams = new URLSearchParams();
  if (typeFilter) urlParams.set("type", typeFilter);
  if (platformFilter) urlParams.set("platform", platformFilter);

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 16 }}>
        <h2 className="page-title" style={{ margin: 0 }}>📜 历史分析记录</h2>
      </div>

      {/* 筛选区 */}
      <div className="review-card" style={{ cursor: "default", marginBottom: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <span style={{ fontSize: 13, color: "var(--text-dim)", marginRight: 8 }}>类型:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{
              background: "var(--bg-input)", border: "1px solid var(--border)",
              borderRadius: 4, padding: "6px 10px", color: "var(--text)", fontSize: 13,
            }}
          >
            {TYPE_FILTERS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
        <div>
          <span style={{ fontSize: 13, color: "var(--text-dim)", marginRight: 8 }}>平台:</span>
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            style={{
              background: "var(--bg-input)", border: "1px solid var(--border)",
              borderRadius: 4, padding: "6px 10px", color: "var(--text)", fontSize: 13,
            }}
          >
            <option value="">全部</option>
            <option value="bilibili">📺 B站</option>
            <option value="douyin">🎵 抖音</option>
            <option value="wechat">📱 公众号</option>
          </select>
        </div>
      </div>

      {/* 过滤后的历史记录：AnalysisHistory 组件直接支持服务端筛选 */}
      <AnalysisHistory platform={platformFilter || undefined} analysisType={typeFilter || undefined} limit={20} />
    </div>
  );
}
