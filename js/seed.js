// Import der Rezepte vom Kochexperten in die Rezeptsammlung.
// Feste IDs + Markierungs-Dokument je Version: läuft pro Gruppe nur einmal.
// v1: erster Import. v2: angepasste Mengen. v3: wieder 7 volle Portionen; ersetzt vorhandene kx-Rezepte,
// gelöschte Rezepte kommen nicht zurück.
import { getOne, set } from "./store.js";
import { ls } from "./util.js";
import { GAESTE } from "./food.js";

const VERSION = 3;
const marker = (v) => (v === 1 ? "_seed_kochexperte" : `_seed_kochexperte_v${v}`);
const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function seedRezepte(group) {
  const key = `ks:seed-kx${VERSION}:` + group;
  if (ls.get(key)) return;
  try {
    if (!(await getOne("rezepte", marker(VERSION)))) {
      const hadOld = !!(await getOne("rezepte", marker(1)));
      const list = await fetch("data/rezepte-kochexperte.json", { cache: "no-cache" }).then((r) => r.json());
      for (const r of list) {
        const id = "kx-" + slug(r.name);
        const existing = await getOne("rezepte", id);
        if (existing) await set("rezepte", id, { ...r, erstellt: existing.erstellt || Date.now() });
        else if (!hadOld) await set("rezepte", id, { ...r, erstellt: Date.now() });
      }
      await set("rezepte", marker(VERSION), { _marker: true });
      if (!hadOld) await set("rezepte", marker(1), { _marker: true });
    }
    ls.set(key, "1");
  } catch (err) { console.error("Rezept-Import fehlgeschlagen", err); }
}

// Gäste, die nur an einzelnen Tagen dabei sind, einmal in „Leute“ eintragen (mit ihren Tagen).
// Markierung in der Sammlung rezepte (wie oben), damit ein gelöschter Eintrag nicht wiederkommt.
export async function seedGaeste(group) {
  for (const g of GAESTE) {
    const id = g.name.toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
    const key = `ks:seed-gast-${id}:` + group, mark = `_seed_gast_${id}`;
    if (ls.get(key)) continue;
    try {
      if (!(await getOne("rezepte", mark))) {
        const p = await getOne("leute", id);
        await set("leute", id, p ? { tage: g.tage } : { name: g.name, ernaehrung: "alles", allergien: "", dabei: true, figur: "panda", tage: g.tage });
        await set("rezepte", mark, { _marker: true });
      }
      ls.set(key, "1");
    } catch (err) { console.error("Gast-Eintrag fehlgeschlagen", err); }
  }
}
