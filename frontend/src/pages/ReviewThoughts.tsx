import { useState, useEffect } from "react";

interface Review {
  id: number;
  title: string;
  content: string;
  trade_date: string;
  mood: string;
  created_at: string;
}

interface Quote {
  text: string;
  author: string;
}

export default function ReviewThoughts() {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [recentReviews, setRecentReviews] = useState<Review[]>([]);

  useEffect(() => {
    // 获取名言
    fetch("/api/quote/random")
      .then(r => r.json())
      .then(d => setQuote(d))
      .catch(() => {});

    // 获取最近复盘
    fetch("/api/reviews?page=1&page_size=5")
      .then(r => r.json())
      .then(d => {
        if (d?.data) setRecentReviews(d.data);
      })
      .catch(() => {});
  }, []);

  const saveThoughts = async () => {
    if (!content.trim()) return;
    setSaving(true);
    try {
      await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `今日心得 - ${new Date().toISOString().slice(0, 10)}`,
          content: content,
          trade_date: new Date().toISOString().slice(0, 10),
          mood: "中性",
        }),
      });
      setSaved(true);
      setContent("");
      // 刷新列表
      const r = await fetch("/api/reviews?page=1&page_size=5").then(r => r.json());
      if (r?.data) setRecentReviews(r.data);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      alert("保存失败");
    }
    setSaving(false);
  };

  return (
    <div>
      <h2 className="page-title">💭 今日心得</h2>

      {/* 名言警句 */}
      {quote && (
        <div className="quote-card">
          <div className="quote-text">"{quote.text}"</div>
          <div className="quote-author">—— {quote.author}</div>
        </div>
      )}

      {/* 心得输入 */}
      <div className="review-form">
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>
          ✍️ 记录今日心得
        </div>
        <p style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
          写下今天的交易感悟、心态变化、学到的东西，或者对市场的思考
        </p>
        <textarea
          style={{
            width: "100%", minHeight: 180, background: "var(--bg-input)",
            border: "1px solid var(--border)", borderRadius: 4, padding: 10,
            color: "var(--text)", fontFamily: "inherit", fontSize: 13, resize: "vertical",
          }}
          placeholder="今天交易中有什么感悟？心态有什么变化？学到了什么新东西？..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button className="btn btn-primary" onClick={saveThoughts} disabled={saving || !content.trim()}>
            {saving ? "⏳ 保存中..." : "💾 保存今日心得"}
          </button>
          {saved && <span style={{ color: "var(--down)", fontSize: 13, alignSelf: "center" }}>✅ 已保存！</span>}
        </div>
      </div>

      {/* 近期心得历史 */}
      <div style={{ marginTop: 24 }}>
        <div className="section-title">📜 近期心得记录</div>
        {recentReviews.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-dim)", textAlign: "center", padding: 20 }}>
            暂无心得记录
          </div>
        ) : (
          recentReviews.map(r => (
            <div key={r.id} className="review-card" style={{ cursor: "default" }}>
              <div className="review-header">
                <span className="review-date">{r.trade_date}</span>
                <span className="review-title">{r.title}</span>
                <span className={`review-mood mood-${r.mood}`}>{r.mood}</span>
              </div>
              <div className="review-content">{r.content}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
