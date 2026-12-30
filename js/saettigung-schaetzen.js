// Schätzt, wie satt ein Gericht macht, im Vergleich zur Referenz (Daniel, 29.12.):
// 1 Portion „Haferflocken mit Skyr und Hafermilch“ = 1,0 (macht einen Mann 90 %, eine Frau 130 % satt).
// Grobe Rechnung aus den Zutaten: Kalorien plus Bonus für Eiweiß. Nur ein Startwert, überall änderbar.
import { parseIngredient } from "./food.js";

const EIWEISS_BONUS = 5; // Punkte je Gramm Eiweiß, zusätzlich zu den Kalorien
// [Muster, kcal je 100 g, Eiweiß je 100 g, Gramm je Stück, Gramm je Scheibe, Gramm je Packung/Dose/Glas/Becher]. Der erste Treffer gilt.
const NAEHR = [
  [/wasser|salz|pfeffer|brühe|kaffee|\btee\b|zimt|muskat|oregano|majoran|kräuter(?!quark)|kreuzkümmel|paprikapulver|gewürz(?!gurke)|backpulver|hefe|petersilie|basilikum|schnittlauch|essig|chiliflocken|senf/i, 0, 0, 1, 1, 10],
  [/milchreis/i, 350, 7, 0, 0, 500],
  [/hafermilch|haferdrink|sojadrink|mandelmilch/i, 45, 1, 200, 0, 1000],
  [/haferflocken|müsli|granola/i, 370, 12, 50, 0, 500],
  [/skyr/i, 63, 11, 150, 0, 450],
  [/frischkäse/i, 220, 6, 30, 0, 200],
  [/blätterteig/i, 380, 5, 270, 0, 270],
  [/pizzateig/i, 270, 8, 400, 0, 400],
  [/mozzarella/i, 260, 19, 125, 25, 125],
  [/raclette|hartkäse|parmesan|käse|feta/i, 350, 24, 30, 25, 200],
  [/hummus/i, 280, 7, 40, 0, 200],
  [/quark/i, 100, 11, 150, 0, 250],
  [/joghurt/i, 65, 4, 150, 0, 500],
  [/schmand|crème|creme fra/i, 240, 3, 200, 0, 200],
  [/nutella|nougat/i, 540, 6, 20, 0, 400],
  [/schokolade|kakao/i, 500, 8, 100, 0, 100],
  [/buttermilch/i, 38, 3, 200, 0, 500],
  [/kokosmilch|sahne/i, 250, 2, 200, 0, 300],
  [/milch/i, 60, 3.4, 200, 0, 1000],
  [/butter|margarine/i, 740, 1, 10, 0, 250],
  [/(^|\s)öl(\s|$)|olivenöl|rapsöl|sonnenblumenöl/i, 880, 0, 10, 0, 500],
  [/würstchen|wurst|würste|salami|speck|bacon/i, 290, 14, 60, 12, 200],
  [/schinken/i, 120, 20, 30, 20, 150],
  [/hack(?!t)/i, 240, 19, 125, 0, 500],
  [/hähnchen|huhn|pute|rind|schwein|fleisch|fisch|lachs|garnele/i, 160, 21, 150, 30, 400],
  [/tofu/i, 130, 14, 200, 0, 200],
  [/brötchen|bagel|laugen/i, 270, 9, 60, 0, 360],
  [/croissant/i, 410, 8, 60, 0, 300],
  [/baguette/i, 260, 9, 250, 20, 250],
  [/toast/i, 260, 8, 28, 28, 500],
  [/wrap|tortilla/i, 300, 8, 60, 0, 360],
  [/brot/i, 230, 7, 750, 45, 500],
  [/\bei\b|\beier\b/i, 150, 13, 55, 0, 550],
  [/nudel|pasta|spaghetti|gnocchi/i, 355, 12, 0, 0, 500],
  [/mehl|grieß|couscous|bulgur/i, 345, 10, 0, 0, 1000],
  [/reis/i, 350, 7, 0, 0, 500],
  [/popcornmais/i, 360, 11, 0, 0, 500],
  [/linsen|kichererbsen|bohnen/i, 100, 7, 0, 0, 240],
  [/\bmais\b/i, 85, 3, 100, 0, 285],
  [/süßkartoffel|kartoffel/i, 75, 2, 110, 0, 1000],
  [/zucker/i, 400, 0, 5, 0, 8],
  [/honig|marmelade|konfitüre|ahornsirup/i, 280, 0, 20, 0, 400],
  [/nüsse|mandeln|walnuss|erdnuss|samen|kerne/i, 610, 20, 10, 0, 200],
  [/avocado/i, 160, 2, 150, 0, 150],
  [/banane/i, 90, 1, 120, 10, 0],
  [/apfelmus/i, 70, 0, 0, 0, 700],
  [/saft|(?<!ru)cola|limo/i, 44, 0, 200, 0, 1000],
  [/äpfel|apfel|birne|orange|obst|beere|traube|kiwi|mango/i, 52, 0.5, 150, 15, 300],
  [/tomatenmark/i, 80, 4, 0, 0, 200],
  [/oliven/i, 140, 1, 4, 0, 160],
  [/passata|tomate|gurke|paprika|zwiebel|knoblauch|möhre|karotte|lauch|zucchini|champignon|pilz|salat|rucola|spinat|gemüse|kohl|brokkoli|aubergine|ingwer|sellerie/i, 25, 1.3, 120, 10, 400],
];
const JE = { g: 1, ml: 1, kg: 1000, l: 1000, el: 12, tl: 4, prise: 0, zehe: 4, zehen: 4, bund: 30, tasse: 150 };

/** Punkte einer Zutat, null = unbekannt, undefined = ohne Menge (zählt nicht). */
function punkte(z) {
  if (!z.menge) return undefined;
  const t = NAEHR.find(([re]) => re.test(z.name || "")); if (!t) return null;
  const [, kcal, eiw, stk, sch, pack] = t, e = (z.einheit || "").toLowerCase();
  const g = e in JE ? JE[e] : /^scheibe/.test(e) ? sch : !e || /^st/.test(e) ? stk : pack;
  if (!g && e !== "prise") return kcal ? null : 0;
  return (z.menge * g / 100) * (kcal + EIWEISS_BONUS * eiw);
}
export const REFERENZ = { name: "Haferflocken mit Skyr und Hafermilch", zutaten: ["60 g Haferflocken", "150 g Skyr", "150 ml Hafermilch", "80 g Obst"] };
const REF_PUNKTE = REFERENZ.zutaten.map(parseIngredient).reduce((s, z) => s + punkte(z), 0);

/** Sättigung einer Portion im Vergleich zur Referenz (1 = gleich satt). null, wenn zu viele Zutaten unbekannt sind. */
export function schaetze(zutaten = [], portionen = 1) {
  const p = zutaten.map(punkte).filter((x) => x !== undefined), unbekannt = p.filter((x) => x === null).length;
  if (!p.length || unbekannt > p.length / 3) return null;
  return p.reduce((s, x) => s + (x || 0), 0) / (portionen || 1) / REF_PUNKTE;
}

// Rezepte sind meist warme Hauptmahlzeiten: Dafür braucht man etwa das 1,5-Fache eines Frühstücks.
const HAUPTMAHLZEIT = 1.5, FRUEH = /porridge|hafer|oats|müsli|frühstück|brunch|skyr/i;
export const REZEPT_MIN = 0.8, REZEPT_MAX = 1.25;
/** Startwert für ein Rezept, bewusst vorsichtig begrenzt. Snacks und Beilagen (oder Unbekanntes) zählen wie die Referenz. */
export function schaetzeRezept(r) {
  const s = schaetze(r?.zutaten, r?.portionen);
  if (s === null) return 1;
  const v = s / (FRUEH.test(r.name || "") ? 1 : HAUPTMAHLZEIT);
  return v < 0.6 ? 1 : Math.max(REZEPT_MIN, Math.min(REZEPT_MAX, v));
}
