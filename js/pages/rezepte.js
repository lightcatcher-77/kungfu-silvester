import { kommentarHtml, bindKommentare } from "../kommentare.js";
import { watch, add, update, remove } from "../store.js";
import { nameInEssensplan } from "../rezeptname.js";
import { esc, myName, lines, toast } from "../util.js";
import { TAGS, parseIngredient, formatIngredient, GROUP_SIZE, GROUP_PORTIONS, fmtNum } from "../food.js";
import { faktorenVon, saettigungKarte, fuerRezept, veraltet, veraltetText, neuerStand, portionenFuer, zaehle, zahlText } from "../saettigung.js";
import { aiAvailable, generateRecipe } from "../ai.js";

export function renderRezepte(el) {
  let rezepte = [], stored = [], leute = [];
  const zahlen = new Map(); // Rezept-ID -> selbst gewählte {m, w} zum Umrechnen (nur Anzeige)
  let editing = null;
  let open = new Set();
  // Direktlink wie #rezepte/<id>: dieses Rezept aufgeklappt anzeigen
  const focusId = decodeURIComponent(location.hash.split("/")[1] || "");
  let focused = false;
  if (focusId) open.add(focusId);
  let q = "";

  el.innerHTML = `
    <div class="pagehead"><h1><span data-ic='book-open'></span> Rezepte</h1><button class="btn primary" id="new" type="button">+ Rezept</button></div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-book.svg" alt="Panda mit Rezeptbuch"><p class="muted">Unsere Rezeptsammlung. Eigene Rezepte gehen jederzeit, auf Wunsch auch mit KI.</p></div>
    <input id="q" type="search" placeholder="Rezept suchen" style="margin:10px 0 14px">
    <div id="sat"></div>
    <div id="form-slot"></div>
    <div id="list"></div>`;
  const $slot = el.querySelector("#form-slot");
  const $list = el.querySelector("#list");
  const zeigeSat = saettigungKarte(el.querySelector("#sat"));
  // Mengen umrechnen: für wie viele Männer und Frauen wird gekocht?
  const zahlVon = (id) => zahlen.get(id) || zaehle(leute, "", "");
  function mengen(r) {
    const z = zahlVon(r.id), fk = fuerRezept(r, faktorenVon(stored)), p = portionenFuer(z, fk), step = (k, wort) => `
      <div class="stepper"><span>${wort}</span><button class="btn small ghost" type="button" data-step="${k}-" aria-label="${wort}: einer weniger" ${z[k] ? "" : "disabled"}>−</button><b>${z[k]}</b><button class="btn small ghost" type="button" data-step="${k}+" aria-label="${wort}: einer mehr">+</button></div>`;
    return `<div class="steppers">${step("m", "Männer")}${step("w", "Frauen")}</div>
      <p class="meta">${p ? `Mengen für ${zahlText(z)}: ${fmtNum(p)} Portionen (das Rezept ist für ${fmtNum(r.portionen)} geschrieben)` : "Wähl, für wie viele gekocht wird."}</p>
      <p class="meta">1 Portion macht satt: Mann ${fk.mann} %, Frau ${fk.frau} % (${fk.eigen ? "selbst eingetragen" : "Startwert"}) <button class="linkbtn" type="button" data-act="edit">ändern</button></p>
      <ul class="ingr">${p ? (r.zutaten || []).map((x) => `<li>${esc(formatIngredient(x, p / (r.portionen || 1)))}</li>`).join("") : ""}</ul>`;
  }
  // Sättigung hat sich geändert, das Rezept rechnet aber noch mit den alten Werten: Hinweis mit Knopf
  function altHinweis(r) {
    const v = veraltet(r, faktorenVon(stored)); if (!v) return "";
    const z = zahlVon(r.id), a = fmtNum(portionenFuer(z, v.alt)), n = fmtNum(portionenFuer(z, v.neu));
    return `<div class="sat-alt">
      <p><b><span data-ic="triangle-alert"></span> Mengen veraltet</b><br><small>Sättigung geändert: ${veraltetText(v)}.${zahlText(z) ? ` Für ${zahlText(z)}: ${a === n ? `weiter rund ${n}` : `${a} → ${n}`} Portionen.` : ""}</small></p>
      <button class="btn small primary" type="button" data-act="sat-neu" aria-label="Mengen von ${esc(r.name)} aktualisieren"><span data-ic="refresh-cw"></span> Aktualisieren</button>
    </div>`;
  }
  el.querySelector("#new").addEventListener("click", () => { editing = null; showForm({ portionen: GROUP_PORTIONS }); });
  el.querySelector("#q").addEventListener("input", (e) => { q = e.target.value.toLowerCase(); draw(); });

  function showForm(r) {
    const start = fuerRezept({ ...r, satMann: 0, satFrau: 0 }, faktorenVon(stored));
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${editing ? "Rezept bearbeiten" : "Neues Rezept"}</h3>
        ${editing ? "" : `
        <details class="ai-box" ${r.ai ? "open" : ""}>
          <summary><span data-ic="sparkles"></span> Mit KI erstellen lassen</summary>
          <p class="muted"><small>Beschreib kurz, was es geben soll. Die KI schlägt ein günstiges, schnelles Rezept für ${GROUP_SIZE} Personen vor, das du danach noch anpassen kannst.</small></p>
          <input name="wunsch" maxlength="200" placeholder="z. B. schnelles Curry mit Kichererbsen">
          <div class="actions" style="justify-content:flex-start">
            <button class="btn primary small" type="button" id="ai-go"><span data-ic="sparkles"></span> Rezept erstellen</button>
          </div>
          <p class="ai-status muted" id="ai-status"></p>
        </details>`}
        <label>Name<input name="name" required maxlength="80" value="${esc(r.name)}" placeholder="z. B. Raclette"></label>
        <div class="row2">
          <label>Für wie viele Portionen?<input name="portionen" type="number" min="0.5" step="0.1" required value="${esc(r.portionen || GROUP_PORTIONS)}"></label>
          <label>Zubereitung dauert (Min)<input name="dauer" type="number" min="5" step="5" value="${esc(r.dauer || "")}" placeholder="z. B. 45"></label>
        </div>
        <div class="row2">
          <label>1 Portion macht einen Mann satt (%)<input name="satMann" type="number" inputmode="numeric" min="30" max="300" step="1" value="${esc(r.satMann || "")}" placeholder="${editing ? start.mann : "automatisch"}"></label>
          <label>1 Portion macht eine Frau satt (%)<input name="satFrau" type="number" inputmode="numeric" min="30" max="300" step="1" value="${esc(r.satFrau || "")}" placeholder="${editing ? start.frau : "automatisch"}"></label>
        </div>
        <p class="muted"><small>Leer lassen heißt: Startwert, geschätzt aus den Zutaten im Vergleich zu Haferflocken mit Skyr.</small></p>
        <label>Link (optional)<input name="link" type="url" value="${esc(r.link)}" placeholder="https://"></label>
        <label>Zutaten <small class="muted">(eine pro Zeile, z. B. „200 g Mehl“, „2 Zwiebeln“)</small>
          <textarea name="zutaten" rows="6" required>${esc((r.zutaten || []).map((z) => formatIngredient(z)).join("\n"))}</textarea></label>
        <label>Zubereitung<textarea name="zubereitung" rows="4">${esc(r.zubereitung)}</textarea></label>
        <fieldset class="chips"><legend>Passt für</legend>
          ${Object.entries(TAGS).map(([k, v]) => `<label class="chip"><input type="checkbox" name="tags" value="${k}" ${(r.tags || []).includes(k) ? "checked" : ""}>${v}</label>`).join("")}
        </fieldset>
        <div class="actions"><button class="btn" type="button" id="cancel">Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
      </form>`;
    const f = $slot.querySelector("#f");
    f.name.focus();
    if (!editing) wireAi(f);
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = {
        name: f.name.value.trim(), portionen: Number(f.portionen.value) || GROUP_PORTIONS, satMann: Number(f.satMann.value) || 0, satFrau: Number(f.satFrau.value) || 0, dauer: Number(f.dauer.value) || 0, link: f.link.value.trim(),
        zutaten: f.zutaten.value.split("\n").map((l) => l.trim()).filter(Boolean).map(parseIngredient),
        zubereitung: f.zubereitung.value.trim(), tags: [...f.querySelectorAll("[name=tags]:checked")].map((c) => c.value),
      };
      if (editing) {
        const id = editing;
        // Name hier nicht geändert, aber inzwischen woanders (z. B. im Essensplan): den neuen Namen behalten
        if (data.name === r.name) data.name = rezepte.find((x) => x.id === id)?.name || data.name;
        await update("rezepte", id, data);
        await nameInEssensplan(id, data.name);
      } else await add("rezepte", { ...data, satStand: neuerStand(faktorenVon(stored)), von: myName() });
      $slot.innerHTML = ""; editing = null; toast("Rezept gespeichert");
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  // KI-Rezept: Ergebnis in das Formular übernehmen
  function fillFromAi(f, r) {
    f.name.value = r.name;
    f.portionen.value = GROUP_PORTIONS;
    f.zutaten.value = r.zutaten.join("\n");
    f.zubereitung.value = r.zubereitung;
    if (r.dauer) f.dauer.value = r.dauer;
    f.querySelectorAll("[name=tags]").forEach((c) => { c.checked = r.tags.includes(c.value); });
    toast("Rezept übernommen, schau noch mal drüber");
  }
  function wireAi(f) {
    const $s = f.querySelector("#ai-status");
    const tags = () => [...f.querySelectorAll("[name=tags]:checked")].map((c) => c.value);
    f.querySelector("#ai-go").addEventListener("click", async (e) => {
      if (!aiAvailable()) return ($s.textContent = "Die KI ist hier gerade nicht verfügbar.");
      e.target.disabled = true; $s.textContent = "Der Koch-Panda denkt nach …";
      try { fillFromAi(f, await generateRecipe(f.wunsch.value.trim(), tags())); $s.textContent = ""; }
      catch (err) { console.error(err); $s.textContent = "Die KI ist gerade nicht erreichbar. Versuch es gleich noch mal."; }
      finally { e.target.disabled = false; }
    });
  }

  function draw() {
    const list = rezepte.filter((r) => !q || r.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${q ? "Nichts gefunden." : "Noch keine Rezepte. Wer hat ein Lieblingsgericht?"}</p></div>`; return; }
    $list.innerHTML = list.map((r) => `
      <article class="card recipe" data-id="${r.id}">
        <button class="recipe-head" data-act="toggle" type="button" aria-expanded="${open.has(r.id)}">
          <span><b>${esc(r.name)}</b><small class="meta"> · ${fmtNum(r.portionen)} Portionen · ${r.zutaten?.length || 0} Zutaten${r.dauer ? " · " + r.dauer + " Min" : ""}</small></span><span>${open.has(r.id) ? "▴" : "▾"}</span>
        </button>
        ${(r.tags || []).length ? `<p class="tags">${r.tags.map((t) => `<span class="tag">${TAGS[t] || esc(t)}</span>`).join("")}</p>` : ""}
        <div data-alt>${altHinweis(r)}</div>
        ${open.has(r.id) ? `
          <div data-mengen>${mengen(r)}</div>
          ${r.zubereitung ? `<p class="prep">${esc(r.zubereitung).replace(/\n/g, "<br>")}</p>` : ""}
          ${r.link ? `<p><a href="${esc(r.link)}" target="_blank" rel="noopener">Zum Originalrezept <span data-ic='external-link'></span></a></p>` : ""}
          <p class="meta">Eingetragen von ${esc(r.von || "?")}</p>
          <div class="idea-actions">
            <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
            ${r.von === myName() || r.von === "Kochexperte" ? `<button class="btn small ghost danger" data-act="del" type="button">Löschen</button>` : ""}
          </div>
          ${kommentarHtml("rezepte", r.id, r.kommentare)}` : ""}
      </article>`).join("");
  }

  bindKommentare($list);
  $list.addEventListener("click", async (e) => {
    const s = e.target.closest("[data-step]");
    if (s) {
      const r = rezepte.find((x) => x.id === s.closest("[data-id]").dataset.id); if (!r) return;
      const k = s.dataset.step[0], z = { ...zahlVon(r.id) };
      z[k] = Math.max(0, Math.min(30, z[k] + (s.dataset.step[1] === "+" ? 1 : -1)));
      zahlen.set(r.id, z);
      const box = s.closest("[data-mengen]"); box.innerHTML = mengen(r); box.closest("[data-id]").querySelector("[data-alt]").innerHTML = altHinweis(r); box.querySelector(`[data-step="${s.dataset.step}"]`)?.focus();
      return;
    }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const r = rezepte.find((x) => x.id === b.closest("[data-id]").dataset.id); if (!r) return;
    if (b.dataset.act === "toggle") { open.has(r.id) ? open.delete(r.id) : open.add(r.id); draw(); }
    else if (b.dataset.act === "sat-neu") {
      b.disabled = true;
      try { await update("rezepte", r.id, { satStand: neuerStand(faktorenVon(stored)) }); toast(`${r.name}: Mengen aktualisiert`); }
      catch (err) { console.error(err); b.disabled = false; toast("Das hat nicht geklappt"); }
    }
    else if (b.dataset.act === "edit") { editing = r.id; showForm(r); }
    else if (b.dataset.sure) { await remove("rezepte", r.id); toast("Gelöscht"); }
    else { b.dataset.sure = "1"; b.textContent = "Wirklich löschen?"; }
  });

  const neuRechnen = () => {
    zeigeSat(faktorenVon(stored));
    $list.querySelectorAll("[data-mengen]").forEach((b) => { const r = rezepte.find((x) => x.id === b.closest("[data-id]").dataset.id); if (r) b.innerHTML = mengen(r); });
    $list.querySelectorAll("[data-alt]").forEach((b) => { const r = rezepte.find((x) => x.id === b.closest("[data-id]").dataset.id); if (r) b.innerHTML = altHinweis(r); });
  };
  const us = [watch("mahlzeiten", (l) => { stored = l; neuRechnen(); }), watch("leute", (l) => { leute = l; neuRechnen(); })];
  us.push(watch("rezepte", (l) => {
    rezepte = l.filter((r) => !r._marker); draw();
    if (focusId && !focused) {
      const card = $list.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
      if (card) { focused = true; card.classList.add("focus"); setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
    }
  }));
  return () => us.forEach((u) => u && u());
}
