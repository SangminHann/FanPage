import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function Login() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state?.from || "/garden";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) {
    return (
      <div className="auth-box">
        <h2>로그인되어 있어요</h2>
        <p className="muted"><b>{user.nickname}</b> 님으로 로그인했어요.</p>
        <div className="auth-actions">
          <Link to="/garden" className="button primary">텃밭 배치로</Link>
          <button type="button" onClick={logout}>로그아웃</button>
        </div>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="auth-box" onSubmit={submit}>
      <h2>로그인</h2>
      <p className="muted small">로그인하면 텃밭 배치의 포션 양조 · 회생 계산을 쓸 수 있어요.</p>
      <label className="auth-field">
        <span>아이디</span>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
      </label>
      <label className="auth-field">
        <span>비밀번호</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button type="submit" className="primary auth-submit" disabled={busy}>{busy ? "로그인 중…" : "로그인"}</button>
    </form>
  );
}
