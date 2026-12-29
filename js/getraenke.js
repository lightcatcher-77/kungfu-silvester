// Getränkeplanung: Hier zählt nicht die Sättigung, sondern wie viel jede Person am Tag trinkt.
// Menge pro Tag = Leute, die es trinken × Tassen/Gläser pro Tag × Menge pro Tasse, dazu etwas Reserve.
//  - Daumen hoch = trinkt mit, Daumen runter = trinkt nicht mit, ohne Angabe = trinkt mit.
//  - Sorten für den Kaffee (Milch, Hafermilch ...) gehen ohne Daumen: Geplant wird mit einer festen Zahl Kaffeetrinker
//    (Daniel, 29.12.: 5 von 7, änderbar). Sie teilen sich gleichmäßig auf die Sorten auf. Hat eine Sorte eine feste
//    Personenzahl, bekommen die anderen Sorten den Rest.
//  - Männer und Frauen zählen hier gleich.
// Gespeichert in der Sammlung "mahlzeiten" (typ "getraenk", ohne Feld "tag"), damit die Firestore-Regeln weiter passen.
import { DAYS } from "./util.js";
import { groupSize, istDa, guessCategory } from "./food.js";

export const TYP = "getraenk";
export const RESERVE = 1.1;
export const KAFFEE_ID = "kaffee-plan", KAFFEE_STANDARD = 5;
/** Wie viele Leute trinken Kaffee? Dokument "kaffee-plan" (typ "kaffee", Feld personen) in "mahlzeiten". */
export const kaffeeTrinker = (stored = []) => { const n = stored.find((d) => d.id === KAFFEE_ID)?.personen; return n == null ? KAFFEE_STANDARD : Math.max(0, Number(n) || 0); };
const ALLE = DAYS.map((d) => d.id);
const SILVESTER = [ALLE[0]];

// Stehen von Anfang an auf der Liste. Gespeichert wird erst, wenn jemand etwas daran ändert.
export const STANDARD = [
  { id: "getraenk-milch", name: "Milch", kaffee: true, anzahl: 2, menge: 60, einheit: "ml", packung: 1000 },
  { id: "getraenk-hafermilch", name: "Hafermilch", kaffee: true, anzahl: 2, menge: 60, einheit: "ml", packung: 1000 },
].map((g) => ({ ...g, typ: TYP, tage: ALLE }));

// Vorschläge zum Antippen
export const VORSCHLAEGE = [
  { name: "Kaffeepulver", personen: KAFFEE_STANDARD, anzahl: 2, menge: 8, einheit: "g", packung: 500 },
  { name: "Teebeutel", anzahl: 1, menge: 1, einheit: "" },
  { name: "Mineralwasser", anzahl: 6, menge: 250, einheit: "ml", packung: 1500 },
  { name: "Orangensaft", anzahl: 1, menge: 200, einheit: "ml", packung: 1000 },
  { name: "Cola", anzahl: 1, menge: 300, einheit: "ml", packung: 1500 },
  { name: "Bier", anzahl: 2, menge: 500, einheit: "ml", packung: 500 },
  { name: "Sekt", anzahl: 2, menge: 100, einheit: "ml", packung: 750, tage: SILVESTER },
  { name: "Alkoholfreier Sekt", anzahl: 1, menge: 100, einheit: "ml", packung: 750, tage: SILVESTER },
];

/** Alle Getränke: Standard plus gespeicherte, entfernte fallen weg. */
export function getraenkeVon(stored = []) {
  const byId = new Map(stored.filter((d) => d.typ === TYP).map((d) => [d.id, d]));
  const std = STANDARD.map((s) => ({ ...s, ...(byId.get(s.id) || {}) }));
  const rest = [...byId.values()].filter((d) => !STANDARD.some((s) => s.id === d.id)).sort((a, b) => (a.erstellt || 0) - (b.erstellt || 0));
  return [...std, ...rest].filter((g) => !g.ausgeblendet);
}
export const tageVonGetraenk = (g) => (g.tage?.length ? g.tage : ALLE);
export const kategorieVon = (g) => (/milch|drink|sahne/i.test(g.name) ? "Kühlregal" : guessCategory(g.name) === "Vorrat" ? "Vorrat" : "Getränke");

/** Wer ist am Tag da? Eingetragene Leute, aufgefüllt mit namenlosen Plätzen bis zur Gruppengröße. */
function leuteAm(leute, tag) {
  const names = [...new Set(leute.filter((p) => !p._marker && p.name && p.dabei !== false && istDa(p, tag)).map((p) => p.name))];
  for (let k = names.length; k < groupSize(tag); k++) names.push(null);
  return names;
}
const sagt = (g, feld, n) => n !== null && (g[feld] || []).includes(n);

/** Wie viele Leute trinken das am Tag? (Kaffee-Sorten anteilig, deshalb auch halbe) kaffee = Zahl der Kaffeetrinker */
export function trinkerAm(g, alle, leute, tag, kaffee = KAFFEE_STANDARD) {
  if (!tageVonGetraenk(g).includes(tag)) return 0;
  const da = leuteAm(leute, tag);
  if (Number(g.personen) > 0) return Math.min(Number(g.personen), da.length);
  if (g.kaffee) {
    const sorten = alle.filter((x) => x.kaffee && tageVonGetraenk(x).includes(tag)), fest = sorten.filter((x) => Number(x.personen) > 0);
    const rest = Math.min(kaffee, da.length) - fest.reduce((a, x) => a + Number(x.personen), 0);
    return Math.max(0, rest) / (sorten.length - fest.length);
  }
  return da.filter((p) => !sagt(g, "dagegen", p)).length;
}

/** Bedarf je Tag: [{ tag, personen, menge }], menge in der Einheit des Getränks, mit Reserve. */
export function bedarfProTag(g, alle, leute, kaffee) {
  return ALLE.map((tag) => { const personen = trinkerAm(g, alle, leute, tag, kaffee); return { tag, personen, menge: personen * (Number(g.anzahl) || 0) * (Number(g.menge) || 0) * RESERVE }; })
    .filter((t) => t.menge > 0);
}

/** "3 × 1 l": wie viele Packungen für die Menge nötig sind. */
export function packungen(menge, packung, einheit) {
  const p = Number(packung); if (!(p > 0) || !(menge > 0)) return "";
  const gross = p >= 1000 && einheit !== "";
  const txt = gross ? `${String(p / 1000).replace(".", ",")} ${einheit === "g" ? "kg" : "l"}` : `${String(p).replace(".", ",")} ${einheit || "Stück"}`;
  return `${Math.max(1, Math.ceil(menge / p - 0.02))} × ${txt}`;
}
