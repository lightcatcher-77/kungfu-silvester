// Einmaliger Import der Rezepte vom Kochexperten in die Rezeptsammlung.
// Feste IDs + Markierungs-Dokument: läuft pro Gruppe nur einmal, gelöschte Rezepte kommen nicht zurück.
import { getOne, set } from "./store.js";
import { ls } from "./util.js";

const MARKER = "_seed_kochexperte";
const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function seedRezepte(group) {
  const key = "ks:seed-kx:" + group;
  if (ls.get(key)) return;
  try {
    if (!(await getOne("rezepte", MARKER))) {
      const list = await fetch("data/rezepte-kochexperte.json").then((r) => r.json());
      for (const r of list) {
        const id = "kx-" + slug(r.name);
        if (!(await getOne("rezepte", id))) await set("rezepte", id, { ...r, erstellt: Date.now() });
      }
      await set("rezepte", MARKER, { _marker: true });
    }
    ls.set(key, "1");
  } catch (err) { console.error("Rezept-Import fehlgeschlagen", err); }
}
