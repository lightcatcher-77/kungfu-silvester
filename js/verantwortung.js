// Verantwortung pro Mahlzeit: genau eine Person ist hauptverantwortlich (Feld "haupt"),
// dazu machen mindestens eine Person mit (Feld "koeche", „Ich mache mit“).
// Ziel (Daniel, 13.12.): Jede der 7 Dauergäste ist bei einer Mahlzeit hauptverantwortlich und hilft bei einer anderen mit.
// Snacks (Mitternachtssnack, Snacks) und Mahlzeiten, die jeder selbst macht, brauchen keine Verantwortung.
import { allMeals, isMitbring, buffetKind, GAESTE, MITBRING, istDa } from "./food.js";

export const MIN_HELFER = 1;
export const isSnack = (m) => /snack/i.test(m?.art || "");
/** Braucht die Mahlzeit eine Hauptverantwortung? Nicht bei Snacks und nicht, wenn jeder selbst macht. */
export const brauchtHaupt = (m) => !!m && !isSnack(m) && !m.selbst && !m.ausgeblendet && !m.typ;
/** Wer mitmacht (ohne die Hauptperson). */
export const helferVon = (m) => (m?.koeche || []).filter((n) => n && n !== m.haupt);
/** Alle, die bei der Mahlzeit anpacken: Hauptperson zuerst, dann Helfer. */
export const teamVon = (m) => [...new Set([m?.haupt, ...(m?.koeche || [])].filter(Boolean))];
/** Was „hauptverantwortlich“ bei dieser Mahlzeit heißt (kurz, für die Karte). */
export function hauptRolle(m) {
  if (isMitbring(m)) return "koordiniert das Buffet: Aufbau, Überblick, was noch fehlt";
  if (buffetKind(m.art) && !m.gericht && !m.rezeptId) return "hat das Buffet im Blick: Wünsche, Einkauf, Vorbereitung";
  return "leitet die Küche und kocht";
}
/** Alle Mahlzeiten mit Hauptverantwortung, in zeitlicher Reihenfolge. */
export const verantwortungsMahlzeiten = (stored) => allMeals(stored).filter(brauchtHaupt);

const pid = (n) => (n || "").toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
/** Nur diese Personen dürfen andere für Mahlzeiten einteilen (Daniel, 29.12.). Sich selbst eintragen dürfen alle. */
const EINTEILER = ["daniel", "ester"];
export const darfEinteilen = (name) => EINTEILER.includes(pid(name));

/** Die Dauergäste: alle in Leute, die nicht nur an einzelnen Tagen da sind (also nicht Rara und Mike). */
export const dauergaeste = (leute) => leute.filter((p) => !p._marker && p.name && p.dabei !== false
  && !GAESTE.some((g) => pid(g.name) === pid(p.name)) && !(Array.isArray(p.tage) && p.tage.length))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Gäste am Silvesterabend (Rara und Mike): bringen etwas fürs Buffet mit, haben sonst keine Punkte auf der Checkliste. */
export const buffetGaeste = (leute) => leute.filter((p) => !p._marker && p.name && p.dabei !== false
  && GAESTE.some((g) => pid(g.name) === pid(p.name)) && istDa(p, MITBRING.tag))
  .sort((a, b) => a.name.localeCompare(b.name));
/** Ist das Mitbring-Buffet an Silvester an? (Im Essensplan abschaltbar.) */
export const buffetAn = (stored) => allMeals(stored).some(isMitbring);

/** Programmpunkte, die die Person vorgeschlagen hat: eigene Ideen und direkt angelegte Programmpunkte. */
export const vorschlaegeVon = (name, ideen, programm) => [
  ...ideen.filter((i) => !i._marker && i.von === name),
  ...programm.filter((p) => !p._marker && p.von === name && !p.ideeId),
];

/** Checkliste einer Person. */
export function checkliste(name, { ideen = [], programm = [], mahlzeiten = [] }) {
  const meals = verantwortungsMahlzeiten(mahlzeiten);
  const vorschlaege = vorschlaegeVon(name, ideen, programm);
  const haupt = meals.filter((m) => m.haupt === name);
  const hilft = meals.filter((m) => helferVon(m).includes(name));
  const bringt = mahlzeiten.filter((m) => m.typ === "mitbring" && m.von === name);
  // Abgestimmt = mindestens ein Daumen hoch: Nur danach wird für die Person eingekauft (siehe buffet-calc.js)
  const stimmen = (kind) => mahlzeiten.filter((m) => m.typ === kind && (m.stimmen || []).includes(name));
  return { vorschlaege, haupt, hilft, fruehstueck: stimmen("fruehstueck"), mittag: stimmen("mittag"), bringt };
}
