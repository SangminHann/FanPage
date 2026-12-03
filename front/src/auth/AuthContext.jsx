import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// 로그인 상태. 서버가 세션 쿠키로 로그인을 기억하고, 프론트는 /api/auth/me 로 확인만 함
//   GET  /api/auth/me      → 200 { nickname } | 401
//   POST /api/auth/login   { username, password } → 200 { nickname } | 401 { message }
//   POST /api/auth/logout  → 204
const AuthContext = createContext(null);

async function readError(r, fallback) {
  try {
    const j = await r.json();
    return j.message || fallback;
  } catch {
    return fallback;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((u) => { if (alive) { setUser(u); setChecking(false); } });
    return () => { alive = false; };
  }, []);

  const login = useCallback(async (username, password) => {
    let r;
    try {
      r = await fetch("/api/auth/login", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
    } catch {
      throw new Error("서버에 연결할 수 없어요");
    }
    if (!r.ok) throw new Error(await readError(r, r.status === 401 ? "아이디 또는 비밀번호가 맞지 않아요" : `서버 오류 (${r.status})`));
    const u = await r.json();
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, checking, login, logout }), [user, checking, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
