import { kommentarHtml, bindKommentare } from "../kommentare.js";
import { dauerHtml, wireDuration } from "../dauer.js";
import { watch, add, update, remove, toggleInList } from "../store.js";
import { esc, myName, dayOptions, dayLabel, lines, fmtDuration, toast } from "../util.js";
import { burst } from "../fireworks.js";

export function renderIdeen(el) {
  let ideen = [];
  let programm = [];
  let editing = null; // id der Idee, die gerade bearbeitet wird
  let sort = "stimmen";
  let person = ""; // Filter: Name der Person, "" = alle

  el.innerHTML = `
    <div class="pagehead">
      <h1><span data-ic="lightbulb"></span> Ideen</h1>
      <button class="btn primary" id="new" type="button">+ Idee</button>
    </div>
    <p class="muted"><img class="page-mascot" src="img/panda-kick.svg" alt="Kung-Fu-Panda">Schlag vor, was wir machen könnten, und gib den Ideen der anderen einen Daumen.</p>
    <div class="seg" role="tablist">
      <button type="button" data-sort="stimmen" class="on">Beliebteste</button>
      <button type="button" data-sort="neu">Neueste</button>
    </div>
    <div class="filter-chips" id="filter" role="group" aria-label="Ideen nach Person filtern"></div>
    <div id="form-slot"></div>
    <div id="list"></div>`;

  const $list = el.querySelector("#list");
  const $slot = el.querySelector("#form-slot");
  const $filter = el.querySelector("#filter");

  $filter.addEventListener("click", (e) => {
    const b = e.target.closest("[data-person]");
    if (!b) return;
    person = b.dataset.person;
    draw();
    $filter.querySelector(".on")?.focus();
  });

  el.querySelector("#new").addEventListener("click", () => { editing = null; showForm(); });
  el.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    sort = b.dataset.sort;
    el.querySelectorAll("[data-sort]").forEach((x) => x.classList.toggle("on", x === b));
    draw();
  }));

  function showForm(idee = {}) {
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${editing ? "Idee bearbeiten" : "Neue Idee"}</h3>
        <label>Titel<input name="titel" required maxlength="80" value="${esc(idee.titel)}" placeholder="z. B. Wizard-Turnier"></label>
        <label>Beschreibung<textarea name="beschreibung" rows="3" maxlength="1000" placeholder="Worum geht's?">${esc(idee.beschreibung)}</textarea></label>
        <label>Wer organisiert?<input name="organisator" maxlength="40" value="${esc(idee.organisator ?? myName())}"></label>
        ${dauerHtml()}
        <div class="row2">
          <label>Wunschtag<select name="tag">${dayOptions(idee.tag, true)}</select></label>
          <label>Wunschzeit<input name="zeit" type="time" value="${esc(idee.zeit)}"></label>
        </div>
        <label>Was muss mitgebracht werden? <small class="muted">(eine Sache pro Zeile)</small>
          <textarea name="mitbringen" rows="2" placeholder="Kartenspiel&#10;Würfel">${esc((idee.mitbringen || []).join("\n"))}</textarea></label>
        <div class="actions">
          <button class="btn" type="button" id="cancel">Abbrechen</button>
          <button class="btn primary" type="submit">${editing ? "Speichern" : "Idee einreichen"}</button>
        </div>
      </form>`;
    const f = $slot.querySelector("#f");
    wireDuration(f, Number(idee.dauer ?? 60));
    f.titel.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = {
        titel: f.titel.value.trim(),
        beschreibung: f.beschreibung.value.trim(),
        organisator: f.organisator.value.trim(),
        dauer: Number(f.dauer.value) || 0,
        tag: f.tag.value,
        zeit: f.zeit.value,
        mitbringen: lines(f.mitbringen.value),
      };
      if (editing) { await update("ideen", editing, data); toast("Gespeichert"); }
      else { await add("ideen", { ...data, stimmen: [myName()], von: myName() }); if (person !== myName()) { person = ""; draw(); } toast("Idee eingereicht"); }
      $slot.innerHTML = ""; editing = null;
    });
    f.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function planForm(idee, card) {
    const box = card.querySelector(".plan-slot");
    box.innerHTML = `
      <form class="inline-form">
        <select name="tag">${dayOptions(idee.tag || "")}</select>
        <input name="zeit" type="time" aria-label="Uhrzeit (optional)" value="${esc(idee.zeit || "")}">
        <button class="btn primary" type="submit">Eintragen</button>
      </form>`;
    const f = box.querySelector("form");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      await add("programm", {
        titel: idee.titel, beschreibung: idee.beschreibung || "", tag: f.tag.value, zeit: f.zeit.value,
        dauer: idee.dauer || 60, verantwortlich: idee.organisator || "", mitbringen: idee.mitbringen || [],
        ideeId: idee.id, von: myName(),
      });
      toast("Ins Programm übernommen");
    });
  }

  // Wer die Idee vorgeschlagen hat (nicht, wer sie organisiert)
  const vonWem = (i) => i.von || i.organisator || "";

  function drawFilter(me) {
    const anzahl = new Map();
    ideen.forEach((i) => { const n = vonWem(i); if (n) anzahl.set(n, (anzahl.get(n) || 0) + 1); });
    if (person && person !== me && !anzahl.has(person)) person = "";
    const andere = [...anzahl.keys()].filter((n) => n !== me).sort((a, b) => a.localeCompare(b, "de"));
    const chip = (wert, text, n) => `<button class="chip ${person === wert ? "on" : ""}" type="button" data-person="${esc(wert)}" aria-pressed="${person === wert}">${esc(text)} <small>${n}</small></button>`;
    $filter.innerHTML = !ideen.length ? "" : chip("", "Alle", ideen.length)
      + (me ? chip(me, "Meine", anzahl.get(me) || 0) : "")
      + andere.map((n) => chip(n, n, anzahl.get(n))).join("");
  }

  function draw() {
    drawFilter(myName());
    if (!ideen.length) {
      $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch keine Ideen. Der Meister wartet.</p></div>`;
      return;
    }
    const me = myName();
    const score = (i) => (i.stimmen?.length || 0) - (i.dagegen?.length || 0);
    const sichtbar = person ? ideen.filter((i) => vonWem(i) === person) : ideen;
    if (!sichtbar.length) {
      $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Du hast noch keine Idee eingereicht. Oben auf „+ Idee“ geht's los.</p></div>`;
      return;
    }
    const sorted = [...sichtbar].sort((a, b) => sort === "neu"
      ? (b.erstellt || 0) - (a.erstellt || 0)
      : score(b) - score(a) || (a.erstellt || 0) - (b.erstellt || 0));
    $list.innerHTML = sorted.map((i) => {
      const voted = (i.stimmen || []).includes(me);
      const downed = (i.dagegen || []).includes(me);
      const geplant = programm.find((p) => p.ideeId === i.id);
      const wann = [i.tag ? dayLabel(i.tag) : "", i.zeit ? i.zeit + " Uhr" : "", fmtDuration(i.dauer)].filter(Boolean).join(" · ");
      return `
      <article class="card idea" data-id="${i.id}">
        <div class="idea-top">
          <div>
            <h3>${esc(i.titel)}</h3>
            <p class="meta">${i.organisator ? "<span data-ic='user'></span> " + esc(i.organisator) : ""}${wann ? ` · ${esc(wann)}` : ""}</p>
            ${i.von && i.von !== i.organisator ? `<p class="meta">Vorgeschlagen von ${esc(i.von)}</p>` : ""}
          </div>
          <div class="votes">
            <button class="vote ${voted ? "on" : ""}" data-act="vote" type="button" aria-pressed="${voted}" aria-label="Daumen hoch" title="${esc((i.stimmen || []).join(", "))}">
              <span data-ic="thumbs-up"></span><b>${i.stimmen?.length || 0}</b>
            </button>
            <button class="vote down ${downed ? "on" : ""}" data-act="down" type="button" aria-pressed="${downed}" aria-label="Daumen runter" title="${esc((i.dagegen || []).join(", "))}">
              <span data-ic="thumbs-down"></span><b>${i.dagegen?.length || 0}</b>
            </button>
          </div>
        </div>
        ${i.beschreibung ? `<p>${esc(i.beschreibung)}</p>` : ""}
        ${i.mitbringen?.length ? `<p class="bring"><span data-ic='backpack'></span> ${i.mitbringen.map(esc).join(", ")}</p>` : ""}
        ${i.stimmen?.length || i.dagegen?.length ? `<p class="meta">${[i.stimmen?.length ? "Dafür: " + i.stimmen.map(esc).join(", ") : "", i.dagegen?.length ? "Dagegen: " + i.dagegen.map(esc).join(", ") : ""].filter(Boolean).join(" · ")}</p>` : ""}
        <div class="idea-actions">
          ${geplant ? `<span class="badge ok"><span data-ic='check'></span> Im Programm: ${esc(dayLabel(geplant.tag))}${geplant.zeit ? `, ${esc(geplant.zeit)} Uhr` : ""}</span>`
                    : `<button class="btn small" data-act="plan" type="button"><span data-ic='scroll-text'></span> Ins Programm</button>`}
          <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
          ${i.von === me ? `<button class="btn small ghost danger" data-act="del" type="button">Löschen</button>` : ""}
        </div>
        ${kommentarHtml("ideen", i.id, i.kommentare)}
        <div class="plan-slot"></div>
      </article>`;
    }).join("");
  }

  bindKommentare($list);
  $list.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const idee = ideen.find((i) => i.id === card.dataset.id);
    if (!idee) return;
    const act = btn.dataset.act;
    if (act === "vote") {
      const on = !(idee.stimmen || []).includes(myName());
      if (on) { const r = btn.getBoundingClientRect(); burst(r.left + r.width / 2, r.top); }
      await toggleInList("ideen", idee.id, "stimmen", myName(), on);
      if (on && (idee.dagegen || []).includes(myName())) await toggleInList("ideen", idee.id, "dagegen", myName(), false);
    } else if (act === "down") {
      const on = !(idee.dagegen || []).includes(myName());
      await toggleInList("ideen", idee.id, "dagegen", myName(), on);
      if (on && (idee.stimmen || []).includes(myName())) await toggleInList("ideen", idee.id, "stimmen", myName(), false);
    } else if (act === "edit") { editing = idee.id; showForm(idee); }
    else if (act === "del") {
      if (btn.dataset.sure) { await remove("ideen", idee.id); toast("Gelöscht"); }
      else { btn.dataset.sure = "1"; btn.textContent = "Wirklich löschen?"; }
    } else if (act === "plan") planForm(idee, card);
  });

  const u1 = watch("ideen", (list) => { ideen = list; draw(); });
  const u2 = watch("programm", (list) => { programm = list; draw(); });
  return () => { u1(); u2(); };
}
