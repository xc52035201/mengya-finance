import { useState, useEffect, useCallback } from "react";

interface AnalysisRecord {
  id: number;
  analysis_type: string;
  platform: string;
  title: string;
  input_summary: string;
  result: string;
  created_at: string | null;
}

interface Props {
  platform?: string;        // 按平台过滤（bilibili/douyin/wechat/...），不传则全部
  analysisType?: string;    // 按类型过滤（opinion/compare/...），不传则全部
  limit?: number;
  compact?: boolean;
}

const fmtTime = (iso: string | null) => {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch {
    return iso;
  }
};

const TYPE_LABEL: Record<string, string> = {
  opinion: "📺 观点分析",
  compare: "🔄 对比分析",
  review: "📝 复盘分析",
  stock: "📈 个股分析",
  assistant: "🤖 AI 助理",
};

export default function AnalysisHistory({ platform, analysisType, limit = 10, compact = false }: Props) {
  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [total, setTotal] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page_size: String(limit) });
    if (platform) params.set("platform", platform);
    if (analysisType) params.set("analysis_type", analysisType);
    fetch(`/api/analysis-records?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        setRecords(d?.data || []);
        setTotal(d?.total || 0);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [platform, analysisType, limit]);

  useEffect(() => { load(); }, [load]);

  const remove = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("删除这条分析记录？")) return;
    try {
      await fetch(`/api/analysis-records/${id}`, { method: "DELETE" });
      load();
    } catch {
      alert("删除失败");
    }
  };

  if (loading) {
    return <div style={{ fontSize: 13, color: "var(--text-dim)", padding: 8 }}>加载历史记录...</div>;
  }

  if (records.length === 0) {
    return (
      <div style={{ fontSize: 13, color: "var(--text-dim)", padding: 8 }}>
        📭 暂无历史分析记录（AI 分析结果会自动保存到这里）
      </div>
    );
  }

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 8 }}>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          📜 历史分析记录（共 {total} 条）
        </span>
        <button className="btn btn-outline btn-sm" onClick={load}>🔄 刷新</button>
      </div>
      {records.map((r) => (
        <div
          key={r.id}
          className="review-card"
          style={{ cursor: "pointer", marginBottom: 10, padding: "10px 14px" }}
          onClick={() => setOpenId(openId === r.id ? null : r.id)}
        >
          <div className="flex-between">
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 12 }}>{TYPE_LABEL[r.analysis_type] || r.analysis_type}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {r.title || `分析记录 #${r.id}`}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{fmtTime(r.created_at)}</span>
              <button
                className="btn btn-danger btn-sm"
                style={{ padding: "2px 8px", fontSize: 12 }}
                onClick={(e) => remove(r.id, e)}
              >
                🗑️
              </button>
            </div>
          </div>
          {openId === r.id && (
            <div
              style={{
                marginTop: 10,
                paddingTop: 10,
                borderTop: "1px solid var(--border)",
                fontSize: 13,
                lineHeight: 1.8,
                whiteSpace: "pre-wrap",
                color: "var(--text-secondary)",
                maxHeight: 400,
                overflowY: "auto",
              }}
            >
              {r.result}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
