"use client";

const API_BASE = "/api";

function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("docmind_token");
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }
  const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (resp.status === 401) {
    if (typeof window !== "undefined") {
      localStorage.removeItem("docmind_token");
      localStorage.removeItem("docmind_user");
      window.location.href = "/login";
    }
    throw new Error("Session expired");
  }
  return resp;
}

export async function apiJson(path, options = {}) {
  const resp = await apiFetch(path, options);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || "Request failed");
  return data;
}

export async function apiGet(path) {
  return apiJson(path, { method: "GET" });
}

export async function apiPost(path, body) {
  return apiJson(path, { method: "POST", body });
}

export async function apiPatch(path, body) {
  return apiJson(path, { method: "PATCH", body });
}

export async function apiDelete(path) {
  return apiJson(path, { method: "DELETE" });
}
