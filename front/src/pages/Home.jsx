import { Link } from "react-router-dom";
import { TOOL_PAGES } from "./pages.js";

export default function Home() {
  return (
    <div className="home">
      <section className="home-hero">
        <h2>알칸시아</h2>
        <p className="muted">강화 기댓값 계산, 텃밭 배치 시뮬레이터, 도감을 한곳에서 써요.</p>
      </section>
      <div className="home-grid">
        {TOOL_PAGES.map((p) => (
          <Link key={p.id} to={p.path} className="home-card">
            <h3>{p.label}</h3>
            <p>{p.desc}</p>
            <span className="home-go">열기 →</span>
          </Link>
        ))}
      </div>
      <p className="muted small home-note">모험 조합 탐색 · 독안개 · 모험 시뮬은 서버가 준비되면 추가돼요.</p>
    </div>
  );
}
