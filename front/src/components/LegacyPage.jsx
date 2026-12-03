import { useEffect, useRef, useState } from "react";

// 기존 GUI(순수 JS)로 만든 도구 화면을 그대로 띄움.
// - 화면 HTML 은 한 번만 넣고(React 가 다시 그리지 않음), 처음 보일 때 도구 코드를 시작
// - 다른 페이지로 가도 지우지 않고 숨겨 두기만 해서, 입력·배치·계산 결과가 그대로 남음
export default function LegacyPage({ id, html, active, onShow }) {
  const ref = useRef(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!active) return;
    Promise.resolve()
      .then(() => onShow?.())
      .catch((e) => setError(e?.message || String(e)));
  }, [active, onShow]);

  return (
    <section id={`tab-${id}`} className={active ? "tab on" : "tab"} aria-hidden={!active}>
      {error && <div className="card site-error">화면을 준비하지 못했어요: {error}</div>}
      <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}
