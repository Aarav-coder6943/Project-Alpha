"use client";

import { useEffect, useState } from "react";
import { apiGet, apiPost, apiDelete } from "../lib/api";

type Prov = {
  provider: string;
  label: string;
  has_key: boolean;
  masked_key: string;
  base_url: string;
  model: string;
};

const DEFAULTS: Record<string, { base_url: string; model: string }> = {
  gemini: { base_url: "", model: "gemini-2.0-flash" },
  groq: { base_url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { base_url: "https://openrouter.ai/api/v1", model: "openrouter/free" },
  openai: { base_url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  "openai-compatible": { base_url: "", model: "" },
  ollama: { base_url: "http://localhost:11434", model: "llama3.1" },
  mock: { base_url: "", model: "" },
};

export default function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [providers, setProviders] = useState<Prov[]>([]);
  const [active, setActive] = useState("auto");
  const [sel, setSel] = useState("groq");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [msg, setMsg] = useState("");
  const [testResult, setTestResult] = useState("");
  const [token, setToken] = useState("");

  const load = async () => {
    try {
      const d = await apiGet<{ providers: Prov[] }>("/api/settings/providers");
      setProviders(d.providers);
      const a = await apiGet<{ active: string }>("/api/settings/active");
      setActive(a.active);
      const cur = d.providers.find((p) => p.provider === sel);
      setBaseUrl(cur?.base_url || DEFAULTS[sel]?.base_url || "");
      setModel(cur?.model || DEFAULTS[sel]?.model || "");
      try { setToken(localStorage.getItem("pa_api_token") || ""); } catch { /* noop */ }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to load settings");
    }
  };

  useEffect(() => {
    if (open) {
      setMsg("");
      setTestResult("");
      setApiKey("");
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const cur = providers.find((p) => p.provider === sel);
    setBaseUrl(cur?.base_url || DEFAULTS[sel]?.base_url || "");
    setModel(cur?.model || DEFAULTS[sel]?.model || "");
    setApiKey("");
  }, [sel, providers]);

  if (!open) return null;

  const save = async () => {
    setMsg("Saving…");
    try {
      const body: Record<string, string> = {};
      if (apiKey) body.api_key = apiKey;
      body.base_url = baseUrl;
      body.model = model;
      const { api } = await import("../lib/api");
      await api(`/api/settings/providers/${sel}`, { method: "PUT", body: JSON.stringify(body) });
      setApiKey("");
      setMsg(`Saved ${sel}. Now pick it as active and test.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    }
  };

  const test = async () => {
    setTestResult("Testing…");
    try {
      const r = await apiPost<{ ok: boolean; detail: string }>("/api/settings/test", {
        provider: sel,
        api_key: apiKey || undefined,
        base_url: baseUrl || undefined,
        model: model || undefined,
      });
      setTestResult(r.ok ? `✓ ${sel}: ${r.detail}` : `✗ ${sel}: ${r.detail}`);
    } catch (e) {
      setTestResult(e instanceof Error ? e.message : "Test failed");
    }
  };

  const makeActive = async () => {
    try {
      const r = await apiPost<{ active: string }>("/api/settings/active", { active: sel });
      setActive(r.active);
      setMsg(`${sel} is now active. AI calls use it (restart not needed for next call).`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  };

  const remove = async () => {
    try {
      await apiDelete(`/api/settings/providers/${sel}`);
      setMsg(`Removed ${sel} key.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  };

  const saveToken = () => {
    try {
      if (token.trim()) localStorage.setItem("pa_api_token", token.trim());
      else localStorage.removeItem("pa_api_token");
      setMsg("API token saved (used for LAN mode).");
    } catch { /* noop */ }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }}>
      <div style={{ background: "white", color: "#111", borderRadius: 16, maxWidth: 640, width: "92%", maxHeight: "88vh", overflow: "auto", padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: 20, fontWeight: 700 }}>Settings — Bring Your Own API Key</h2>
          <button onClick={onClose} aria-label="Close" style={{ fontSize: 18 }}>✕</button>
        </div>
        <p style={{ fontSize: 13, opacity: 0.8, marginTop: 8 }}>
          Add any provider key (Groq, Gemini, OpenRouter, OpenAI, or a custom OpenAI-compatible endpoint). Keys are stored locally in the app database, never shown in full, never logged.
          No key = mock mode (works offline).
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          {(providers.length ? providers : Object.keys(DEFAULTS).map((k) => ({ provider: k, label: k, has_key: false, masked_key: "", base_url: "", model: "" }))).map((p) => (
            <button
              key={p.provider}
              onClick={() => setSel(p.provider)}
              style={{
                padding: "6px 12px", borderRadius: 999, border: "1px solid #ddd",
                background: sel === p.provider ? "#7c6cf0" : "#f3f3f3",
                color: sel === p.provider ? "white" : "#111", fontSize: 13,
              }}
            >
              {p.label}{p.has_key ? " ✓" : ""}{active === p.provider ? " •active" : ""}
            </button>
          ))}
          <button
            onClick={() => { setSel("auto"); setActive("auto"); }}
            style={{ padding: "6px 12px", borderRadius: 999, border: "1px solid #ddd", background: sel === "auto" ? "#111" : "#fff", color: sel === "auto" ? "white" : "#111", fontSize: 13 }}
          >
            Auto (fallback chain)
          </button>
        </div>

        {sel !== "auto" && sel !== "mock" && (
          <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
            {sel !== "ollama" && (
              <label style={{ fontSize: 13 }}>API key
                <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="paste key (leave blank to keep existing)" style={{ display: "block", width: "100%", marginTop: 4, padding: 8, border: "1px solid #ccc", borderRadius: 8 }} />
              </label>
            )}
            <label style={{ fontSize: 13 }}>Base URL
              <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} style={{ display: "block", width: "100%", marginTop: 4, padding: 8, border: "1px solid #ccc", borderRadius: 8 }} />
            </label>
            <label style={{ fontSize: 13 }}>Model
              <input value={model} onChange={(e) => setModel(e.target.value)} style={{ display: "block", width: "100%", marginTop: 4, padding: 8, border: "1px solid #ccc", borderRadius: 8 }} />
            </label>
            <p style={{ fontSize: 12, opacity: 0.7 }}>
              Status: {providers.find((p) => p.provider === sel)?.has_key ? `key present (${providers.find((p) => p.provider === sel)?.masked_key})` : "no key stored"} · Active: {active}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={save} style={{ padding: "8px 14px", borderRadius: 8, background: "#7c6cf0", color: "white" }}>Save</button>
              <button onClick={test} style={{ padding: "8px 14px", borderRadius: 8, background: "#eee" }}>Test connection</button>
              <button onClick={makeActive} style={{ padding: "8px 14px", borderRadius: 8, background: "#111", color: "white" }}>Make active</button>
              <button onClick={remove} style={{ padding: "8px 14px", borderRadius: 8, background: "#fee2e2" }}>Remove key</button>
            </div>
            {testResult && <p style={{ fontSize: 13 }}>{testResult}</p>}
          </div>
        )}

        <div style={{ marginTop: 20, borderTop: "1px solid #eee", paddingTop: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600 }}>LAN API token (optional)</p>
          <p style={{ fontSize: 12, opacity: 0.7 }}>Leave empty for local zero-config. If server has API_TOKEN set, enter it here.</p>
          <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="pa_api_token" style={{ display: "block", width: "100%", marginTop: 6, padding: 8, border: "1px solid #ccc", borderRadius: 8 }} />
          <button onClick={saveToken} style={{ marginTop: 8, padding: "8px 14px", borderRadius: 8, background: "#eee" }}>Save token</button>
        </div>

        {msg && <p style={{ marginTop: 12, fontSize: 13 }}>{msg}</p>}
      </div>
    </div>
  );
}
