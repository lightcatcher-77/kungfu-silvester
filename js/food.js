// Gemeinsame Logik für Leute, Rezepte, Essensplan und Einkauf
import { DAYS } from "./util.js";

export const DIETS = { alles: "isst alles", vegetarisch: "vegetarisch", vegan: "vegan" };
export const TAGS = { vegetarisch: '<span data-ic="sprout"></span> vegetarisch', vegan: '<span data-ic="leaf"></span> vegan', glutenfrei: '<span data-ic="wheat-off"></span> glutenfrei', laktosefrei: '<span data-ic="milk-off"></span> laktosefrei' };

// Feste Mahlzeiten-Slots (anpassbar über eigene Mahlzeiten)
export const DEFAULT_SLOTS = [
  { tag: "2026-12-31", art: "Abendessen", zeit: "19:00" },
  { tag: "2026-12-31", art: "Mitternachtssnack", zeit: "00:30" },
  { tag: "2027-01-01", art: "Katerfrühstück / Brunch", zeit: "11:00", selbst: true }, // macht jeder selbst (Daniel, 13.12.), umschaltbar auf der Frühstücksseite
  { tag: "2027-01-01", art: "Abendessen", zeit: "19:00" },
  { tag: "2027-01-01", art: "Snacks", zeit: "" },
  { tag: "2027-01-02", art: "Frühstück", zeit: "09:30" },
  { tag: "2027-01-02", art: "Mittagessen", zeit: "13:00" },
  { tag: "2027-01-02", art: "Abendessen", zeit: "19:00" },
  { tag: "2027-01-03", art: "Frühstück", zeit: "09:30" },
  { tag: "2027-01-03", art: "Mittagessen", zeit: "12:30" },
].map((s) => ({ ...s, id: slotId(s.tag, s.art) }));

export function slotId(tag, art) {
  return tag + "_" + art.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Vereinigt Standard-Slots mit gespeicherten Mahlzeiten. Ausgeblendete Slots fallen weg. */
export function mealsForDay(tag, stored) {
  const byId = new Map(stored.map((m) => [m.id, m]));
  const list = DEFAULT_SLOTS.filter((s) => s.tag === tag).map((s) => ({ ...s, ...(byId.get(s.id) || {}), standard: true }));
  for (const m of stored) if (m.tag === tag && !DEFAULT_SLOTS.some((s) => s.id === m.id)) list.push(m);
  const key = (z) => { if (!z) return 9999; const [h, mm] = z.split(":").map(Number); return (h < 3 ? h + 24 : h) * 60 + mm; };
  return list.filter((m) => !m.ausgeblendet).sort((a, b) => key(a.zeit) - key(b.zeit));
}

/** Frühstück und Brunch werden nicht über Rezepte, sondern über die Frühstücks-Wunschliste geplant. */
export const isBreakfast = (art) => /frühstück|brunch/i.test(art || "");
/** Mittagessen: Brot und Beläge über die Mittags-Wunschliste, es sei denn, der Essensplan hat ein warmes Gericht eingetragen. */
export const isLunch = (art) => /mittag/i.test(art || "");
export const buffetKind = (art) => (isBreakfast(art) ? "fruehstueck" : isLunch(art) ? "mittag" : null);

export function allMeals(stored) { return DAYS.flatMap((d) => mealsForDay(d.id, stored)); }

// ---- Zutaten ----
const UNITS = ["g", "kg", "ml", "l", "el", "tl", "stk", "stück", "pck", "packung", "dose", "dosen", "bund", "prise", "becher", "flasche", "flaschen", "glas", "zehe", "zehen", "scheiben", "tasse"];
const CATS = [
  ["Obst & Gemüse", /apfel|banane|zitrone|limette|orange|beere|tomate|gurke|paprika|zwiebel|knoblauch|kartoffel|möhre|karotte|salat|spinat|zucchini|aubergine|pilz|champignon|lauch|ingwer|kräuter|petersilie|basilikum|schnittlauch|avocado|kohl|brokkoli|frühlingszwiebel|chili|obst|gemüse|trauben|mais/],
  ["Kühlregal", /milch|butter|sahne|käse|joghurt|quark|ei\b|eier|schmand|mozzarella|feta|parmesan|frischkäse|crème|creme|tofu|raclette/],
  ["Fleisch & Fisch", /fleisch|hack|hähnchen|huhn|pute|schwein|rind|wurst|würst|speck|schinken|lachs|fisch|garnele|salami|bacon/],
  ["Brot & Backwaren", /brot|brötchen|toast|baguette|croissant|wrap|tortilla|laugen/],
  ["Vorrat", /mehl|zucker|salz|pfeffer|öl|essig|nudel|pasta|reis|linsen|bohnen|kichererbsen|brühe|gewürz|paprikapulver|curry|senf|ketchup|mayo|soße|sauce|honig|marmelade|nutella|hummus|müsli|haferflocken|backpulver|hefe|dose|tomatenmark|passata|kokosmilch|sojasauce|nüsse|chips|schokolade/],
  ["Getränke", /wasser|saft|cola|limo|bier|wein|sekt|prosecco|kaffee|tee|sprite|tonic|gin|wodka|rum|mate/],
  ["Tiefkühl", /tk |tiefkühl|eis\b|pommes|tk-/],
];
export function guessCategory(name) {
  const n = " " + name.toLowerCase() + " ";
  for (const [cat, re] of CATS) if (re.test(n)) return cat;
  return "Sonstiges";
}

/** "200 g Mehl" -> {menge: 200, einheit: "g", name: "Mehl"} */
export function parseIngredient(line) {
  const m = line.trim().match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|½|¼)?\s*([a-zA-ZäöüÄÖÜ.]+)?\s*(.*)$/);
  if (!m) return { menge: 0, einheit: "", name: line.trim() };
  let [, num, unit, rest] = m;
  let menge = 0;
  if (num) menge = num === "½" ? 0.5 : num === "¼" ? 0.25 : num.includes("/") ? num.split("/").reduce((a, b) => Number(a) / Number(b)) : parseFloat(num.replace(",", "."));
  if (unit && !UNITS.includes(unit.toLowerCase().replace(".", ""))) { rest = (unit + " " + rest).trim(); unit = ""; }
  if (!num && unit) { rest = (unit + " " + rest).trim(); unit = ""; }
  const name = (rest || "").trim() || line.trim();
  return { menge, einheit: (unit || "").replace(".", ""), name, kategorie: guessCategory(name) };
}
// Ganze Dinge (Stück, Dose, Glas ...) aufrunden, Gramm/Milliliter auf 10 runden
const COUNTABLE = /^(|stück|stk|dose|dosen|glas|gläser|packung|packungen|pck|bund|flasche|flaschen|becher|zehe|zehen|scheibe|scheiben|tüte|beutel)$/i;
export function roundQty(menge, einheit) {
  if (!menge) return 0;
  const e = (einheit || "").toLowerCase();
  if (COUNTABLE.test(e)) return menge < 1 ? Math.ceil(menge * 2) / 2 : Math.ceil(menge - 0.05);
  if ((e === "g" || e === "ml") && menge >= 50) return Math.round(menge / 10) * 10;
  return menge;
}
export function formatIngredient(z, factor = 1) {
  const q = z.menge ? fmtNum(roundQty(z.menge * factor, z.einheit)) : "";
  return [q, z.einheit, z.name].filter(Boolean).join(" ");
}
export function fmtNum(n) {
  if (!n) return "";
  const r = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return String(r).replace(".", ",");
}

/** Prüft, ob ein Rezept für alle Teilnehmenden passt. Gibt Warnungen zurück. */
export function dietWarnings(rezept, leute) {
  if (!rezept) return [];
  const tags = rezept.tags || [];
  const w = [];
  const vegan = leute.filter((p) => p.ernaehrung === "vegan").map((p) => p.name);
  const veg = leute.filter((p) => p.ernaehrung === "vegetarisch").map((p) => p.name);
  if (vegan.length && !tags.includes("vegan")) w.push(`nicht vegan (${vegan.join(", ")})`);
  if (veg.length && !tags.includes("vegetarisch") && !tags.includes("vegan")) w.push(`nicht vegetarisch (${veg.join(", ")})`);
  return w;
}
// Die Kungfu Gang: 7 Personen an allen Tagen, jeder bekommt eine volle Portion.
export const GROUP_SIZE = 7;
export const GROUP_PORTIONS = GROUP_SIZE;
// Gäste, die nur an einzelnen Tagen dabei sind (zählen an diesen Tagen voll mit).
// morgens: Tage, an denen der Gast (wahrscheinlich) nur morgens da ist, also nur zum Frühstück mitzählt.
// abends: Tage, an denen der Gast nur abends da ist (zählt nicht bei Frühstück und Mittagessen).
// dienste: false = bekommt keine Dienste.
// fruehMittag: false = ist bei Frühstück und Mittagessen nie dabei (Daniel, 13.12.): nicht im Buffet, nicht in den Portionen, keine Frühstücks-/Mittagsdienste.
export const GAESTE = [
  { name: "Rara", tage: ["2026-12-31", "2027-01-01"], morgens: ["2027-01-01"], fruehMittag: false, figur: "loewe",
    hinweis: "nur am 31.12., am 01.01. wahrscheinlich nur morgens" },
  { name: "Mike", tage: ["2026-12-31"], abends: ["2026-12-31"], dienste: false, fruehMittag: false, hinweis: "nur am Silvesterabend" },
];
const pid = (n) => (n || "").toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
const gastVon = (p) => GAESTE.find((g) => pid(g.name) === pid(p?.name)) || null;
/** Gäste am Tag. Mit art (Mahlzeit) zählen „nur morgens“-Gäste nur beim Frühstück. */
export const gaesteAm = (tag, art) => GAESTE.filter((g) => g.tage.includes(tag) && (art === undefined ||
  (!(g.fruehMittag === false && (isBreakfast(art) || isLunch(art))) &&(!(g.morgens || []).includes(tag) || isBreakfast(art)) && (!(g.abends || []).includes(tag) || !(isBreakfast(art) || isLunch(art))))));
/** Personen am Tag (bzw. bei der Mahlzeit art): Kerngruppe plus Gäste. */
export const groupSize = (tag, art) => GROUP_SIZE + gaesteAm(tag, art).length;
/** Ist der Gast an diesem Tag nur morgens da? */
export const nurMorgens = (g, tag) => (g?.morgens || gastVon(g)?.morgens || []).includes(tag);
/** Ist der Gast an diesem Tag nur abends da? */
export const nurAbends = (g, tag) => (g?.abends || gastVon(g)?.abends || []).includes(tag);
/** Bekommt die Person Dienste? (Abendgäste wie Mike nicht.) */
export const machtDienste = (p) => (gastVon(p)?.dienste ?? true) !== false;
/** Isst die Person bei Frühstück und Mittagessen mit? (Mike und Rara nicht.) */
export const isstFruehMittag = (p) => (gastVon(p)?.fruehMittag ?? true) !== false;
/** Größte Gruppe bei Frühstück und Mittagessen. */
export const MAX_FRUEH_MITTAG = GROUP_SIZE + GAESTE.filter((g) => g.fruehMittag !== false).length;
/** Hinweis zur Anwesenheit (Text), falls es einen gibt. */
export const anwesenheitsHinweis = (p) => p?.hinweis || gastVon(p)?.hinweis || "";
/** Größte Gruppe an einem Tag (für „x von y eingetragen“). */
export const MAX_GROUP = GROUP_SIZE + GAESTE.length;
/** An welchen Tagen ist die Person da? null = an allen Tagen. */
export function tageVon(p) {
  if (Array.isArray(p?.tage) && p.tage.length) return p.tage;
  return gastVon(p)?.tage || null;
}
/** Ist die Person am Tag da? morgens = true heißt Frühstück/Vormittag, false „Mittag/nach dem Vormittag“
 *  (dann fehlen „nur morgens“-Gäste). „Nur abends“-Gäste fehlen in beiden Fällen. */
export const istDa = (p, tag, morgens) => { const t = tageVon(p); return !tag || !t || (t.includes(tag) && !(morgens === false && nurMorgens(p, tag)) && !(morgens !== undefined && nurAbends(p, tag))); };
/** Portionen einer Mahlzeit. Leer, alte 6,4 und der alte Standard 7 heißen „ganze Gruppe an dem Tag“. */
export function mealPortions(m) {
  const p = Number(m?.portionen);
  return !p || p === 6.4 || p === GROUP_SIZE ? groupSize(m?.tag, m?.art || "") : p;
}
/** Zum Speichern: entspricht der Wert der Gruppe am Tag, bleibt er automatisch (0). */
export const portionenZumSpeichern = (wert, tag, art = "") => { const p = Number(wert); return p && p !== groupSize(tag, art) ? p : 0; };
export function headcount(leute) { return leute.filter((p) => !p._marker && p.dabei !== false).length; }

// ---- Silvester-Buffet: am 31.12. abends bringt jeder 1 bis 2 schöne Sachen mit ----
// Die Mitbring-Einträge liegen in der Sammlung "mahlzeiten" (typ: "mitbring", Feld "von" = wer es mitbringt),
// damit die Firestore-Regeln weiter passen. Mitgebrachtes ist nicht Teil des Gruppeneinkaufs.
export const MITBRING = { tag: "2026-12-31", art: "Abendessen", min: 1, max: 2 };
export const MITBRING_KATS = [
  { id: "herzhaft", label: "Herzhaft", ic: "drumstick" },
  { id: "salat", label: "Salat", ic: "salad" },
  { id: "dip", label: "Dip, Brot und Knabbern", ic: "sandwich" },
  { id: "suess", label: "Süßes", ic: "cake-slice" },
  { id: "getraenk", label: "Getränk", ic: "cup-soda" },
  { id: "sonstiges", label: "Sonstiges", ic: "gift" },
];
export const mitbringKat = (id) => MITBRING_KATS.find((k) => k.id === id) || MITBRING_KATS[MITBRING_KATS.length - 1];
/** Ist diese Mahlzeit das Mitbring-Buffet? (Standard am 31.12. abends, im Essensplan abschaltbar.) */
export const isMitbring = (m) => !!m && m.tag === MITBRING.tag && m.art === MITBRING.art && m.mitbring !== false;
/** Anzeigename einer Mahlzeit für Kalender, Programm und Start. */
export const mealTitle = (m) => (isMitbring(m) ? "Silvester-Buffet" : m?.gericht || "");
/** Für Doppel-Hinweise: "Nudelsalat mit Pesto" und "nudel-salat" gelten als gleich. */
export const mitbringKey = (s) => String(s || "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-zäöü0-9]+/g, "");
export function mitbringDoppelt(name, items, ohneId) {
  const k = mitbringKey(name);
  if (k.length < 3) return [];
  return items.filter((i) => i.id !== ohneId && (() => { const o = mitbringKey(i.name); return o.length >= 3 && (o === k || (Math.min(o.length, k.length) >= 5 && (o.includes(k) || k.includes(o)))); })());
}
/** Portionen für ein zentral eingekauftes Buffet-Gericht mit Rezept (Standard: halbe Gruppe am Silvesterabend). */
export const mitbringPortionen = (i) => Number(i?.portionen) || Math.ceil(groupSize(MITBRING.tag, MITBRING.art) / 2);
