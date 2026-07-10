import { useState, useEffect } from "react";

interface Review {
  id: number;
  title: string;
  content: string;
  trade_date: string;
  mood: string;
  created_at: string;
}

const MOODS = ["中性", "开心", "焦虑", "平静", "后悔"];

export default function Reviews() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Review | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mood, setMood] = useState("中性");

  const load = (p: number) => {
    fetch(`/api/reviews?page=${p}&page_size=10`)
      .then((r) => r.json())
      .then((d) => {
        setReviews(d.data);
        setTotal(d.total);
        setPage(d.page);
      });
  };

  useEffect(() => load(1), []);

  const resetForm = () => {
    setTitle(""); setContent("");
    setTradeDate(new Date().toISOString().slice(0, 10));
    setMood("中性"); setEditing(null); setShowForm(false);
  };

  const openEdit = (r: Review) => {
    setEditing(r); setTitle(r.title); setContent(r.content);
    setTradeDate(r.trade_date); setMood(r.mood);
    setShowForm(true); setExpandedId(null);
  };

  const submit = async () => {
    const body = { title, content, trade_date: tradeDate, mood };
    const url = editing ? `/api/reviews/${editing.id}` : "/api/reviews";
    const method = editing ? "PUT" : "POST";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    resetForm();
    load(page);
  };

  const remove = async (id: number) => {
    if (!confirm("确定删除这条复盘？")) return;
    await fetch(`/api/reviews/${id}`, { method: "DELETE" });
    load(page);
  };

  const totalPages = Math.ceil(total / 10);

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">
          📝 复盘记录
          <span className="badge">共 {total} 条</span>
        </h2>
        <button className="btn btn-primary" onClick={() => { resetForm(); setShowForm(!showForm); }}>
          {showForm ? "✕ 取消" : "+ 写复盘"}
        </button>
      </div>

      {showForm && (
        <div className="review-form">
          <div className="form-row">
            <input placeholder="标题" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} />
            <select value={mood} onChange={(e) => setMood(e.target.value)}>
              {MOODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <textarea placeholder="写复盘内容... (支持 Markdown)" value={content} onChange={(e) => setContent(e.target.value)} />
          <button className="btn btn-primary" onClick={submit}>{editing ? "更新" : "保存"}</button>
        </div>
      )}

      {reviews.map((r) => (
        <div key={r.id} className="review-card" onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}>
          <div className="review-header">
            <span className="review-date">{r.trade_date}</span>
            <span className="review-title">{r.title}</span>
            <span className={`review-mood mood-${r.mood}`}>{r.mood}</span>
          </div>
          {expandedId === r.id && (
            <div className="review-content">
              {r.content}
              <div className="review-actions">
                <button className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); openEdit(r); }}>编辑</button>
                <button className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); remove(r.id); }}>删除</button>
              </div>
            </div>
          )}
        </div>
      ))}

      {totalPages > 1 && (
        <div className="pagination">
          <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => load(page - 1)}>上一页</button>
          <span className="page-info">{page} / {totalPages}</span>
          <button className="btn btn-outline btn-sm" disabled={page >= totalPages} onClick={() => load(page + 1)}>下一页</button>
        </div>
      )}
    </div>
  );
}
