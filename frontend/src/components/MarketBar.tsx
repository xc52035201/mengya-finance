import { useState, useEffect, useCallback } from "react";

interface MarketItem {
  code: string; name: string; price: string;
  change: string; changePct: string;
  high: string; low: string;
  volume: string; timestamp: string;
}

export default function MarketBar() {
  const [indices, setIndices] = useState<MarketItem[]>([]);
  const [time, setTime] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = () => {
      fetch("/api/market")
        .then(r => r.json())
        .then(d => { if (d.data?.length) { setIndices(d.data); setError(false); } else setError(true); })
        .catch(() => setError(true));
    };
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const now = new Date();
    setTime(now.toLocaleString("zh-CN", { hour12: false }));
    const timer = setInterval(() => {
      setTime(new Date().toLocaleString("zh-CN", { hour12: false }));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const getColor = (pct: string | number) => {
    if (typeof pct === "number") return pct > 0 ? "up" : pct < 0 ? "down" : "flat";
    if (pct.startsWith("+")) return "up";
    if (pct.startsWith("-")) return "down";
    return "flat";
  };

  return (
    <div className="market-bar">
      {error ? (
        <span style={{ color: "var(--text-dim)", fontSize: 12 }}>⏳ 连接行情中...</span>
      ) : indices.length > 0 ? (
        indices.map((idx) => (
          <div key={idx.code} className="market-item">
            <span className="name">{idx.name}</span>
            <span className={`price ${getColor(idx.changePct)}`}>{idx.price !== "--" ? idx.price : "--"}</span>
            <span className={`change ${getColor(idx.changePct)}`}>
              {idx.change !== "--" ? `${idx.change} ${idx.changePct}` : "--"}
            </span>
          </div>
        ))
      ) : (
        <span style={{ color: "var(--text-dim)", fontSize: 12 }}>连接行情中...</span>
      )}
      {indices.length > 0 && <div className="market-divider" />}
      <span className="market-time">
        🕐 {time}
      </span>
    </div>
  );
}
