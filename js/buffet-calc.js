// Buffet-Rechner für Frühstück und Mittagessen (Brot und Beläge):
// aus den Wünschen (Votes) werden Portionen und Einkaufsmengen.
//
// Sättigungsmodell:
//  - Jede Person hat pro Mahlzeit ein Budget von 1,0 (= angenehm satt).
//  - Das Budget wird gleichmäßig auf alles verteilt, wofür die Person gevotet hat
//    (und was an dem Tag angeboten wird).
//  - Jedes Gericht hat einen Sättigungswert: wie viel vom Budget eine Portion füllt
//    (z. B. Rührei aus 2 Eiern ≈ 0,30). Höchstens 1,0: eine Portion, die allein satt macht.
//  - Portionen pro Person = Budget-Anteil / Sättigungswert, höchstens MAXP pro Gericht.
//  - Wer noch nicht abgestimmt hat, bekommt von allem etwas (damit nichts fehlt).
//  - Zum Schluss kommen 10 % Reserve drauf. Männer und Frauen bekommen verschieden viel (saettigung.js); pro Tag zählt, wer da ist (Gäste nur an ihren Tagen).
//  - Tage, an denen der Essensplan ein warmes Gericht für die Mahlzeit hat, werden nicht eingerechnet.
import { schaetze } from "./saettigung-schaetzen.js";
import { bedarfVon, STANDARD } from "./saettigung.js";
import { MAX_FRUEH_MITTAG, isstFruehMittag, groupSize, istDa, mealsForDay, isBreakfast, isLunch } from "./food.js";

export const BUFFETS = {
  fruehstueck: { typ: "fruehstueck", wort: "Frühstück", route: "fruehstueck", days: ["2027-01-01", "2027-01-02", "2027-01-03"], match: isBreakfast },
  mittag: { typ: "mittag", wort: "Mittagessen", route: "mittag", days: ["2027-01-02", "2027-01-03"], match: isLunch },
};
export const MAXP = 3, RESERVE = 1.1, MIN_FILL = 0.8;
export const SAT_LEVELS = [
  { v: 0.12, label: "Snack (z. B. Obst)" },
  { v: 0.2, label: "klein" },
  { v: 0.3, label: "mittel" },
  { v: 0.4, label: "groß" },
  { v: 0.5, label: "sehr sättigend" },
  { v: 0.7, label: "fast eine ganze Mahlzeit" },
  { v: 1, label: "macht allein satt" },
];
export const SAT_MAX = 1, SAT_MIN = 0.05;
export const clampSat = (v) => Math.max(SAT_MIN, Math.min(SAT_MAX, Number(v) || 0.3));
export const satLabel = (v) => (SAT_LEVELS.reduce((a, b) => (Math.abs(b.v - v) < Math.abs(a.v - v) ? b : a)).label);

// Vorschläge zum Antippen: günstig, schnell, für 7 Personen. Zutaten pro Portion. sat ist nur der alte Festwert
// (Ersatz, wenn nicht geschätzt werden kann): gerechnet wird mit satVon, also im Vergleich zur Referenz.
export const PRESETS = {
  fruehstueck: [
    { name: "Rührei", sat: 0.3, zutaten: ["2 Eier", "10 g Butter", "20 ml Milch"] },
    { name: "Toast mit Nutella", sat: 0.3, zutaten: ["2 Scheiben Toast", "20 g Nutella"] },
    { name: "Brötchen mit Käse und Aufschnitt", sat: 0.3, zutaten: ["1 Brötchen", "10 g Butter", "30 g Käse", "30 g Wurst-Aufschnitt"] },
    { name: "Brötchen mit Nutella", sat: 0.25, zutaten: ["1 Brötchen", "20 g Nutella"] },
    { name: "Marmeladenbrot", sat: 0.25, zutaten: ["2 Scheiben Brot", "10 g Butter", "20 g Marmelade"] },
    { name: "Müsli mit Milch", sat: 0.3, zutaten: ["60 g Müsli", "150 ml Milch"] },
    { name: "Joghurt mit Obst", sat: 0.2, zutaten: ["150 g Joghurt", "80 g Obst"] },
    { name: "Porridge", sat: 0.3, zutaten: ["50 g Haferflocken", "200 ml Milch", "0.5 Banane", "10 g Honig"] },
    { name: "Haferflocken mit Skyr und Hafermilch", sat: 0.6, zutaten: ["60 g Haferflocken", "150 g Skyr", "150 ml Hafermilch", "80 g Obst"] },
    { name: "Overnight Oats", sat: 0.3, zutaten: ["50 g Haferflocken", "150 g Joghurt", "100 ml Milch", "80 g Obst"] },
    { name: "Pancakes", sat: 0.3, zutaten: ["40 g Mehl", "0.5 Eier", "70 ml Milch", "10 g Butter", "10 g Zucker"] },
    { name: "Omelett mit Käse", sat: 0.3, zutaten: ["2 Eier", "20 g Käse", "5 g Butter"] },
    { name: "Spiegelei auf Toast", sat: 0.25, zutaten: ["1 Eier", "1 Scheiben Toast", "5 g Butter"] },
    { name: "Würstchen und Speck", sat: 0.25, zutaten: ["1 Wiener Würstchen", "2 Scheiben Speck"] },
    { name: "Obstsalat", sat: 0.12, zutaten: ["150 g Obst"] },
    { name: "Croissant", sat: 0.25, zutaten: ["1 Croissant", "10 g Butter", "15 g Marmelade"] },
  ],
  mittag: [
    { name: "Brot mit Käse", sat: 0.3, zutaten: ["2 Scheiben Brot", "10 g Butter", "2 Scheiben Käse"] },
    { name: "Brot mit Wurst", sat: 0.3, zutaten: ["2 Scheiben Brot", "10 g Butter", "40 g Wurst-Aufschnitt"] },
    { name: "Brot mit Frischkäse und Gurke", sat: 0.3, zutaten: ["2 Scheiben Brot", "30 g Frischkäse", "40 g Gurke"] },
    { name: "Brötchen mit Käse und Tomate", sat: 0.3, zutaten: ["1 Brötchen", "10 g Butter", "30 g Käse", "40 g Tomaten"] },
    { name: "Brötchen mit Ei", sat: 0.3, zutaten: ["1 Brötchen", "1 Eier", "10 g Butter"] },
    { name: "Brot mit Hummus", sat: 0.25, zutaten: ["2 Scheiben Brot", "40 g Hummus", "30 g Gurke"] },
    { name: "Baguette mit Mozzarella und Tomate", sat: 0.35, zutaten: ["0.25 Baguette", "50 g Mozzarella", "50 g Tomaten"] },
    { name: "Wrap mit Gemüse und Frischkäse", sat: 0.3, zutaten: ["1 Wrap", "30 g Frischkäse", "60 g Gemüse"] },
    { name: "Brot mit Aufstrich und Marmelade", sat: 0.2, zutaten: ["2 Scheiben Brot", "10 g Butter", "20 g Marmelade"] },
    { name: "Gemüsesticks mit Dip", sat: 0.12, zutaten: ["80 g Gemüse", "30 g Quark"] },
    { name: "Obst", sat: 0.12, zutaten: ["150 g Obst"] },
    { name: "Reste vom Vortag", sat: 0.35, zutaten: [] },
  ],
};

/** Steht die Sättigung auf „automatisch“? Ältere Vorschläge mit unverändertem Festwert zählen auch als automatisch. */
export const istSatAuto = (i) => i.satAuto ?? (i.sat == null || Object.values(PRESETS).flat().some((p) => p.name === i.name && p.sat === Number(i.sat)));
/** Sättigung einer Portion im Vergleich zur Referenz: geschätzt aus den Zutaten oder selbst eingestellt. */
export const satVon = (i) => { const s = istSatAuto(i) ? schaetze(i.zutaten) : null; return clampSat(s ?? i.sat); };

/** Tage, die für die Mahlzeit gerechnet werden: Slot vorhanden und ohne warmes Gericht im Essensplan. */
export function tageStatus(kind, stored) {
  const cfg = BUFFETS[kind];
  return cfg.days.map((day) => {
    const m = mealsForDay(day, stored).find((x) => cfg.match(x.art));
    if (!m) return { day, status: "keins" };
    if (m.selbst) return { day, status: "selbst", id: m.id };
    if (m.gericht || m.rezeptId) return { day, status: "gericht", gericht: m.gericht || "Gericht aus dem Essensplan" };
    return { day, status: "buffet", id: m.id };
  });
}
export const aktiveTage = (kind, stored) => tageStatus(kind, stored).filter((t) => t.status === "buffet").map((t) => t.day);

/** Alle Personen am Tag (ohne Tag: an irgendeinem Tag): eingetragene Leute + Abstimmende, aufgefüllt auf die Gruppengröße. */
export function personsFor(items, leute, tag = null, morgens) {
  const names = [];
  const add = (n) => { if (n && !names.includes(n)) names.push(n); };
  const da = (n) => { const p = leute.find((x) => x.name === n) || { name: n }; return isstFruehMittag(p) && istDa(p, tag, morgens); };
  leute.filter((p) => !p._marker && p.dabei !== false && isstFruehMittag(p) && istDa(p, tag, morgens)).forEach((p) => add(p.name));
  items.forEach((i) => { (i.stimmen || []).filter(da).forEach(add); (i.dagegen || []).filter(da).forEach(add); });
  const voted = (n) => items.some((i) => (i.stimmen || []).includes(n) || (i.dagegen || []).includes(n));
  const list = names.map((n) => ({ name: n, alles: !voted(n) }));
  const size = tag ? groupSize(tag, morgens === undefined ? undefined : morgens ? "Frühstück" : "Mittagessen") : MAX_FRUEH_MITTAG;
  for (let k = list.length; k < size; k++) list.push({ name: `Platz ${k + 1}`, alles: true, offen: true });
  return list;
}

/** Rechnet Portionen pro Tag und Zutaten insgesamt. items: Wünsche mit {id,name,zutaten,sat,tage,stimmen}. */
/** kind: "fruehstueck" oder "mittag" (Mittag zählt „nur morgens“-Gäste nicht mit). */
/** f: Faktoren aus saettigung.js, wie satt 1 Portion Männer und Frauen macht. */
export function berechne(items, leute, days, kind, f = STANDARD) {
  const morgens = kind ? kind === "fruehstueck" : undefined;
  const persons = personsFor(items, leute);
  const tage = {};
  const zutaten = new Map();
  for (const day of days) {
    const heute = items.filter((i) => (i.tage?.length ? i.tage : days).includes(day));
    if (!heute.length) continue;
    const rows = new Map(heute.map((i) => [i.id, { item: i, portionen: 0, esser: 0 }]));
    const hinweise = [];
    const leuteHeute = personsFor(items, leute, day, morgens);
    for (const p of leuteHeute) {
      const nein = (i) => (i.dagegen || []).includes(p.name);
      // Daumen runter: für dieses Lebensmittel nicht mitgezählt
      const erlaubt = heute.filter((i) => !nein(i));
      if (!erlaubt.length) continue; // hat alles abgelehnt
      let liked = p.alles ? erlaubt : erlaubt.filter((i) => (i.stimmen || []).includes(p.name));
      if (!liked.length) liked = erlaubt; // hat nur Dinge gewählt, die an diesem Tag fehlen
      const share = 1 / liked.length, mal = bedarfVon(p.name, leute, f);
      let fill = 0;
      for (const i of liked) {
        const sat = satVon(i);
        const n = Math.min(share / sat, MAXP);
        const r = rows.get(i.id); r.portionen += n * mal; r.esser += 1; fill += n * sat;
      }
      if (fill < MIN_FILL) hinweise.push({ name: p.name, fill });
    }
    const out = [...rows.values()].map((r) => ({ ...r, portionen: r.portionen * RESERVE }));
    tage[day] = { rows: out, hinweise, personen: leuteHeute.length };
    for (const r of out) for (const z of r.item.zutaten || []) {
      const key = (z.name || "").toLowerCase() + "|" + (z.einheit || "");
      const e = zutaten.get(key) || { name: z.name, einheit: z.einheit || "", kategorie: z.kategorie, menge: 0, fuer: [] };
      e.menge += (z.menge || 0) * r.portionen;
      if (!e.fuer.includes(r.item.name)) e.fuer.push(r.item.name);
      zutaten.set(key, e);
    }
  }
  return { persons, tage, zutaten: [...zutaten.values()] };
}
