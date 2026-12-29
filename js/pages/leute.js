import { watch, set, remove } from "../store.js";
import { esc, myName, toast, dayShort } from "../util.js";
import { DIETS, headcount, MAX_GROUP, tageVon, anwesenheitsHinweis } from "../food.js";
import { figurImg, figurPicker, erlaubteFigur } from "../figuren.js";
import { doppelte, zusammenfuehren, findeAlias, FELDER } from "../personen.js";
import { GAESTE } from "../food.js";
import { GESCHLECHT } from "../saettigung.js";

const idFor = (name) => name.toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");

export function renderLeute(el) {
  let leute = [];
  el.innerHTML = `
    <h1><span data-ic="users"></span> Leute</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-wave.svg" alt="Winkender Panda">Wer ist dabei und was isst wer? Daraus rechnet der Essensplan die Portionen und warnt bei unpassenden Gerichten.</p>
    <form class="card form" id="f">
      <h3 id="ftitle">Mich eintragen</h3>
      <label>Name<input name="name" required maxlength="30" value="${esc(myName())}"></label>
      <div id="figur-leute">${figurPicker("panda", myName())}</div>
      <label>Ernährung<select name="ernaehrung">${Object.entries(DIETS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <label>Für die Essensmengen<select name="geschlecht"><option value="">keine Angabe</option>${Object.entries(GESCHLECHT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <label>Allergien / Unverträglichkeiten / mag ich gar nicht<input name="allergien" maxlength="200" placeholder="z. B. Nüsse, Koriander"></label>
      <div class="actions"><button class="btn primary" type="submit">Speichern</button></div>
    </form>
    <div id="count" class="muted center"></div>
    <div id="list"></div>
    <section class="card" id="ohne" hidden></section>
    <section class="card" id="merge"></section>`;
  const f = el.querySelector("#f");
  const $list = el.querySelector("#list");

  const fill = (p) => {
    el.querySelector("#figur-leute").innerHTML = figurPicker(p.figur, p.name);
    f.name.value = p.name; f.ernaehrung.value = p.ernaehrung || "alles"; f.allergien.value = p.allergien || ""; f.geschlecht.value = p.geschlecht || "";
    el.querySelector("#ftitle").textContent = p.name === myName() ? "Mich eintragen" : `${p.name} bearbeiten`;
  };

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = f.name.value.trim();
    const figur = erlaubteFigur(f.querySelector("input[name=figur]:checked")?.value || "panda", name);
    await set("leute", idFor(name), { name, ernaehrung: f.ernaehrung.value, allergien: f.allergien.value.trim(), dabei: true, figur, geschlecht: f.geschlecht.value });
    if (name === myName()) {
      let prof = {}; try { prof = JSON.parse(localStorage.getItem("ks:profil") || "{}"); } catch {}
      try { localStorage.setItem("ks:profil", JSON.stringify({ ...prof, ernaehrung: f.ernaehrung.value, allergien: f.allergien.value.trim(), figur })); } catch {}
      document.dispatchEvent(new CustomEvent("ks:profil"));
    }
    toast("Gespeichert");
    f.name.value = myName(); fill(leute.find((p) => p.name === myName()) || { name: myName() });
  });

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const p = leute.find((x) => x.id === b.closest("[data-id]").dataset.id); if (!p) return;
    if (b.dataset.g) { await set("leute", p.id, { geschlecht: b.dataset.g }); toast("Gespeichert"); return; }
    if (b.dataset.act === "edit") { fill(p); f.scrollIntoView({ behavior: "smooth" }); }
    else if (b.dataset.sure) { await remove("leute", p.id); }
    else { b.dataset.sure = "1"; b.textContent = "Sicher?"; }
  });

  // ---- Doppelte Einträge zusammenführen ----
  const $merge = el.querySelector("#merge");
  let mergeSel = { a: "", b: "" }, busy = false;
  function drawMerge() {
    const real = leute.filter((p) => !p._marker);
    const pairs = doppelte(real);
    const opts = (sel) => `<option value="">wählen</option>` + [...real].sort((x, y) => x.name.localeCompare(y.name)).map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    const ask = mergeSel.a && mergeSel.b && mergeSel.a !== mergeSel.b ? (() => {
      const a = real.find((p) => p.id === mergeSel.a), b = real.find((p) => p.id === mergeSel.b);
      return a && b ? `<div class="warn"><p><b>${esc(a.name)}</b> wird in <b>${esc(b.name)}</b> aufgenommen. Stimmen, Einkäufe, Kosten und alles, was auf „${esc(a.name)}“ steht, gehört danach zu „${esc(b.name)}“. Den Eintrag „${esc(a.name)}“ gibt es dann nicht mehr. Das lässt sich nicht rückgängig machen.</p>
        <button class="btn primary" data-go type="button" ${busy ? "disabled" : ""}>Ja, zusammenführen</button></div>` : "";
    })() : "";
    $merge.innerHTML = `<h3>Doppelte Einträge</h3>
      ${pairs.length ? `<p class="muted"><small>Diese Namen sehen nach derselben Person aus:</small></p>` + pairs.map(([a, b]) => `<p class="meta"><b>${esc(a.name)}</b> und <b>${esc(b.name)}</b> <button class="btn small" data-pair="${esc(a.id)}|${esc(b.id)}" type="button">Prüfen</button></p>`).join("") : `<p class="muted"><small>Keine doppelten Namen entdeckt.</small></p>`}
      <details ${mergeSel.a ? "open" : ""}><summary>Zwei Einträge selbst zusammenführen</summary>
        <label>Doppelter Eintrag (wird aufgelöst)<select data-m="a">${opts(mergeSel.a)}</select></label>
        <label>Behalten als<select data-m="b">${opts(mergeSel.b)}</select></label>
        ${ask}
      </details>`;
  }
  $merge.addEventListener("click", async (e) => {
    const pr = e.target.closest("[data-pair]");
    if (pr) { const [a, b] = pr.dataset.pair.split("|"); mergeSel = { a, b }; drawMerge(); return; }
    if (!e.target.closest("[data-go]") || busy) return;
    const a = leute.find((p) => p.id === mergeSel.a), b = leute.find((p) => p.id === mergeSel.b);
    if (!a || !b) return;
    busy = true; drawMerge();
    try {
      const n = await zusammenfuehren(a, b);
      if (a.name === myName()) {
        localStorage.setItem("ks:name", b.name);
        let prof = {}; try { prof = JSON.parse(localStorage.getItem("ks:profil") || "{}"); } catch {}
        localStorage.setItem("ks:profil", JSON.stringify({ ...prof, figur: b.figur || prof.figur }));
        document.dispatchEvent(new CustomEvent("ks:profil"));
      }
      toast(`Zusammengeführt, ${n} Einträge angepasst`);
    } catch (err) { console.error(err); toast("Das hat nicht geklappt"); }
    busy = false; mergeSel = { a: "", b: "" }; drawMerge();
  });
  $merge.addEventListener("change", (e) => { const m = e.target.dataset.m; if (m) { mergeSel[m] = e.target.value; drawMerge(); } });

  function draw() {
    drawMerge();
    el.querySelector("#count").innerHTML = leute.length ? `<p>${headcount(leute)} von ${MAX_GROUP} eingetragen</p>` : "";
    if (!leute.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch niemand eingetragen. Fang du an!</p></div>`; return; }
    const nurAn = (p) => { const t = tageVon(p), h = anwesenheitsHinweis(p); return h ? ` · <span data-ic='calendar-days'></span> ${esc(h)}` : t ? ` · <span data-ic='calendar-days'></span> nur ${t.map(dayShort).map(esc).join(" und ")}` : ""; };
    $list.innerHTML = [...leute].filter((p) => !p._marker).sort((a, b) => a.name.localeCompare(b.name)).map((p) => `
      <div class="card person" data-id="${p.id}">
        <div class="pwho">${figurImg(p.figur, "big")}<div><b>${esc(p.name)}</b>
          <p class="meta">${esc(DIETS[p.ernaehrung] || "isst alles")}${GESCHLECHT[p.geschlecht] ? " · " + GESCHLECHT[p.geschlecht] : ""}${p.allergien ? " · <span data-ic='triangle-alert'></span> " + esc(p.allergien) : ""}${nurAn(p)}</p>
          ${GESCHLECHT[p.geschlecht] ? "" : `<p class="meta">Für die Mengen: ${Object.entries(GESCHLECHT).map(([k, v]) => `<button class="btn small ghost" data-act="g" data-g="${k}" type="button">${v}</button>`).join(" ")}</p>`}</div></div>
        <div class="idea-actions">
          <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
          <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
        </div>
      </div>`).join("");
  }

  // ---- Namen, die irgendwo stehen (Idee, Programm, Essen), aber keinen Eintrag in Leute haben ----
  const $ohne = el.querySelector("#ohne");
  const quellen = {};
  const OHNE_COLS = ["ideen", "programm", "mahlzeiten"];
  function namenOhneProfil() {
    const da = (n) => leute.some((p) => !p._marker && idFor(p.name) === idFor(n)) || findeAlias(leute, n)
      || GAESTE.some((g) => idFor(g.name) === idFor(n));
    const out = new Map();
    for (const f of FELDER.filter((x) => OHNE_COLS.includes(x.col))) {
      for (const d of quellen[f.col] || []) {
        if (d._marker) continue;
        const namen = [...f.single.map((k) => d[k]), ...f.multi.flatMap((k) => (Array.isArray(d[k]) ? d[k] : []))];
        for (const n of namen) if (typeof n === "string" && n.trim() && !da(n)) out.set(idFor(n), n.trim());
      }
    }
    return [...out.values()].sort((a, b) => a.localeCompare(b));
  }
  function drawOhne() {
    const namen = namenOhneProfil();
    $ohne.hidden = !namen.length;
    $ohne.innerHTML = namen.length ? `<h3>Ohne Eintrag</h3>
      <p class="muted"><small>Diese Namen stehen bei Ideen, Programm oder Essen, sind aber nicht in Leute eingetragen. Sie fehlen deshalb auch in der Checkliste der Gang.</small></p>
      ${namen.map((n) => `<p class="meta"><b>${esc(n)}</b> <button class="btn small" data-anlegen="${esc(n)}" type="button">Eintrag anlegen</button></p>`).join("")}` : "";
  }
  $ohne.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-anlegen]"); if (!b) return;
    const name = b.dataset.anlegen;
    b.disabled = true;
    try { await set("leute", idFor(name), { name, ernaehrung: "alles", allergien: "", dabei: true, figur: erlaubteFigur("panda", name) }); toast(`${name} ist jetzt eingetragen`); }
    catch (err) { console.error(err); toast("Das hat nicht geklappt"); b.disabled = false; }
  });
  const stops = OHNE_COLS.map((c) => watch(c, (l) => { quellen[c] = l; drawOhne(); }));

  const stopLeute = watch("leute", (l) => {
    leute = l; draw(); drawOhne();
    const me = leute.find((p) => p.name === myName());
    if (me && f.name.value === myName()) fill(me);
  });
  return () => { stopLeute(); stops.forEach((s) => s && s()); };
}
