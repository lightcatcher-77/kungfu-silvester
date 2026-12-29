// Mengenplanung nach Männern und Frauen: Eine Portion macht nicht alle gleich satt.
// Der Faktor sagt, wie satt 1 Portion macht (Daniel, 29.12.: Mann 90 %, Frau 130 %). Für 100 % satt braucht
// eine Person 100 / Faktor Portionen. Stehen beide auf 100 %, bekommen alle gleich viel.
// Gespeichert als ein Dokument in der Sammlung "mahlzeiten" (typ "saettigung"), damit die Firestore-Regeln weiter passen.
import { GROUP_SIZE, GAESTE, MITBRING, gaesteAm, fmtNum } from "./food.js";
import { set } from "./store.js";
import { toast } from "./util.js";

export const SAETTIGUNG_ID = "saettigung-plan";
export const STANDARD = { mann: 90, frau: 130 };
// Kungfu Gang: 4 Männer, 3 Frauen. Gilt, solange im Profil (Leute, Feld geschlecht "m"/"w") nichts anderes steht.
export const KERN = { m: 4, w: 3 };
export const GESCHLECHT = { m: "Mann", w: "Frau" };
export const F_MIN = 30, F_MAX = 300;
const ok = (v, std) => { const n = Number(v); return n ? Math.max(F_MIN, Math.min(F_MAX, n)) : std; };
const pid = (n) => (n || "").toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
const istGast = (p) => GAESTE.some((g) => pid(g.name) === pid(p?.name));

/** Aktuelle Faktoren aus der Sammlung mahlzeiten. */
export function faktorenVon(stored = []) {
  const d = stored.find((x) => x.id === SAETTIGUNG_ID) || {};
  return { mann: ok(d.mann, STANDARD.mann), frau: ok(d.frau, STANDARD.frau) };
}
/** Portionen, die eine Person braucht. Ohne Angabe: 1. */
export const bedarf = (g, f) => (g === "m" ? 100 / f.mann : g === "w" ? 100 / f.frau : 1);
/** Portionen für {m, w, u} (u = ohne Angabe). */
export const portionenFuer = (z, f) => z.m * bedarf("m", f) + z.w * bedarf("w", f) + (z.u || 0);

const kernLeute = (leute) => leute.filter((p) => !p._marker && p.dabei !== false && !istGast(p));
/** Männer und Frauen der Kerngruppe: aus den Profilen, der Rest aufgefüllt nach 4/3. */
function kern(leute) {
  const l = kernLeute(leute), m = l.filter((p) => p.geschlecht === "m").length, w = l.filter((p) => p.geschlecht === "w").length;
  const rest = GROUP_SIZE - m - w;
  if (rest < 0) return { ...KERN, restM: 0, restW: 0 };
  const restM = Math.min(rest, Math.max(0, KERN.m - m), rest), restW = rest - restM;
  return { m: m + restM, w: w + restW, restM, restW };
}
/** Wer isst am Tag bei der Mahlzeit mit? {m, w, u} */
export function zaehle(leute, tag, art) {
  const { m, w } = kern(leute), z = { m, w, u: 0 };
  for (const g of gaesteAm(tag, art)) {
    const p = leute.find((x) => pid(x.name) === pid(g.name));
    z[p?.geschlecht === "m" || p?.geschlecht === "w" ? p.geschlecht : "u"] += 1;
  }
  return z;
}
/** Bedarf je Person fürs Buffet. Kernleute ohne Angabe bekommen den Schnitt der noch offenen Plätze. */
export function bedarfVon(name, leute, f) {
  const p = leute.find((x) => x.name === name);
  if (p?.geschlecht === "m" || p?.geschlecht === "w") return bedarf(p.geschlecht, f);
  if (istGast({ name })) return 1;
  const { restM, restW } = kern(leute), n = restM + restW;
  return n ? (restM * bedarf("m", f) + restW * bedarf("w", f)) / n : 1;
}

const eigeneZahl = (m) => m?.maenner != null || m?.frauen != null;
/** Männer/Frauen einer Mahlzeit: selbst eingetragen oder automatisch, wer an dem Tag da ist. */
export const mealZahl = (m, leute) => (eigeneZahl(m) ? { m: Number(m.maenner) || 0, w: Number(m.frauen) || 0, u: Number(m.ohneAngabe) || 0 } : zaehle(leute, m?.tag, m?.art || ""));
/** Fest eingetragene Portionszahl oder 0. Alte 6,4 und 7 hießen „ganze Gruppe“ und zählen als automatisch. */
export function festePortionen(m) {
  const p = Number(m?.portionen);
  return !p || (!m.portionenFest && (p === 6.4 || p === GROUP_SIZE)) ? 0 : p;
}
/** Portionen einer Mahlzeit. */
export const mealPortions = (m, leute, f) => festePortionen(m) || portionenFuer(mealZahl(m, leute), f) || 1;
/** Zum Speichern: entspricht die Zahl der automatischen, bleibt sie automatisch (null). */
export function zahlZumSpeichern(z, leute, tag, art) {
  const a = zaehle(leute, tag, art), auto = (z.m === a.m && z.w === a.w && z.u === a.u) || !(z.m + z.w + z.u);
  return auto ? { maenner: null, frauen: null, ohneAngabe: null } : { maenner: z.m, frauen: z.w, ohneAngabe: z.u };
}
/** Portionen für ein zentral eingekauftes Buffet-Gericht mit Rezept (Standard: halbe Gruppe am Silvesterabend). */
export const mitbringPortionen = (i, leute, f) => Number(i?.portionen) || Math.ceil(portionenFuer(zaehle(leute, MITBRING.tag, MITBRING.art), f) / 2);

export const zahlText = (z) => [z.m && `${z.m} ${z.m === 1 ? "Mann" : "Männer"}`, z.w && `${z.w} ${z.w === 1 ? "Frau" : "Frauen"}`, z.u && `${z.u} ohne Angabe`].filter(Boolean).join(", ");
export const mealText = (m, leute, f) => `${fmtNum(mealPortions(m, leute, f))} Portionen${festePortionen(m) ? "" : ` (${zahlText(mealZahl(m, leute))})`}`;

/** Aufklappbare Karte zum Ändern der Faktoren. Gibt eine Funktion zurück, die neue Werte anzeigt. */
export function saettigungKarte($el) {
  $el.innerHTML = `
    <details class="card sat-card">
      <summary><span data-ic="users"></span> Sättigung: <b data-kurz></b></summary>
      <p class="muted"><small>So satt macht 1 Portion. Unter 100 % wird mehr eingeplant, über 100 % weniger. Gilt für alle Rezepte, Mahlzeiten und die Einkaufsliste.</small></p>
      <form autocomplete="off">
        <div class="row2">
          <label>Mann (%)<input name="mann" type="number" inputmode="numeric" min="${F_MIN}" max="${F_MAX}" step="1" required></label>
          <label>Frau (%)<input name="frau" type="number" inputmode="numeric" min="${F_MIN}" max="${F_MAX}" step="1" required></label>
        </div>
        <p class="meta" data-folge aria-live="polite"></p>
        <div class="actions">
          <button class="btn small ghost" type="button" data-setze="100,100">Alle gleich (100 %)</button>
          <button class="btn small ghost" type="button" data-setze="${STANDARD.mann},${STANDARD.frau}">Startwerte</button>
          <button class="btn small primary" type="submit">Speichern</button>
        </div>
      </form>
    </details>`;
  const form = $el.querySelector("form");
  let akt = null;
  const folge = () => {
    const f = { mann: ok(form.mann.value, STANDARD.mann), frau: ok(form.frau.value, STANDARD.frau) };
    const zwei = (n) => n.toFixed(2).replace(".", ",");
    $el.querySelector("[data-folge]").textContent = `Für 100 % satt: ${zwei(bedarf("m", f))} Portionen pro Mann, ${zwei(bedarf("w", f))} pro Frau.`;
  };
  form.addEventListener("input", folge);
  form.addEventListener("click", (e) => {
    const b = e.target.closest("[data-setze]"); if (!b) return;
    [form.mann.value, form.frau.value] = b.dataset.setze.split(","); folge();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await set("mahlzeiten", SAETTIGUNG_ID, { typ: "saettigung", mann: ok(form.mann.value, STANDARD.mann), frau: ok(form.frau.value, STANDARD.frau) });
      toast("Gespeichert, alle Mengen sind neu gerechnet");
    } catch (err) { console.error(err); toast("Das hat nicht geklappt"); }
  });
  return (f) => {
    // Halb getippte Werte nicht überschreiben, nur bei echter Änderung neu füllen
    if (akt && akt.mann === f.mann && akt.frau === f.frau) return;
    akt = f; form.mann.value = f.mann; form.frau.value = f.frau; folge();
    $el.querySelector("[data-kurz]").textContent = `Mann ${f.mann} %, Frau ${f.frau} %`;
  };
}
