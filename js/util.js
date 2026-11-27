export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
export function myName() { return ls.get("ks:name") || ""; }

// Die Tage im Haus
export const DAYS = [
  { id: "2026-12-31", short: "Mi 31.12.", label: "Silvester, Mi 31.12." },
  { id: "2027-01-01", short: "Do 01.01.", label: "Neujahr, Do 01.01." },
  { id: "2027-01-02", short: "Fr 02.01.", label: "Fr 02.01." },
  { id: "2027-01-03", short: "Sa 03.01.", label: "Abreise, Sa 03.01." },
];
export const dayLabel = (id) => DAYS.find((d) => d.id === id)?.label || "egal";
export const dayShort = (id) => DAYS.find((d) => d.id === id)?.short || "";

/** Heutiger Tag, falls er im Zeitraum liegt, sonst der erste Tag. */
export function todayOrFirst() {
  const d = new Date();
  const id = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return DAYS.some((x) => x.id === id) ? id : DAYS[0].id;
}

export function dayOptions(selected, withAny = false) {
  return (withAny ? `<option value="">egal</option>` : "") +
    DAYS.map((d) => `<option value="${d.id}" ${d.id === selected ? "selected" : ""}>${d.label}</option>`).join("");
}

export function lines(text) { return String(text || "").split(/\n|,/).map((s) => s.trim()).filter(Boolean); }

export function fmtDuration(min) {
  min = Number(min) || 0;
  if (!min) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} Std${m ? " " + m + " Min" : ""}` : `${m} Min`;
}

export function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.append(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
}
