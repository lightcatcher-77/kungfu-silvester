// Dienste (Spülen, Putzen, Vorbereiten ...): Definition, faire Verteilung und Hilfsfunktionen.
// Der Plan liegt als ein Dokument in der Sammlung "mahlzeiten" (typ: "dienst"), so passen die Firestore-Regeln weiter:
//   { typ: "dienst", plan: { "<tag>": { "<dienstId>": ["Name", ...] } } }
import { mealsForDay, isBreakfast, isLunch, buffetKind, isMitbring, isstFruehMittag } from "./food.js";
import { teamVon } from "./verantwortung.js";

export const PLAN_ID = "dienste-plan";
const ALLE = ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];

// anker: zu welcher Mahlzeit die Zeit gehört, off: Minuten Versatz zum Beginn der Mahlzeit, sonst feste Zeit
export const DIENSTE = [
  { id: "fruehstueck", name: "Frühstück vorbereiten", icon: "coffee", morgens: true, n: 2, last: 2, tage: ["2027-01-01", "2027-01-02", "2027-01-03"], anker: isBreakfast, off: -30, dauer: 30, vorb: true, standardzeit: "09:30", hinweis: "Tisch decken, Brot und Beläge, Kaffee und Tee" },
  { id: "mittag", name: "Mittagessen vorbereiten", icon: "sandwich", n: 2, last: 2, tage: ["2027-01-02", "2027-01-03"], anker: isLunch, off: -30, dauer: 30, vorb: true, standardzeit: "12:30", hinweis: "Tisch decken, Brot und Beläge, Reste aufwärmen" },
  { id: "spuelen", name: "Spülen", icon: "droplets", n: 2, last: 2, tage: ALLE, anker: (a) => /abendessen/i.test(a), fallback: isLunch, off: 60, dauer: 45, hinweis: "Wer kocht, spült nicht" },
  { id: "kueche", name: "Küche aufräumen", icon: "sparkles", n: 1, last: 1, tage: ALLE, anker: (a) => /abendessen/i.test(a), fallback: isLunch, off: 60, dauer: 30, hinweis: "Arbeitsflächen, Boden, Geschirrtücher" },
  { id: "muell", name: "Müll rausbringen", icon: "trash-2", morgens: true, n: 1, last: 1, tage: ALLE, zeit: "10:00", dauer: 15, hinweis: "Restmüll, Papier, Glas und Pfand" },
  { id: "bad", name: "Bad und Klo putzen", icon: "bath", morgens: true, n: 1, last: 2, tage: ["2027-01-01", "2027-01-02", "2027-01-03"], zeit: "10:30", dauer: 30, hinweis: "Waschbecken, Klo, Handtücher" },
  { id: "aufbau", name: "Aufbau und Deko", icon: "party-popper", n: 2, last: 2, tage: ["2026-12-31"], zeit: "16:00", dauer: 90, hinweis: "Tisch, Deko, Getränke kalt stellen" },
  { id: "abbau", name: "Abbau und Endputz", icon: "broom", n: 3, last: 3, tage: ["2027-01-03"], zeit: "15:00", dauer: 90, hinweis: "Alle zusammen: aufräumen, Müll, Rückgabe" },
];

const toMin = (z) => { const [h, m] = z.split(":").map(Number); return (h < 3 ? h + 24 : h) * 60 + m; };
const fromMin = (t) => { t = ((t % 1440) + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

/** Vorbereitungs-Dienst entfällt, wenn die Mahlzeit an dem Tag nicht zentral ist (jeder macht selbst, z. B. Frühstück 01.01.). */
export const entfaellt = (d, tag, stored) => !!d.vorb && mealsForDay(tag, stored).some((m) => d.anker(m.art) && m.selbst);

/** Buffet-Mahlzeit (Frühstück/Mittag ohne warmes Gericht), zu der ein Vorbereitungs-Dienst gehört. */
const buffetsFuer = (d, tag, stored) => (d.vorb ? mealsForDay(tag, stored).filter((x) => d.anker(x.art) && !x.gericht && !x.rezeptId && !x.selbst) : []);
/** Team aus dem Essensplan (Hauptverantwortlich + „Ich mache mit“) für einen Vorbereitungs-Dienst. */
export const teamFuer = (d, tag, stored) => [...new Set(buffetsFuer(d, tag, stored).flatMap(teamVon))];
/** Ist das Team aus dem Essensplan groß genug, übernimmt es den Vorbereitungs-Dienst; dann wird dafür niemand gewürfelt. */
export const teamUebernimmt = (d, tag, stored) => !!d.vorb && teamFuer(d, tag, stored).length >= d.n;
const zaehltNicht = (d, tag, stored) => entfaellt(d, tag, stored) || teamUebernimmt(d, tag, stored);

export const planDoc = (stored) => stored.find((d) => d.id === PLAN_ID || d.typ === "dienst") || null;

/** Dienste eines Tages mit Uhrzeit und eingeteilten Personen. */
export function diensteFuerTag(tag, stored) {
  const plan = planDoc(stored)?.plan?.[tag] || {};
  const alle = mealsForDay(tag, stored);
  return DIENSTE.filter((d) => d.tage.includes(tag) && !entfaellt(d, tag, stored)).map((d) => {
    let zeit = d.zeit;
    const anker = d.anker && (alle.find((x) => x.zeit && d.anker(x.art)) || (d.fallback && alle.find((x) => x.zeit && d.fallback(x.art))));
    if (!zeit && anker) zeit = fromMin(toMin(anker.zeit) + d.off);
    // Mahlzeit ohne Uhrzeit (z. B. Zeit im Essensplan gelöscht): mit der Standardzeit rechnen, damit der Block nicht verschwindet
    if (!zeit && d.standardzeit) zeit = fromMin(toMin(d.standardzeit) + d.off);
    // Wer im Essensplan bei Frühstück/Mittag (Buffet) hauptverantwortlich ist oder mitmacht, bereitet vor.
    // Sind das genug Leute für den Dienst, übernehmen sie ihn ganz (team: true), sonst kommen sie zu den Gewürfelten dazu.
    const team = teamFuer(d, tag, stored);
    if (teamUebernimmt(d, tag, stored)) return { ...d, tag, zeit: zeit || "", start: zeit ? toMin(zeit) : null, namen: team, helfer: [], team: true };
    const helfer = team.filter((n) => !(plan[d.id] || []).includes(n));
    return { ...d, tag, zeit: zeit || "", start: zeit ? toMin(zeit) : null, namen: plan[d.id] || [], helfer };
  });
}

export const meineDienste = (name, stored) => ALLE.flatMap((t) => diensteFuerTag(t, stored).filter((d) => d.namen.includes(name) || d.helfer.includes(name)));

/** Fairness: Aufwand (Anzahl Personen-Slots, Dauer als Gewicht) pro Person. */
export function aufwand(plan, namen, stored = []) {
  const m = Object.fromEntries(namen.map((n) => [n, { anzahl: 0, minuten: 0 }]));
  for (const [tag, ds] of Object.entries(plan || {})) for (const [id, arr] of Object.entries(ds)) {
    const def = DIENSTE.find((d) => d.id === id); if (!def || zaehltNicht(def, tag, stored)) continue;
    for (const n of arr) { (m[n] ||= { anzahl: 0, minuten: 0 }); m[n].anzahl++; m[n].minuten += def.dauer; }
  }
  return m;
}

/** Verteilt alle Dienste fair auf die Personen. Niemand doppelt im selben Dienst am Tag, möglichst gleiche Last. */
export function wuerfeln(namen, stored, nurTag = null, alt = {}, anwesend = () => true) {
  const leute = [...namen];
  const plan = {};
  for (const [t, v] of Object.entries(alt || {})) plan[t] = { ...v };
  if (!leute.length) return plan;
  const last = Object.fromEntries(leute.map((n) => [n, 0]));
  const proDienst = Object.fromEntries(leute.map((n) => [n, {}]));
  // bestehende Tage (die nicht neu gewürfelt werden) zählen mit
  for (const [t, ds] of Object.entries(plan)) {
    if (nurTag && t === nurTag) continue;
    for (const [id, arr] of Object.entries(ds)) for (const n of arr) if (last[n] !== undefined && !zaehltNicht(DIENSTE.find((d) => d.id === id) || {}, t, stored)) {
      const def = DIENSTE.find((d) => d.id === id); last[n] += def?.dauer || 30; proDienst[n][id] = (proDienst[n][id] || 0) + 1;
    }
  }
  if (nurTag) delete plan[nurTag];
  for (const tag of ALLE) {
    if (nurTag && tag !== nurTag) continue;
    const koeche = new Set(mealsForDay(tag, stored).filter((m) => /abendessen/i.test(m.art)).flatMap(teamVon));
    const heute = Object.fromEntries(leute.map((n) => [n, 0]));
    plan[tag] = {};
    const slots = DIENSTE.filter((d) => d.tage.includes(tag) && !zaehltNicht(d, tag, stored)).sort((a, b) => b.n - a.n);
    for (const d of slots) {
      // Gäste nur an ihren Tagen (bzw. nur morgens); wer bei Frühstück/Mittag nicht mitisst, bereitet es auch nicht vor
      const da = leute.filter((n) => anwesend(n, tag, !!d.morgens) && (!["fruehstueck", "mittag"].includes(d.id) || isstFruehMittag({ name: n })));
      const nn = Math.min(d.n, da.length), gewaehlt = [];
      for (let k = 0; k < nn; k++) {
        const cand = da.filter((n) => !gewaehlt.includes(n)).map((n) => ({
          n, s: last[n] + heute[n] * 90 + (proDienst[n][d.id] || 0) * 20 + (d.id === "spuelen" && koeche.has(n) ? 400 : 0) + Math.random() * 15,
        })).sort((a, b) => a.s - b.s);
        const w = cand[0].n; gewaehlt.push(w); last[w] += d.dauer; heute[w]++; proDienst[w][d.id] = (proDienst[w][d.id] || 0) + 1;
      }
      plan[tag][d.id] = gewaehlt;
    }
  }
  return plan;
}

export const KOCHDAUER_STANDARD = 45, KOCH_PUFFER = 15;

/** Koch-Blöcke: Zubereitungsdauer (aus dem Rezept, sonst Standard) plus Puffer vor der Essenszeit, für die Köche der Mahlzeit.
 *  Buffet-Mahlzeiten (Frühstück, Mittag ohne warmes Gericht) haben stattdessen den Vorbereitungs-Dienst. */
export function kochBloecke(tag, stored, rezepte = []) {
  return mealsForDay(tag, stored).filter((m) => m.zeit && teamVon(m).length).filter((m) => !(buffetKind(m.art) && !m.gericht && !m.rezeptId) && !isMitbring(m)).map((m) => {
    const r = rezepte.find((x) => x.id === m.rezeptId);
    const dauer = (Number(r?.dauer) || KOCHDAUER_STANDARD) + KOCH_PUFFER;
    const ende = toMin(m.zeit);
    return { tag, art: m.art, gericht: m.gericht || r?.name || "", namen: teamVon(m), start: ende - dauer, dauer, ende, kochen: dauer - KOCH_PUFFER };
  });
}
