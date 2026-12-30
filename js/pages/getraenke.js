// Getränkeplanung: wer trinkt was, wie viel pro Tag, und was daraus für die zwei Einkäufe folgt.
import { watch, set, remove } from "../store.js";
import { esc, myName, dayShort, toast, DAYS } from "../util.js";
import { fmtNum, GROUP_SIZE } from "../food.js";
import { TYP, STANDARD, VORSCHLAEGE, RESERVE, getraenkeVon, tageVonGetraenk, bedarfProTag, packungen, KAFFEE_ID, kaffeeTrinker } from "../getraenke.js";
import { tripsVon, PLAN_ID, tripGetraenk, pretty } from "./einkauf.js";
import { burst } from "../fireworks.js";

const ALLE = DAYS.map((d) => d.id);
const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const zahl = (v) => { const n = parseFloat(String(v || "").replace(",", ".")); return n > 0 ? n : 0; };
const komma = (n) => (Number(n) ? String(n).replace(".", ",") : "");
const einheitText = (g) => g.einheit || "Stück";
const istStandard = (id) => STANDARD.some((s) => s.id === id);

export function renderGetraenke(el) {
  let docs = [], leute = [], status = [], editing = null;
  el.innerHTML = `
    <h1><span data-ic="cup-soda"></span> Getränke</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-shop.svg" alt="Panda mit Einkaufstüte">Hier geht es nicht ums Sattwerden, sondern darum, wie viel jeder am Tag trinkt, zum Beispiel Milch und Hafermilch für den Kaffee. Für den Kaffee stellt ihr nur ein, wie viele Kaffee trinken. Die Mengen landen automatisch in der Einkaufsliste.</p>
    <div id="form-slot"></div>
    <section class="card" id="kaffee"></section>
    <div id="list"></div>
    <section class="card" id="quick"></section>
    <details class="card how">
      <summary>So wird gerechnet</summary>
      <ul>
        <li>Leute, die es trinken × Tassen oder Gläser pro Tag × Menge pro Tasse, für jeden Tag mit allen, die da sind. Dazu ${Math.round((RESERVE - 1) * 100)} % Reserve.</li>
        <li>Daumen hoch heißt „trinke ich“, Daumen runter „trinke ich nicht“. Wer nichts antippt, wird mitgerechnet. Das gilt nicht für Milch im Kaffee.</li>
        <li>Milchsorten für den Kaffee brauchen keine Daumen: Die eingestellte Zahl der Kaffeetrinker teilt sich gleichmäßig auf die Sorten auf. Trägst du bei einer Sorte unter „Bearbeiten“ eine feste Personenzahl ein, bekommen die anderen den Rest.</li>
        <li>Milch aus Rezepten und vom Frühstück kommt in der <a href="#einkauf">Einkaufsliste</a> noch dazu und steht dort in einer Summe.</li>
      </ul>
    </details>`;
  const $slot = el.querySelector("#form-slot"), $list = el.querySelector("#list"), $quick = el.querySelector("#quick");
  const alle = () => getraenkeVon(docs);
  const plan = () => status.find((s) => s.id === PLAN_ID) || {};
  // Standard-Getränke gibt es in der Datenbank erst, wenn jemand etwas ändert
  const basis = (g) => { if (docs.some((d) => d.id === g.id)) return {}; const { id, ...rest } = g; return rest; };
  const neueId = (name) => `getraenk-${slug(name)}-${Date.now().toString(36)}`;
  const fehler = (err) => { console.error(err); toast("Das hat nicht geklappt"); };

  function drawList() {
    const list = alle(), me = myName();
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch keine Getränke. Tippe unten einen Vorschlag an.</p></div>`; return; }
    $list.innerHTML = list.map((g) => {
      const up = (g.stimmen || []).includes(me), down = (g.dagegen || []).includes(me);
      const tage = bedarfProTag(g, list, leute, kaffeeTrinker(docs)), t = tageVonGetraenk(g);
      const kauf = tripsVon(plan()).map((tr) => ({ tr, menge: tage.filter((d) => tripGetraenk(d.tag, g, plan()) === tr.nr).reduce((a, d) => a + d.menge, 0) })).filter((k) => k.menge > 0);
      return `
      <article class="card fr-item" data-id="${esc(g.id)}">
        <div class="idea-top">
          <div>
            <h3>${esc(g.name)}</h3>
            <p class="meta">${esc(komma(g.anzahl))} × ${esc(komma(g.menge))} ${esc(einheitText(g))} pro Person und Tag${g.kaffee ? " · für den Kaffee" : ""}</p>
            <p class="meta">${t.length === ALLE.length ? "an allen Tagen" : t.map(dayShort).map(esc).join(", ")}${Number(g.personen) > 0 ? ` · fest ${esc(komma(g.personen))} ${Number(g.personen) === 1 ? "Person" : "Personen"}` : ""}</p>
          </div>
          ${g.kaffee ? "" : `<div class="votes">
            <button class="vote ${up ? "on" : ""}" data-act="stimmen" type="button" aria-pressed="${up}" aria-label="Trinke ich" title="${esc((g.stimmen || []).join(", "))}"><span data-ic="thumbs-up"></span><b>${g.stimmen?.length || 0}</b></button>
            <button class="vote down ${down ? "on" : ""}" data-act="dagegen" type="button" aria-pressed="${down}" aria-label="Trinke ich nicht" title="${esc((g.dagegen || []).join(", "))}"><span data-ic="thumbs-down"></span><b>${g.dagegen?.length || 0}</b></button>
          </div>`}
        </div>
        ${!g.kaffee && (g.stimmen?.length || g.dagegen?.length) ? `<p class="meta">${[g.stimmen?.length ? "Trinken mit: " + g.stimmen.map(esc).join(", ") : "", g.dagegen?.length ? "Trinken nicht mit: " + g.dagegen.map(esc).join(", ") : ""].filter(Boolean).join(" · ")}</p>` : ""}
        ${kauf.map((k) => { const p = packungen(k.menge, g.packung, g.einheit); return `<div class="fr-row"><div><b>${k.tr.titel}</b> <small class="muted">${k.tr.wann}</small></div><div class="fr-qty">${pretty(k.menge, g.einheit)}${g.einheit ? "" : " Stück"}${p ? ` <small class="muted">(${p})</small>` : ""}</div></div>`; }).join("") || `<p class="meta">Trinkt gerade niemand, wird nicht eingekauft.</p>`}
        ${tage.length ? `<p class="meta"><small>Gerechnet mit ${tage.map((d) => `${esc(dayShort(d.tag).slice(0, 2))} ${fmtNum(d.personen)}`).join(" · ")} Personen</small></p>` : ""}
        <div class="idea-actions">
          <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
          <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
        </div>
      </article>`;
    }).join("") + `<p class="center"><a class="btn small" href="#einkauf"><span data-ic="shopping-cart"></span> Zur Einkaufsliste</a></p>`;
  }

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const g = alle().find((x) => x.id === b.closest("[data-id]").dataset.id); if (!g) return;
    const act = b.dataset.act, me = myName();
    try {
      if (act === "stimmen" || act === "dagegen") {
        const on = !(g[act] || []).includes(me), ohne = (l) => (l || []).filter((n) => n !== me);
        if (on && act === "stimmen") { const r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top); }
        await set("mahlzeiten", g.id, { ...basis(g), stimmen: ohne(g.stimmen), dagegen: ohne(g.dagegen), ...(on ? { [act]: [...ohne(g[act]), me] } : {}) });
      } else if (act === "edit") { editing = g; showForm(); }
      else if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Wirklich entfernen?"; }
      else { istStandard(g.id) ? await set("mahlzeiten", g.id, { typ: TYP, ausgeblendet: true }) : await remove("mahlzeiten", g.id); toast("Entfernt"); }
    } catch (err) { fehler(err); }
  });

  function drawQuick() {
    const da = new Set(alle().map((g) => g.name.toLowerCase()));
    const frei = [...STANDARD, ...VORSCHLAEGE].filter((v) => !da.has(v.name.toLowerCase()));
    $quick.innerHTML = `<h3>Was soll es noch geben?</h3>
      ${frei.length ? `<p class="muted"><small>Tippen, um es auf die Liste zu setzen. Die Mengen sind Startwerte und lassen sich ändern.</small></p>
      <div class="presets">${frei.map((v) => `<button class="chip preset" type="button" data-neu="${esc(v.name)}"><span data-ic="plus"></span> ${esc(v.name)}</button>`).join("")}</div>` : ""}
      <button class="btn small" id="own" type="button"><span data-ic="plus"></span> Eigenes Getränk</button>`;
  }
  $quick.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-neu]");
    if (e.target.closest("#own")) { editing = { neu: true, anzahl: 1, menge: 200, einheit: "ml" }; showForm(); return; }
    if (!b) return;
    const v = [...STANDARD, ...VORSCHLAEGE].find((x) => x.name === b.dataset.neu);
    const { id, ...data } = v;
    try {
      await set("mahlzeiten", id || neueId(v.name), { typ: TYP, tage: ALLE, von: myName(), erstellt: Date.now(), ...data, ausgeblendet: false });
      toast(`${v.name} ist auf der Liste`);
    } catch (err) { fehler(err); }
  });

  function showForm() {
    const g = editing, tage = tageVonGetraenk(g);
    $slot.innerHTML = `
      <form class="card form" autocomplete="off">
        <h3>${g.neu ? "Eigenes Getränk" : esc(g.name) + " bearbeiten"}</h3>
        <label>Name<input name="name" required maxlength="60" value="${esc(g.name)}" placeholder="z. B. Mandelmilch"></label>
        <label class="chip"><input type="checkbox" name="kaffee" ${g.kaffee ? "checked" : ""}> Milchsorte für den Kaffee (wird mit den anderen Sorten aufgeteilt)</label>
        <label>Tassen oder Gläser pro Person und Tag<input name="anzahl" inputmode="decimal" required value="${esc(komma(g.anzahl))}"></label>
        <div class="row2">
          <label>Menge pro Tasse oder Glas<input name="menge" inputmode="decimal" required value="${esc(komma(g.menge))}"></label>
          <label>Einheit<select name="einheit">${[["ml", "ml"], ["g", "g"], ["", "Stück"]].map(([v, l]) => `<option value="${v}" ${v === (g.einheit || "") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        </div>
        <div class="row2">
          <label>Packungsgröße <small class="muted">(gleiche Einheit, 1 l = 1000)</small><input name="packung" inputmode="decimal" value="${esc(komma(g.packung))}" placeholder="z. B. 1000"></label>
          <label>Feste Personenzahl <small class="muted">(leer = automatisch)</small><input name="personen" inputmode="decimal" value="${esc(komma(g.personen))}"></label>
        </div>
        <fieldset class="chips"><legend>An welchen Tagen?</legend>
          ${DAYS.map((d) => `<label class="chip"><input type="checkbox" name="tage" value="${d.id}" ${tage.includes(d.id) ? "checked" : ""}> ${esc(d.short)}</label>`).join("")}
        </fieldset>
        <div class="actions"><button class="btn" type="button" data-x>Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
      </form>`;
    const f = $slot.querySelector("form"), zu = () => { $slot.innerHTML = ""; editing = null; };
    f.querySelector("[data-x]").addEventListener("click", zu);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const anzahl = zahl(f.anzahl.value), menge = zahl(f.menge.value);
      if (!anzahl || !menge) { toast("Bitte Tassen und Menge als Zahl eintragen"); return; }
      const picked = [...f.querySelectorAll("[name=tage]:checked")].map((c) => c.value);
      const data = { typ: TYP, name: f.name.value.trim(), kaffee: f.kaffee.checked, anzahl, menge, einheit: f.einheit.value, packung: zahl(f.packung.value), personen: zahl(f.personen.value), tage: picked.length ? picked : ALLE };
      try {
        await set("mahlzeiten", g.neu ? neueId(data.name) : g.id, { ...(g.neu ? { von: myName(), erstellt: Date.now() } : basis(g)), ...data });
        zu(); toast("Gespeichert");
      } catch (err) { fehler(err); }
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  const $kaffee = el.querySelector("#kaffee");
  function drawKaffee() {
    const n = kaffeeTrinker(docs);
    $kaffee.innerHTML = `<h3>Wie viele trinken Kaffee?</h3>
      <div class="actions"><button class="btn small" type="button" data-k="-1" aria-label="Einer weniger" ${n <= 0 ? "disabled" : ""}>−</button>
      <b aria-live="polite">${n} von ${GROUP_SIZE} Personen</b>
      <button class="btn small" type="button" data-k="1" aria-label="Einer mehr" ${n >= GROUP_SIZE ? "disabled" : ""}>+</button></div>
      <p class="meta">Danach richtet sich die Milch für den Kaffee, aufgeteilt auf alle Milchsorten.</p>`;
  }
  $kaffee.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-k]"); if (!b) return;
    const n = Math.max(0, Math.min(GROUP_SIZE, kaffeeTrinker(docs) + Number(b.dataset.k)));
    try { await set("mahlzeiten", KAFFEE_ID, { typ: "kaffee", personen: n }); } catch (err) { fehler(err); }
  });

  const draw = () => { drawKaffee(); drawList(); drawQuick(); };
  const us = [
    watch("mahlzeiten", (l) => { docs = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
    watch("einkauf", (l) => { status = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
