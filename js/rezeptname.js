// Rezeptname und Essensplan synchron halten: Eine Mahlzeit mit rezeptId heißt immer wie ihr Rezept.
// Der Name steht zusätzlich als `gericht` in der Mahlzeit (Startseite, Programm und Kalender lesen ihn dort).
import { getList, set } from "./store.js";

/** Schreibt den Rezeptnamen in alle Mahlzeiten, die das Rezept verwenden (auch gestrichene). Gibt die Anzahl der Änderungen zurück. */
export async function nameInEssensplan(rezeptId, name) {
  if (!rezeptId || !name) return 0;
  // Einträge mit typ (Silvester-Buffet, Wünsche, Dienste) haben eigene Namen
  const betroffen = (await getList("mahlzeiten")).filter((m) => !m.typ && m.rezeptId === rezeptId && m.gericht !== name);
  await Promise.all(betroffen.map((m) => set("mahlzeiten", m.id, { gericht: name })));
  return betroffen.length;
}
