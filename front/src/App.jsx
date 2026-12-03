import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import LegacyPage from "./components/LegacyPage.jsx";
import Home from "./pages/Home.jsx";
import NotFound from "./pages/NotFound.jsx";
import { TOOL_PAGES } from "./pages/pages.js";

const TITLE = "알칸시아";

export default function App() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, "") || "/";
  const current = TOOL_PAGES.find((p) => p.path === path);
  // 한 번 열었던 도구 화면은 계속 붙여 두고 숨김만 바꿈 (다시 들어와도 입력이 남음)
  const [opened, setOpened] = useState(() => new Set(current ? [current.id] : []));
  useEffect(() => {
    if (current && !opened.has(current.id)) setOpened((s) => new Set(s).add(current.id));
  }, [current, opened]);
  useEffect(() => {
    document.title = current ? `${current.label} · ${TITLE}` : TITLE;
    window.scrollTo(0, 0);
  }, [current]);

  return (
    <div className="site">
      <header className="site-header">
        <Link to="/" className="site-brand">
          <span>{TITLE}</span>
        </Link>
      </header>
      <nav className="site-nav" aria-label="주요 메뉴">
        <NavLink to="/" end>홈</NavLink>
        {TOOL_PAGES.map((p) => (
          <NavLink key={p.id} to={p.path}>{p.label}</NavLink>
        ))}
      </nav>
      <main>
        {path === "/" && <Home />}
        {TOOL_PAGES.filter((p) => opened.has(p.id) || p === current).map((p) => (
          <LegacyPage key={p.id} id={p.id} html={p.html} active={p === current} onShow={p.onShow} />
        ))}
        {path !== "/" && !current && <NotFound />}
      </main>
      <footer className="site-footer">
        <p>© 알칸시아 / Alcanthia</p>
      </footer>
    </div>
  );
}
