import { watch, add, set, update, remove } from "../store.js";
import { esc, myName, dayShort, toast, ls } from "../util.js";
import { allMeals, guessCategory, fmtNum, mealPortions, roundQty, isMitbring, mitbringPortionen } from "../food.js";
import { berechne, BUFFETS, aktiveTage } from "../buffet-calc.js";

const CAT_ORDER = ["Obst & Gemüse", "Brot & Backwaren", "Kühlregal", "Fleisch & Fisch", "Tiefkühl", "Vorrat", "Getränke", "Haushalt & Party", "Sonstiges"];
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
function pretty(menge, einheit) {
  menge = roundQty(menge, einheit);
  if (einheit === "g" && menge >= 1000) return `${fmtNum(menge / 1000)} kg`;
  if (einheit === "ml" && menge >= 1000) return `${fmtNum(menge / 1000)} l`;
  return [fmtNum(menge), einheit].filter(Boolean).join(" ");
}

/** Baut die automatische Liste aus allen geplanten Mahlzeiten mit Rezept. */
function buildAuto(meals, rezepte, leute = []) {
  const map = new Map();
  for (const m of allMeals(meals)) {
    const r = rezepte.find((x) => x.id === m.rezeptId);
    if (!r || isMitbring(m)) continue; // Silvester-Buffet: jeder bringt selbst mit
    const factor = mealPortions(m) / (r.portionen || 1);
    for (const z of r.zutaten || []) {
      const [menge, einheit] = norm((z.menge || 0) * factor, z.einheit);
      const id = "auto_" + keyOf(z.name) + "_" + keyOf(einheit || "x");
      const e = map.get(id) || { id, name: z.name, einheit, menge: 0, kategorie: z.kategorie || guessCategory(z.name), fuer: [] };
      e.menge += menge;
      const label = `${r.name} (${dayShort(m.tag)})`;
      if (!e.fuer.includes(label)) e.fuer.push(label);
      map.set(id, e);
    }
  }
  // Silvester-Buffet: was zentral eingekauft wird (Rezept skaliert oder selbst eingetragene Gesamtmengen)
  for (const i of meals.filter((m) => m.typ === "mitbring" && m.zentral)) {
    const r = i.rezeptId && rezepte.find((x) => x.id === i.rezeptId);
    const zut = r ? r.zutaten || [] : i.zutaten || [];
    const factor = r ? mitbringPortionen(i) / (r.portionen || 1) : 1;
    for (const z of zut) {
      const [menge, einheit] = norm((z.menge || 0) * factor, z.einheit);
      const id = "auto_" + keyOf(z.name) + "_" + keyOf(einheit || "x");
      const e = map.get(id) || { id, name: z.name, einheit, menge: 0, kategorie: z.kategorie || guessCategory(z.name), fuer: [] };
      e.menge += menge;
      const label = `${i.name} (Silvester-Buffet)`;
      if (!e.fuer.includes(label)) e.fuer.push(label);
      map.set(id, e);
    }
  }
  // Frühstück und Mittagessen: Mengen aus den Wünschen und Votes (Sättigungsmodell)
  for (const kind of Object.keys(BUFFETS)) {
    const cfg = BUFFETS[kind];
    const wuensche = meals.filter((m) => m.typ === kind);
    const days = aktiveTage(kind, meals);
    if (!wuensche.length || !days.length) continue;
    for (const z of berechne(wuensche, leute, days, kind).zutaten) {
      const [menge, einheit] = norm(z.menge, z.einheit);
      const id = "auto_" + keyOf(z.name) + "_" + keyOf(einheit || "x");
      const e = map.get(id) || { id, name: z.name, einheit, menge: 0, kategorie: z.kategorie || guessCategory(z.name), fuer: [] };
      e.menge += menge;
      const label = `${cfg.wort} (${z.fuer.join(", ")})`;
      if (!e.fuer.includes(label)) e.fuer.push(label);
      map.set(id, e);
    }
  }
  return [...map.values()];
}

export function renderEinkauf(el) {
  let meals = [], rezepte = [], leute = [], status = [];
  let filter = ls.get("ks:einkauffilter") || "alle";

  el.innerHTML = `
    <h1><span data-ic="shopping-cart"></span> Einkaufsliste</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-shop.svg" alt="Panda mit Einkaufstüte">Zutaten aus dem Essensplan kommen automatisch dazu und werden zusammengerechnet. Alles andere trägst du unten selbst ein.</p>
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
  const f = el.querySelector("#f");
  el.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; ls.set("ks:einkauffilter", filter); draw(); }));

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = f.name.value.trim();
    await add("einkauf", { manuell: true, name, kategorie: guessCategory(name) === "Sonstiges" ? "Haushalt & Party" : guessCategory(name), erledigt: false, wer: "", von: myName() });
    f.reset(); toast("Hinzugefügt");
  });

  function items() {
    const st = new Map(status.map((s) => [s.id, s]));
    const auto = buildAuto(meals, rezepte, leute).map((a) => ({ ...a, ...(st.get(a.id) || {}), auto: true, label: pretty(a.menge, a.einheit) + " " + a.name }));
    const manual = status.filter((s) => s.manuell).map((s) => ({ ...s, label: s.name }));
    return [...auto, ...manual].filter((i) => !i.entfernt);
  }

  function draw() {
    el.querySelectorAll("[data-f]").forEach((b) => b.classList.toggle("on", b.dataset.f === filter));
    const all = items();
    const done = all.filter((i) => i.erledigt || i.vorhanden).length;
    el.querySelector("#sum").innerHTML = all.length ? `<small>${done} von ${all.length} erledigt</small>` : "";
    let list = all;
    if (filter === "offen") list = list.filter((i) => !i.erledigt && !i.vorhanden);
    if (filter === "meine") list = list.filter((i) => i.wer === myName());
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${all.length ? "Hier ist nichts mehr offen." : "Noch leer. Trag Rezepte in den Essensplan ein oder füge oben etwas hinzu."}</p></div>`; return; }
    const groups = new Map();
    for (const i of list) { const k = CAT_ORDER.includes(i.kategorie) ? i.kategorie : "Sonstiges"; (groups.get(k) || groups.set(k, []).get(k)).push(i); }
    $list.innerHTML = CAT_ORDER.filter((c) => groups.has(c)).map((c) => `
      <section class="card shop">
        <h3>${c}</h3>
        ${groups.get(c).sort((a, b) => (a.erledigt || a.vorhanden) - (b.erledigt || b.vorhanden) || a.name.localeCompare(b.name)).map((i) => `
          <div class="shop-item ${i.erledigt || i.vorhanden ? "done" : ""}" data-id="${i.id}">
            <label class="check"><input type="checkbox" data-act="check" ${i.erledigt ? "checked" : ""}><span>${esc(i.label)}</span></label>
            <div class="shop-meta">
              ${i.fuer?.length ? `<small class="muted">für ${i.fuer.map(esc).join(", ")}</small>` : ""}
              ${i.vorhanden ? `<small class="muted">· schon da / bringt jemand mit</small>` : ""}
            </div>
            <div class="shop-actions">
              <button class="btn small ${i.wer ? "" : "ghost"}" data-act="wer" type="button">${i.wer ? "<span data-ic='shopping-bag'></span> " + esc(i.wer) : "Ich kaufe"}</button>
              <button class="btn small ghost" data-act="da" type="button">${i.vorhanden ? "Doch kaufen" : "Schon da"}</button>
              <button class="btn small ghost danger" data-act="del" type="button" aria-label="Entfernen"><span data-ic='x'></span></button>
            </div>
          </div>`).join("")}
      </section>`).join("");
  }

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = items().find((x) => x.id === b.closest("[data-id]").dataset.id); if (!i) return;
    const save = (data) => i.auto ? set("einkauf", i.id, data) : update("einkauf", i.id, data);
    const act = b.dataset.act;
    if (act === "check") await save({ erledigt: b.checked, wer: i.wer || myName() });
    else if (act === "wer") await save({ wer: i.wer === myName() ? "" : (i.wer && !confirmSteal(b, i)) ? i.wer : myName() });
    else if (act === "da") await save({ vorhanden: !i.vorhanden });
    else if (act === "del") {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Sicher?"; return; }
      i.auto ? await set("einkauf", i.id, { entfernt: true }) : await remove("einkauf", i.id);
    }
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
