import { watch, add, update, remove } from "../store.js";
import { esc, myName, DAYS, dayOptions, todayOrFirst, lines, fmtDuration, toast, ls } from "../util.js";
import { mealsForDay } from "../food.js";
import { diensteFuerTag, kochBloecke } from "../dienste.js";
import { kommentarHtml, bindKommentare } from "../kommentare.js";

// Kalenderraster: 60 px pro Stunde, Zeiten rasten auf 15 Minuten ein.
// Zeiten vor 6 Uhr zählen zum Vortag (Silvesternacht), im Raster also als 24:00 bis 29:59.
const SNAP = 15, MIN_DUR = 15, SHOW_DUR = 30, MIN_H = 26, MAX_H = 180;
let hourH = Math.min(MAX_H, Math.max(MIN_H, Number(ls.get("ks:progzoom")) || 60)); // Pixel pro Stunde (Zoom)
const pad = (n) => String(n).padStart(2, "0");
// Ein Tag läuft bis 3 Uhr nachts: 00:00 bis 02:59 zählen noch zum Vortag und liegen im Raster hinter 24:00.
const toMin = (zeit) => { const [h, m] = zeit.split(":").map(Number); return (h < 3 ? h + 24 : h) * 60 + m; };
const fromMin = (t) => { t = ((t % 1440) + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const snap = (t) => Math.round(t / SNAP) * SNAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const px = (min) => (min / 60) * hourH;
const sortKey = (zeit) => (zeit ? toMin(zeit) : -1);
const endTime = (zeit, dauer) => (zeit && dauer ? fromMin(toMin(zeit) + Number(dauer)) : "");
const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export function renderProgramm(el) {
  let items = [];
  let meals = [];
  let rezepte = [];
  let day = ls.get("ks:progday") || todayOrFirst();
  let editing = null;      // Formular: id des Punkts, der bearbeitet wird
  let editMode = false;    // Kalender-Bearbeitungsmodus (Ziehen erlaubt)
  let view = ls.get("ks:progview") === "kompakt" ? "kompakt" : "zeit"; // Ansicht merkt sich jede Person selbst
  let selected = null;     // Punkt, dessen Details unten angezeigt werden
  let range = { gs: 540, ge: 1620 };
  let startMin = Math.min(540, Math.max(0, Number(ls.get("ks:progstart")) || 540)); // Tagesstart (Standard 09:00, nach früher erweiterbar)
  let drag = null, pendingDraw = false;
  let $cal = null;
  let draft = null;        // Vorschau für einen neuen Punkt, der gerade im Formular angelegt wird

  el.innerHTML = `
    <div class="pagehead">
      <h1><span data-ic="scroll-text"></span> Programm</h1>
      <div class="head-actions">
        <button class="btn small ghost" id="edit-toggle" type="button" aria-pressed="false"><span data-ic="pencil"></span> Bearbeiten</button>
        <button class="btn primary small" id="new" type="button">+ Punkt</button>
      </div>
    </div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-sparkler.svg" alt="Panda mit Wunderkerze"><p class="muted">Der feste Plan für jeden Tag. Ideen mit vielen Daumen landen hier.</p></div>
    <div class="seg days" role="tablist">
      ${DAYS.map((d) => `<button type="button" data-day="${d.id}">${d.short}</button>`).join("")}
    </div>
    <div class="viewbar">
      <div class="seg mini" id="viewseg" role="tablist" aria-label="Ansicht">
        <button type="button" data-view="zeit">Zeitleiste</button>
        <button type="button" data-view="kompakt">Kompakt</button>
      </div>
      <div class="zoombar" id="zoombar" role="group" aria-label="Zoom">
        <button class="btn small ghost" id="zoom-out" type="button" aria-label="Herauszoomen" title="Herauszoomen"><span data-ic="minus"></span></button>
        <button class="btn small ghost" id="zoom-in" type="button" aria-label="Hineinzoomen" title="Hineinzoomen"><span data-ic="plus"></span></button>
      </div>
    </div>
    <p class="edit-hint" id="edit-hint" hidden><span data-ic="pencil"></span> Bearbeitungsmodus: Punkte aus „Ohne Uhrzeit“ in den Tag ziehen, im Tag verschieben und oben oder unten am Rand die Dauer ändern. Zurück in „Ohne Uhrzeit“ ziehen entfernt die Uhrzeit. Auf eine freie Stelle lange drücken (am PC klicken) legt einen neuen Punkt mit 1 Stunde an.</p>
    <div id="form-slot"></div>
    <div id="timeline" class="timeline"></div>
    <p class="muted center"><small>Ideen aus dem Ideen-Bereich kannst du dort mit „Ins Programm“ übernehmen.</small></p>`;

  const $tl = el.querySelector("#timeline");
  bindKommentare(el);
  const $slot = el.querySelector("#form-slot");
  const setDay = (d) => {
    day = d; ls.set("ks:progday", d); selected = null;
    el.querySelectorAll("[data-day]").forEach((b) => b.classList.toggle("on", b.dataset.day === d));
    draw();
  };
  el.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => setDay(b.dataset.day)));
  el.querySelector("#new").addEventListener("click", () => { editing = null; showForm({ tag: day }); });

  // Dauer als Stunden und Minuten (Minuten im 5er-Takt, tippbar). f.dauer (versteckt) enthält die Gesamtminuten.
  function wireDuration(f, total) {
    const box = f.querySelector("#dur");
    const h = f.dh, m = f.dm;
    const set = (t) => { t = Math.max(0, Math.min(24 * 60, Math.round(t / 5) * 5)); h.value = Math.floor(t / 60); m.value = String(t % 60).padStart(2, "0"); f.dauer.value = t; };
    const read = () => (parseInt(h.value, 10) || 0) * 60 + (parseInt(m.value, 10) || 0);
    set(total);
    for (const el of [h, m]) {
      el.addEventListener("input", () => { el.value = el.value.replace(/\D/g, ""); f.dauer.value = read(); });
      el.addEventListener("change", () => set(read()));
      el.addEventListener("focus", () => el.select());
    }
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-step]"); if (!b) return;
      const d = { "h-": -60, "h+": 60, "m-": -5, "m+": 5 }[b.dataset.step];
      set(read() + d);
    });
    f.addEventListener("submit", () => set(read()), true);
  }

  function showForm(p) {
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${editing ? "Programmpunkt bearbeiten" : "Neuer Programmpunkt"}</h3>
        <label>Titel<input name="titel" required maxlength="80" value="${esc(p.titel)}" placeholder="z. B. Spaziergang am See"></label>
        <div class="row2">
          <label>Tag<select name="tag">${dayOptions(p.tag)}</select></label>
          <label>Beginn <small class="muted">(optional)</small><input name="zeit" type="time" value="${esc(p.zeit)}"></label>
        </div>
        <div class="dur" id="dur">
          <span class="dur-title">Dauer</span>
          <div class="dur-box"><button type="button" data-step="h-" aria-label="Eine Stunde weniger">−</button><input name="dh" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="Stunden"><small>Std</small><button type="button" data-step="h+" aria-label="Eine Stunde mehr">+</button></div>
          <div class="dur-box"><button type="button" data-step="m-" aria-label="Fünf Minuten weniger">−</button><input name="dm" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="Minuten"><small>Min</small><button type="button" data-step="m+" aria-label="Fünf Minuten mehr">+</button></div>
          <input type="hidden" name="dauer">
        </div>
        <label>Verantwortlich<input name="verantwortlich" maxlength="40" value="${esc(p.verantwortlich ?? myName())}"></label>
        <label>Notiz<textarea name="beschreibung" rows="2" maxlength="1000">${esc(p.beschreibung)}</textarea></label>
        <label>Mitbringen <small class="muted">(eine Sache pro Zeile)</small><textarea name="mitbringen" rows="2">${esc((p.mitbringen || []).join("\n"))}</textarea></label>
        <div class="actions">
          <button class="btn" type="button" id="cancel">Abbrechen</button>
          <button class="btn primary" type="submit">Speichern</button>
        </div>
      </form>`;
    const f = $slot.querySelector("#f");
    wireDuration(f, Number(p.dauer ?? 60));
    f.titel.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; if (draft) { draft = null; draw(); } });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      draft = null;
      const data = {
        titel: f.titel.value.trim(), tag: f.tag.value, zeit: f.zeit.value, dauer: Number(f.dauer.value) || 0,
        verantwortlich: f.verantwortlich.value.trim(), beschreibung: f.beschreibung.value.trim(), mitbringen: lines(f.mitbringen.value),
      };
      if (editing) await update("programm", editing, data); else await add("programm", { ...data, von: myName() });
      $slot.innerHTML = ""; editing = null; toast("Gespeichert");
      if (data.tag !== day) setDay(data.tag);
    });
  }

  const midnightRow = () => `
    <div class="tl-item midnight"><div class="tl-time">00:00</div>
    <div class="tl-body card gold"><h3><span data-ic='party-popper'></span> Mitternacht: Frohes neues Jahr!</h3></div></div>`;

  function layout(evs) {
    evs.sort((a, b) => a.start - b.start || (a.meal ? 1 : 0) - (b.meal ? 1 : 0));
    let cols = [], group = [], groupEnd = 0;
    const flush = () => { group.forEach((g) => { g.n = cols.length; }); group = []; cols = []; };
    for (const e of evs) {
      if (e.start >= groupEnd) { flush(); groupEnd = 0; }
      let c = cols.findIndex((end) => end <= e.start);
      if (c < 0) { c = cols.length; cols.push(0); }
      cols[c] = e.start + e.dur; e.col = c; group.push(e);
      groupEnd = Math.max(groupEnd, e.start + e.dur);
    }
    flush();
  }

  function draw() {
    if (drag) { pendingDraw = true; return; }
    pendingDraw = false;
    if (view === "kompakt") { drawCompact(); return; }
    const dayItems = items.filter((p) => p.tag === day);
    const open = dayItems.filter((p) => !p.zeit);
    const evs = [
      ...dayItems.filter((p) => p.zeit).map((p) => ({ p, start: toMin(p.zeit), dur: Math.max(Number(p.dauer) || SHOW_DUR, MIN_DUR) })),
      ...mealsForDay(day, meals).filter((m) => m.zeit).map((m) => ({ m, meal: true, start: toMin(m.zeit), dur: Number(m.dauer) || 60 })),
      ...diensteFuerTag(day, meals).filter((d) => d.zeit && (d.namen.length || d.helfer.length)).map((d) => ({ d, dienst: true, meal: true, start: d.start, dur: d.dauer })),
      ...kochBloecke(day, meals, rezepte).map((k) => ({ k, koch: true, meal: true, start: k.start, dur: k.dauer })),
    ];
    if (!evs.length && !open.length && !editMode) {
      $cal = null;
      $tl.innerHTML = (day === "2026-12-31" ? midnightRow() : "") +
        `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Für diesen Tag steht noch nichts fest.</p></div>`;
      drawSheet(); return;
    }
    const party = day === "2026-12-31";
    let gs = startMin, ge = 1620; // 09:00 bis 03:00 am Folgetag
    for (const e of evs) { gs = Math.min(gs, Math.floor(e.start / 60) * 60); ge = Math.max(ge, Math.ceil((e.start + e.dur) / 60) * 60); }
    range = { gs: Math.max(0, gs), ge: Math.min(ge, 1800) };
    layout(evs);
    const hours = [];
    for (let t = range.gs; t <= range.ge; t += 60) hours.push(`<div class="cal-hour" data-t="${t}"><span>${fromMin(t)}</span></div>`);
    const blocks = evs.map((e) => {
      const geo = `left:calc(${(e.col / e.n) * 100}% + 1px);width:calc(${100 / e.n}% - 3px)" data-start="${e.start}" data-dur="${e.dur}`;
      if (e.koch) {
        const k = e.k, mine = k.namen.includes(myName());
        return `<div class="cal-ev meal prep koch ${mine ? "mine" : "dim"}" data-dienst="1" title="Kochen: ${esc(k.art)} (${k.kochen} Min plus Puffer)" style="${geo}"><b><span data-ic='chef-hat'></span> Kochen${mine ? " (du)" : ""}: ${esc(k.gericht || k.art)}</b><small>${fromMin(k.start)}–${fromMin(k.ende)} · ${k.namen.map(esc).join(", ")}</small></div>`;
      }
      if (e.dienst) {
        const d = e.d, prep = d.vorb, alleN = [...d.namen, ...d.helfer], mine = alleN.includes(myName());
        return `<div class="cal-ev meal dienst ${prep ? "prep " + (mine ? "mine" : "dim") : ""}" data-dienst="1" title="Zu den Diensten" style="${geo}"><b><span data-ic='${d.icon}'></span> ${esc(d.name)}</b><small>${[...d.namen, ...d.helfer].map(esc).join(", ")}</small></div>`;
      }
      if (e.meal) {
        const m = e.m;
        return `<div class="cal-ev meal" data-meal="1" title="Zum Essensplan" style="${geo}"><b><span data-ic='utensils'></span> ${esc(m.art || "Essen")}${m.gericht ? ": " + esc(m.gericht) : ""}</b></div>`;
      }
      const p = e.p;
      return `<div class="cal-ev prog ${p.id === selected ? "sel" : ""}" data-id="${p.id}" style="${geo}">
        <span class="h top" data-h="top"></span><b>${esc(p.titel)}</b><small>${fromMin(e.start)}–${fromMin(e.start + e.dur)}</small><span class="h bottom" data-h="bottom"></span></div>`;
    }).join("");
    const vorschau = draft && draft.tag === day ? `<div class="cal-ev preview draft" data-start="${draft.start}" data-dur="${draft.dur}" style="left:1px;right:2px"><b>Neuer Punkt</b><small>${fromMin(draft.start)}–${fromMin(draft.start + draft.dur)}</small></div>` : "";
    const midnight = party && range.gs <= 1440 && range.ge >= 1440
      ? `<div class="cal-midnight"><span><span data-ic='party-popper'></span> Mitternacht</span></div>` : "";
    const tray = open.length || editMode ? `
      <div class="cal-tray ${editMode ? "drop" : ""}" id="tray"><h4>Ohne Uhrzeit</h4>${open.length
        ? open.map((p) => `<div class="tray-chip ${p.id === selected ? "sel" : ""}" data-id="${p.id}"><b>${esc(p.titel)}</b>${p.dauer ? `<small>${fmtDuration(p.dauer)}</small>` : ""}</div>`).join("")
        : `<p class="muted"><small>Nichts offen. ${editMode ? "Hierher ziehen entfernt die Uhrzeit." : ""}</small></p>`}</div>` : "";
    const earlier = `<div class="cal-more">${range.gs > 0 ? `<button class="btn small ghost" id="earlier" type="button">▲ Früher anzeigen (ab ${fromMin(Math.max(0, range.gs - 180))})</button>` : ""}${startMin < 540 ? `<button class="btn small ghost" id="reset-start" type="button">Ab 09:00 anzeigen</button>` : ""}</div>`;
    $tl.innerHTML = `${tray}<div class="cal-wrap">${earlier}<div class="cal ${editMode ? "edit" : ""}" id="cal">${hours.join("")}<div class="cal-events">${blocks}${vorschau}${midnight}</div></div></div>`;
    $cal = $tl.querySelector("#cal");
    restyle();
    drawSheet();
  }

  // ---------- Kompakte Ansicht (Kartenliste wie vorher) ----------
  function drawCompact() {
    $cal = null; selected = null; drawSheet();
    const entries = [
      ...items.filter((p) => p.tag === day).map((p) => ({ kind: "prog", ...p })),
      ...mealsForDay(day, meals).filter((m) => m.zeit).map((m) => ({ kind: "meal", ...m })),
      ...diensteFuerTag(day, meals).filter((d) => d.zeit && (d.namen.length || d.helfer.length)).map((d) => ({ kind: "dienst", ...d })),
      ...kochBloecke(day, meals, rezepte).map((k) => ({ kind: "koch", zeit: fromMin(k.start), ...k })),
    ].sort((a, b) => sortKey(a.zeit) - sortKey(b.zeit));
    if (day === "2026-12-31") entries.push({ kind: "midnight", zeit: "00:00" }), entries.sort((a, b) => sortKey(a.zeit) - sortKey(b.zeit));
    if (!entries.some((e) => e.kind !== "midnight")) {
      $tl.innerHTML = (day === "2026-12-31" ? midnightRow() : "") +
        `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Für diesen Tag steht noch nichts fest.</p></div>`;
      return;
    }
    $tl.innerHTML = entries.map((e) => {
      if (e.kind === "midnight") return midnightRow();
      if (e.kind === "koch") return `
        <div class="tl-item meal dienst ${e.namen.includes(myName()) ? "mine" : "dim"}">
          <div class="tl-time">${esc(fromMin(e.start))}<small>bis ${fromMin(e.ende)}</small></div>
          <div class="tl-body card"><h3><span data-ic="chef-hat"></span> Kochen: ${esc(e.gericht || e.art)}</h3><p class="meta">${e.namen.map(esc).join(", ")}</p></div>
        </div>`;
      if (e.kind === "dienst") return `
        <div class="tl-item meal dienst ${e.vorb ? ([...e.namen, ...e.helfer].includes(myName()) ? "mine" : "dim") : ""}">
          <div class="tl-time">${esc(e.zeit)}</div>
          <div class="tl-body card"><h3><span data-ic="${e.icon}"></span> ${esc(e.name)}</h3><p class="meta">${[...e.namen, ...e.helfer].map(esc).join(", ")}</p></div>
        </div>`;
      if (e.kind === "meal") return `
        <div class="tl-item meal">
          <div class="tl-time">${esc(e.zeit)}</div>
          <div class="tl-body card"><h3><span data-ic='utensils'></span> ${esc(e.art || "Essen")}${e.gericht ? ": " + esc(e.gericht) : ""}</h3>
          ${e.koeche?.length ? `<p class="meta">Küche: ${e.koeche.map(esc).join(", ")}</p>` : ""}</div>
        </div>`;
      const ende = endTime(e.zeit, e.dauer);
      return `
        <div class="tl-item" data-id="${e.id}">
          <div class="tl-time">${esc(e.zeit || "")}${ende ? `<small>bis ${ende}</small>` : ""}</div>
          <div class="tl-body card">
            <h3>${esc(e.titel)}</h3>
            <p class="meta">${e.verantwortlich ? "<span data-ic='user'></span> " + esc(e.verantwortlich) : ""}${e.dauer ? " · " + fmtDuration(e.dauer) : ""}</p>
            ${e.beschreibung ? `<p>${esc(e.beschreibung)}</p>` : ""}
            ${e.mitbringen?.length ? `<p class="bring"><span data-ic='backpack'></span> ${e.mitbringen.map(esc).join(", ")}</p>` : ""}
            <div class="idea-actions">
              <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
              <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
            </div>
            ${kommentarHtml("programm", e.id, e.kommentare)}
          </div>
        </div>`;
    }).join("");
  }
  $tl.addEventListener("click", async (e) => {
    if (view !== "kompakt") return;
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const p = items.find((x) => x.id === btn.closest("[data-id]")?.dataset.id);
    if (!p) return;
    if (btn.dataset.act === "edit") { editing = p.id; showForm(p); $slot.scrollIntoView({ behavior: "smooth" }); }
    else if (btn.dataset.sure) { await remove("programm", p.id); toast("Entfernt"); }
    else { btn.dataset.sure = "1"; btn.textContent = "Wirklich entfernen?"; }
  });

  // Positionen und Höhen aus dem Zoom berechnen (ohne neu zu zeichnen, damit Pinch flüssig bleibt)
  function restyle() {
    if (!$cal) return;
    const { gs, ge } = range;
    $cal.style.height = px(ge - gs) + "px";
    $cal.querySelectorAll(".cal-hour").forEach((h) => { h.style.top = px(h.dataset.t - gs) + "px"; });
    $cal.querySelectorAll(".cal-ev[data-start]").forEach((b) => {
      const hgt = px(b.dataset.dur) - 2;
      b.style.top = px(b.dataset.start - gs) + "px"; b.style.height = hgt + "px";
      b.classList.toggle("tiny", hgt < 44);
    });
    const mn = $cal.querySelector(".cal-midnight"); if (mn) mn.style.top = px(1440 - gs) + "px";
  }

  // ---------- Details unten (statt langer Karten) ----------
  function drawSheet() {
    let sh = el.querySelector("#sheet");
    const p = selected && items.find((x) => x.id === selected && x.tag === day);
    if (!p) { sh?.remove(); return; }
    if (!sh) { sh = document.createElement("div"); sh.id = "sheet"; sh.className = "sheet card"; el.append(sh); }
    const dur = Number(p.dauer) || 0;
    const wann = p.zeit ? `${esc(p.zeit)}${dur ? "–" + fromMin(toMin(p.zeit) + dur) : ""} Uhr` : "Ohne Uhrzeit";
    sh.innerHTML = `
      <button class="sheet-x" data-act="close" type="button" aria-label="Schließen"><span data-ic="x"></span></button>
      <h3>${esc(p.titel)}</h3>
      <p class="meta"><span data-ic='clock'></span> ${wann}${dur ? " · " + fmtDuration(dur) : ""}${p.verantwortlich ? ` · <span data-ic='user'></span> ${esc(p.verantwortlich)}` : ""}</p>
      ${p.beschreibung ? `<p>${esc(p.beschreibung)}</p>` : ""}
      ${p.mitbringen?.length ? `<p class="bring"><span data-ic='backpack'></span> ${p.mitbringen.map(esc).join(", ")}</p>` : ""}
      <div class="idea-actions">
        <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
        <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
      </div>
      ${kommentarHtml("programm", p.id, p.kommentare)}`;
  }
  const select = (id) => { selected = id; draw(); };

  el.addEventListener("click", async (e) => {
    const btn = e.target.closest("#sheet [data-act]");
    if (!btn) return;
    const p = items.find((x) => x.id === selected);
    if (!p) return;
    const act = btn.dataset.act;
    if (act === "close") select(null);
    else if (act === "edit") { editing = p.id; showForm(p); select(null); $slot.scrollIntoView({ behavior: "smooth" }); }
    else if (btn.dataset.sure) { await remove("programm", p.id); selected = null; toast("Entfernt"); draw(); }
    else { btn.dataset.sure = "1"; btn.textContent = "Wirklich entfernen?"; }
  });
  // Früher anfangen / zurück auf 09:00, Mahlzeit antippen führt zum Essensplan
  $tl.addEventListener("click", (e) => {
    if (view !== "zeit") return;
    if (e.target.closest("#earlier")) {
      startMin = Math.max(0, Math.min(startMin, range.gs) - 180); ls.set("ks:progstart", startMin);
      draw(); scrollBy(0, px(180));
    } else if (e.target.closest("#reset-start")) {
      startMin = 540; ls.set("ks:progstart", startMin); draw();
    } else if (e.target.closest("[data-dienst]")) {
      ls.set("ks:dienstday", day); location.hash = "#dienste";
    } else if (e.target.closest("[data-meal]")) {
      ls.set("ks:essday", day); location.hash = "#essen";
    }
  });
  // Im Ansichtsmodus: Tippen zeigt Details
  $tl.addEventListener("click", (e) => {
    if (editMode) return;
    const t = e.target.closest(".cal-ev.prog, .tray-chip");
    if (t) select(selected === t.dataset.id ? null : t.dataset.id);
  });

  // ---------- Bearbeitungsmodus ----------
  const $et = el.querySelector("#edit-toggle");
  function setEdit(on) {
    editMode = on;
    $et.classList.toggle("on", editMode); $et.setAttribute("aria-pressed", editMode);
    $et.innerHTML = editMode ? `<span data-ic="check"></span> Fertig` : `<span data-ic="pencil"></span> Bearbeiten`;
    el.querySelector("#edit-hint").hidden = !editMode;
    draw();
  }
  $et.addEventListener("click", () => setEdit(!editMode));

  // ---------- Ansicht (Zeitleiste / Kompakt) und Zoom ----------
  const $zoombar = el.querySelector("#zoombar");
  function setView(v, redraw = true) {
    view = v; ls.set("ks:progview", v);
    el.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
    $zoombar.hidden = v === "kompakt"; $et.hidden = v === "kompakt";
    if (v === "kompakt" && editMode) { setEdit(false); return; }
    if (redraw) draw();
  }
  el.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));

  // Zoom um einen Fixpunkt (Bildschirm-y), damit die Stelle unter dem Finger stehen bleibt
  function setZoom(h, anchorY = innerHeight / 2, save = true) {
    h = Math.min(MAX_H, Math.max(MIN_H, Math.round(h)));
    if (!$cal || h === hourH) return;
    const m = range.gs + ((anchorY - $cal.getBoundingClientRect().top) / hourH) * 60;
    hourH = h; if (save) ls.set("ks:progzoom", h);
    restyle();
    scrollBy(0, $cal.getBoundingClientRect().top + ((m - range.gs) / 60) * hourH - anchorY);
  }
  el.querySelector("#zoom-in").addEventListener("click", () => setZoom(hourH * 1.3));
  el.querySelector("#zoom-out").addEventListener("click", () => setZoom(hourH / 1.3));
  // Trackpad-Pinch / Strg + Mausrad am Computer
  $tl.addEventListener("wheel", (e) => {
    if (!e.ctrlKey || view !== "zeit" || !$cal) return;
    e.preventDefault(); setZoom(hourH * Math.exp(-e.deltaY / 200), e.clientY);
  }, { passive: false });
  // Zwei-Finger-Pinch auf dem Handy
  let pinch = null;
  const tdist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  $tl.addEventListener("touchstart", (e) => {
    if (view !== "zeit" || !$cal || e.touches.length !== 2) return;
    if (drag) onCancel();
    pinch = { d: tdist(e.touches), h: hourH };
  }, { passive: true });
  $tl.addEventListener("touchmove", (e) => {
    if (!pinch || e.touches.length !== 2) return;
    if (e.cancelable) e.preventDefault();
    setZoom(pinch.h * (tdist(e.touches) / pinch.d), (e.touches[0].clientY + e.touches[1].clientY) / 2, false);
  }, { passive: false });
  const endPinch = (e) => { if (pinch && e.touches.length < 2) { ls.set("ks:progzoom", hourH); pinch = null; } };
  $tl.addEventListener("touchend", endPinch); $tl.addEventListener("touchcancel", endPinch);

  const pointerMin = (y) => range.gs + ((y - $cal.getBoundingClientRect().top) / hourH) * 60;

  // Freie Fläche in der Zeitleiste: Tippen hebt die Auswahl auf, langes Drücken (Handy) oder Klicken (PC) im
  // Bearbeitungsmodus legt einen neuen Punkt an (1 Stunde, 15-Minuten-Raster). Zwei Finger (Zoom) und Scrollen brechen ab.
  let free = null;
  const cancelFree = () => { if (free) { clearTimeout(free.timer); free = null; } };
  // Erst erscheint sofort der Block (Rückmeldung), nach 0,3 Sekunden öffnet sich das Formular zum Anlegen.
  function neuerPunktBei(y, verzoegert = false) {
    const dur = 60;
    const st = clamp(snap(pointerMin(y) - SNAP / 2), range.gs, Math.max(range.gs, range.ge - dur));
    selected = null; editing = null; draft = { tag: day, start: st, dur };
    draw();
    try { navigator.vibrate?.(15); } catch {}
    const oeffnen = () => {
      if (!draft || draft.start !== st) return;
      showForm({ tag: day, zeit: fromMin(st), dauer: dur });
      $slot.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    if (verzoegert) setTimeout(oeffnen, 300); else oeffnen();
  }
  $tl.addEventListener("pointerdown", (e) => {
    if (view !== "zeit" || !$cal || drag) return;
    if (!e.isPrimary) { cancelFree(); return; }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!e.target.closest(".cal") || e.target.closest(".cal-ev")) { cancelFree(); return; }
    cancelFree();
    free = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== "mouse" };
    if (free.touch && editMode) free.timer = setTimeout(() => { const f = free; free = null; if (f) { f.fired = true; neuerPunktBei(f.y, true); } }, 350);
  });
  document.addEventListener("pointermove", (e) => {
    if (free && e.pointerId === free.id && Math.hypot(e.clientX - free.x, e.clientY - free.y) > 8) cancelFree();
  });
  $tl.addEventListener("pointerup", (e) => {
    const f = free; if (!f || e.pointerId !== f.id) return;
    cancelFree();
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > 8) return;
    if (selected) { select(null); return; }   // erst Auswahl aufheben, nichts anlegen
    if (!f.touch && editMode) neuerPunktBei(f.y);
  });
  $tl.addEventListener("pointercancel", cancelFree);
  $tl.addEventListener("touchstart", (e) => { if (e.touches.length > 1) cancelFree(); }, { passive: true });
  // Keine Textauswahl und kein Kontextmenü auf der Zeitleiste (iOS startet sonst beim Halten die Textauswahl)
  $tl.addEventListener("contextmenu", (e) => { if (e.target.closest(".cal")) e.preventDefault(); });
  $tl.addEventListener("selectstart", (e) => { if (e.target.closest?.(".cal") || e.target.parentElement?.closest(".cal")) e.preventDefault(); });

  $tl.addEventListener("pointerdown", (e) => {
    if (!editMode || !$cal || drag) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const src = e.target.closest(".cal-ev.prog, .tray-chip");
    if (!src) return;
    const p = items.find((x) => x.id === src.dataset.id);
    if (!p) return;
    const isChip = src.classList.contains("tray-chip");
    const h = e.target.closest("[data-h]")?.dataset.h;
    const start = p.zeit ? toMin(p.zeit) : 0;
    drag = {
      p, src, pid: e.pointerId, sx: e.clientX, sy: e.clientY, last: { x: e.clientX, y: e.clientY }, moved: false, result: null,
      kind: isChip ? "tray" : h ? "resize-" + h : "move", start,
      dur: Math.max(Number(p.dauer) || (isChip ? 60 : SHOW_DUR), MIN_DUR),
      grab: isChip ? 0 : pointerMin(e.clientY) - start,
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    e.preventDefault();
  });

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.last = { x: e.clientX, y: e.clientY };
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      drag.moved = true;
      if (drag.kind === "tray") {
        const r = drag.src.getBoundingClientRect();
        drag.ghost = drag.src.cloneNode(true);
        drag.ghost.classList.add("drag-ghost"); drag.ghost.style.width = r.width + "px";
        document.body.append(drag.ghost); drag.src.classList.add("lifted");
      } else drag.src.classList.add("dragging");
      loop();
    }
    apply();
  }

  function apply() {
    const { x, y } = drag.last, { gs, ge } = range;
    const pm = pointerMin(y), calR = $cal.getBoundingClientRect();
    const trayEl = $tl.querySelector("#tray");
    const overTray = !!trayEl && inside(trayEl.getBoundingClientRect(), x, y);
    const overCal = x >= calR.left && x <= calR.right && y >= calR.top - 20 && y <= calR.bottom + 20;
    trayEl?.classList.toggle("hot", overTray && drag.kind === "move");
    const label = (st, du) => { const sm = drag.src.querySelector("small"); if (sm && drag.kind !== "tray") sm.textContent = `${fromMin(st)}–${fromMin(st + du)}`; };
    if (drag.kind === "tray") {
      const w = drag.ghost.offsetWidth;
      drag.ghost.style.left = x - w / 2 + "px"; drag.ghost.style.top = y - 22 + "px";
      let pv = $cal.querySelector(".cal-ev.preview");
      if (!overCal) { pv?.remove(); drag.result = null; return; }
      const st = clamp(snap(pm - drag.dur / 2), gs, ge - drag.dur);
      if (!pv) { pv = document.createElement("div"); pv.className = "cal-ev preview"; $cal.querySelector(".cal-events").append(pv); }
      pv.style.cssText = `top:${px(st - gs)}px;height:${px(drag.dur) - 2}px;left:1px;right:2px`;
      pv.innerHTML = `<b>${esc(drag.p.titel)}</b><small>${fromMin(st)}–${fromMin(st + drag.dur)}</small>`;
      drag.result = { start: st, dur: drag.dur };
    } else if (drag.kind === "move") {
      drag.src.style.opacity = overTray ? ".35" : "";
      if (overTray) { drag.result = { clear: true }; return; }
      const st = clamp(snap(pm - drag.grab), gs, ge - drag.dur);
      drag.src.style.top = px(st - gs) + "px"; label(st, drag.dur);
      drag.result = { start: st };
    } else if (drag.kind === "resize-top") {
      const end = drag.start + drag.dur, st = clamp(snap(pm), gs, end - MIN_DUR);
      drag.src.style.top = px(st - gs) + "px"; drag.src.style.height = px(end - st) - 2 + "px"; label(st, end - st);
      drag.result = { start: st, dur: end - st };
    } else {
      const en = clamp(snap(pm), drag.start + MIN_DUR, ge);
      drag.src.style.height = px(en - drag.start) - 2 + "px"; label(drag.start, en - drag.start);
      drag.result = { start: drag.start, dur: en - drag.start };
    }
  }

  // Beim Ziehen am oberen/unteren Rand automatisch scrollen
  function loop() {
    if (!drag || !drag.moved) return;
    const y = drag.last.y, top = 90, bottom = innerHeight - 120;
    const dy = y < top ? -Math.min(22, Math.ceil((top - y) / 5)) : y > bottom ? Math.min(22, Math.ceil((y - bottom) / 5)) : 0;
    if (dy) { scrollBy(0, dy); apply(); }
    drag.raf = requestAnimationFrame(loop);
  }

  function endDrag() {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onCancel);
    if (drag) { cancelAnimationFrame(drag.raf); drag.ghost?.remove(); }
  }
  function onCancel() { endDrag(); drag = null; draw(); }
  async function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; endDrag(); drag = null;
    if (!d.moved) { select(d.p.id); return; }
    const r = d.result; let patch = null;
    if (r) {
      if (d.kind === "tray") patch = { zeit: fromMin(r.start), dauer: r.dur };
      else if (d.kind === "move") patch = r.clear ? { zeit: "" } : { zeit: fromMin(r.start) };
      else patch = { zeit: fromMin(r.start), dauer: r.dur };
    }
    if (patch) Object.assign(d.p, patch); // sofort sichtbar, Firestore bestätigt danach
    draw();
    if (patch) {
      try { await update("programm", d.p.id, patch); }
      catch (err) { console.error(err); toast("Konnte nicht speichern"); }
    }
  }

  setView(view, false);
  setDay(day);
  const u1 = watch("programm", (l) => { items = l; draw(); });
  const u2 = watch("mahlzeiten", (l) => { meals = l; draw(); });
  const u3 = watch("rezepte", (l) => { rezepte = l.filter((r) => !r._marker); draw(); });
  return () => { u1(); u2(); u3(); endDrag(); drag = null; cancelFree(); };
}
