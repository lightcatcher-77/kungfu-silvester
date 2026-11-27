// Rezept mit KI erstellen: Gemini über Firebase AI Logic.
// Kein API-Schlüssel im Code: Firebase verwaltet ihn serverseitig.
// Fallback ohne Dienst: fertigen Prompt kopieren und das Ergebnis wieder einfügen.
import { FB, getFirebaseApp } from "./store.js";
import { GROUP_SIZE, GROUP_PORTIONS, MEN, WOMEN, TAGS } from "./food.js";

// Reihenfolge = Priorität. Bei Fehlern (Überlast, Modell nicht verfügbar) wird das nächste versucht.
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3.8-flash"];

export function buildPrompt(wunsch, tags = []) {
  return `Du bist ein erfahrener Koch und planst für eine Gruppe von ${GROUP_SIZE} Freunden, die über Silvester zusammen in einem Ferienhaus sind.
Erstelle EIN Rezept auf Deutsch nach diesem Wunsch: "${wunsch || "etwas Leckeres für die Gruppe"}".
Anforderungen: Mengen für ${MEN} Männer und ${WOMEN} Frauen (Frauen essen etwas weniger), also insgesamt ${String(GROUP_PORTIONS).replace(".", ",")} normale Portionen, kostengünstig, schnell (höchstens 45 Minuten aktive Zeit), nicht zu kompliziert, mit normaler Ferienhaus-Küche machbar.
${tags.length ? `Das Rezept muss ${tags.join(", ")} sein.` : ""}
Antworte NUR mit JSON in genau diesem Format:
{"name": "...", "zutaten": ["700 g Nudeln", "2 Dosen gehackte Tomaten", "1 TL Salz"], "zubereitung": "1. ...\\n2. ...", "tags": ["vegetarisch"]}
Regeln: Jede Zutat als ein String mit Menge, Einheit (g, kg, ml, l, EL, TL, Stück, Dose, Packung, Bund, Prise) und Name. Erlaubte Tags: ${Object.keys(TAGS).join(", ")}. Zubereitung als nummerierte Schritte, getrennt durch \\n.`;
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
      tags: (r.tags || []).filter((t) => t in TAGS),
    };
  } catch { return null; }
}

export function aiAvailable() { return !!getFirebaseApp(); }

export async function generateRecipe(wunsch, tags) {
  const app = getFirebaseApp();
  if (!app) throw new Error("Die KI funktioniert nur mit verbundener Datenbank.");
  const { getAI, getGenerativeModel, GoogleAIBackend } = await import(FB + "firebase-ai.js");
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  let last;
  for (const name of MODELS) {
    try {
      const model = getGenerativeModel(ai, { model: name, generationConfig: { responseMimeType: "application/json", temperature: 0.9 } });
      const res = await model.generateContent(buildPrompt(wunsch, tags));
      const r = parseRecipeText(res.response.text());
      if (r) return r;
      last = new Error("Die KI hat kein gültiges Rezept geliefert.");
    } catch (err) {
      last = err;
      console.warn("KI-Modell", name, "fehlgeschlagen:", err?.message || err);
    }
  }
  throw last;
}
