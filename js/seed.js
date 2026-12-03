// Import der Rezepte vom Kochexperten in die Rezeptsammlung.
// Feste IDs + Markierungs-Dokument je Version: läuft pro Gruppe nur einmal.
// v1: erster Import. v2: angepasste Mengen. v3: wieder 7 volle Portionen; ersetzt vorhandene kx-Rezepte,
// gelöschte Rezepte kommen nicht zurück.
import { getOne, getList, set } from "./store.js";
import { ersetzeName, zusammenfuehren, personId } from "./personen.js";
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
        await set("leute", id, p ? { tage: g.tage } : { name: g.name, ernaehrung: "alles", allergien: "", dabei: true, figur: g.figur || "panda", tage: g.tage });
        await set("rezepte", mark, { _marker: true });
      }
      ls.set(key, "1");
    } catch (err) { console.error("Gast-Eintrag fehlgeschlagen", err); }
  }
}

// Umbenennungen: Person heißt jetzt anders (z. B. Lara heißt in der Gang Rara).
// Lokal sofort (Name auf diesem Gerät), in der Datenbank einmal pro Gruppe: Verweise umschreiben, Leute-Eintrag zusammenführen.
const UMBENENNUNGEN = [{ alt: "Lara", neu: "Rara", figur: "loewe", tage: ["2026-12-31", "2027-01-01"] }];
export async function seedUmbenennungen(group) {
  for (const u of UMBENENNUNGEN) {
    if (ls.get("ks:name") === u.alt) {
      ls.set("ks:name", u.neu);
      let prof = {}; try { prof = JSON.parse(ls.get("ks:profil") || "{}"); } catch {}
      ls.set("ks:profil", JSON.stringify({ ...prof, name: u.neu, figur: u.figur || prof.figur }));
    }
  }
  for (const u of UMBENENNUNGEN) {
    const a = personId(u.alt), n = personId(u.neu);
    const key = `ks:umbenannt-${a}-${n}:` + group, mark = `_umbenannt_${a}_${n}`;
    if (ls.get(key)) continue;
    try {
      if (!(await getOne("rezepte", mark))) {
        const leute = await getList("leute");
        const alt = leute.find((p) => p.id === a), neu = leute.find((p) => p.id === n);
        if (alt) await zusammenfuehren(alt, neu || { id: n, name: u.neu, figur: u.figur, fruehere: [] });
        else await ersetzeName(u.alt, u.neu);
        if (alt || neu) await set("leute", n, { name: u.neu, ...(u.figur ? { figur: u.figur } : {}), ...(u.tage ? { tage: u.tage } : {}) });
        // Gast-Markierung übernehmen, damit ein gelöschter Eintrag nicht neu angelegt wird
        if (await getOne("rezepte", `_seed_gast_${a}`)) await set("rezepte", `_seed_gast_${n}`, { _marker: true });
        await set("rezepte", mark, { _marker: true });
      }
      ls.set(key, "1");
    } catch (err) { console.error("Umbenennung fehlgeschlagen", err); }
  }
}
