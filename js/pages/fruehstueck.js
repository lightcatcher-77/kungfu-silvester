// Frühstücks-Wunschliste: eintragen, voten, Mengen aus dem Sättigungsmodell berechnen.
// Die Wünsche liegen in der Sammlung "mahlzeiten" (typ: "fruehstueck", ohne Feld "tag"),
// damit die vorhandenen Firestore-Regeln weiter passen.
import { watch, set, remove, toggleInList } from "../store.js";
import { esc, myName, dayShort, toast, lines } from "../util.js";
import { parseIngredient, formatIngredient, fmtNum } from "../food.js";
import { BREAKFAST_DAYS, PRESETS, SAT_LEVELS, satLabel, berechne, RESERVE, MAXP } from "../fruehstueck-calc.js";
import { burst } from "../fireworks.js";

const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const portionText = (it) => (it.zutaten || []).map((z) => formatIngredient(z, 1)).join(", ");

export function renderFruehstueck(el) {
  let docs = [], leute = [];
  let editing = null; // Wunsch-Objekt oder {neu: true}

  el.innerHTML = `
    <h1><span data-ic="coffee"></span> Frühstück</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-chef.svg" alt="Koch-Panda">Hier kommt rein, was es zum Frühstück geben soll. Alle stimmen ab, und daraus rechnet die Seite die Mengen so, dass jeder insgesamt gut satt wird. Rezepte braucht es dafür nicht.</p>
    <p class="muted"><small>Frühstück gibt es am ${BREAKFAST_DAYS.map(dayShort).join(", ")}</small></p>
    <section class="card" id="quick"></section>
    <div id="form-slot"></div>
    <div id="wishes"></div>
    <div id="result"></div>
    <details class="card how">
      <summary>So wird gerechnet</summary>
      <ul>
        <li>Jede Person hat pro Frühstück ein Sättigungs-Budget von 1,0 („angenehm satt“).</li>
        <li>Das Budget teilt sich gleichmäßig auf alles auf, wofür sie gestimmt hat. Wer für Rührei <b>und</b> Nutella-Toast stimmt, bekommt je ein halbes Budget und isst deshalb weniger Rührei, als wenn es nur Rührei gäbe.</li>
        <li>Jedes Gericht hat einen Sättigungswert. Eine Portion Rührei aus 2 Eiern füllt zum Beispiel 0,3 vom Budget. Portionen pro Person = Budget-Anteil geteilt durch Sättigungswert, höchstens ${MAXP} pro Gericht.</li>
        <li>Wer noch nicht abgestimmt hat, wird mit „mag alles“ gerechnet, damit nichts fehlt.</li>
        <li>Obendrauf kommen ${Math.round((RESERVE - 1) * 100)} % Reserve. Wir sind 7 Personen, alle bekommen volle Portionen.</li>
        <li>Die Mengen landen automatisch in der <a href="#einkauf">Einkaufsliste</a>.</li>
      </ul>
    </details>`;
  const $quick = el.querySelector("#quick"), $slot = el.querySelector("#form-slot");
  const $wishes = el.querySelector("#wishes"), $result = el.querySelector("#result");
  const wishes = () => docs.filter((d) => d.typ === "fruehstueck").sort((a, b) => (b.stimmen?.length || 0) - (a.stimmen?.length || 0) || (a.erstellt || 0) - (b.erstellt || 0));

  async function create(data) {
    const id = "fr-" + slug(data.name) + "-" + Date.now().toString(36);
    await set("mahlzeiten", id, { typ: "fruehstueck", tage: BREAKFAST_DAYS, stimmen: [myName()], von: myName(), erstellt: Date.now(), ...data });
  }

  function drawQuick() {
    const have = new Set(wishes().map((w) => w.name.toLowerCase()));
    const free = PRESETS.filter((p) => !have.has(p.name.toLowerCase()));
    $quick.innerHTML = `<h3>Was soll es geben?</h3>
      ${free.length ? `<p class="muted"><small>Tippen, um einen Vorschlag auf die Liste zu setzen. Menge und Sättigung stehen schon drin und lassen sich später ändern.</small></p>
      <div class="presets">${free.map((p) => `<button class="chip preset" type="button" data-preset="${esc(p.name)}"><span data-ic="plus"></span> ${esc(p.name)}</button>`).join("")}</div>` : `<p class="muted"><small>Alle Vorschläge sind schon auf der Liste.</small></p>`}
      <button class="btn small" id="own" type="button"><span data-ic="plus"></span> Eigenes Gericht</button>`;
  }
  $quick.addEventListener("click", async (e) => {
    const pb = e.target.closest("[data-preset]");
    if (pb) {
      const p = PRESETS.find((x) => x.name === pb.dataset.preset);
      await create({ name: p.name, sat: p.sat, zutaten: p.zutaten.map(parseIngredient) });
      burst(e.clientX, e.clientY); toast(`${p.name} ist auf der Liste`);
    } else if (e.target.closest("#own")) { editing = { neu: true }; showForm(); }
  });

  function showForm() {
    const w = editing, tage = w.tage?.length ? w.tage : BREAKFAST_DAYS;
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${w.neu ? "Eigenes Frühstücksgericht" : esc(w.name) + " bearbeiten"}</h3>
        <label>Name<input name="name" required maxlength="60" value="${esc(w.name)}" placeholder="z. B. Bagel mit Frischkäse"></label>
        <label>Zutaten für 1 Portion <small class="muted">(eine pro Zeile, z. B. „2 Scheiben Toast“, „20 g Nutella“)</small>
          <textarea name="zutaten" rows="4" required>${esc((w.zutaten || []).map((z) => formatIngredient(z, 1)).join("\n"))}</textarea></label>
        <label>Wie sättigend ist 1 Portion?
          <select name="sat">${SAT_LEVELS.map((s) => `<option value="${s.v}" ${s.v === (Number(w.sat) || 0.3) ? "selected" : ""}>${s.label} (${fmtNum(s.v)})</option>`).join("")}</select></label>
        <fieldset class="chips"><legend>An welchen Tagen?</legend>
          ${BREAKFAST_DAYS.map((d) => `<label class="chip"><input type="checkbox" name="tage" value="${d}" ${tage.includes(d) ? "checked" : ""}> ${esc(dayShort(d))}</label>`).join("")}
        </fieldset>
        <div class="actions"><button class="btn" type="button" id="cancel">Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
      </form>`;
    const f = $slot.querySelector("#f");
    f.name.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const picked = [...f.querySelectorAll("[name=tage]:checked")].map((c) => c.value);
      const data = {
        name: f.name.value.trim(), sat: Number(f.sat.value) || 0.3, tage: picked.length ? picked : BREAKFAST_DAYS,
        zutaten: lines(f.zutaten.value).map(parseIngredient),
      };
      if (w.neu) await create(data); else await set("mahlzeiten", w.id, data);
      $slot.innerHTML = ""; editing = null; toast("Gespeichert");
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  function drawWishes() {
    const me = myName(), list = wishes();
    if (!list.length) { $wishes.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch keine Wünsche. Was darf auf den Frühstückstisch?</p></div>`; return; }
    $wishes.innerHTML = list.map((w) => {
      const voted = (w.stimmen || []).includes(me);
      const tage = (w.tage?.length ? w.tage : BREAKFAST_DAYS);
      return `
      <article class="card fr-item" data-id="${w.id}">
        <div class="idea-top">
          <div>
            <h3>${esc(w.name)}</h3>
            <p class="meta">1 Portion: ${esc(portionText(w))}</p>
            <p class="meta">macht etwa ${Math.round((Number(w.sat) || 0.3) * 100)} % satt (${esc(satLabel(Number(w.sat) || 0.3))}) · ${tage.length === BREAKFAST_DAYS.length ? "an allen Tagen" : tage.map(dayShort).map(esc).join(", ")}</p>
          </div>
          <button class="vote ${voted ? "on" : ""}" data-act="vote" type="button" aria-pressed="${voted}" aria-label="Das möchte ich zum Frühstück" title="${esc((w.stimmen || []).join(", "))}">
            <span data-ic="thumbs-up"></span><b>${w.stimmen?.length || 0}</b>
          </button>
        </div>
        ${w.stimmen?.length ? `<p class="meta">Dafür: ${w.stimmen.map(esc).join(", ")}</p>` : ""}
        <div class="idea-actions">
          <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
          <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
        </div>
      </article>`;
    }).join("");
  }
  $wishes.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const w = wishes().find((x) => x.id === b.closest("[data-id]").dataset.id); if (!w) return;
    if (b.dataset.act === "vote") {
      const on = !(w.stimmen || []).includes(myName());
      if (on) { const r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top); }
      await toggleInList("mahlzeiten", w.id, "stimmen", myName(), on);
    } else if (b.dataset.act === "edit") { editing = w; showForm(); }
    else if (b.dataset.sure) { await remove("mahlzeiten", w.id); toast("Entfernt"); }
    else { b.dataset.sure = "1"; b.textContent = "Wirklich entfernen?"; }
  });

  function drawResult() {
    const list = wishes();
    if (!list.length) { $result.innerHTML = ""; return; }
    const calc = berechne(list, leute);
    const open = calc.persons.filter((p) => p.alles && !p.offen).map((p) => p.name);
    const free = calc.persons.filter((p) => p.offen).length;
    const days = Object.keys(calc.tage);
    $result.innerHTML = `<h2 class="h2">Das wird gebraucht</h2>
      ${open.length || free ? `<p class="muted"><small>${open.length ? `Noch nicht abgestimmt: ${open.map(esc).join(", ")} (wir rechnen mit „mag alles“). ` : ""}${free ? `${free} von 7 Plätzen sind noch ohne Namen und zählen auch mit „mag alles“.` : ""}</small></p>` : ""}
      ${days.map((d) => {
        const t = calc.tage[d];
        return `<section class="card fr-day"><h3>${esc(dayShort(d))}</h3>
          ${t.rows.sort((a, b) => b.portionen - a.portionen).map((r) => `
            <div class="fr-row"><div><b>${esc(r.item.name)}</b><small class="muted"> · ${r.esser} von 7 essen mit, Ø ${fmtNum(r.portionen / RESERVE / Math.max(1, r.esser))} Portionen pro Esser</small></div>
              <div class="fr-qty">${fmtNum(Math.ceil(r.portionen * 2) / 2)} Portionen</div>
              <small class="muted">${(r.item.zutaten || []).map((z) => esc(formatIngredient(z, r.portionen))).join(", ")}</small></div>`).join("")}
          ${t.hinweise.length ? `<p class="warn"><span data-ic='triangle-alert'></span> Wenig Auswahl für ${t.hinweise.map((h) => esc(h.name) + " (ca. " + Math.round(h.fill * 100) + " % satt)").join(", ")}. Ein weiteres Gericht, das passt, würde helfen.</p>` : ""}
        </section>`;
      }).join("")}
      <p class="center"><a class="btn small" href="#einkauf"><span data-ic="shopping-cart"></span> Zur Einkaufsliste</a></p>`;
  }

  const draw = () => { drawQuick(); drawWishes(); drawResult(); };
  const us = [
    watch("mahlzeiten", (l) => { docs = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
