import { watch, add, update, remove } from "../store.js";
import { esc, myName, DAYS, dayOptions, todayOrFirst, lines, fmtDuration, toast, ls } from "../util.js";

const endTime = (zeit, dauer) => {
  if (!zeit || !dauer) return "";
  const [h, m] = zeit.split(":").map(Number);
  const t = (h * 60 + m + Number(dauer)) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
// Nach Mitternacht (bis 6 Uhr) zählt noch zum Vortag, z. B. die Silvesternacht
const sortKey = (zeit) => { if (!zeit) return -1; // ohne Uhrzeit: oben im Tag
  const [h, m] = zeit.split(":").map(Number); return (h < 6 ? h + 24 : h) * 60 + m; };

export function renderProgramm(el) {
  let items = [];
  let meals = [];
  let day = ls.get("ks:progday") || todayOrFirst();
  let editing = null;

  el.innerHTML = `
    <div class="pagehead">
      <h1><span data-ic="scroll-text"></span> Programm</h1>
      <button class="btn primary" id="new" type="button">+ Punkt</button>
    </div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-sparkler.svg" alt="Panda mit Wunderkerze"><p class="muted">Der feste Plan für jeden Tag. Ideen mit vielen Daumen landen hier.</p></div>
    <div class="seg days" role="tablist">
      ${DAYS.map((d) => `<button type="button" data-day="${d.id}">${d.short}</button>`).join("")}
    </div>
    <div id="form-slot"></div>
    <div id="timeline" class="timeline"></div>
    <p class="muted center"><small>Ideen aus dem Ideen-Bereich kannst du dort mit „Ins Programm“ übernehmen.</small></p>`;

  const $tl = el.querySelector("#timeline");
  const $slot = el.querySelector("#form-slot");
  const setDay = (d) => {
    day = d; ls.set("ks:progday", d);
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

  function draw() {
    const entries = [
      ...items.filter((p) => p.tag === day).map((p) => ({ kind: "prog", ...p })),
      ...meals.filter((m) => m.tag === day && m.zeit).map((m) => ({ kind: "meal", ...m })),
    ].sort((a, b) => sortKey(a.zeit) - sortKey(b.zeit));
    if (day === "2026-12-31") entries.push({ kind: "midnight", zeit: "00:00" }), entries.sort((a, b) => sortKey(a.zeit) - sortKey(b.zeit));
    if (!entries.some((e) => e.kind !== "midnight")) {
      $tl.innerHTML = (day === "2026-12-31" ? midnightRow() : "") +
        `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Für diesen Tag steht noch nichts fest.</p></div>`;
      return;
    }
    $tl.innerHTML = entries.map((e) => {
      if (e.kind === "midnight") return midnightRow();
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
          </div>
        </div>`;
    }).join("");
  }
  const midnightRow = () => `
    <div class="tl-item midnight"><div class="tl-time">00:00</div>
    <div class="tl-body card gold"><h3><span data-ic='party-popper'></span> Mitternacht: Frohes neues Jahr!</h3></div></div>`;

  $tl.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const p = items.find((x) => x.id === btn.closest("[data-id]").dataset.id);
    if (!p) return;
    if (btn.dataset.act === "edit") { editing = p.id; showForm(p); $slot.scrollIntoView({ behavior: "smooth" }); }
    else if (btn.dataset.sure) { await remove("programm", p.id); toast("Entfernt"); }
    else { btn.dataset.sure = "1"; btn.textContent = "Wirklich entfernen?"; }
  });

  setDay(day);
  const u1 = watch("programm", (l) => { items = l; draw(); });
  const u2 = watch("mahlzeiten", (l) => { meals = l; draw(); });
  return () => { u1(); u2(); };
}
