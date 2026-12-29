// Rezept mit KI erstellen: Gemini über Firebase AI Logic.
// Kein API-Schlüssel im Code: Firebase verwaltet ihn serverseitig.
import { FB, getFirebaseApp } from "./store.js";
import { REFERENZ } from "./saettigung-schaetzen.js";
import { GROUP_SIZE, TAGS } from "./food.js";

// Reihenfolge = Priorität. Bei Fehlern (Überlast, Modell nicht verfügbar) wird das nächste versucht.
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3.8-flash"];

export function buildPrompt(wunsch, tags = []) {
  return `Du bist ein erfahrener Koch und planst für eine Gruppe von ${GROUP_SIZE} Freunden, die über Silvester zusammen in einem Ferienhaus sind.
Erstelle EIN Rezept auf Deutsch nach diesem Wunsch: "${wunsch || "etwas Leckeres für die Gruppe"}".
Anforderungen: Mengen für ${GROUP_SIZE} volle Portionen, kostengünstig, schnell (höchstens 45 Minuten aktive Zeit), nicht zu kompliziert, mit normaler Ferienhaus-Küche machbar.
${tags.length ? `Das Rezept muss ${tags.join(", ")} sein.` : ""}
Antworte NUR mit JSON in genau diesem Format:
{"name": "...", "zutaten": ["700 g Nudeln", "2 Dosen gehackte Tomaten", "1 TL Salz"], "zubereitung": "1. ...\\n2. ...", "dauer": 40, "tags": ["vegetarisch"]}
Regeln: "dauer" ist die gesamte Zubereitungszeit in Minuten (Zahl). Jede Zutat als ein String mit Menge, Einheit (g, kg, ml, l, EL, TL, Stück, Dose, Packung, Bund, Prise) und Name. Erlaubte Tags: ${Object.keys(TAGS).join(", ")}. Zubereitung als nummerierte Schritte, getrennt durch \\n.`;
}

/** Holt das erste JSON-Objekt aus einem Text (z. B. eingefügte Antwort aus einem Chat). */
export function parseRecipeText(text) {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const r = JSON.parse(m[0]);
    if (!r.name || !Array.isArray(r.zutaten)) return null;
    return {
      name: String(r.name).slice(0, 80),
      zutaten: r.zutaten.map(String).filter(Boolean),
      zubereitung: String(r.zubereitung || ""),
      dauer: Math.max(0, Math.min(240, Number(r.dauer) || 0)),
      tags: (r.tags || []).filter((t) => t in TAGS),
    };
  } catch { return null; }
}

export function aiAvailable() { return !!getFirebaseApp(); }

export async function generateRecipe(wunsch, tags) {
  return askAI(buildPrompt(wunsch, tags), parseRecipeText, 0.9, "Die KI hat kein gültiges Rezept geliefert.");
}

/** Prompt für Mengen einer Buffet-Portion (Frühstück/Mittag): Zutaten für 1 Person plus Sättigungswert 0..1. */
export function buildPortionPrompt(name, zutaten = [], kind = "fruehstueck") {
  const mahlzeit = kind === "mittag" ? "Mittagessen (kaltes Buffet mit Brot, Belägen, Resten)" : "Frühstück";
  return `Du bist Ernährungsprofi und planst ein ${mahlzeit} für eine Gruppe Erwachsener in einem Ferienhaus.
Gericht: "${name}".
${zutaten.length ? `Bisher angegebene Zutaten (Mengen können fehlen oder falsch sein, ergänze fehlende sinnvoll): ${zutaten.join("; ")}.` : "Wähle die typischen Zutaten selbst, schlicht und günstig."}
Gib die Zutaten für GENAU EINE Portion für EINE erwachsene Person an, mit realistischen Mengen in g, ml oder Stück (z. B. "60 g Haferflocken", "150 g Skyr", "200 ml Hafermilch", "1 Brötchen", "2 Scheiben Brot").
Schätze außerdem "sat": wie sehr diese eine Portion satt macht, als Zahl von 0.05 bis 1.0. Maßstab: 1.0 = macht so satt wie 1 Portion ${REFERENZ.name} (${REFERENZ.zutaten.join(", ")}), 0.5 = halb so satt, 0.12 = Snack wie ein Stück Obst.
Antworte NUR mit JSON in genau diesem Format:
{"zutaten": ["60 g Haferflocken", "150 g Skyr"], "sat": 0.9, "hinweis": "kurzer Satz, wie du die Mengen gewählt hast"}`;
}

export function parsePortionText(text) {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const r = JSON.parse(m[0]);
    if (!Array.isArray(r.zutaten) || !r.zutaten.length) return null;
    const sat = Number(String(r.sat).replace(",", "."));
    return {
      zutaten: r.zutaten.map(String).map((z) => z.trim()).filter(Boolean).slice(0, 15),
      sat: Number.isFinite(sat) ? Math.round(Math.max(0.05, Math.min(1, sat)) * 100) / 100 : 0.3,
      hinweis: String(r.hinweis || "").slice(0, 200),
    };
  } catch { return null; }
}

export async function generatePortion(name, zutaten, kind) {
  return askAI(buildPortionPrompt(name, zutaten, kind), parsePortionText, 0.3, "Die KI hat keine gültigen Mengen geliefert.");
}

async function askAI(prompt, parse, temperature, fehler) {
  const app = getFirebaseApp();
  if (!app) throw new Error("Die KI funktioniert nur mit verbundener Datenbank.");
  const { getAI, getGenerativeModel, GoogleAIBackend } = await import(FB + "firebase-ai.js");
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  let last;
  for (const name of MODELS) {
    try {
      const model = getGenerativeModel(ai, { model: name, generationConfig: { responseMimeType: "application/json", temperature } });
      const res = await model.generateContent(prompt);
      const r = parse(res.response.text());
      if (r) return r;
      last = new Error(fehler);
    } catch (err) {
      last = err;
      console.warn("KI-Modell", name, "fehlgeschlagen:", err?.message || err);
    }
  }
  throw last;
}
