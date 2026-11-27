// Kalender-Export im Browser: Datei laden und Live-Abo-Links.
import { getList } from "./store.js";
import { buildIcsFrom } from "./ics-core.js";

export async function buildIcs(opts, me) {
  const [programm, stored, rezepte] = await Promise.all([getList("programm"), getList("mahlzeiten"), getList("rezepte")]);
  return buildIcsFrom({ programm, stored, rezepte }, opts, me);
}

export async function downloadIcs(opts, me) {
  const { text, count } = await buildIcs(opts, me);
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = "kungfu-silvester.ics"; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return count;
}

/** Geheimer Ordnername des Live-Abos: Hash des Gruppen-Codes (der Code selbst lässt sich daraus nicht zurückrechnen). */
export async function feedToken(group) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ks-ics:" + group));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const personSlug = (name) => (name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "person";
