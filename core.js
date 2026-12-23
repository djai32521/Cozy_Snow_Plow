/* core.js — 공통 모듈: 한/영 문구, Gemini REST(BYOK), API 키 대화상자, WebAudio 효과음, 토스트
 * API 키는 사용자가 앱의 대화상자에 직접 입력하며 이 브라우저의 localStorage에만 저장됩니다. */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const Q = new URLSearchParams(location.search);
export const DEMO = Q.has("demo");
export const API = "https://generativelanguage.googleapis.com/v1beta/models/";
export const DEFAULT_MODEL = "gemini-4-neon";
export const MODELS = ["gemini-4-neon", "gemini-4-carbon", "gemini-helium"];

const CORE = {
  ko: {
    apiKey: "API 키", keyTitle: "Gemini API 키 설정",
    keyHelp: "Google AI Studio(aistudio.google.com) → Get API key에서 무료로 발급받아 붙여 넣으세요. 키는 이 브라우저(localStorage)에만 저장됩니다. 키가 없어도 게임은 바로 플레이할 수 있어요.",
    model: "모델", mNeon: "gemini-4-neon (기본 · 빠름)", mCarbon: "gemini-4-carbon (최고 성능)", mHelium: "gemini-helium (가벼움)", mCustom: "직접 입력…",
    cancel: "취소", save: "저장", saved: "저장되었습니다", needKey: "AI 기능은 Gemini API 키가 필요해요 (게임은 키 없이도 플레이 가능)",
    fail: "AI 호출 실패", demoOn: "데모 모드: AI 기능을 미리 만든 결과로 체험합니다", lang: "한국어",
  },
  en: {
    apiKey: "API key", keyTitle: "Gemini API key",
    keyHelp: "Get a free key at Google AI Studio (aistudio.google.com) → Get API key and paste it here. It is stored only in this browser (localStorage). The game is fully playable without a key.",
    model: "Model", mNeon: "gemini-4-neon (default · fast)", mCarbon: "gemini-4-carbon (most capable)", mHelium: "gemini-helium (lightweight)", mCustom: "Custom…",
    cancel: "Cancel", save: "Save", saved: "Saved", needKey: "AI features need a Gemini API key (the game itself works without one)",
    fail: "AI request failed", demoOn: "Demo mode: AI features use pre-generated results", lang: "English",
  },
};

let P = "app.";
export const S = { lang: "ko", key: "", model: DEFAULT_MODEL, sound: true };
export function initCore(prefix) {
  P = prefix + ".";
  const l = Q.get("lang") || localStorage.getItem(P + "lang") || "ko";
  S.lang = l === "en" ? "en" : "ko";
  S.key = localStorage.getItem(P + "key") || "";
  S.model = localStorage.getItem(P + "model") || DEFAULT_MODEL;
  S.sound = localStorage.getItem(P + "sound") !== "off";
}
export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(P + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(P + k, JSON.stringify(v)) };

export function t(k, v = {}) {
  const L = window.I18N?.[S.lang] || {}, K = window.I18N?.ko || {};
  const s = L[k] ?? CORE[S.lang][k] ?? K[k] ?? CORE.ko[k] ?? k;
  return typeof s === "string" ? s.replace(/\{(\w+)\}/g, (_, x) => v[x] ?? "") : s;
}
export const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function applyI18n() {
  document.documentElement.lang = S.lang;
  $$("[data-i18n]").forEach((el) => (el.innerHTML = t(el.dataset.i18n)));
  $$("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  $$("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle)));
  const lb = $("#langBtn"); if (lb) lb.textContent = S.lang === "ko" ? "EN" : "한국어";
  const sb = $("#soundBtn"); if (sb) sb.textContent = S.sound ? "🔊" : "🔇";
}

export function toast(msg, ms = 2600) {
  const el = $("#toast"); if (!el) return;
  el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), ms);
}

/* ---------- Gemini (REST, x-goog-api-key) ---------- */
export async function gemini(parts, schema, { temperature = 0.9, model } = {}) {
  if (!S.key) throw new Error(t("needKey"));
  if (typeof parts === "string") parts = [{ text: parts }];
  const body = { contents: [{ role: "user", parts }], generationConfig: { temperature } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(model || S.model) + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": S.key }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const out = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(out) : out;
}
export const langName = () => (S.lang === "ko" ? "한국어" : "English");

/* ---------- 효과음 (WebAudio 합성) ---------- */
let AC = null, master = null;
export function audio() {
  if (!AC) {
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); } catch { return null; }
  }
  if (AC.state === "suspended") AC.resume().catch(() => {});
  return AC;
}
export function tone(notes, type = "triangle", vol = 0.18) {
  if (!S.sound || !audio()) return;
  let t0 = AC.currentTime;
  for (const [f, d] of notes) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(master); o.start(t0); o.stop(t0 + d + 0.02); t0 += d * 0.8;
  }
}
export function noise(dur = 0.2, vol = 0.2, freq = 1200) {
  if (!S.sound || !audio()) return;
  const n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = b; f.type = "bandpass"; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(master); s.start();
}

/* ---------- 상단 버튼 + 키 대화상자 ---------- */
export function setupChrome({ onLang } = {}) {
  const dlg = $("#keyDlg"), sel = $("#modelSel"), inp = $("#modelIn");
  const syncSel = () => { inp.hidden = sel.value !== "custom"; };
  $("#keyBtn").onclick = () => {
    $("#keyIn").value = S.key;
    if (MODELS.includes(S.model)) { sel.value = S.model; inp.value = ""; } else { sel.value = "custom"; inp.value = S.model; }
    syncSel(); dlg.showModal();
  };
  sel.onchange = syncSel;
  $("#keySave").onclick = () => {
    S.key = $("#keyIn").value.trim();
    S.model = sel.value === "custom" ? inp.value.trim() || DEFAULT_MODEL : sel.value;
    localStorage.setItem(P + "key", S.key); localStorage.setItem(P + "model", S.model); toast(t("saved"));
  };
  $("#langBtn").onclick = () => { S.lang = S.lang === "ko" ? "en" : "ko"; localStorage.setItem(P + "lang", S.lang); applyI18n(); onLang?.(); };
  $("#soundBtn").onclick = () => { S.sound = !S.sound; localStorage.setItem(P + "sound", S.sound ? "on" : "off"); applyI18n(); if (S.sound) tone([[660, 0.08]]); };
  if (DEMO) { const b = $("#demoBadge"); if (b) b.hidden = false; }
  applyI18n();
}
