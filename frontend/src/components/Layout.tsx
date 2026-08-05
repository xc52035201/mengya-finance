import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import MarketBar from "./MarketBar";

const MAIN_NAV = [
  { to: "/", label: "首页", icon: "📊", exact: true },
];

// 可展开导航组
interface NavGroup {
  label: string;
  icon: string;
  basePath: string;
  children: { to: string; label: string }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "观点",
    icon: "📺",
    basePath: "/opinion",
    children: [
      { to: "/opinion/bilibili", label: "B站观点" },
      { to: "/opinion/douyin", label: "抖音观点" },
      { to: "/opinion/wechat", label: "公众号观点" },
    ],
  },
  {
    label: "AI",
    icon: "🤖",
    basePath: "/ai",
    children: [
      { to: "/ai/review-analysis", label: "复盘分析" },
      { to: "/ai/trade-analysis", label: "交割单分析" },
      { to: "/ai/guide", label: "操作指南" },
      { to: "/ai/progress", label: "进步总结" },
      { to: "/ai/history", label: "历史分析" },
    ],
  },
];

const BOTTOM_NAV_LINKS = [
  { to: "/", label: "首页", icon: "📊" },
  { to: "/screener", label: "选股", icon: "🎯" },
  { to: "/reviews", label: "复盘", icon: "📝" },
  { to: "/analytics", label: "分析", icon: "📈" },
  { to: "/watchlist", label: "查股票", icon: "🔍" },
  { to: "/trades", label: "交易", icon: "💹" },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();

  // 判断导航组是否应展开
  const isGroupActive = (group: NavGroup) =>
    location.pathname.startsWith(group.basePath) ||
    group.children.some((c) => location.pathname === c.to);

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
    // 默认展开当前匹配的组
    const set = new Set<string>();
    NAV_GROUPS.forEach((g) => {
      if (isGroupActive(g)) set.add(g.label);
    });
    return set;
  });

  const toggleGroup = (label: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  return (
    <div className="layout">
      {/* 桌面侧边栏 */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <img src="/api/logo" alt="logo" />
          <div className="logo-text">
            <span className="title">萌芽理财</span>
            <span className="subtitle">MENGYA FINANCE</span>
          </div>
        </div>
        <nav className="sidebar-nav">
          {MAIN_NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.exact}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <span className="nav-icon">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}

          {/* 复盘 - 单独链接 */}
          <NavLink
            to="/reviews"
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">📝</span>
            复盘
          </NavLink>

          {/* 复盘子菜单（直接作为子链接） */}
          <NavLink
            to="/review/daily"
            className={({ isActive }) => (isActive ? "active" : "")}
            style={{ paddingLeft: 36, fontSize: 12 }}
          >
            📋 今日操作复盘
          </NavLink>
          <NavLink
            to="/review/thoughts"
            className={({ isActive }) => (isActive ? "active" : "")}
            style={{ paddingLeft: 36, fontSize: 12 }}
          >
            💭 今日心得
          </NavLink>

          {/* 分析 */}
          <NavLink
            to="/analytics"
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">📈</span>
            分析
          </NavLink>

          {/* 查股票 */}
          <NavLink
            to="/watchlist"
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">🔍</span>
            查股票
          </NavLink>

          {/* 智能选股 */}
          <NavLink
            to="/screener"
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">🎯</span>
            智能选股
          </NavLink>

          {/* 可展开导航组 */}
          {NAV_GROUPS.map((group) => {
            const active = isGroupActive(group);
            return (
              <div key={group.label} className="nav-group">
                <div
                  className={`nav-group-header ${active ? "active" : ""}`}
                  onClick={() => toggleGroup(group.label)}
                >
                  <span className="nav-icon">{group.icon}</span>
                  <span>{group.label}</span>
                  <span className={`nav-arrow ${expandedGroups.has(group.label) ? "expanded" : ""}`}>
                    ▶
                  </span>
                </div>
                {expandedGroups.has(group.label) && (
                  <div className="nav-children">
                    {group.children.map((child) => (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        className={({ isActive }) => (isActive ? "active" : "")}
                      >
                        {child.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* 交易 */}
          <NavLink
            to="/trades"
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">💹</span>
            交易
          </NavLink>
        </nav>
        <div className="sidebar-footer">
          萌芽理财 · 记录真实交易
        </div>
      </aside>

      {/* 内容区 */}
      <div className="content-area">
        <MarketBar />
        <main className="main-content">{children}</main>
      </div>

      {/* 手机底部导航 */}
      <nav className="bottom-nav">
        {BOTTOM_NAV_LINKS.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === "/"}
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <span className="nav-icon">{n.icon}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
