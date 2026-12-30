import { initStore, isDemo, watch, set, remove, getList } from "./store.js";
import { ersetzeName, findeAlias } from "./personen.js";
import { meineDienste } from "./dienste.js";
import { downloadIcs, feedToken, personSlug } from "./ics.js";
import { allMeals, mealTitle, GROUP_SIZE, MITBRING } from "./food.js";
import { checkliste, dauergaeste, buffetGaeste, buffetAn, verantwortungsMahlzeiten, helferVon, teamVon, MIN_HELFER } from "./verantwortung.js";
import { startFireworks, burst } from "./fireworks.js";
import { esc, ls, myName, dayShort, toast } from "./util.js";
import { ic, hydrateIcons } from "./icons.js";
import { seedRezepte, seedGaeste, seedUmbenennungen } from "./seed.js";
import { initEggs, eggCount, foundEgg } from "./eggs.js";
import { figurImg, figurPicker, masterTip, MASTERS, erlaubteFigur } from "./figuren.js";
import { FORTUNES, BATTLE_CRIES, COUNTDOWN_LINES, pick, speech } from "./fun.js";

// Icon-Platzhalter (<span data-ic="...">) überall automatisch durch SVG ersetzen
hydrateIcons();
new MutationObserver(() => hydrateIcons()).observe(document.body, { childList: true, subtree: true });
import { renderIdeen } from "./pages/ideen.js";
import { renderProgramm } from "./pages/programm.js";
import { renderEssen } from "./pages/essen.js";
import { renderRezepte } from "./pages/rezepte.js";
import { renderAbendessen } from "./pages/abendessen.js";
import { renderLeute } from "./pages/leute.js";
import { renderEinkauf } from "./pages/einkauf.js";
import { renderFruehstueck, renderMittag } from "./pages/buffet.js";
import { renderKosten } from "./pages/kosten.js";
import { renderMitbringen } from "./pages/mitbringen.js";
import { renderGetraenke } from "./pages/getraenke.js";
import { renderDienste } from "./pages/dienste.js";

const NEW_YEAR = new Date(2027, 0, 1, 0, 0, 0); // Mitternacht, Ortszeit
const $view = document.getElementById("view");
const $who = document.getElementById("who");


// ---------- Gruppen-Code aus dem geheimen Link ----------
function getGroup() {
  const url = new URL(location.href);
  let g = url.searchParams.get("g");
  if (g) { ls.set("ks:group", g); return g; }
  g = ls.get("ks:group");
  if (g) { url.searchParams.set("g", g); history.replaceState(null, "", url); }
  return g;
}
function newGroupCode() {
  const a = new Uint8Array(12); crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
function shareLink() { return location.origin + location.pathname + "?g=" + encodeURIComponent(group); }

// ---------- Name ----------
// Beim ersten Besuch (oder beim Ändern): Name, Ernährung und Allergien abfragen
// und direkt in die Teilnehmerliste ("Leute") eintragen.
function needsProfile() { return !myName() || !ls.get("ks:profil"); }
function askName(force = false) {
  return new Promise((resolve) => {
    if (!needsProfile() && !force) return resolve(myName());
    const dlg = document.getElementById("name-dialog");
    const input = document.getElementById("name-input");
    const diet = document.getElementById("diet-input");
    const allergy = document.getElementById("allergy-input");
    let prof = {};
    try { prof = JSON.parse(ls.get("ks:profil") || "{}"); } catch {}
    const edit = !!myName();
    document.getElementById("dlg-title").textContent = edit ? "Dein Profil" : "Wer betritt den Dojo?";
    document.getElementById("dlg-text").textContent = edit
      ? "Hier kannst du deinen Namen, deine Ernährung und Allergien ändern."
      : "Gib deinen Namen ein, damit die anderen sehen, was von dir kommt. Ernährung und Allergien helfen beim Essensplan.";
    document.getElementById("dlg-btn").textContent = edit ? "Speichern" : "Los geht's";
    input.value = myName();
    document.getElementById("figur-slot").innerHTML = figurPicker(prof.figur, myName());
    // Neues Gerät: aus den schon eingetragenen Leuten wählen
    let bekannte = [], picked = null;
    const $pick = document.getElementById("pick-slot");
    $pick.hidden = true; $pick.innerHTML = "";
    const fill = (p) => {
      input.value = p.name; diet.value = p.ernaehrung || "alles"; allergy.value = p.allergien || "";
      document.getElementById("figur-slot").innerHTML = figurPicker(p.figur, p.name);
    };
    const drawPick = () => {
      $pick.innerHTML = `<p>Bist du schon dabei? Tipp auf deinen Namen:</p><div class="chips pick-chips">${bekannte.map((p) => `<button type="button" class="chip ${picked?.id === p.id ? "on" : ""}" data-pick="${esc(p.id)}">${figurImg(p.figur, "who-ico")} ${esc(p.name)}</button>`).join("")}</div><p><small>Sonst unten einen neuen Namen eingeben.</small></p>`;
    };
    if (!edit) {
      Promise.race([getList("leute"), new Promise((r) => setTimeout(() => r([]), 4000))]).then((l) => {
        bekannte = l.filter((p) => !p._marker && p.name).sort((a, b) => a.name.localeCompare(b.name));
        if (!bekannte.length) return;
        $pick.hidden = false; drawPick();
      }).catch(() => {});
      $pick.onclick = (e) => {
        const b = e.target.closest("[data-pick]"); if (!b) return;
        picked = bekannte.find((p) => p.id === b.dataset.pick); fill(picked); drawPick();
      };
      input.oninput = () => { if (picked && input.value.trim() !== picked.name) { picked = null; drawPick(); } };
    }
    diet.value = prof.ernaehrung || "alles";
    allergy.value = prof.allergien || "";
    const onClose = async () => {
      const v = input.value.trim();
      if (!v && !myName()) { dlg.showModal(); return dlg.addEventListener("close", onClose, { once: true }); }
      const oldName = myName();
      let name = v || oldName, vorhanden = null, frueher = [];
      if (edit) {
        // Umbenennen: der neue Name darf keiner anderen Person gehören
        const andere = (await getList("leute").catch(() => [])).find((p) => personId(p.name) === personId(name) && personId(name) !== personId(oldName));
        if (andere) { name = oldName; toast(`„${andere.name}“ gibt es schon. Doppelte Einträge lassen sich unter Mehr > Leute zusammenführen.`); }
      } else {
        const l = await getList("leute").catch(() => []);
        vorhanden = l.find((p) => personId(p.name) === personId(name)) || findeAlias(l, name);
        if (vorhanden) name = vorhanden.name;
      }
      ls.set("ks:name", name);
      if (oldName && oldName !== name) {
        // Namensänderung: Verweise (Stimmen, Köche, Einkauf ...) mitnehmen, alten Eintrag entfernen
        try { await ersetzeName(oldName, name); await remove("leute", personId(oldName)); frueher = [oldName]; } catch (err) { console.error(err); }
      }
      const figur = erlaubteFigur(document.querySelector("#name-dialog input[name=figur]:checked")?.value || "panda", name);
      let data = { name, ernaehrung: diet.value, allergien: allergy.value.trim(), dabei: true, figur };
      // Bestehende Person übernehmen, ohne ihre Angaben zu überschreiben
      if (vorhanden && !picked) data = { name, ernaehrung: vorhanden.ernaehrung || "alles", allergien: vorhanden.allergien || "", dabei: true, figur: erlaubteFigur(vorhanden.figur || figur, name) };
      ls.set("ks:profil", JSON.stringify(data));
      try {
        const alt = vorhanden?.fruehere || (await getList("leute").catch(() => [])).find((p) => personId(p.name) === personId(name))?.fruehere || [];
        await set("leute", personId(name), { ...data, fruehere: [...new Set([...alt, ...frueher])] });
      } catch (err) { console.error(err); }
      showWho(); resolve(myName()); route();
    };
    dlg.showModal();
    dlg.addEventListener("close", onClose, { once: true });
  });
}
function showWho() {
  $who.hidden = !myName();
  let prof = {};
  try { prof = JSON.parse(ls.get("ks:profil") || "{}"); } catch {}
  $who.innerHTML = figurImg(prof.figur, "who-ico") + " " + esc(myName());
  $who.title = "Name, Figur und Ernährung ändern";
}
export const personId = (name) => name.toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
$who.addEventListener("click", () => askName(true));
document.addEventListener("ks:profil", showWho);

// ---------- Seiten ----------
const pages = {
  start: renderStart,
  ideen: renderIdeen,
  programm: renderProgramm,
  essen: renderEssen,
  mehr: renderMore,
  rezepte: renderRezepte,
  einkauf: renderEinkauf,
  fruehstueck: renderFruehstueck,
  mittag: renderMittag,
  abendessen: renderAbendessen,
  buffet: renderMitbringen,
  getraenke: renderGetraenke,
  dienste: renderDienste,
  kosten: renderKosten,
  leute: renderLeute,
};
let cleanup = null;

// Seitentitel und Unterseiten (für Zurück-Leiste und aktiven Menüpunkt)
const TITLES = { start: "Start", ideen: "Ideen", programm: "Programm", essen: "Essensplan", mehr: "Mehr",
  rezepte: "Rezepte", einkauf: "Einkaufsliste", kosten: "Kosten", leute: "Leute", fruehstueck: "Frühstück", mittag: "Mittagessen", abendessen: "Abendessen", buffet: "Silvester-Buffet", getraenke: "Getränke", dienste: "Dienste" };
const SUBPAGES = { rezepte: "mehr", einkauf: "mehr", kosten: "mehr", leute: "mehr", fruehstueck: "essen", mittag: "essen", abendessen: "essen", buffet: "essen", getraenke: "essen", dienste: "mehr" };
let currentRoute = null, origin = null; // origin: Hauptbereich, von dem man in eine Unterseite kam

function route() {
  const name = pages[(location.hash.slice(1) || "start").split("/")[0]] ? (location.hash.slice(1) || "start").split("/")[0] : "start";
  const page = pages[name];
  if (name !== currentRoute) {
    if (SUBPAGES[name] && currentRoute && !SUBPAGES[currentRoute]) origin = currentRoute;
    if (!SUBPAGES[name]) origin = null;
    currentRoute = name;
  }
  if (cleanup) { cleanup(); cleanup = null; }
  document.querySelectorAll(".speech").forEach((b) => b.remove());
  document.title = `${TITLES[name]} · Kungfu Gang Silvester`;
  const parent = SUBPAGES[name] ? (origin || SUBPAGES[name]) : null;
  const active = parent || name;
  document.querySelectorAll(".tabbar a").forEach((a) => {
    const on = a.dataset.route === active;
    a.classList.toggle("active", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  });
  const banner = isDemo() ? `<div class="banner">Demo-Modus: Firebase ist noch nicht verbunden, Einträge bleiben nur in diesem Browser.</div>` : "";
  // Unterseiten bekommen eine Zurück-Leiste mit Brotkrumen
  const from = parent;
  const crumb = parent ? `
    <nav class="crumb" aria-label="Navigation">
      <button class="btn small back" type="button" id="back">${ic("chevron-left")} Zurück zu ${TITLES[from]}</button>
      <span class="trail"><a href="#${parent}">${TITLES[parent]}</a> ${ic("chevron-right")} <b>${TITLES[name]}</b></span>
    </nav>` : "";
  $view.innerHTML = banner + crumb;
  $view.querySelector("#back")?.addEventListener("click", () => { location.hash = "#" + from; });
  const wrap = document.createElement("div");
  $view.append(wrap);
  cleanup = page(wrap) || null;
  const tip = masterTip(name); if (tip) wrap.append(tip);
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

function renderStart(el) {
  el.innerHTML = `
    <section class="card gold hero">
      <img class="moon" src="img/moon.svg" alt="" aria-hidden="true">
      <div class="lanterns" aria-hidden="true"><img src="img/lantern.svg" alt=""><img src="img/lantern.svg" alt=""><img src="img/lantern.svg" alt=""><img src="img/lantern.svg" alt=""></div>
      <img class="mascot" draggable="false" src="img/panda-party.svg" alt="Panda-Maskottchen mit Partyhut" title="Tipp mich an!">
      <h1 id="cd-title">Countdown bis 2027</h1>
      <div class="countdown" id="cd">
        <div><b id="cd-d">0</b><span>Tage</span></div>
        <div><b id="cd-h">0</b><span>Std</span></div>
        <div><b id="cd-m">0</b><span>Min</span></div>
        <div><b id="cd-s">0</b><span>Sek</span></div>
      </div>
      <p class="muted" id="cd-sub">31.12. bis 03.01., die Gang im Haus</p>
      <p class="tease" id="tease"></p>
    </section>
    <div class="grid2">
      <a class="tile" href="#ideen"><span class="ico" data-ic="lightbulb"></span><b>Ideen</b><small>Vorschlagen und abstimmen</small></a>
      <a class="tile" href="#programm"><span class="ico" data-ic="scroll-text"></span><b>Programm</b><small>Was läuft wann</small></a>
      <a class="tile" href="#essen"><span class="ico" data-ic="utensils"></span><b>Essensplan</b><small>Alle Mahlzeiten</small></a>
      <a class="tile" href="#einkauf"><span class="ico" data-ic="shopping-cart"></span><b>Einkauf</b><small>Wer kauft was</small></a>
    </div>
    <section class="card fortune" id="fortune" style="margin-top:14px">
      <div class="cookie-big" aria-hidden="true">${ic("sparkles")}</div>
      <div><h3>Glückskeks des Tages</h3><p id="fortune-text"></p>
      <button class="btn small" id="crack" type="button">Neuen Keks knacken</button></div>
    </section>
    <section class="card" id="next"><h3>Als Nächstes</h3><p class="muted">Lädt …</p></section>
    <section class="card" id="mine"></section>
    <section class="card gang-check" id="gang"></section>
    <section class="card dojo" id="dojo">
      <h3>Das Dojo der Gang</h3>
      <p class="muted"><small>${MASTERS.length} Meister, ${MASTERS.length} Stile. Tipp sie an, jeder hat etwas zu sagen.</small></p>
      <div class="dojo-row">${MASTERS.map((m) => `
        <button class="dojo-m" type="button" data-m="${m.id}" aria-label="${m.meister}">
          <img src="${m.img}" alt="" width="72" height="72" loading="lazy"><b>${m.meister.replace("Meisterin ", "").replace("Meister ", "")}</b><small>${m.name}</small>
        </button>`).join("")}</div>
    </section>`;
  const pad = (n) => String(n).padStart(2, "0");
  let celebrated = false;
  const tick = () => {
    const ms = NEW_YEAR - Date.now();
    if (ms <= 0) {
      el.querySelector("#cd").hidden = true;
      el.querySelector("#cd-title").innerHTML = "Frohes neues Jahr, Kungfu Gang! " + ic("party-popper");
      if (!celebrated) { celebrated = true; startFireworks(true); }
      return;
    }
    const s = Math.floor(ms / 1000);
    el.querySelector("#cd-d").textContent = Math.floor(s / 86400);
    el.querySelector("#cd-h").textContent = pad(Math.floor(s / 3600) % 24);
    el.querySelector("#cd-m").textContent = pad(Math.floor(s / 60) % 60);
    el.querySelector("#cd-s").textContent = pad(s % 60);
  };
  tick();
  const t = setInterval(tick, 1000);
  const mascot = el.querySelector(".mascot");
  mascot.addEventListener("click", (e) => {
    burst(e.clientX, e.clientY); speech(mascot, pick(BATTLE_CRIES));
    mascot.classList.remove("kick"); void mascot.offsetWidth; mascot.classList.add("kick");
  });
  el.querySelector("#tease").textContent = pick(COUNTDOWN_LINES);
  // Glückskeks: pro Tag ein fester Spruch, auf Knopfdruck ein neuer
  const day = Math.floor(Date.now() / 86400000);
  const $f = el.querySelector("#fortune-text");
  $f.textContent = FORTUNES[day % FORTUNES.length];
  el.querySelector("#crack").addEventListener("click", (e) => {
    let next; do { next = pick(FORTUNES); } while (next === $f.textContent);
    $f.textContent = next; const r = e.target.getBoundingClientRect(); burst(r.left + r.width / 2, r.top);
  });
  const met = new Set();
  el.querySelector("#dojo").addEventListener("click", (e) => {
    const b = e.target.closest("[data-m]"); if (!b) return;
    const m = MASTERS.find((x) => x.id === b.dataset.m);
    const img = b.querySelector("img");
    img.classList.remove("hop"); void img.offsetWidth; img.classList.add("hop");
    speech(img, pick(m.sprueche)); burst(e.clientX, e.clientY);
    met.add(m.id);
    if (met.size === MASTERS.length) { met.clear(); foundEgg("dojo"); }
  });
  const unsub = watchOverview(el);
  return () => { clearInterval(t); unsub(); };
}

// Übersicht auf der Startseite: nächste Termine und eigene Aufgaben
function watchOverview(el) {
  const data = { programm: [], mahlzeiten: [], einkauf: [], ideen: [], leute: [] };
  const ts = (tag, zeit) => {
    if (!zeit) return null;
    const [h, m] = zeit.split(":").map(Number);
    const d = new Date(tag + "T00:00:00");
    if (h < 3) d.setDate(d.getDate() + 1); // bis 3 Uhr nachts gehört noch zum Vortag
    d.setHours(h, m, 0, 0); return d;
  };
  const draw = () => {
    const now = new Date();
    const events = [
      ...data.programm.map((p) => ({ t: ts(p.tag, p.zeit), titel: p.titel, icon: "scroll-text", tag: p.tag })),
      ...meineDienste(myName(), data.mahlzeiten).filter((d) => d.zeit).map((d) => ({ t: ts(d.tag, d.zeit), titel: `Dienst: ${d.name}`, icon: d.icon, tag: d.tag })),
      ...allMeals(data.mahlzeiten).filter((m) => mealTitle(m)).map((m) => ({ t: ts(m.tag, m.zeit), titel: `${m.art}: ${mealTitle(m)}`, icon: "utensils", tag: m.tag })),
    ].filter((e) => e.t && e.t >= now).sort((a, b) => a.t - b.t).slice(0, 3);
    const $n = el.querySelector("#next");
    if ($n) $n.innerHTML = `<h3>Als Nächstes</h3>` + (events.length
      ? `<ul class="tx">${events.map((e) => `<li><b>${dayShort(e.tag)} ${e.t.toTimeString().slice(0, 5)}</b> ${ic(e.icon)} ${esc(e.titel)}</li>`).join("")}</ul>`
      : `<p class="muted">Noch nichts geplant. Schau bei den <a href="#ideen">Ideen</a> vorbei.</p>`);
    const me = myName();
    const kochen = allMeals(data.mahlzeiten).filter((m) => teamVon(m).includes(me));
    const rolle = (m) => (m.haupt === me ? "hauptverantwortlich" : m.haupt ? "machst mit" : "");
    const kaufen = data.einkauf.filter((i) => i.wer === me && !i.erledigt && !i.vorhanden && !i.entfernt);
    const orga = data.programm.filter((p) => p.verantwortlich === me);
    const $m = el.querySelector("#mine");
    if (!$m) return;
    const parts = [];
    if (kochen.length) parts.push(`<li><span data-ic="chef-hat"></span> Essen: ${kochen.map((m) => `${esc(m.art)} (${dayShort(m.tag)}${rolle(m) ? ", " + rolle(m) : ""})`).join(", ")}</li>`);
    const dienste = meineDienste(me, data.mahlzeiten);
    if (dienste.length) parts.push(`<li><span data-ic="list-checks"></span> Deine Dienste: ${dienste.map((d) => `${esc(d.name)} (${dayShort(d.tag)}${d.zeit ? " " + esc(d.zeit) : ""})`).join(", ")} · <a href="#dienste">Plan</a></li>`);
    if (kaufen.length) parts.push(`<li><span data-ic="shopping-bag"></span> Du kaufst noch ${kaufen.length} Sache${kaufen.length > 1 ? "n" : ""} · <a href="#einkauf">Liste</a></li>`);
    if (orga.length) parts.push(`<li><span data-ic="user"></span> Du organisierst: ${orga.map((p) => esc(p.titel)).join(", ")}</li>`);
    $m.innerHTML = `<h3>Deine Aufgaben</h3>` + (parts.length ? `<ul class="tx">${parts.join("")}</ul>` : `<p class="muted">Gerade nichts. Genieß die Ruhe, junger Meister.</p>`);
    drawGang(el.querySelector("#gang"), data);
  };
  const us = Object.keys(data).map((k) => watch(k, (l) => { data[k] = l; draw(); }));
  return () => us.forEach((u) => u());
}

// Checkliste der Gang auf der Startseite: Jeder, der die ganze Zeit da ist, schlägt mindestens einen Programmpunkt vor,
// ist bei einer Mahlzeit hauptverantwortlich, hilft bei einer anderen mit, stimmt für Frühstück und Mittagessen ab und bringt etwas fürs Silvester-Buffet mit.
// Rara und Mike stehen nur mit dem Buffet-Punkt drin. Abgehakt wird automatisch aus den Daten.
const PUNKTE = [
  { key: "vorschlaege", text: "Programmpunkt vorgeschlagen", href: "#ideen" },
  { key: "haupt", text: "Hauptverantwortlich bei einer Mahlzeit", href: "#essen" },
  { key: "hilft", text: "Bei einer Mahlzeit mitgeholfen", href: "#essen" },
  { key: "fruehstueck", text: "Fürs Frühstück abgestimmt", href: "#fruehstueck" },
  { key: "mittag", text: "Fürs Mittagessen abgestimmt", href: "#mittag" },
  { key: "bringt", text: "Fürs Silvester-Buffet etwas eingetragen", href: "#buffet" },
];
function drawGang($g, data) {
  if (!$g) return;
  const me = myName(), leute = dauergaeste(data.leute);
  const meals = verantwortungsMahlzeiten(data.mahlzeiten);
  const buffet = buffetAn(data.mahlzeiten);
  const punkte = PUNKTE.filter((k) => k.key !== "bringt" || buffet), nurBuffet = punkte.filter((k) => k.key === "bringt");
  const zeile = (p, soll) => { const c = checkliste(p.name, data); return { p, c, soll, n: soll.filter((k) => c[k.key].length).length }; };
  const gaeste = buffet ? buffetGaeste(data.leute) : [];
  const zeilen = [...leute.map((p) => zeile(p, punkte)), ...gaeste.map((p) => zeile(p, nurBuffet))];
  const fehlend = Math.max(0, GROUP_SIZE - leute.length);
  const gesamt = GROUP_SIZE * punkte.length + gaeste.length;
  const erledigt = zeilen.reduce((s, z) => s + z.n, 0);
  const pct = Math.round((Math.min(erledigt, gesamt) / gesamt) * 100);
  const mitHaupt = meals.filter((m) => m.haupt).length, mitHelfer = meals.filter((m) => helferVon(m).length >= MIN_HELFER).length;
  const detail = (c, key) => key === "vorschlaege" ? c.vorschlaege.map((x) => x.titel).filter(Boolean).slice(0, 2).join(", ")
    : key === "bringt" ? c.bringt.map((x) => x.name).filter(Boolean).join(", ")
    : key === "fruehstueck" || key === "mittag" ? `${c[key].length}× Daumen hoch`
    : c[key].map((m) => `${m.art} ${dayShort(m.tag)}`).join(", ");
  $g.innerHTML = `
    <h3><span data-ic="list-checks"></span> Checkliste der Gang</h3>
    <p class="muted"><small>Für alle, die die ganze Zeit da sind: mindestens ein Programmpunkt, einmal hauptverantwortlich und einmal mithelfen beim Essen (Snacks zählen nicht). Stimmt außerdem für <a href="#fruehstueck">Frühstück</a> und <a href="#mittag">Mittagessen</a> ab: Eingekauft wird nur für die, die mindestens einen Daumen hoch gegeben haben.${buffet ? ` Fürs Silvester-Buffet bringt jeder ${MITBRING.min} bis ${MITBRING.max} Sachen mit${gaeste.length ? `, auch ${gaeste.map((p) => esc(p.name)).join(" und ")}` : ""}.` : ""} Hakt sich von selbst ab.</small></p>
    <div class="gang-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${gesamt}" aria-valuenow="${erledigt}"><i style="width:${pct}%"></i></div>
    <p class="meta"><b>${erledigt} von ${gesamt}</b> Haken · Mahlzeiten mit Hauptverantwortlichem ${mitHaupt} von ${meals.length}, mit Helfer ${mitHelfer} von ${meals.length}</p>
    <ul class="gang-list">${zeilen.map(({ p, c, soll, n }) => `
      <li class="gang-person ${p.name === me ? "me" : ""} ${n === soll.length ? "done" : ""}">
        <div class="gang-name">${figurImg(p.figur, "who-ico")} <b>${esc(p.name)}</b><small>${n}/${soll.length}</small></div>
        <ul class="gang-punkte">${soll.map((k) => { const ok = c[k.key].length > 0; return `
          <li class="${ok ? "ok" : ""}"><span data-ic="${ok ? "circle-check" : "circle"}"></span>
            ${p.name === me && !ok ? `<a href="${k.href}">${k.text}</a>` : esc(k.text)}${ok && detail(c, k.key) ? ` <small class="gang-det">${esc(detail(c, k.key))}</small>` : ""}</li>`; }).join("")}
        </ul>
      </li>`).join("")}
    </ul>
    ${fehlend ? `<p class="muted"><small>${fehlend === 1 ? "Eine Person fehlt" : `${fehlend} Personen fehlen`} noch in der Liste. Sie erscheinen, sobald sie die Seite einmal mit ihrem Namen öffnen.</small></p>` : ""}`;
}

const appVersion = () => (document.querySelector('script[src*="js/app.js"]')?.src.match(/v=([a-z0-9]+)/) || [])[1] || "unbekannt";
async function holeUpdate() {
  try { for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.unregister(); } catch {}
  try { for (const k of (await caches?.keys?.()) || []) await caches.delete(k); } catch {}
  const u = new URL(location.href); u.searchParams.set("u", Date.now()); location.replace(u.toString());
}
function renderMore(el) {
  el.innerHTML = `
    <h1><span data-ic="layout-grid"></span> Mehr</h1>
    <div class="grid2">
      <a class="tile" href="#rezepte"><span class="ico" data-ic="book-open"></span><b>Rezepte</b><small>Sammlung</small></a>
      <a class="tile" href="#fruehstueck"><span class="ico" data-ic="coffee"></span><b>Frühstück</b><small>Wünsche und Mengen</small></a>
      <a class="tile" href="#mittag"><span class="ico" data-ic="sandwich"></span><b>Mittagessen</b><small>Brot und Beläge</small></a>
      <a class="tile" href="#getraenke"><span class="ico" data-ic="cup-soda"></span><b>Getränke</b><small>Kaffeemilch und mehr</small></a>
      <a class="tile" href="#buffet"><span class="ico" data-ic="gift"></span><b>Silvester-Buffet</b><small>Wer bringt was mit</small></a>
      <a class="tile" href="#dienste"><span class="ico" data-ic="list-checks"></span><b>Dienste</b><small>Spülen, Putzen, Vorbereiten</small></a>
      <a class="tile" href="#einkauf"><span class="ico" data-ic="shopping-cart"></span><b>Einkauf</b><small>Liste</small></a>
      <a class="tile" href="#kosten"><span class="ico" data-ic="wallet"></span><b>Kosten</b><small>Aufteilen</small></a>
      <a class="tile" href="#leute"><span class="ico" data-ic="users"></span><b>Leute</b><small>Wer ist dabei</small></a>
    </div>
    <section class="card" style="margin-top:14px">
      <h3>Geheimer Gruppen-Link</h3>
      <p class="muted">Nur wer diesen Link hat, sieht eure Daten. Teil ihn nur in der Gruppe.</p>
      <input id="share" readonly value="${esc(shareLink())}">
      <p style="margin-top:10px"><button class="btn primary block" id="copy" type="button">Link kopieren</button></p>
    </section>
    <section class="card" id="ics-card">
      <h3><span data-ic="calendar"></span> In den Handy-Kalender</h3>
      <p class="muted">Lädt eine Kalenderdatei (.ics), die du in Apple, Google oder Outlook Kalender öffnest. Das ist ein Stand von jetzt. Bei Änderungen lädst du sie einfach neu.</p>
      <div class="ics-chips">
        <label class="chip"><input type="checkbox" id="ics-prog" checked> Programm</label>
        <label class="chip"><input type="checkbox" id="ics-meal" checked> Mahlzeiten</label>
        <label class="chip"><input type="checkbox" id="ics-zeit" checked> Koch- und Vorbereitungszeiten</label>
      </div>
      <label>Dienste<select id="ics-dienste"><option value="meine">nur meine</option><option value="alle">alle</option><option value="keine">keine</option></select></label>
      <button class="btn block" id="ics-go" type="button">Kalenderdatei laden</button>
      <h4 style="margin-top:16px">Live-Abo (aktualisiert sich selbst)</h4>
      <p class="muted"><small>Im Handy-Kalender als Abo hinzufügen, dann kommen Änderungen von selbst an (Apple oft nach wenigen Stunden, Google nach bis zu einem Tag). Der Link ist geheim, gib ihn nur in der Gruppe weiter.</small></p>
      <label>Welcher Kalender?<select id="feed-who"><option value="me">Meiner (Programm, meine Dienste und Zeiten)</option><option value="alle">Alles (Programm, Mahlzeiten, alle Dienste)</option></select></label>
      <input id="feed-url" readonly value="">
      <p style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><a class="btn primary" id="feed-open" href="#">Abonnieren</a><button class="btn" id="feed-copy" type="button">Link kopieren</button></p>
      <details class="feed-help"><summary>Abo jetzt aktualisieren (nur Daniel)</summary>
        <p class="muted"><small><b>1. Dateien neu bauen:</b> Der Abo-Job läuft einmal am Tag. Daniel startet ihn sofort: <a href="https://github.com/lightcatcher-77/kungfu-silvester/actions/workflows/kalender-abo.yml" target="_blank" rel="noopener">Job öffnen</a>, dort „Run workflow“ tippen, nach etwa einer Minute ist er fertig.</small></p>
        <p class="muted"><small><b>2. Handy abgleichen:</b> Das macht das Handy selbst. Apple: Kalender-App, unten „Kalender“ tippen und die Liste nach unten ziehen. Google: In den Kalender-Einstellungen lässt es sich nicht erzwingen, es dauert bis zu einem Tag.</small></p>
        <p class="muted"><small><b>Sofort alles aktuell:</b> „Kalenderdatei laden“ oben, sie enthält immer den Stand von jetzt.</small></p>
      </details>
    </section>
    <section class="card">
      <h3>Dein Name</h3>
      <p class="muted">Du bist als <b>${esc(myName())}</b> unterwegs.</p>
      <button class="btn block" id="rename" type="button">Name & Ernährung ändern</button>
    </section>
    <section class="card" id="ver-card">
      <h3><span data-ic="refresh-cw"></span> Version</h3>
      <p class="muted" id="ver-text">Stand der Seite: <b>${esc(appVersion())}</b></p>
      <button class="btn block" id="ver-go" type="button">Update holen (Seite neu laden)</button>
    </section>
    <p class="muted egg-hint"><small>Im Dojo sind ${eggCount().total} Geheimnisse versteckt. Du hast ${eggCount().got} gefunden.</small></p>`;
  el.querySelector("#copy").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(shareLink()); e.target.textContent = "Kopiert"; }
    catch { el.querySelector("#share").select(); }
  });
  const feedUrl = async () => {
    const tok = await feedToken(group), file = el.querySelector("#feed-who").value === "alle" ? "alle" : personSlug(myName());
    return location.host + location.pathname.replace(/[^/]*$/, "") + `ics/${tok}/${file}.ics`;
  };
  const drawFeed = async () => {
    const u = await feedUrl();
    el.querySelector("#feed-url").value = "https://" + u;
    el.querySelector("#feed-open").href = "webcal://" + u;
  };
  el.querySelector("#feed-who").addEventListener("change", drawFeed); drawFeed();
  el.querySelector("#feed-copy").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(el.querySelector("#feed-url").value); e.target.textContent = "Kopiert"; } catch { el.querySelector("#feed-url").select(); }
  });
  el.querySelector("#ics-go").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const n = await downloadIcs({ programm: el.querySelector("#ics-prog").checked, mahlzeiten: el.querySelector("#ics-meal").checked, zeiten: el.querySelector("#ics-zeit").checked, dienste: el.querySelector("#ics-dienste").value }, myName());
      toast(`${n} Termine in der Datei`);
    } catch (err) { console.error(err); toast("Das hat nicht geklappt"); }
    b.disabled = false;
  });
  el.querySelector("#ver-go").addEventListener("click", holeUpdate);
  fetch(location.pathname + "?c=" + Date.now(), { cache: "no-store" }).then((r) => r.text()).then((t) => {
    const neu = (t.match(/src="js\/app\.js\?v=([a-z0-9]+)/) || [])[1];
    const $t = el.querySelector("#ver-text"); if (!$t || !neu) return;
    $t.innerHTML = neu === appVersion() ? `Stand der Seite: <b>${esc(appVersion())}</b>. Du hast die neueste Version.` : `Stand der Seite: <b>${esc(appVersion())}</b>. <b>Es gibt eine neuere Version (${esc(neu)}).</b> Tipp unten auf „Update holen“.`;
  }).catch(() => {});
  el.querySelector("#rename").addEventListener("click", () => askName(true));
}

function renderNoGroup() {
  $view.innerHTML = `
    <section class="card gold hero">
      <img src="img/panda.svg" alt="">
      <h1>Halt, wer da?</h1>
      <p>Diese Seite öffnet sich nur über den geheimen Link der Kungfu Gang. Frag in der Gruppe danach.</p>
      <p><button class="btn" id="new-group" type="button">Neue Gruppe starten</button></p>
    </section>`;
  document.querySelector(".tabbar").hidden = true;
  document.getElementById("new-group").addEventListener("click", () => {
    location.href = location.pathname + "?g=" + newGroupCode();
  });
}

// ---------- Start ----------
const group = getGroup();
startFireworks(false);
if (!group) {
  renderNoGroup();
} else {
  let startFehler = null;
  try { await initStore(group); }
  catch (err) { console.error(err); startFehler = err; }
  const umbenannt = seedUmbenennungen(group); // setzt lokalen Namen sofort um, Datenbank danach
  showWho();
  route();
  if (startFehler) $view.insertAdjacentHTML("afterbegin", `<div class="banner">Verbindung zur Datenbank fehlgeschlagen (${esc(startFehler.code || startFehler.message || "unbekannt")}). Die Seite läuft gerade nur lokal. Bitte später neu laden.</div>`);
  initEggs();
  seedRezepte(group);
  umbenannt.then(() => seedGaeste(group));
  await askName();
  profilSichern();
}

// Fehlt der eigene Eintrag in „Leute“ (z. B. entfernt oder beim ersten Speichern nicht angekommen),
// wird er aus dem Profil auf diesem Gerät wieder angelegt. Wurde die Person zusammengeführt, gilt der neue Name.
async function profilSichern() {
  const name = myName();
  if (!name) return;
  try {
    const l = await getList("leute");
    if (l.some((p) => !p._marker && personId(p.name) === personId(name))) return;
    let prof = {};
    try { prof = JSON.parse(ls.get("ks:profil") || "{}"); } catch {}
    const alias = findeAlias(l, name);
    if (alias) {
      ls.set("ks:name", alias.name);
      ls.set("ks:profil", JSON.stringify({ ...prof, name: alias.name, figur: alias.figur || prof.figur }));
      showWho(); route();
      return;
    }
    await set("leute", personId(name), { name, ernaehrung: prof.ernaehrung || "alles", allergien: prof.allergien || "", dabei: true, figur: erlaubteFigur(prof.figur || "panda", name) });
  } catch (err) { console.error("Profil sichern fehlgeschlagen", err); }
}
