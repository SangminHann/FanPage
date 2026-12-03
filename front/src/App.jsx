import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import LegacyPage from "./components/LegacyPage.jsx";
import GARDEN from "./legacy/garden.js";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import NotFound from "./pages/NotFound.jsx";
import { TOOL_PAGES } from "./pages/pages.js";

const TITLE = "알칸시아";

export default function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, checking, logout } = useAuth();
  const path = pathname.replace(/\/+$/, "") || "/";
  const current = TOOL_PAGES.find((p) => p.path === path);
  const isLogin = path === "/login";
  // 한 번 열었던 도구 화면은 계속 붙여 두고 숨김만 바꿈 (다시 들어와도 입력이 남음)
  const [opened, setOpened] = useState(() => new Set(current ? [current.id] : []));
  useEffect(() => {
    if (current && !opened.has(current.id)) setOpened((s) => new Set(s).add(current.id));
  }, [current, opened]);
  useEffect(() => {
    document.title = current ? `${current.label} · ${TITLE}` : isLogin ? `로그인 · ${TITLE}` : TITLE;
    window.scrollTo(0, 0);
  }, [current, isLogin]);
  // 텃밭 배치의 회원 전용 카드(포션 양조 · 회생)에 로그인 상태 전달
  useEffect(() => { GARDEN.setUser(user); }, [user]);

  // 도구 화면 안의 사이트 내부 링크(예: 로그인)는 새로고침 없이 이동
  const onMainClick = (e) => {
    const a = e.target.closest?.("a[href^='/']");
    if (!a || a.target || e.ctrlKey || e.metaKey || e.shiftKey || a.closest(".site-nav")) return;
    e.preventDefault();
    navigate(a.getAttribute("href"), { state: { from: pathname } });
  };

  return (
    <div className="site">
      <header className="site-header">
        <div className="site-bar">
          <Link to="/" className="site-brand">{TITLE}</Link>
          <nav className="site-nav" aria-label="주요 메뉴">
            <NavLink to="/" end>홈</NavLink>
            {TOOL_PAGES.map((p) => (
              <NavLink key={p.id} to={p.path}>{p.label}</NavLink>
            ))}
          </nav>
          <div className="site-user">
            {checking ? null : user ? (
              <>
                <span className="site-nick" title="로그인함">{user.nickname}</span>
                <button type="button" className="site-btn" onClick={logout}>로그아웃</button>
              </>
            ) : (
              <Link to="/login" state={{ from: pathname }} className="site-btn site-btn-primary">로그인</Link>
            )}
          </div>
        </div>
      </header>
      <main onClick={onMainClick}>
        {path === "/" && <Home />}
        {isLogin && <Login />}
        {TOOL_PAGES.filter((p) => opened.has(p.id) || p === current).map((p) => (
          <LegacyPage key={p.id} id={p.id} html={p.html} active={p === current} onShow={p.onShow} />
        ))}
        {path !== "/" && !isLogin && !current && <NotFound />}
      </main>
      <footer className="site-footer">
        <p>© 알칸시아 / Alcanthia</p>
      </footer>
    </div>
  );
}
