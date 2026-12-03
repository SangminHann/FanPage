import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="card">
      <h2>페이지를 찾을 수 없어요</h2>
      <p className="muted">주소를 확인하거나 <Link to="/">홈으로</Link> 가세요.</p>
    </div>
  );
}
