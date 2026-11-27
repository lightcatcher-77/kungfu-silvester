import { watch, add, update, remove } from "../store.js";
import { esc, myName, lines, toast } from "../util.js";
import { TAGS, parseIngredient, formatIngredient, GROUP_SIZE, GROUP_PORTIONS, fmtNum } from "../food.js";
import { aiAvailable, generateRecipe, buildPrompt, parseRecipeText } from "../ai.js";

export function renderRezepte(el) {
  let rezepte = [];
  let editing = null;
  let open = new Set();
  // Direktlink wie #rezepte/<id>: dieses Rezept aufgeklappt anzeigen
  const focusId = decodeURIComponent(location.hash.split("/")[1] || "");
  let focused = false;
  if (focusId) open.add(focusId);
  let q = "";

  el.innerHTML = `
    <div class="pagehead"><h1><span data-ic='book-open'></span> Rezepte</h1><button class="btn primary" id="new" type="button">+ Rezept</button></div>
    <input id="q" type="search" placeholder="Rezept suchen" style="margin:10px 0 14px">
    <div id="form-slot"></div>
    <div id="list"></div>`;
  const $slot = el.querySelector("#form-slot");
  const $list = el.querySelector("#list");
  el.querySelector("#new").addEventListener("click", () => { editing = null; showForm({ portionen: GROUP_PORTIONS }); });
  el.querySelector("#q").addEventListener("input", (e) => { q = e.target.value.toLowerCase(); draw(); });

  function showForm(r) {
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
            <button class="btn small ghost" type="button" id="ai-copy">Prompt kopieren</button>
          </div>
          <p class="ai-status muted" id="ai-status"></p>
          <div id="ai-paste" hidden>
            <label>Antwort aus Claude oder ChatGPT hier einfügen<textarea name="paste" rows="4" placeholder='{"name": ...}'></textarea></label>
            <button class="btn small" type="button" id="ai-apply">Übernehmen</button>
          </div>
        </details>`}
        <label>Name<input name="name" required maxlength="80" value="${esc(r.name)}" placeholder="z. B. Raclette"></label>
        <div class="row2">
          <label>Für wie viele Portionen?<input name="portionen" type="number" min="0.5" step="0.1" required value="${esc(r.portionen || GROUP_PORTIONS)}"></label>
          <label>Link (optional)<input name="link" type="url" value="${esc(r.link)}" placeholder="https://"></label>
        </div>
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
        name: f.name.value.trim(), portionen: Number(f.portionen.value) || GROUP_PORTIONS, link: f.link.value.trim(),
        zutaten: f.zutaten.value.split("\n").map((l) => l.trim()).filter(Boolean).map(parseIngredient),
        zubereitung: f.zubereitung.value.trim(), tags: [...f.querySelectorAll("[name=tags]:checked")].map((c) => c.value),
      };
      if (editing) await update("rezepte", editing, data); else await add("rezepte", { ...data, von: myName() });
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
    f.querySelectorAll("[name=tags]").forEach((c) => { c.checked = r.tags.includes(c.value); });
    toast("Rezept übernommen, schau noch mal drüber");
  }
  function wireAi(f) {
    const $s = f.querySelector("#ai-status");
    const tags = () => [...f.querySelectorAll("[name=tags]:checked")].map((c) => c.value);
    const showPaste = (msg) => { $s.textContent = msg; f.querySelector("#ai-paste").hidden = false; };
    f.querySelector("#ai-go").addEventListener("click", async (e) => {
      if (!aiAvailable()) return showPaste("Die KI ist hier noch nicht eingerichtet. Nutz „Prompt kopieren“ und füge die Antwort unten ein.");
      e.target.disabled = true; $s.textContent = "Der Koch-Panda denkt nach …";
      try { fillFromAi(f, await generateRecipe(f.wunsch.value.trim(), tags())); $s.textContent = ""; }
      catch (err) { console.error(err); showPaste("Die KI ist gerade nicht erreichbar. Alternativ: „Prompt kopieren“, in Claude oder ChatGPT einfügen und die Antwort hier einfügen."); }
      finally { e.target.disabled = false; }
    });
    f.querySelector("#ai-copy").addEventListener("click", async () => {
      const p = buildPrompt(f.wunsch.value.trim(), tags());
      try { await navigator.clipboard.writeText(p); toast("Prompt kopiert"); } catch { f.paste.value = p; }
      showPaste("Füge den Prompt in Claude oder ChatGPT ein und kopiere die Antwort hierher.");
    });
    f.querySelector("#ai-apply").addEventListener("click", () => {
      const r = parseRecipeText(f.paste.value);
      if (!r) return toast("Konnte kein Rezept erkennen");
      fillFromAi(f, r); f.querySelector("#ai-paste").hidden = true; f.paste.value = "";
    });
  }

  function draw() {
    const list = rezepte.filter((r) => !q || r.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${q ? "Nichts gefunden." : "Noch keine Rezepte. Wer hat ein Lieblingsgericht?"}</p></div>`; return; }
    $list.innerHTML = list.map((r) => `
      <article class="card recipe" data-id="${r.id}">
        <button class="recipe-head" data-act="toggle" type="button" aria-expanded="${open.has(r.id)}">
          <span><b>${esc(r.name)}</b><small class="meta"> · ${fmtNum(r.portionen)} Portionen · ${r.zutaten?.length || 0} Zutaten</small></span><span>${open.has(r.id) ? "▴" : "▾"}</span>
        </button>
        ${(r.tags || []).length ? `<p class="tags">${r.tags.map((t) => `<span class="tag">${TAGS[t] || esc(t)}</span>`).join("")}</p>` : ""}
        ${open.has(r.id) ? `
          <ul class="ingr">${(r.zutaten || []).map((z) => `<li>${esc(formatIngredient(z))}</li>`).join("")}</ul>
          ${r.zubereitung ? `<p class="prep">${esc(r.zubereitung).replace(/\n/g, "<br>")}</p>` : ""}
          ${r.link ? `<p><a href="${esc(r.link)}" target="_blank" rel="noopener">Zum Originalrezept <span data-ic='external-link'></span></a></p>` : ""}
          <p class="meta">Eingetragen von ${esc(r.von || "?")}</p>
          <div class="idea-actions">
            <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
            ${r.von === myName() || r.von === "Kochexperte" ? `<button class="btn small ghost danger" data-act="del" type="button">Löschen</button>` : ""}
          </div>` : ""}
      </article>`).join("");
  }

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const r = rezepte.find((x) => x.id === b.closest("[data-id]").dataset.id); if (!r) return;
    if (b.dataset.act === "toggle") { open.has(r.id) ? open.delete(r.id) : open.add(r.id); draw(); }
    else if (b.dataset.act === "edit") { editing = r.id; showForm(r); }
    else if (b.dataset.sure) { await remove("rezepte", r.id); toast("Gelöscht"); }
    else { b.dataset.sure = "1"; b.textContent = "Wirklich löschen?"; }
  });

  return watch("rezepte", (l) => {
    rezepte = l.filter((r) => !r._marker); draw();
    if (focusId && !focused) {
      const card = $list.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
      if (card) { focused = true; card.classList.add("focus"); setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
    }
  });
}
