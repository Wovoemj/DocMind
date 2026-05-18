"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { apiJson } from "./api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("docmind_token");
    const saved = localStorage.getItem("docmind_user");
    if (token && saved) {
      try {
        setUser(JSON.parse(saved));
      } catch {}
    }
    setLoading(false);
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await apiJson("/auth/login", {
      method: "POST",
      body: { username, password },
    });
    localStorage.setItem("docmind_token", data.token);
    localStorage.setItem("docmind_user", JSON.stringify(data.user));
    setUser(data.user);
    return data;
  }, []);

  const register = useCallback(async (username, password) => {
    const data = await apiJson("/auth/register", {
      method: "POST",
      body: { username, password },
    });
    localStorage.setItem("docmind_token", data.token);
    localStorage.setItem("docmind_user", JSON.stringify(data.user));
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("docmind_token");
    localStorage.removeItem("docmind_user");
    setUser(null);
    window.location.href = "/login";
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
