import { initStore, isDemo } from "./store.js";
import { startFireworks, burst } from "./fireworks.js";

const NEW_YEAR = new Date(2027, 0, 1, 0, 0, 0); // Mitternacht, Ortszeit
const $view = document.getElementById("view");
const $who = document.getElementById("who");

// ---------- Hilfen ----------
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------- Gruppen-Code aus dem geheimen Link ----------
function getGroup() {
  const url = new URL(location.href);
  let g = url.searchParams.get("g");
  if (g) { ls.set("ks:group", g); return g; }
  g = ls.get("ks:group");
  if (g) { url.searchParams.set("g", g); history.replaceState(null, "", url); }
  return g;
}
function newGroupCode() {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
export function shareLink() { return location.origin + location.pathname + "?g=" + encodeURIComponent(group); }

// ---------- Name ----------
export function myName() { return ls.get("ks:name") || ""; }
function askName(force = false) {
  return new Promise((resolve) => {
    if (myName() && !force) return resolve(myName());
    const dlg = document.getElementById("name-dialog");
    const input = document.getElementById("name-input");
    input.value = myName();
    dlg.showModal();
    dlg.addEventListener("close", () => {
      const v = input.value.trim();
      if (v) ls.set("ks:name", v);
      if (!myName()) return dlg.showModal();
      showWho(); resolve(myName()); route();
    }, { once: true });
  });
}
function showWho() {
  $who.hidden = !myName();
  $who.textContent = "🥋 " + myName();
}
$who.addEventListener("click", () => askName(true));

// ---------- Seiten ----------
const pages = {
  start: renderStart,
  ideen: soon("Ideen", "💡", "Hier sammelt die Gang Programmideen und stimmt mit Daumen hoch ab.", 2),
  programm: soon("Programm", "📜", "Der feste Tagesplan vom 31.12. bis 03.01. als Zeitleiste.", 2),
  essen: soon("Essensplan", "🥟", "Alle Mahlzeiten mit Köchen, Rezepten und Portionen.", 3),
  mehr: renderMore,
  rezepte: soon("Rezepte", "📖", "Rezeptsammlung mit automatischer Mengenumrechnung.", 3),
  einkauf: soon("Einkaufsliste", "🛒", "Entsteht automatisch aus den Rezepten, abhakbar mit Zuständigen.", 4),
  kosten: soon("Kosten", "💰", "Wer hat was bezahlt, und wer überweist wem.", 4),
  leute: soon("Leute", "🐼", "Wer ist dabei, wer isst vegetarisch, wer hat Allergien.", 3),
};
let cleanup = null;

function route() {
  const name = (location.hash.slice(1) || "start").split("/")[0];
  const page = pages[name] || pages.start;
  if (cleanup) { cleanup(); cleanup = null; }
  const active = ["rezepte", "einkauf", "kosten", "leute"].includes(name) ? "mehr" : name;
  document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("active", a.dataset.route === active));
  const banner = isDemo() ? `<div class="banner">Demo-Modus: Firebase ist noch nicht verbunden, Einträge bleiben nur in diesem Browser.</div>` : "";
  $view.innerHTML = banner;
  const wrap = document.createElement("div");
  $view.append(wrap);
  cleanup = page(wrap) || null;
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

function soon(title, ico, text, etappe) {
  return (el) => {
    el.innerHTML = `
      <h1>${ico} ${title}</h1>
      <div class="card empty">
        <span class="cookie">🥠</span>
        <p>${text}</p>
        <p><small>Kommt in Etappe ${etappe}. Der Meister übt noch.</small></p>
      </div>`;
  };
}

function renderStart(el) {
  el.innerHTML = `
    <section class="card gold hero">
      <img src="img/panda.svg" alt="Panda-Maskottchen der Kungfu Gang">
      <h1 id="cd-title">Countdown bis 2027</h1>
      <div class="countdown" id="cd">
        <div><b id="cd-d">0</b><span>Tage</span></div>
        <div><b id="cd-h">0</b><span>Std</span></div>
        <div><b id="cd-m">0</b><span>Min</span></div>
        <div><b id="cd-s">0</b><span>Sek</span></div>
      </div>
      <p class="muted" id="cd-sub">31.12. bis 03.01., die Gang im Haus</p>
    </section>
    <div class="grid2">
      <a class="tile" href="#ideen"><span class="ico">💡</span><b>Ideen</b><small>Vorschlagen und abstimmen</small></a>
      <a class="tile" href="#programm"><span class="ico">📜</span><b>Programm</b><small>Was läuft wann</small></a>
      <a class="tile" href="#essen"><span class="ico">🥟</span><b>Essensplan</b><small>Alle Mahlzeiten</small></a>
      <a class="tile" href="#einkauf"><span class="ico">🛒</span><b>Einkauf</b><small>Wer kauft was</small></a>
    </div>`;
  const pad = (n) => String(n).padStart(2, "0");
  let celebrated = false;
  const tick = () => {
    const ms = NEW_YEAR - Date.now();
    if (ms <= 0) {
      el.querySelector("#cd").hidden = true;
      el.querySelector("#cd-title").textContent = "Frohes neues Jahr, Kungfu Gang! 🎆";
      if (!celebrated) { celebrated = true; startFireworks(true); }
      return;
    }
    const s = Math.floor(ms / 1000);
    el.querySelector("#cd-d").textContent = Math.floor(s / 86400);
    el.querySelector("#cd-h").textContent = pad(Math.floor(s / 3600) % 24);
    el.querySelector("#cd-m").textContent = pad(Math.floor(s / 60) % 60);
    el.querySelector("#cd-s").textContent = pad(s % 60);
  };
  tick();
  const t = setInterval(tick, 1000);
  el.querySelector(".hero img").addEventListener("click", (e) => burst(e.clientX, e.clientY));
  return () => clearInterval(t);
}

function renderMore(el) {
  el.innerHTML = `
    <h1>🎋 Mehr</h1>
    <div class="grid2">
      <a class="tile" href="#rezepte"><span class="ico">📖</span><b>Rezepte</b><small>Sammlung</small></a>
      <a class="tile" href="#einkauf"><span class="ico">🛒</span><b>Einkauf</b><small>Liste</small></a>
      <a class="tile" href="#kosten"><span class="ico">💰</span><b>Kosten</b><small>Aufteilen</small></a>
      <a class="tile" href="#leute"><span class="ico">🐼</span><b>Leute</b><small>Wer ist dabei</small></a>
    </div>
    <section class="card" style="margin-top:14px">
      <h3>Geheimer Gruppen-Link</h3>
      <p class="muted">Nur wer diesen Link hat, sieht eure Daten. Teil ihn nur in der Gruppe.</p>
      <input id="share" readonly value="${esc(shareLink())}">
      <p style="margin-top:10px"><button class="btn primary block" id="copy" type="button">Link kopieren</button></p>
    </section>
    <section class="card">
      <h3>Dein Name</h3>
      <p class="muted">Du bist als <b>${esc(myName())}</b> unterwegs.</p>
      <button class="btn block" id="rename" type="button">Namen ändern</button>
    </section>`;
  el.querySelector("#copy").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(shareLink()); e.target.textContent = "Kopiert ✓"; }
    catch { el.querySelector("#share").select(); }
  });
  el.querySelector("#rename").addEventListener("click", () => askName(true));
}

function renderNoGroup() {
  $view.innerHTML = `
    <section class="card gold hero">
      <img src="img/panda.svg" alt="">
      <h1>Halt, wer da?</h1>
      <p>Diese Seite öffnet sich nur über den geheimen Link der Kungfu Gang. Frag in der Gruppe danach.</p>
      <p><button class="btn" id="new-group" type="button">Neue Gruppe starten</button></p>
    </section>`;
  document.querySelector(".tabbar").hidden = true;
  document.getElementById("new-group").addEventListener("click", () => {
    location.href = location.pathname + "?g=" + newGroupCode();
  });
}

// ---------- Start ----------
const group = getGroup();
startFireworks(false);
if (!group) {
  renderNoGroup();
} else {
  try { await initStore(group); }
  catch (err) { console.error(err); $view.innerHTML = `<div class="banner">Verbindung zur Datenbank fehlgeschlagen. Bitte Seite neu laden.</div>`; }
  showWho();
  route();
  await askName();
}
