import { watch, add, set, update, remove } from "../store.js";
import { esc, myName, dayShort, toast, ls } from "../util.js";
import { allMeals, guessCategory, CAT_ORDER, fmtNum, roundQty, isMitbring, isBreakfast, MITBRING } from "../food.js";
import { faktorenVon, mealPortions, mitbringPortionen, festePortionen, veraltet } from "../saettigung.js";
import { getraenkeVon, kaffeeTrinker, bedarfProTag, kategorieVon, packungen } from "../getraenke.js";
import { zusammenfassen } from "../einkauf-namen.js";
import { berechne, BUFFETS, aktiveTage, personsFor } from "../buffet-calc.js";

// "Zwiebeln" und "Zwiebel" sollen zusammengefasst werden
const singular = (w) => /[lr]n$/.test(w) ? w.slice(0, -1) : w;
const keyOf = (s) => s.toLowerCase().trim().split(/\s+/).map(singular).join("-").replace(/[^a-zäöüß0-9-]+/g, "-").slice(0, 80);

// Einheiten vereinheitlichen, damit 500 g + 1 kg zusammengezählt werden
function norm(menge, einheit) {
  const e = (einheit || "").toLowerCase();
  if (e === "kg") return [menge * 1000, "g"];
  if (e === "l") return [menge * 1000, "ml"];
  if (e === "stück" || e === "stk") return [menge, ""];
  return [menge, e === "el" ? "EL" : e === "tl" ? "TL" : einheit || ""];
}
export function pretty(menge, einheit) {
  menge = roundQty(menge, einheit);
  if (einheit === "g" && menge >= 1000) return `${fmtNum(menge / 1000)} kg`;
  if (einheit === "ml" && menge >= 1000) return `${fmtNum(menge / 1000)} l`;
  return [fmtNum(menge), einheit].filter(Boolean).join(" ");
}

/** Wie pretty, aber Löffel und Prisen auf halbe aufgerundet: „1,5 TL“ statt „1,2 TL“ */
const loeffel = (menge, einheit) => pretty(/^(EL|TL|Prise)$/.test(einheit) ? Math.ceil(menge * 2 - 0.05) / 2 : menge, einheit);

// ---- Einkaufsplanung: zwei Einkäufe ----
// Einkauf 1 vor Silvester deckt Silvesterabend bis Neujahr ab (am 01.01. haben die Läden zu, also auch Fr Mittag/Abend).
// Einkauf 2 am Sa 02.01. deckt ab Sa Frühstück alles ab. Das Frühstück am 02.01. lässt sich in Einkauf 1 holen (Dokument "einkauf-plan", saFruehIn1).
export const PLAN_ID = "einkauf-plan";
export const TRIPS = [
  { nr: 1, titel: "Einkauf 1", wann: "vor Silvester", datum: "2026-12-30" },
  { nr: 2, titel: "Einkauf 2", wann: "Sa 02.01.", datum: "2027-01-02" },
];
// Alles auf einmal (Daniel, 30.12.: „vermutlich alles in einem Einkauf morgen“): Feld einEinkauf im Dokument "einkauf-plan", auf der Seite umschaltbar.
export const EIN_TRIP = [{ nr: 1, titel: "Einkauf", wann: "Do 31.12., alles auf einmal", datum: "2026-12-31" }];
export const tripsVon = (plan = {}) => (plan.einEinkauf ? EIN_TRIP : TRIPS);
export function tripOf(tag, art, plan = {}) {
  if (plan.einEinkauf) return 1;
  if (!tag || tag < "2027-01-02") return 1;
  if (tag === "2027-01-02" && isBreakfast(art)) return plan.saFruehIn1 ? 1 : 2;
  return 2;
}
/** Getränke zählen nach dem Tag. Was in den Kaffee kommt, richtet sich nach dem Frühstück (Sa früh umschaltbar). */
export const tripGetraenk = (tag, g, plan = {}) => tripOf(tag, g.kaffee ? "Frühstück" : "", plan);
// Was nicht lange hält: Brot, Fleisch, empfindliches Obst/Gemüse
const FRISCH = (i) => i.kategorie === "Brot & Backwaren" || i.kategorie === "Fleisch & Fisch" ||
  /salat|rucola|kräuter|petersilie|basilikum|schnittlauch|beere|avocado|banane|champignon|pilz|hack|brötchen|croissant|baguette/i.test(i.name);

// Brötchen kaufen wir zum Aufbacken (Daniel, 30.12.). Burgerbrötchen bleiben, wie sie sind.
const AUFBACK = /aufback/i;
// Gleiches zusammenfassen, auch wenn es mal einzeln und mal in der Mehrzahl eingetragen ist
const GLEICH = { apfel: "Äpfel", banane: "Bananen", baguettes: "Baguette" };
export function kaufName(name) {
  const g = GLEICH[String(name || "").trim().toLowerCase()]; if (g) return g;
  const m = String(name || "").trim().match(/^(.*?)[\s-]*brötchen$/i);
  return !m || /burger|hot ?dog|aufback/i.test(name) ? name : m[1] ? `${m[1]}-Aufbackbrötchen` : "Aufbackbrötchen";
}

/** Baut die automatische Liste aus allen geplanten Mahlzeiten, getrennt nach Einkauf 1 und 2. */
function buildAuto(meals, rezepte, leute = [], plan = {}) {
  const map = new Map(), fakt = faktorenVon(meals);
  const put = (z0, menge0, label, trip, tage, gerichte) => {
    const orig = kaufName(z0.name), [m0, e0] = norm(menge0, z0.einheit);
    for (const { name, menge, einheit } of zusammenfassen(orig, m0, e0, gerichte)) {
      const base = "auto_" + keyOf(name) + "_" + keyOf(einheit || "x");
      const id = trip === 2 ? base + "__e2" : base; // Einkauf 1 behält die alten IDs (Haken, Wer kauft)
      const e = map.get(id) || { id, base, trip, name, einheit, menge: 0, kategorie: z0.abteilung || guessCategory(name, einheit), fuer: [], tage: [], teile: new Map() };
      if (z0.packung) e.packung = z0.packung;
      e.menge += menge;
      // Woraus die Position besteht, falls verschiedene Namen oder Einheiten zusammengelegt wurden
      const tk = orig.toLowerCase() + "|" + e0, t = e.teile.get(tk) || { name: orig, einheit: e0, menge: 0 };
      t.menge += m0; e.teile.set(tk, t);
      if (!e.fuer.includes(label)) e.fuer.push(label);
      for (const d of tage) if (!e.tage.includes(d)) e.tage.push(d);
      map.set(id, e);
    }
  };
  for (const m of allMeals(meals)) {
    const r = rezepte.find((x) => x.id === m.rezeptId);
    if (!r || isMitbring(m)) continue; // Silvester-Buffet: jeder bringt selbst mit
    const factor = mealPortions(m, leute, fakt, r) / (r.portionen || 1);
    for (const z of r.zutaten || []) put(z, (z.menge || 0) * factor, `${r.name} (${dayShort(m.tag)})`, tripOf(m.tag, m.art, plan), [m.tag], [r.name]);
  }
  // Silvester-Buffet: was zentral eingekauft wird (Rezept skaliert oder selbst eingetragene Gesamtmengen)
  for (const i of meals.filter((m) => m.typ === "mitbring" && m.zentral)) {
    const r = i.rezeptId && rezepte.find((x) => x.id === i.rezeptId);
    const zut = r ? r.zutaten || [] : i.zutaten || [];
    const factor = r ? mitbringPortionen(i, leute, fakt, r) / (r.portionen || 1) : 1;
    for (const z of zut) put(z, (z.menge || 0) * factor, `${i.name} (Silvester-Buffet)`, tripOf(MITBRING.tag, MITBRING.art, plan), [MITBRING.tag], [i.name]);
  }
  // Frühstück und Mittagessen: Mengen aus den Wünschen und Votes (Sättigungsmodell), pro Einkauf getrennt gerechnet
  for (const kind of Object.keys(BUFFETS)) {
    const cfg = BUFFETS[kind];
    const wuensche = meals.filter((m) => m.typ === kind);
    const days = aktiveTage(kind, meals);
    if (!wuensche.length || !days.length) continue;
    for (const t of TRIPS) {
      const td = days.filter((d) => tripOf(d, cfg.wort, plan) === t.nr);
      if (!td.length) continue;
      const res = berechne(wuensche, leute, td, kind, fakt);
      for (const z of res.zutaten) {
        const tage = td.filter((d) => res.tage[d]?.rows.some((r) => r.portionen > 0 && (r.item.zutaten || []).some((x) => x.name === z.name)));
        put(z, z.menge, `${cfg.wort} ${tage.map(dayShort).join(", ")} (${z.fuer.join(", ")})`, t.nr, tage, z.fuer);
      }
    }
  }
  // Getränke: nach Trinkmenge pro Person und Tag statt nach Sättigung
  const getraenke = getraenkeVon(meals);
  for (const g of getraenke) {
    const tage = bedarfProTag(g, getraenke, leute, kaffeeTrinker(meals));
    for (const t of TRIPS) {
      const td = tage.filter((d) => tripGetraenk(d.tag, g, plan) === t.nr);
      if (td.length) put({ name: g.name, einheit: g.einheit, abteilung: kategorieVon(g), packung: g.packung }, td.reduce((a, d) => a + d.menge, 0), `${g.kaffee ? "Kaffee" : "Getränke"} ${td.map((d) => dayShort(d.tag)).join(", ")}`, t.nr, td.map((d) => d.tag));
    }
  }
  return [...map.values()].map((e) => ({ ...e, teile: e.teile.size > 1 ? [...e.teile.values()].map((t) => `${loeffel(t.menge, t.einheit)} ${t.name}`) : [] }));
}

/** Welche Mahlzeiten gehören zu welchem Einkauf? (für die Übersicht) */
function mahlzeitenVon(meals, plan, nr) {
  const out = allMeals(meals).filter((m) => m.art && !m.typ && tripOf(m.tag, m.art, plan) === nr)
    .map((m) => `${dayShort(m.tag).slice(0, 2)} ${isMitbring(m) ? "Silvester-Buffet" : m.art}`);
  return out;
}

export function renderEinkauf(el) {
  let meals = [], rezepte = [], leute = [], status = [];
  let filter = ls.get("ks:einkauffilter") || "alle";
  let trip = Number(ls.get("ks:einkaufnr")) || 1;
  const plan = () => status.find((s) => s.id === PLAN_ID) || {};
  const aktTrip = () => (plan().einEinkauf ? 1 : trip);

  el.innerHTML = `
    <h1><span data-ic="shopping-cart"></span> Einkaufsliste</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-shop.svg" alt="Panda mit Einkaufstüte">Zutaten aus dem Essensplan und die <a href="#getraenke">Getränke</a> kommen automatisch dazu und werden zusammengerechnet. <span id="wann"></span></p>
    <div class="seg trips">
      ${TRIPS.map((t) => `<button type="button" data-t="${t.nr}">${t.titel}<small>${t.wann}</small></button>`).join("")}
      <button type="button" data-t="0">Beide<small>Übersicht</small></button>
    </div>
    <section class="card trip-head" id="head"></section>
    <form class="card inline-add" id="f">
      <input name="name" required maxlength="80" placeholder="z. B. 6 Flaschen Sekt">
      <button class="btn primary" type="submit">+</button>
    </form>
    <div class="seg">
      <button type="button" data-f="alle">Alles</button>
      <button type="button" data-f="offen">Offen</button>
      <button type="button" data-f="meine">Meine</button>
    </div>
    <p class="muted center" id="sum"></p>
    <div id="list"></div>`;
  const $list = el.querySelector("#list");
  const $head = el.querySelector("#head");
  const f = el.querySelector("#f");
  el.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; ls.set("ks:einkauffilter", filter); draw(); }));
  el.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { trip = Number(b.dataset.t); ls.set("ks:einkaufnr", String(trip)); draw(); }));

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = f.name.value.trim();
    await add("einkauf", { manuell: true, name, erledigt: false, wer: "", von: myName(), einkauf: aktTrip() || 1 });
    f.reset(); toast(plan().einEinkauf ? "Hinzugefügt" : `Hinzugefügt (${TRIPS[(trip || 1) - 1].titel})`);
  });

  function items() {
    const st = new Map(status.map((s) => [s.id, s]));
    const auto = buildAuto(meals, rezepte, leute, plan()).map((a) => {
      const s = st.get(a.id) || {};
      return { ...a, ...s, auto: true, autoTrip: a.trip, trip: plan().einEinkauf ? 1 : Number(s.einkauf) || a.trip, label: loeffel(a.menge, a.einheit) + " " + a.name + (a.packung ? ` (${packungen(a.menge, a.packung, a.einheit)})` : "") };
    });
    const manual = status.filter((s) => s.manuell).map((s) => ({ ...s, trip: plan().einEinkauf ? 1 : Number(s.einkauf) || 1, tage: [], label: s.name }));
    const all = [...auto, ...manual].filter((i) => !i.entfernt);
    // Abteilung: automatisch aus dem Namen, außer jemand hat sie von Hand gewählt (Feld "abteilung" an der Position).
    // Die Kategorie, die in Rezepten gespeichert ist, zählt nicht: ältere Einträge sind dort teils falsch einsortiert.
    for (const i of all) {
      i.autoKat = i.auto ? i.kategorie : guessCategory(i.name);
      i.kategorie = CAT_ORDER.includes(i.abteilung) ? i.abteilung : i.autoKat;
    }
    for (const i of all) i.hinweise = hinweise(i, all);
    return all;
  }

  // Frische-Hinweise und Doppel-Hinweise
  function hinweise(i, all) {
    const h = [];
    const spaet = (i.tage || []).filter((d) => d >= "2027-01-02").sort();
    const frueh = (i.tage || []).filter((d) => d < TRIPS[1].datum).sort();
    if (plan().einEinkauf) {
      if (!spaet.length || !FRISCH(i) || AUFBACK.test(i.name)) return h;
      const n = i.name, tun = /hack|fleisch|hähnchen|pute/i.test(n) ? "auf das Datum achten oder einfrieren" : /croissant|baguette/i.test(n) ? "am besten zum Aufbacken nehmen" : i.kategorie === "Brot & Backwaren" ? "abgepackt nehmen" : i.kategorie === "Fleisch & Fisch" ? "abgepackt nehmen, auf das Datum achten" : "möglichst frisch aussuchen";
      h.push(`wird ${(i.tage || []).length > spaet.length ? "zum Teil " : ""}erst ${spaet.map(dayShort).join(", ")} gebraucht: ${tun}`);
      return h;
    }
    if (i.trip === 1 && spaet.length && FRISCH(i) && !AUFBACK.test(i.name)) {
      const teil = (i.tage || []).length > spaet.length;
      h.push(`frisch, ${teil ? "ein Teil wird" : "wird"} erst ${spaet.map(dayShort).join(", ")} gebraucht: ${teil ? "den Teil" : ""} lieber in Einkauf 2${/brötchen|croissant|baguette/i.test(i.name) ? " oder Aufbackware nehmen" : ""}`.replace(":  ", ": "));
    }
    if (i.trip === 2 && frueh.length) h.push(`wird schon ${frueh.map(dayShort).join(", ")} gebraucht, also vor Einkauf 2`);
    if (i.trip === 2 && i.auto && i.kategorie === "Vorrat" && all.some((o) => o !== i && o.base === i.base && o.trip === 1)) h.push("steht auch in Einkauf 1, vielleicht reicht der Rest");
    return h;
  }

  const eur = (n) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const offen = (i) => !i.erledigt && !i.vorhanden;

  function drawHead(all) {
    const p = plan();
    const box = (t) => {
      const li = all.filter((i) => i.trip === t.nr);
      const kauf = li.filter((i) => !i.vorhanden);
      const preise = kauf.filter((i) => Number(i.preis) > 0);
      const summe = preise.reduce((a, i) => a + Number(i.preis), 0);
      const warn = li.filter((i) => i.hinweise.length).length;
      return `<div class="trip-box">
        <h3><span data-ic="shopping-bag"></span> ${t.titel} <small>${t.wann}</small></h3>
        <p class="meta">für ${mahlzeitenVon(meals, p, t.nr).map(esc).join(" · ") || "nichts geplant"}</p>
        <p class="meta"><b>${kauf.length}</b> Sachen, ${kauf.filter(offen).length} offen${li.length - kauf.length ? `, ${li.length - kauf.length} schon da` : ""}
          · ${preise.length ? `<b>${eur(summe)}</b>${preise.length < kauf.length ? ` (Preis bei ${preise.length} von ${kauf.length})` : ""}` : "noch keine Preise"}
          ${warn ? ` · <span class="warn-txt"><span data-ic="triangle-alert"></span> ${warn} Hinweis${warn > 1 ? "e" : ""}</span>` : ""}</p>
      </div>`;
    };
    const ein = p.einEinkauf, trip = aktTrip(), shown = trip ? tripsVon(p).filter((t) => t.nr === trip) : TRIPS;
    const fk = faktorenVon(meals), geplant = new Set(allMeals(meals).filter((m) => m.rezeptId && !isMitbring(m) && !festePortionen(m) && (!trip || tripOf(m.tag, m.art, p) === trip)).map((m) => m.rezeptId));
    const alt = rezepte.filter((r) => geplant.has(r.id) && veraltet(r, fk));
    // Frühstück und Mittagessen zählen nur Daumen hoch: zeigen, für wen noch nichts eingeplant ist
    const fehlt = Object.keys(BUFFETS).map((kind) => {
      const c = BUFFETS[kind], w = meals.filter((m) => m.typ === kind);
      if (!w.length || !aktiveTage(kind, meals).some((d) => !trip || tripOf(d, c.wort, p) === trip)) return "";
      const namen = personsFor(w, leute).filter((x) => x.ohne && !x.offen).map((x) => esc(x.name));
      return namen.length ? `<a href="#${c.route}">${c.wort}</a>: ${namen.join(", ")}` : "";
    }).filter(Boolean);
    $head.innerHTML = shown.map(box).join("") + (fehlt.length ? `<p class="warn"><span data-ic="triangle-alert"></span> Noch ohne Daumen hoch, für diese Personen ist nichts eingeplant. ${fehlt.join(" · ")}</p>` : "") + (alt.length ? `<p class="warn"><span data-ic="triangle-alert"></span> Sättigung geändert, Mengen noch alt bei: ${alt.map((r) => `<a href="#rezepte/${esc(r.id)}">${esc(r.name)}</a>`).join(", ")}. Im Rezept auf „Aktualisieren“ tippen.</p>` : "") + `
      <p class="meta trip-switch">${ein ? "Wir kaufen <b>alles in einem Einkauf</b>, am Do 31.12." : "Wir kaufen <b>zweimal</b> ein."}
        <button class="linkbtn" type="button" data-plan="ein">${ein ? "doch in zwei Einkäufe teilen" : "lieber alles in einem Einkauf"}</button></p>${ein ? "" : `
      <p class="meta trip-switch">Frühstück am Sa 02.01. kommt aus <b>${p.saFruehIn1 ? "Einkauf 1" : "Einkauf 2"}</b>
        <button class="linkbtn" type="button" data-plan="fr">${p.saFruehIn1 ? "lieber aus Einkauf 2" : "lieber aus Einkauf 1 (falls erst nach dem Frühstück eingekauft wird)"}</button></p>`}`;
  }
  $head.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-plan]"); if (!b) return;
    await set("einkauf", PLAN_ID, { typ: "plan", ...(b.dataset.plan === "ein" ? { einEinkauf: !plan().einEinkauf } : { saFruehIn1: !plan().saFruehIn1 }) });
  });

  function draw() {
    const trip = aktTrip(), ein = !!plan().einEinkauf;
    el.querySelector(".trips").hidden = ein;
    el.querySelector("#wann").textContent = ein ? "Wir kaufen alles auf einmal am Do 31.12. ein." : "Wir kaufen zweimal ein: vor Silvester und am Sa 02.01. Jede Sache landet nach dem Tag, an dem sie gebraucht wird, im passenden Einkauf.";
    el.querySelectorAll("[data-f]").forEach((b) => b.classList.toggle("on", b.dataset.f === filter));
    el.querySelectorAll("[data-t]").forEach((b) => b.classList.toggle("on", Number(b.dataset.t) === trip));
    const all = items();
    drawHead(all);
    const inTrip = all.filter((i) => !trip || i.trip === trip);
    const done = inTrip.filter((i) => i.erledigt || i.vorhanden).length;
    el.querySelector("#sum").innerHTML = inTrip.length ? `<small>${done} von ${inTrip.length} erledigt</small>` : "";
    let list = inTrip;
    if (filter === "offen") list = list.filter(offen);
    if (filter === "meine") list = list.filter((i) => i.wer === myName());
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${inTrip.length ? "Hier ist nichts mehr offen." : "Noch leer. Trag Rezepte in den Essensplan ein oder füge oben etwas hinzu."}</p></div>`; return; }
    const groups = new Map();
    for (const i of list) { const k = i.kategorie; (groups.get(k) || groups.set(k, []).get(k)).push(i); }
    $list.innerHTML = CAT_ORDER.filter((c) => groups.has(c)).map((c) => `
      <section class="card shop">
        <h3>${esc(c)} <small>${groups.get(c).filter(offen).length || "nichts"} offen</small></h3>
        ${groups.get(c).sort((a, b) => (a.erledigt || a.vorhanden) - (b.erledigt || b.vorhanden) || a.trip - b.trip || a.name.localeCompare(b.name)).map((i) => `
          <div class="shop-item ${i.erledigt || i.vorhanden ? "done" : ""}" data-id="${i.id}">
            <label class="check"><input type="checkbox" data-act="check" ${i.erledigt ? "checked" : ""}><span>${esc(i.label)}</span>${trip ? "" : `<span class="trip-tag">E${i.trip}</span>`}</label>
            <div class="shop-meta">
              ${i.fuer?.length ? `<small class="muted">für ${i.fuer.map(esc).join(", ")}</small>` : ""}
              ${i.teile?.length ? `<small class="muted">· zusammengefasst aus ${i.teile.map(esc).join(" + ")}</small>` : ""}
              ${i.vorhanden ? `<small class="muted">· schon da / bringt jemand mit</small>` : ""}
              ${i.auto && i.trip !== i.autoTrip ? `<small class="muted">· von Hand verschoben</small>` : ""}
              ${i.hinweise.map((h) => `<small class="warn-txt"><span data-ic="triangle-alert"></span> ${esc(h)}</small>`).join("")}
            </div>
            <div class="shop-actions">
              <button class="btn small ${i.wer ? "" : "ghost"}" data-act="wer" type="button">${i.wer ? "<span data-ic='shopping-bag'></span> " + esc(i.wer) : "Ich kaufe"}</button>
              <button class="btn small ghost" data-act="da" type="button">${i.vorhanden ? "Doch kaufen" : "Schon da"}</button>
              ${ein ? "" : `<button class="btn small ghost" data-act="move" type="button" title="In den anderen Einkauf verschieben"><span data-ic="arrow-left-right"></span> E${3 - i.trip}</button>`}
              <select class="kat" data-act="kat" aria-label="Abteilung im Laden" title="Abteilung im Laden">${CAT_ORDER.map((c) => `<option ${c === i.kategorie ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
              <label class="price"><input data-act="preis" inputmode="decimal" placeholder="€" value="${Number(i.preis) > 0 ? esc(String(i.preis).replace(".", ",")) : ""}" aria-label="Preis in Euro"></label>
              <button class="btn small ghost danger" data-act="del" type="button" aria-label="Entfernen"><span data-ic='x'></span></button>
            </div>
          </div>`).join("")}
      </section>`).join("");
  }

  const find = (t) => items().find((x) => x.id === t.closest("[data-id]")?.dataset.id);
  const saveFor = (i) => (data) => i.auto ? set("einkauf", i.id, data) : update("einkauf", i.id, data);
  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.dataset.act === "preis" || b.dataset.act === "kat") return;
    const i = find(b); if (!i) return;
    const save = saveFor(i);
    const act = b.dataset.act;
    if (act === "check") await save({ erledigt: b.checked, wer: i.wer || myName() });
    else if (act === "wer") await save({ wer: i.wer === myName() ? "" : (i.wer && !confirmSteal(b, i)) ? i.wer : myName() });
    else if (act === "da") await save({ vorhanden: !i.vorhanden });
    else if (act === "move") { const nr = 3 - i.trip; await save({ einkauf: i.auto && nr === i.autoTrip ? 0 : nr }); toast(`In ${TRIPS[nr - 1].titel} verschoben`); }
    else if (act === "del") {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Sicher?"; return; }
      i.auto ? await set("einkauf", i.id, { entfernt: true }) : await remove("einkauf", i.id);
    }
  });
  $list.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-act=kat]");
    if (sel) {
      const i = find(sel); if (!i) return;
      const abteilung = sel.value === i.autoKat ? "" : sel.value; // leer = wieder automatisch
      // Dieselbe Zutat im anderen Einkauf zieht mit um
      const gleiche = i.auto ? items().filter((x) => x.auto && x.base === i.base) : [i];
      const ziel = sel.value;
      await Promise.all(gleiche.map((x) => saveFor(x)({ abteilung })));
      toast(`${i.name}: jetzt bei ${ziel}`);
      return;
    }
    const inp = e.target.closest("[data-act=preis]"); if (!inp) return;
    const i = find(inp); if (!i) return;
    const v = parseFloat(inp.value.replace(/[^\d,.]/g, "").replace(",", "."));
    await saveFor(i)({ preis: v > 0 ? Math.round(v * 100) / 100 : 0 });
  });
  // Wenn schon jemand anderes kauft: erst beim zweiten Tippen übernehmen
  function confirmSteal(b, i) {
    if (b.dataset.sure) return true;
    b.dataset.sure = "1"; b.textContent = `Von ${i.wer} übernehmen?`; return false;
  }

  const us = [
    watch("mahlzeiten", (l) => { meals = l; draw(); }),
    watch("rezepte", (l) => { rezepte = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
    watch("einkauf", (l) => { status = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
