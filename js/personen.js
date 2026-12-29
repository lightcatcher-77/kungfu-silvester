// Personen: Namen in allen Sammlungen umbenennen, Doppel-Einträge finden und zusammenführen.
// Verweise auf Personen sind Namen (Text), deshalb muss beim Zusammenführen überall der Name ersetzt werden.
import { getList, set, update, remove } from "./store.js";

export const personId = (name) => (name || "").toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
export const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

// Felder mit Namen: single = ein Name, multi = Liste von Namen
export const FELDER = [
  { col: "ideen", single: ["organisator", "von"], multi: ["stimmen", "dagegen"] },
  { col: "programm", single: ["verantwortlich", "von"], multi: [] },
  { col: "mahlzeiten", single: ["von", "haupt"], multi: ["stimmen", "dagegen", "koeche"], plan: true },
  { col: "rezepte", single: ["von"], multi: ["stimmen", "dagegen"] },
  { col: "einkauf", single: ["wer", "von"], multi: [] },
  { col: "ausgaben", single: ["zahler", "von"], multi: ["fuer"] },
];

/** Ersetzt in allen Sammlungen den Namen alt durch neu. Gibt die Anzahl geänderter Dokumente zurück. */
export async function ersetzeName(alt, neu) {
  if (!alt || !neu || alt === neu) return 0;
  let n = 0;
  for (const f of FELDER) {
    const list = await getList(f.col);
    for (const d of list) {
      const patch = {};
      for (const k of f.single) if (d[k] === alt) patch[k] = neu;
      for (const k of f.multi) if (Array.isArray(d[k]) && d[k].includes(alt)) patch[k] = [...new Set(d[k].map((x) => (x === alt ? neu : x)))];
      if (f.plan && d.typ === "dienst" && d.plan) {
        let ch = false; const plan = {};
        for (const [tag, dienste] of Object.entries(d.plan)) {
          plan[tag] = {};
          for (const [id, arr] of Object.entries(dienste || {})) {
            if ((arr || []).includes(alt)) ch = true;
            plan[tag][id] = [...new Set((arr || []).map((x) => (x === alt ? neu : x)))];
          }
        }
        if (ch) patch.plan = plan;
      }
      if (Object.keys(patch).length) { await update(f.col, d.id, patch); n++; }
    }
  }
  return n;
}

/** Fügt Person quelle (Leute-Dokument) in Person ziel ein: Verweise umschreiben, Profile mischen, Quelle löschen. */
export async function zusammenfuehren(quelle, ziel) {
  const n = await ersetzeName(quelle.name, ziel.name);
  const frueher = [...new Set([...(ziel.fruehere || []), ...(quelle.fruehere || []), quelle.name])].filter((x) => x && x !== ziel.name);
  const allergien = [...new Set([ziel.allergien, quelle.allergien].filter(Boolean).flatMap((a) => a.split(",").map((x) => x.trim())).filter(Boolean))].join(", ");
  const strenger = { vegan: 2, vegetarisch: 1, alles: 0 };
  const ernaehrung = (strenger[quelle.ernaehrung] || 0) > (strenger[ziel.ernaehrung] || 0) ? quelle.ernaehrung : (ziel.ernaehrung || "alles");
  await set("leute", ziel.id, { name: ziel.name, ernaehrung, allergien, figur: ziel.figur || quelle.figur || "panda", dabei: true, fruehere: frueher, geschlecht: ziel.geschlecht || quelle.geschlecht || "" });
  if (quelle.id !== ziel.id) await remove("leute", quelle.id);
  return n;
}

/** Ähnliche Namen, die vermutlich dieselbe Person sind. Gibt Paare [a, b] zurück. */
export function doppelte(leute) {
  const l = leute.filter((p) => !p._marker && p.name);
  const out = [];
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = norm(l[i].name), b = norm(l[j].name);
    if (!a || !b) continue;
    const kurz = Math.min(a.length, b.length);
    if (a === b || (kurz >= 3 && (a.startsWith(b) || b.startsWith(a))) || (kurz >= 4 && dist(a, b) <= 1)) out.push([l[i], l[j]]);
  }
  return out;
}
function dist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Gehört dieser Name (z. B. von einem anderen Gerät) einer früheren Schreibweise? Gibt die Person zurück. */
export function findeAlias(leute, name) {
  const k = norm(name);
  return leute.find((p) => (p.fruehere || []).some((x) => norm(x) === k)) || null;
}
