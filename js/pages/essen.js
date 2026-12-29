import { watch, add, set, update, toggleInList } from "../store.js";
import { nameInEssensplan } from "../rezeptname.js";
import { esc, myName, DAYS, todayOrFirst, ls, lines, toast } from "../util.js";
import { parseIngredient, mealsForDay, slotId, dietWarnings, headcount, formatIngredient, GROUP_PORTIONS, groupSize, gaesteAm, fmtNum, isBreakfast, buffetKind, nurMorgens, nurAbends, MITBRING, isMitbring } from "../food.js";
import { faktorenVon, saettigungKarte, mealPortions, mealZahl, mealText, fuerRezept, veraltet, neuerStand, festePortionen, zahlZumSpeichern, portionenFuer, zaehle, zahlText } from "../saettigung.js";
import { BUFFETS } from "../buffet-calc.js";
import { kommentarHtml, bindKommentare } from "../kommentare.js";
import { aiAvailable, generateRecipe } from "../ai.js";
import { brauchtHaupt, helferVon, hauptRolle, MIN_HELFER, darfEinteilen } from "../verantwortung.js";

export function renderEssen(el) {
  let stored = [], rezepte = [], leute = [];
  let day = ls.get("ks:essday") || todayOrFirst();
  let editing = null; // Mahlzeit-Objekt

  el.innerHTML = `
    <div class="pagehead"><h1><span data-ic='utensils'></span> Essensplan</h1><button class="btn primary" id="new" type="button">+ Mahlzeit</button></div>
    <div class="seg days">${DAYS.map((d) => `<button type="button" data-day="${d.id}">${d.short}</button>`).join("")}</div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-chef.svg" alt="Koch-Panda"><p class="muted" id="hc"></p></div>
    <div id="sat"></div>
    <div id="form-slot"></div>
    <div id="list"></div>
    <div class="grid2" style="margin-top:14px">
      <a class="tile" href="#rezepte"><span class="ico" data-ic="book-open"></span><b>Rezepte</b><small>Sammlung ansehen</small></a>
      <a class="tile" href="#leute"><span class="ico" data-ic="users"></span><b>Leute</b><small>Wer isst was</small></a>
      <a class="tile" href="#fruehstueck"><span class="ico" data-ic="coffee"></span><b>Frühstück</b><small>Wünsche und Mengen</small></a>
      <a class="tile" href="#mittag"><span class="ico" data-ic="sandwich"></span><b>Mittagessen</b><small>Brot und Beläge</small></a>
      <a class="tile" href="#abendessen"><span class="ico" data-ic="utensils"></span><b>Abendessen</b><small>Abstimmen und Tag zuordnen</small></a>
      <a class="tile" href="#getraenke"><span class="ico" data-ic="cup-soda"></span><b>Getränke</b><small>Kaffeemilch und mehr</small></a>
      <a class="tile" href="#buffet"><span class="ico" data-ic="gift"></span><b>Silvester-Buffet</b><small>Wer bringt was mit</small></a>
      <a class="tile" href="#einkauf"><span class="ico" data-ic="shopping-cart"></span><b>Einkauf</b><small>Wer kauft was</small></a>
    </div>`;
  const $list = el.querySelector("#list"), $slot = el.querySelector("#form-slot");
  bindKommentare($list);
  const zeigeSat = saettigungKarte(el.querySelector("#sat"));
  const fakt = () => faktorenVon(stored);
  const basis = (m) => (stored.some((s) => s.id === m.id) ? {} : { tag: m.tag, art: m.art, zeit: m.zeit || "" });
  const setDay = (d) => { day = d; ls.set("ks:essday", d); el.querySelectorAll("[data-day]").forEach((b) => b.classList.toggle("on", b.dataset.day === d)); $slot.innerHTML = ""; draw(); };
  el.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => setDay(b.dataset.day)));
  el.querySelector("#new").addEventListener("click", () => { editing = { tag: day, neu: true }; showForm(); });

  function showForm() {
    const m = editing, einteilen = darfEinteilen(myName()), bf = isBreakfast(m.art), lunch = buffetKind(m.art) === "mittag";
    const mitZahl = !(bf || (lunch && !m.gericht && !m.rezeptId)), zahl = mealZahl(m, leute);
    const verknuepft = rezepte.find((r) => r.id === m.rezeptId);
    const mbSlot = !m.neu && m.tag === MITBRING.tag && m.art === MITBRING.art, mb = mbSlot && isMitbring(m);
    const dish = `<label>Rezept aus der Sammlung<select name="rezeptId"><option value="">kein Rezept, nur Text</option>
          ${[...rezepte].sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<option value="${r.id}" ${r.id === m.rezeptId ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
        <label>Name des Gerichts <small class="muted">(geht auch ohne Rezept)</small>
          <span class="dish-row"><input name="gericht" maxlength="80" value="${esc(verknuepft?.name || m.gericht)}" placeholder="z. B. Kürbissuppe" autocomplete="off">
          <button class="btn small ai-dish" type="button" id="ai-dish" hidden title="Rezept mit KI erstellen und in der Sammlung speichern"><span data-ic="sparkles"></span> <span class="lbl">Rezept erstellen</span></button></span>
        </label>
        <p class="ai-status muted" id="ai-dish-status" aria-live="polite"></p>
        <p class="muted" id="rename-hint" aria-live="polite" hidden></p>`;
    $slot.innerHTML = `
      <form class="card form" id="f" autocomplete="off">
        <h3>${m.neu ? "Neue Mahlzeit" : esc(m.art)}</h3>
        ${mbSlot ? `<label class="chip mb-toggle"><input type="checkbox" name="mitbring" ${mb ? "checked" : ""}> Silvester-Buffet: jeder bringt ${MITBRING.min} bis ${MITBRING.max} Sachen mit</label>
        <p class="muted"><small>Solange das an ist, wird für diesen Abend kein Rezept eingekauft, nur was auf der Buffet-Seite „Zentral einkaufen“ hat. Was mitkommt, steht auf der Seite <a href="#buffet">Silvester-Buffet</a>.</small></p>` : ""}
        ${m.neu ? `<label>Was für eine Mahlzeit?<input name="art" required maxlength="40" placeholder="z. B. Mittagessen"></label>` : ""}
        ${bf ? `<p class="muted"><small>Frühstück wird über die <a href="#fruehstueck">Frühstücks-Wunschliste</a> geplant, hier brauchst du kein Rezept.</small></p>` : lunch ? `<p class="muted"><small>Mittagessen wird normalerweise über die <a href="#mittag">Mittags-Wunschliste</a> geplant (Brot und Beläge). Gibt es an dem Tag etwas Warmes, trag es hier ein. Dann rechnet die Mittags-Seite für diesen Tag nichts.</small></p>
        <details ${m.gericht || m.rezeptId ? "open" : ""}><summary>Stattdessen ein warmes Gericht eintragen</summary>${dish}</details>` : dish}
        <div class="row2">
          <label>Uhrzeit<input name="zeit" type="time" value="${esc(m.zeit)}"></label>
        </div>
        ${mitZahl ? `<div class="row2 ${zahl.u ? "row3" : ""}">
          <label>Männer<input name="maenner" type="number" inputmode="numeric" min="0" max="30" step="1" value="${zahl.m}"></label>
          <label>Frauen<input name="frauen" type="number" inputmode="numeric" min="0" max="30" step="1" value="${zahl.w}"></label>
          ${zahl.u ? `<label>Ohne Angabe<input name="ohne" type="number" inputmode="numeric" min="0" max="30" step="1" value="${zahl.u}"></label>` : ""}
        </div>
        <p class="meta" id="ergibt" aria-live="polite"></p>
        <details ${festePortionen(m) ? "open" : ""}><summary>Portionen lieber fest eintragen</summary>
          <label>Feste Portionszahl <small class="muted">(leer = aus Männern und Frauen gerechnet)</small><input name="portionen" type="number" min="0.5" step="0.1" value="${festePortionen(m) || ""}"></label></details>` : ""}
        ${!einteilen ? `<p class="muted"><small>Andere einteilen können nur Daniel und Ester. Dich selbst trägst du direkt auf der Karte der Mahlzeit ein.</small></p>` : m.neu || brauchtHaupt(m) ? `<label>Hauptverantwortlich <small class="muted">(genau eine Person)</small><select name="haupt"><option value="">noch frei</option>
          ${[...new Set([...leute.filter((p) => !p._marker && p.name && p.dabei !== false).map((p) => p.name), m.haupt].filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((n) => `<option ${n === m.haupt ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <label>Machen mit <small class="muted">(Namen mit Komma, mindestens ${MIN_HELFER})</small><input name="koeche" value="${esc(helferVon(m).join(", "))}"></label>`
        : `<label>Wer kocht? <small class="muted">(Namen mit Komma)</small><input name="koeche" value="${esc((m.koeche || []).join(", "))}"></label>`}
        <label>Notiz<textarea name="notiz" rows="2">${esc(m.notiz)}</textarea></label>
        <div class="actions">
          ${!m.neu ? `<button class="btn ghost danger" type="button" id="hide">${m.standard ? "Mahlzeit streichen" : "Löschen"}</button>` : ""}
          <button class="btn" type="button" id="cancel">Abbrechen</button><button class="btn primary" type="submit">Speichern</button>
        </div>
        <p class="muted"><small>Fehlt das Rezept? <a href="#rezepte">Neues Rezept anlegen</a></small></p>
      </form>`;
    const f = $slot.querySelector("#f");
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    const zahlF = () => ({ m: Number(f.maenner.value) || 0, w: Number(f.frauen.value) || 0, u: Number(f.ohne?.value) || 0 });
    const zeigeErgibt = () => {
      const fest = Number(f.portionen.value), z = zahlF(), fk = fuerRezept(rezepte.find((x) => x.id === f.rezeptId?.value), fakt());
      f.querySelector("#ergibt").textContent = fest ? `Fest eingetragen: ${fmtNum(fest)} Portionen` : `Ergibt ${fmtNum(portionenFuer(z, fk)) || 0} Portionen (1 Portion macht einen Mann ${fk.mann} %, eine Frau ${fk.frau} % satt)${z.u ? ". Ohne Angabe zählt als 1 Portion, eintragen geht unter Leute." : ""}`;
    };
    if (mitZahl) { f.rezeptId?.addEventListener("change", zeigeErgibt); for (const i of [f.maenner, f.frauen, f.ohne, f.portionen]) i?.addEventListener("input", zeigeErgibt); zeigeErgibt(); }
    let basisName = verknuepft?.name || ""; // Rezeptname beim Auswählen: nur wenn der Text davon abweicht, wird umbenannt
    const umbenannt = () => { const t = f.gericht?.value.trim(); return !!(f.rezeptId?.value && basisName && t && t !== basisName); };
    const zeigeHinweis = () => {
      const $h = f.querySelector("#rename-hint"); if (!$h) return;
      $h.hidden = !umbenannt();
      $h.innerHTML = $h.hidden ? "" : `<small>Beim Speichern wird auch das Rezept „${esc(basisName)}“ in der Sammlung umbenannt. Soll es ein anderes Gericht sein, wähl oben „kein Rezept, nur Text“.</small>`;
    };
    f.rezeptId?.addEventListener("change", () => {
      const o = f.rezeptId.selectedOptions[0];
      basisName = o?.value ? rezepte.find((r) => r.id === o.value)?.name || o.text : "";
      if (basisName) f.gericht.value = basisName;
      zeigeHinweis();
    });
    f.gericht?.addEventListener("input", zeigeHinweis);
    wireDishAi(f);
    f.querySelector("#hide")?.addEventListener("click", async () => { await set("mahlzeiten", m.id, { tag: m.tag, art: m.art, ausgeblendet: true }); $slot.innerHTML = ""; toast("Gestrichen"); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const r = rezepte.find((x) => x.id === f.rezeptId?.value);
      const neuerName = r && umbenannt() ? f.gericht.value.trim() : "";
      const data = {
        tag: m.tag, art: m.neu ? f.art.value.trim() : m.art, zeit: f.zeit.value,
        rezeptId: f.rezeptId?.value || "", gericht: r ? neuerName || r.name : f.gericht?.value.trim() || "",
        ...(mitZahl ? { portionen: Number(f.portionen.value) || 0, portionenFest: !!Number(f.portionen.value), ...zahlZumSpeichern(zahlF(), leute, m.tag, m.neu ? f.art.value.trim() : m.art) } : {}),
        ...(f.haupt ? { haupt: f.haupt.value } : {}), ...(f.koeche ? { koeche: lines(f.koeche.value).filter((n) => !f.haupt || n !== f.haupt.value) } : {}), notiz: f.notiz.value.trim(), ausgeblendet: false,
        ...(mbSlot ? { mitbring: !!f.mitbring.checked } : {}),
      };
      await set("mahlzeiten", m.neu ? slotId(m.tag, data.art) + "-" + Date.now().toString(36) : m.id, data);
      if (neuerName && neuerName !== r.name) await update("rezepte", r.id, { name: neuerName });
      if (r) await nameInEssensplan(r.id, data.gericht); // dasselbe Rezept an anderen Tagen
      $slot.innerHTML = ""; editing = null; toast(neuerName ? "Gespeichert, das Rezept heißt jetzt auch so" : "Gespeichert");
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  // Sparkle-Knopf neben "Gericht als Text": erstellt per KI ein Rezept, legt es in der Sammlung ab
  // und wählt es für diese Mahlzeit aus (gespeichert wird die Mahlzeit erst mit "Speichern").
  function wireDishAi(f) {
    const $in = f.gericht, $btn = f.querySelector("#ai-dish"), $s = f.querySelector("#ai-dish-status"), $sel = f.rezeptId;
    if (!$in || !$btn) return;
    let busy = false;
    const sync = () => {
      const t = $in.value.trim(), sel = rezepte.find((r) => r.id === $sel?.value);
      $btn.hidden = !busy && (!t || !!(sel && sel.name.toLowerCase() === t.toLowerCase()));
    };
    $in.addEventListener("input", () => { if (!busy) { $s.textContent = ""; $s.classList.remove("err"); } sync(); });
    $sel?.addEventListener("change", sync);
    sync();
    $btn.addEventListener("click", async () => {
      const wunsch = $in.value.trim();
      if (!wunsch || busy) return;
      if (!aiAvailable()) { $s.classList.add("err"); $s.textContent = "Die KI ist hier gerade nicht verfügbar."; return; }
      busy = true; $btn.disabled = true; $btn.classList.add("busy"); $btn.querySelector(".lbl").textContent = "Koch-Panda denkt nach …";
      $s.classList.remove("err"); $s.textContent = "";
      try {
        const r = await generateRecipe(wunsch, []);
        const data = { name: r.name, portionen: GROUP_PORTIONS, dauer: r.dauer || 0, link: "", zutaten: r.zutaten.map(parseIngredient), zubereitung: r.zubereitung, tags: r.tags, satStand: neuerStand(fakt()), von: myName() };
        const id = await add("rezepte", data);
        if (!f.isConnected) { toast(`„${r.name}“ liegt jetzt in der Rezeptsammlung`); return; }
        if ($sel && ![...$sel.options].some((o) => o.value === id)) $sel.add(new Option(r.name, id));
        if ($sel) { $sel.value = id; $sel.dispatchEvent(new Event("change")); }
        $in.value = r.name;
        $s.innerHTML = `<span data-ic="check"></span> „${esc(r.name)}“ ist jetzt in der <a href="#rezepte/${encodeURIComponent(id)}">Rezeptsammlung</a> und hier ausgewählt. Noch auf Speichern tippen.`;
        toast("Rezept erstellt");
      } catch (err) {
        console.error(err);
        $s.classList.add("err");
        $s.textContent = "Die KI ist gerade nicht erreichbar. Versuch es gleich noch mal.";
      } finally {
        busy = false; $btn.disabled = false; $btn.classList.remove("busy"); $btn.querySelector(".lbl").textContent = "Rezept erstellen"; sync();
      }
    });
  }

  function draw() {
    const gaeste = gaesteAm(day), n = groupSize(day), zahl = zaehle(leute, day, "Abendessen"), fk = fakt();
    zeigeSat(fk);
    const plan = `der Koch-Panda plant für ${zahlText(zahl)}`;
    el.querySelector("#hc").innerHTML = `Heute sind wir ${n}${gaeste.length ? ` (mit ${gaeste.map((g) => esc(g.name) + (nurMorgens(g, day) ? ", wahrscheinlich nur morgens" : nurAbends(g, day) ? ", nur abends" : "")).join("; ")})` : ""}, ${plan}.<br><small>„Wer kocht, muss nicht spülen.“</small>`;
    const meals = mealsForDay(day, stored);
    const me = myName();
    const wishOf = (k) => stored.filter((x) => x.typ === k).sort((a, b) => (b.stimmen?.length || 0) - (a.stimmen?.length || 0)).slice(0, 3).map((x) => x.name);
    const mitb = stored.filter((x) => x.typ === "mitbring");
    // Hauptverantwortlich (eine Person) und „Ich mache mit“ (mindestens eine), bei allen Mahlzeiten außer Snacks
    const resp = (m) => {
      const h = m.haupt || "", hel = helferVon(m), ich = h === me, dabei = hel.includes(me);
      const hBtn = ich ? `<button class="btn small" data-act="haupt" type="button" title="Tippen gibt die Hauptverantwortung wieder frei"><span data-ic="check"></span> Du</button>`
        : h ? `<button class="btn small ghost" data-act="haupt" type="button">Übernehmen</button>`
        : `<button class="btn small primary" data-act="haupt" type="button">Ich übernehme</button>`;
      const mBtn = ich ? "" : `<button class="btn small ${dabei ? "" : "ghost"}" data-act="cook" type="button">${dabei ? "<span data-ic='check'></span> Ich mache mit" : "Ich mache mit"}</button>`;
      return `
        <div class="resp">
          <div class="resp-row ${h ? "ok" : "todo"}"><span class="resp-ic" data-ic="crown"></span><div class="resp-txt"><b>Hauptverantwortlich</b><span>${h ? esc(h) : "noch frei"}</span></div>${hBtn}</div>
          <div class="resp-row ${hel.length >= MIN_HELFER ? "ok" : "todo"}"><span class="resp-ic" data-ic="hand-helping"></span><div class="resp-txt"><b>Machen mit</b><span>${hel.length ? hel.map(esc).join(", ") : `noch niemand, mindestens ${MIN_HELFER}`}</span></div>${mBtn}</div>
          <p class="resp-hint"><small>Hauptverantwortlich ${esc(hauptRolle(m))}.${buffetKind(m.art) && !m.gericht && !m.rezeptId ? " Sind es zusammen 2 Leute, übernehmen sie den Vorbereitungs-Dienst, dafür wird dann niemand gewürfelt." : ""}</small></p>
        </div>`;
    };
    $list.innerHTML = meals.map((m) => {
      if (isMitbring(m)) {
        const n = groupSize(m.tag, m.art), meine = mitb.filter((x) => x.von === me);
        return `
      <article class="card meal-card breakfast" data-id="${m.id}">
        <div class="idea-top">
          <div>
            <p class="meal-art">${esc(m.art)}${m.zeit ? ` · ${esc(m.zeit)} Uhr` : ""}</p>
            <h3>Silvester-Buffet</h3>
            <p class="meta">Jeder bringt ${MITBRING.min} bis ${MITBRING.max} Sachen mit · ${mitb.length} eingetragen (mindestens ${n * MITBRING.min}, gern bis zu ${n * MITBRING.max})${meine.length ? ` · Du: ${meine.map((x) => esc(x.name)).join(", ")}` : ""}</p>
          </div>
        </div>
        ${brauchtHaupt(m) ? resp(m) : ""}
        <p class="muted"><small>Tragt auf der Buffet-Seite ein, was ihr mitbringt, damit nichts doppelt kommt. Eingekauft wird nur, was dort einen Haken bei „Zentral einkaufen“ hat.</small></p>
        ${m.notiz ? `<p>${esc(m.notiz)}</p>` : ""}
        <div class="idea-actions"><a class="btn small" href="#buffet"><span data-ic="gift"></span> ${meine.length >= MITBRING.min ? "Buffet ansehen" : "Ich bringe mit"}</a><button class="btn small ghost" data-act="edit" type="button">Zeit ändern</button></div>
        ${kommentarHtml("mahlzeiten", m.id, m.kommentare, basis(m))}
      </article>`;
      }
      const kind = buffetKind(m.art), cfg = kind && BUFFETS[kind], wishNames = kind ? wishOf(kind) : [];
      if (kind && (kind === "fruehstueck" || (!m.gericht && !m.rezeptId))) {
        const cooking = (m.koeche || []).includes(me);
        return `
      <article class="card meal-card breakfast" data-id="${m.id}">
        <div class="idea-top">
          <div>
            <p class="meal-art">${esc(m.art)}${m.zeit ? ` · ${esc(m.zeit)} Uhr` : ""}</p>
            <h3>${m.selbst ? `${esc(cfg.wort)}: macht jeder selbst` : `${esc(cfg.wort)}-Buffet`}</h3>
            <p class="meta">${brauchtHaupt(m) ? "" : m.koeche?.length ? "<span data-ic='chef-hat'></span> " + m.koeche.map(esc).join(", ") + " · " : ""}${wishNames.length ? `Beliebt: ${wishNames.map(esc).join(", ")}` : ""}</p>
          </div>
          ${brauchtHaupt(m) ? "" : `<button class="btn small ${cooking ? "" : "ghost"}" data-act="cook" type="button">${cooking ? "<span data-ic='check'></span> Ich mache mit" : "Ich mache mit"}</button>`}
        </div>
        ${brauchtHaupt(m) ? resp(m) : ""}
        <p class="muted"><small>Dafür gibt es keine Rezepte. Was auf den Tisch kommt, wünscht und votet ihr auf der ${esc(cfg.wort)}-Seite, die Mengen werden daraus berechnet.</small></p>
        <div class="idea-actions"><a class="btn small" href="#${cfg.route}"><span data-ic="${kind === "mittag" ? "sandwich" : "coffee"}"></span> ${esc(cfg.wort)} planen</a><button class="btn small ghost" data-act="edit" type="button">${darfEinteilen(me) ? "Zeit und Helfer ändern" : "Zeit ändern"}</button></div>
        ${kommentarHtml("mahlzeiten", m.id, m.kommentare, basis(m))}
      </article>`;
      }
      const r = rezepte.find((x) => x.id === m.rezeptId);
      const warn = dietWarnings(r, leute);
      const cooking = (m.koeche || []).includes(me);
      const factor = r ? mealPortions(m, leute, fk, r) / (r.portionen || 1) : 1;
      return `
      <article class="card meal-card ${m.gericht || r ? "" : "open"}" data-id="${m.id}">
        <div class="idea-top">
          <div>
            <p class="meal-art">${esc(m.art)}${m.zeit ? ` · ${esc(m.zeit)} Uhr` : ""}</p>
            <h3>${m.gericht || r ? esc(r?.name || m.gericht) : `<span class="muted">Noch offen</span>`}</h3>
            <p class="meta">${brauchtHaupt(m) ? "" : m.koeche?.length ? "<span data-ic='chef-hat'></span> " + m.koeche.map(esc).join(", ") + " · " : "Noch kein Koch · "}${m.gericht || r ? mealText(m, leute, fk, r) : ""}</p>
          </div>
          ${brauchtHaupt(m) ? "" : `<button class="btn small ${cooking ? "" : "ghost"}" data-act="cook" type="button">${cooking ? "<span data-ic='check'></span> Ich koche" : "Ich koche mit"}</button>`}
        </div>
        ${brauchtHaupt(m) ? resp(m) : ""}
        ${warn.length ? `<p class="warn"><span data-ic='triangle-alert'></span> ${warn.map(esc).join("; ")}</p>` : ""}
        ${m.notiz ? `<p>${esc(m.notiz)}</p>` : ""}
        ${r && !festePortionen(m) && veraltet(r, fk) ? `<p class="warn"><span data-ic="triangle-alert"></span> Mengen veraltet, die Sättigung wurde geändert. <a href="#rezepte/${r.id}">Im Rezept aktualisieren</a></p>` : ""}
        ${r ? `<details><summary>Zutaten für ${mealText(m, leute, fk, r)}</summary><ul class="ingr">${(r.zutaten || []).map((z) => `<li>${esc(formatIngredient(z, factor))}</li>`).join("")}</ul></details>` : ""}
        <div class="idea-actions"><button class="btn small ghost" data-act="edit" type="button">${m.gericht || r ? "Bearbeiten" : "Gericht eintragen"}</button>${r ? `<a class="btn small ghost" href="#rezepte/${r.id}"><span data-ic="book-open"></span> Rezept ansehen</a>` : ""}</div>
        ${kommentarHtml("mahlzeiten", m.id, m.kommentare, basis(m))}
      </article>`;
    }).join("") || `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Für diesen Tag sind keine Mahlzeiten geplant.</p></div>`;
    const hidden = stored.filter((m) => m.tag === day && m.ausgeblendet);
    if (hidden.length) $list.insertAdjacentHTML("beforeend", `<p class="center"><small class="muted">Gestrichen: ${hidden.map((h) => `<button class="linkbtn" data-restore="${h.id}" type="button">${esc(h.art)} zurückholen</button>`).join(" ")}</small></p>`);
  }

  $list.addEventListener("click", async (e) => {
    const rs = e.target.closest("[data-restore]");
    if (rs) { await set("mahlzeiten", rs.dataset.restore, { ausgeblendet: false }); return; }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const m = mealsForDay(day, stored).find((x) => x.id === b.closest("[data-id]").dataset.id); if (!m) return;
    if (b.dataset.act === "edit") { editing = m; showForm(); }
    else if (b.dataset.act === "cook") {
      const on = !(m.koeche || []).includes(myName());
      if (!stored.some((s) => s.id === m.id)) await set("mahlzeiten", m.id, { tag: m.tag, art: m.art, zeit: m.zeit || "", koeche: [] });
      await toggleInList("mahlzeiten", m.id, "koeche", myName(), on);
    }
    else if (b.dataset.act === "haupt") {
      const me = myName();
      if (m.haupt === me) { await set("mahlzeiten", m.id, { ...basis(m), haupt: "" }); toast("Hauptverantwortung wieder frei"); return; }
      if (m.haupt && !confirm(`${m.haupt} ist bei „${m.art}“ hauptverantwortlich. Möchtest du übernehmen? ${m.haupt} macht dann weiter mit.`)) return;
      // Die bisherige Hauptperson bleibt als Helfer dabei, man selbst ist nicht gleichzeitig Helfer
      const koeche = [...new Set([...(m.koeche || []).filter((n) => n !== me), ...(m.haupt ? [m.haupt] : [])])];
      await set("mahlzeiten", m.id, { ...basis(m), haupt: me, koeche });
      toast(`Du bist hauptverantwortlich für ${m.art}`);
    }
  });

  setDay(day);
  const us = [
    watch("mahlzeiten", (l) => { stored = l; draw(); }),
    watch("rezepte", (l) => { rezepte = l.filter((r) => !r._marker); draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
