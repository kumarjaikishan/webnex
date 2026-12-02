import { createContext, useContext, useEffect, useState } from "react";
import api from "../api/client.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("devfolio_token");
    if (!token) {
      setLoading(false);
    } else {
      api
        .get("/auth/me")
        .then((res) => {
          if (res.data?.user?.id) {
            setUser(res.data.user);
          } else {
            localStorage.removeItem("devfolio_token");
            setUser(null);
          }
        })
        .catch((err) => {
          if (err?.response?.status === 401 || err?.response?.status === 403) {
            localStorage.removeItem("devfolio_token");
            setUser(null);
          }
        })
        .finally(() => setLoading(false));
    }

    const handleUnauthorized = () => setUser(null);
    const handleStorage = (e) => {
      if (e.key === "devfolio_token" && !e.newValue) {
        setUser(null);
      }
    };
    window.addEventListener("webnex:unauthorized", handleUnauthorized);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("webnex:unauthorized", handleUnauthorized);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  async function login(email, password) {
    const res = await api.post("/auth/login", { email, password });
    localStorage.setItem("devfolio_token", res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  function logout() {
    localStorage.removeItem("devfolio_token");
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
