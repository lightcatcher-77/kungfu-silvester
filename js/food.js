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
  { tag: "2027-01-02", art: "Snacks", zeit: "16:00" }, // Daniel, 29.12.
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
// Abteilungen in der Reihenfolge, wie man durch den Laden geht
export const CAT_ORDER = ["Obst & Gemüse", "Brot & Backwaren", "Kühlregal", "Fleisch & Fisch", "Tiefkühl", "Vorrat", "Getränke", "Haushalt & Party", "Sonstiges"];
// Regeln der Reihe nach, die erste passende gewinnt. Ausnahmen und zusammengesetzte Wörter stehen deshalb oben
// (Paprikapulver ist kein Gemüse, Orangensaft kein Obst, Kräuterquark kein Kraut).
const CATS = [
  ["Tiefkühl", /\btk\b|tiefkühl|tiefgefroren|gefroren|pommes|\beis\b|eiscreme|eiswürfel|(vanille|schoko|schokoladen|erdbeer)eis\b/],
  ["Haushalt & Party", /papier|küchenrolle|zewa|folie|(müll|gefrier)beutel|müllsäcke|spülmittel|spülmaschine|spültabs|geschirrtabs|schwämme|serviette|kerze|feuerwerk|rakete|böller|luftschlange|konfetti|luftballon|pappteller|(papp|plastik)becher|strohhalm|streichhölzer|feuerzeug|grillkohle|grillanzünder|batterie|seife|zahnpasta|duschgel|shampoo|wachsgießen|bleigießen|knallbonbon|\bdeko/],
  ["Obst & Gemüse", /wassermelone|honigmelone|weintraube|fleischtomate|butternut|zuckerschote|grüne bohnen|buschbohnen|maiskolben|(zitronen|limetten)saft/],
  ["Vorrat", /brühe|bouillon|gewürz|essiggurke|cornichon|oliven|pulver|flocken|tomatenmark|passiert|passata|(gehackte|stückige|geschälte|getrocknete|dosen?) tomate|dosentomate|getrocknet|mais|popcorn|apfelmus|(kokos|kondens)milch|milchreis|nougat|nutella|erdnuss|ketchup|mayo|marmelade|konfitüre|aufstrich|paniermehl|semmelbrösel|chips|schokolade|soße|sauce|suppe|pesto|thunfisch|kidney|kaffee(?!sahne)|espresso|teebeutel|(?<!eis)tee\b|nudel(?!salat)|spaghetti|penne|pasta|lasagne|gnocchi|(^|[^p])reis|essig|öl(?![a-zäöüß])|salz\b|pfeffer\b|paprika (edelsüß|rosenscharf)|keks|salzstange/],
  ["Kühlregal", /(hafer|soja|mandel)(milch|drink)|teig/],
  ["Getränke", /wasser|eistee|saft\b|schorle|(?<!ru)cola\b|limo|(?<!sch)wein|bier(?!schinken|wurst)|weizen\b|sekt\b|prosecco|champagner|crémant|spezi|sprite|fanta|tonic|ginger|\bgin\b|wodka|vodka|\brum\b|whisk|likör|schnaps|aperol|\bmate\b|energy|bowle|punsch/],
  ["Brot & Backwaren", /brot|brötchen|semmel|toast(?!käse)|baguette|ciabatta|croissant|wrap|tortilla|laugen|brez|buns|\bpita|\bnaan|kuchen|stollen|krapfen|berliner/],
  ["Fleisch & Fisch", /fleisch|leberkäse|hack(?!t)|hähnchen|huhn|hühner(?!ei)|pute|schwein|rinder|\brind|wurst(?!-?käse)|würst|wiener|salami|speck|schinken(?!-?käse)|bacon|lachs|fisch|garnele|forelle|steak|schnitzel|frikadelle|cevapcici/],
  ["Kühlregal", /milch|butter|margarine|sahne|käse|joghurt|jogurt|skyr|quark|kefir|\bei\b|\beier|hühnerei|eigelb|eiweiß|schmand|mozzarella|feta\b|parmesan|gouda|emmentaler|cheddar|halloumi|camembert|crème|creme|tofu|raclette|hummus|tzatziki|pudding/],
  ["Fleisch & Fisch", /aufschnitt/],
  ["Obst & Gemüse", /apfel|äpfel|birne|banane|zitrone|limette|orange|mandarine|clementine|beere|kirsche|kiwi|mango|ananas|granatapfel|melone|traube|tomate|gurke|paprika|zwiebel|knoblauch|kartoffel|möhre|karotte|salat|rucola|spinat|zucchini|aubergine|pilz|champignon|lauch|porree|sellerie|kürbis|fenchel|spargel|radieschen|rote bete|ingwer|kräuter|petersilie|basilikum|schnittlauch|minze|koriander|rosmarin|thymian|\bdill|avocado|kohl|brokkoli|chili|obst|gemüse/],
  ["Vorrat", /mehl|zucker|salz|pfeffer|linsen|bohnen|kichererbsen|erbsen|couscous|bulgur|quinoa|polenta|curry|senf|honig|sirup|müsli|granola|hefe|kakao|vanille|zimt|oregano|majoran|muskat|kümmel|kurkuma|lorbeer|nelken|\banis\b|sternanis|nuss|nüsse|mandel|rosinen|cracker|knabber|lebkuchen|plätzchen|gummibär|haribo|süßigkeit|schoko|bonbon|sesam|stärke|natron|\bdosen?\b|konserve/],
];
const KONSERVE = /^(dosen?|glas|gläser|tl)$/i;
/** Abteilung im Laden aus dem Artikelnamen. einheit hilft bei Konserven (1 Dose Tomaten) und Gewürzen (1 TL ...). */
export function guessCategory(name, einheit = "") {
  const n = String(name || "").toLowerCase().trim();
  const cat = CATS.find(([, re]) => re.test(n))?.[0] || "Sonstiges";
  return cat === "Obst & Gemüse" && KONSERVE.test(einheit) ? "Vorrat" : cat;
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
  return { menge, einheit: (unit || "").replace(".", ""), name, kategorie: guessCategory(name, unit) };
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
// Die Kungfu Gang: 7 Personen an allen Tagen. Wie viele Portionen das sind, rechnet saettigung.js.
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
