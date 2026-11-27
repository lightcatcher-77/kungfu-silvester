import { watch, add, update, remove } from "../store.js";
import { esc, myName, DAYS, dayOptions, todayOrFirst, lines, fmtDuration, toast, ls } from "../util.js";

// Kalenderraster: 60 px pro Stunde, Zeiten rasten auf 15 Minuten ein.
// Zeiten vor 6 Uhr zählen zum Vortag (Silvesternacht), im Raster also als 24:00 bis 29:59.
const HOUR_H = 60, SNAP = 15, MIN_DUR = 15, SHOW_DUR = 30;
const pad = (n) => String(n).padStart(2, "0");
const toMin = (zeit) => { const [h, m] = zeit.split(":").map(Number); return (h < 6 ? h + 24 : h) * 60 + m; };
const fromMin = (t) => { t = ((t % 1440) + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const snap = (t) => Math.round(t / SNAP) * SNAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const px = (min) => (min / 60) * HOUR_H;
const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export function renderProgramm(el) {
  let items = [];
  let meals = [];
  let day = ls.get("ks:progday") || todayOrFirst();
  let editing = null;      // Formular: id des Punkts, der bearbeitet wird
  let editMode = false;    // Kalender-Bearbeitungsmodus (Ziehen erlaubt)
  let selected = null;     // Punkt, dessen Details unten angezeigt werden
  let range = { gs: 540, ge: 1440 };
  let drag = null, pendingDraw = false;
  let $cal = null;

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
    <p class="edit-hint" id="edit-hint" hidden><span data-ic="pencil"></span> Bearbeitungsmodus: Punkte aus „Ohne Uhrzeit“ in den Tag ziehen, im Tag verschieben und oben oder unten am Rand die Dauer ändern. Zurück in „Ohne Uhrzeit“ ziehen entfernt die Uhrzeit.</p>
    <div id="form-slot"></div>
    <div id="timeline" class="timeline"></div>
    <p class="muted center"><small>Ideen aus dem Ideen-Bereich kannst du dort mit „Ins Programm“ übernehmen.</small></p>`;

  const $tl = el.querySelector("#timeline");
  const $slot = el.querySelector("#form-slot");
  const setDay = (d) => {
    day = d; ls.set("ks:progday", d); selected = null;
    el.querySelectorAll("[data-day]").forEach((b) => b.classList.toggle("on", b.dataset.day === d));
    draw();
  };
  el.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => setDay(b.dataset.day)));
  el.querySelector("#new").addEventListener("click", () => { editing = null; showForm({ tag: day }); });

  function showForm(p) {
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${editing ? "Programmpunkt bearbeiten" : "Neuer Programmpunkt"}</h3>
        <label>Titel<input name="titel" required maxlength="80" value="${esc(p.titel)}" placeholder="z. B. Spaziergang am See"></label>
        <div class="row2">
          <label>Tag<select name="tag">${dayOptions(p.tag)}</select></label>
          <label>Beginn <small class="muted">(optional)</small><input name="zeit" type="time" value="${esc(p.zeit)}"></label>
        </div>
        <div class="row2">
          <label>Dauer (Min)<input name="dauer" type="number" min="0" step="15" value="${esc(p.dauer ?? 60)}"></label>
          <label>Verantwortlich<input name="verantwortlich" maxlength="40" value="${esc(p.verantwortlich ?? myName())}"></label>
        </div>
        <label>Notiz<textarea name="beschreibung" rows="2" maxlength="1000">${esc(p.beschreibung)}</textarea></label>
        <label>Mitbringen <small class="muted">(eine Sache pro Zeile)</small><textarea name="mitbringen" rows="2">${esc((p.mitbringen || []).join("\n"))}</textarea></label>
        <div class="actions">
          <button class="btn" type="button" id="cancel">Abbrechen</button>
          <button class="btn primary" type="submit">Speichern</button>
        </div>
      </form>`;
    const f = $slot.querySelector("#f");
    f.titel.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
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
    const dayItems = items.filter((p) => p.tag === day);
    const open = dayItems.filter((p) => !p.zeit);
    const evs = [
      ...dayItems.filter((p) => p.zeit).map((p) => ({ p, start: toMin(p.zeit), dur: Math.max(Number(p.dauer) || SHOW_DUR, MIN_DUR) })),
      ...meals.filter((m) => m.tag === day && m.zeit).map((m) => ({ m, meal: true, start: toMin(m.zeit), dur: Number(m.dauer) || 60 })),
    ];
    if (!evs.length && !open.length && !editMode) {
      $cal = null;
      $tl.innerHTML = (day === "2026-12-31" ? midnightRow() : "") +
        `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Für diesen Tag steht noch nichts fest.</p></div>`;
      drawSheet(); return;
    }
    const party = day === "2026-12-31";
    let gs = party ? 720 : 540, ge = party ? 1560 : 1440;
    for (const e of evs) { gs = Math.min(gs, Math.floor(e.start / 60) * 60); ge = Math.max(ge, Math.ceil((e.start + e.dur) / 60) * 60); }
    range = { gs: Math.max(0, gs), ge: Math.min(ge, 1800) };
    layout(evs);
    const hours = [];
    for (let t = range.gs; t <= range.ge; t += 60) hours.push(`<div class="cal-hour" style="top:${px(t - range.gs)}px"><span>${fromMin(t)}</span></div>`);
    const blocks = evs.map((e) => {
      const geo = `top:${px(e.start - range.gs)}px;height:${px(e.dur) - 2}px;left:calc(${(e.col / e.n) * 100}% + 1px);width:calc(${100 / e.n}% - 3px)`;
      if (e.meal) {
        const m = e.m;
        return `<div class="cal-ev meal" style="${geo}"><b><span data-ic='utensils'></span> ${esc(m.art || "Essen")}${m.gericht ? ": " + esc(m.gericht) : ""}</b></div>`;
      }
      const p = e.p;
      return `<div class="cal-ev prog ${p.id === selected ? "sel" : ""}" data-id="${p.id}" style="${geo}">
        <span class="h top" data-h="top"></span><b>${esc(p.titel)}</b><small>${fromMin(e.start)}–${fromMin(e.start + e.dur)}</small><span class="h bottom" data-h="bottom"></span></div>`;
    }).join("");
    const midnight = party && range.gs <= 1440 && range.ge >= 1440
      ? `<div class="cal-midnight" style="top:${px(1440 - range.gs)}px"><span><span data-ic='party-popper'></span> Mitternacht</span></div>` : "";
    const tray = open.length || editMode ? `
      <div class="cal-tray ${editMode ? "drop" : ""}" id="tray"><h4>Ohne Uhrzeit</h4>${open.length
        ? open.map((p) => `<div class="tray-chip ${p.id === selected ? "sel" : ""}" data-id="${p.id}"><b>${esc(p.titel)}</b>${p.dauer ? `<small>${fmtDuration(p.dauer)}</small>` : ""}</div>`).join("")
        : `<p class="muted"><small>Nichts offen. ${editMode ? "Hierher ziehen entfernt die Uhrzeit." : ""}</small></p>`}</div>` : "";
    $tl.innerHTML = `${tray}<div class="cal-wrap"><div class="cal ${editMode ? "edit" : ""}" id="cal" style="height:${px(range.ge - range.gs)}px">${hours.join("")}<div class="cal-events">${blocks}${midnight}</div></div></div>`;
    $cal = $tl.querySelector("#cal");
    drawSheet();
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
      </div>`;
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
  // Im Ansichtsmodus: Tippen zeigt Details
  $tl.addEventListener("click", (e) => {
    if (editMode) return;
    const t = e.target.closest(".cal-ev.prog, .tray-chip");
    if (t) select(selected === t.dataset.id ? null : t.dataset.id);
  });

  // ---------- Bearbeitungsmodus ----------
  const $et = el.querySelector("#edit-toggle");
  $et.addEventListener("click", () => {
    editMode = !editMode;
    $et.classList.toggle("on", editMode); $et.setAttribute("aria-pressed", editMode);
    $et.innerHTML = editMode ? `<span data-ic="check"></span> Fertig` : `<span data-ic="pencil"></span> Bearbeiten`;
    el.querySelector("#edit-hint").hidden = !editMode;
    draw();
  });

  const pointerMin = (y) => range.gs + ((y - $cal.getBoundingClientRect().top) / HOUR_H) * 60;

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

  setDay(day);
  const u1 = watch("programm", (l) => { items = l; draw(); });
  const u2 = watch("mahlzeiten", (l) => { meals = l; draw(); });
  return () => { u1(); u2(); endDrag(); drag = null; };
}
