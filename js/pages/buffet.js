// Wunschliste für Frühstück und Mittagessen (Buffet): eintragen, voten, Mengen aus dem Sättigungsmodell berechnen.
// Die Wünsche liegen in der Sammlung "mahlzeiten" (typ: "fruehstueck" oder "mittag", ohne Feld "tag"),
// damit die vorhandenen Firestore-Regeln weiter passen.
import { kommentarHtml, bindKommentare } from "../kommentare.js";
import { watch, set, remove, toggleInList } from "../store.js";
import { esc, myName, dayShort, toast, lines } from "../util.js";
import { parseIngredient, formatIngredient, fmtNum, GROUP_SIZE, GAESTE, MAX_FRUEH_MITTAG } from "../food.js";
import { BUFFETS, PRESETS, SAT_LEVELS, satLabel, clampSat, satVon, istSatAuto, berechne, RESERVE, MAXP, tageStatus, aktiveTage, hatMengen, personsFor } from "../buffet-calc.js";
import { faktorenVon, saettigungKarte } from "../saettigung.js";
import { burst } from "../fireworks.js";
import { aiAvailable, generatePortion } from "../ai.js";

const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
// Werte stehen als „macht satt“ in Prozent da, genau wie auf der Karte. Der gespeicherte Wert v ist der Vergleich zur Referenz.
const prozentText = (v, f) => `Mann ${Math.round(v * f.mann)} %, Frau ${Math.round(v * f.frau)} %`;
const satOptions = (v, auto, f) => {
  const levels = SAT_LEVELS.some((s) => s.v === v) ? SAT_LEVELS : [...SAT_LEVELS, { v, label: satLabel(v) }].sort((a, b) => a.v - b.v);
  return `<option value="auto" ${auto ? "selected" : ""}>automatisch aus den Zutaten geschätzt</option>` + levels.map((s) => `<option value="${s.v}" ${!auto && s.v === v ? "selected" : ""}>${prozentText(s.v, f)} · ${s.label}</option>`).join("");
};
// Menge für eine einzelne Person: Gramm und Milliliter auf 5, Stück auf halbe, Baguette und Packungen auf viertel gerundet (die Einkaufsmengen rechnen genau weiter)
const proPerson = (z, n) => {
  const m = z.menge * n, e = (z.einheit || "").toLowerCase(), t = /^(pck|packung|becher|dose|glas)/.test(e) || /baguette/i.test(z.name) ? 4 : 2;
  if (!m || e === "prise") return "";
  const fein = /^(g|ml)$/.test(e), q = fein ? Math.max(5, Math.round(m / 5) * 5) : /^(kg|l)$/.test(e) ? m : Math.max(1 / t, Math.round(m * t) / t);
  const bruch = { 0.25: "¼", 0.5: "½", 0.75: "¾" }[q % 1], zahl = !fein && bruch ? `${Math.floor(q) || ""}${bruch}` : fmtNum(q);
  return [zahl, q <= 1 && e === "scheiben" ? "Scheibe" : z.einheit, q <= 1 && /^eier$/i.test(z.name) ? "Ei" : z.name].filter(Boolean).join(" ");
};
const tellerText = (x) => x.zutaten.map((z) => proPerson(z, x.portionen)).filter(Boolean).join(", ");
// Zutaten ohne Menge (z. B. nur „Skyr“) oder gar keine: dann bietet die Karte die KI an
const mengenFehlen = (w) => !(w.zutaten || []).length || (w.zutaten || []).some((z) => !z.menge);
const portionText = (it) => (it.zutaten || []).map((z) => formatIngredient(z, 1)).join(", ");

const TEXTE = {
  fruehstueck: {
    ic: "coffee", mascot: "img/panda-chef.svg", alt: "Koch-Panda",
    intro: "Hier kommt rein, was es zum Frühstück geben soll. Gib allem einen Daumen hoch, was du essen möchtest. Nur danach wird eingekauft, und zwar so viel, dass du insgesamt satt wirst. Rezepte braucht es dafür nicht.",
    leer: "Noch keine Wünsche. Was darf auf den Frühstückstisch?", beispiel: "z. B. Bagel mit Frischkäse", zeile: "„2 Scheiben Toast“, „20 g Nutella“", eigen: "Eigenes Frühstücksgericht", vote: "Das möchte ich zum Frühstück",
  },
  mittag: {
    ic: "sandwich", mascot: "img/panda-chef.svg", alt: "Koch-Panda",
    intro: "Mittags gibt es Brot, Brötchen, Käse, Wurst, Aufstriche, Gemüse und Reste. Gib allem einen Daumen hoch, was du essen möchtest. Nur danach wird eingekauft, und zwar so viel, dass du insgesamt satt wirst. Rezepte braucht es dafür nicht.",
    leer: "Noch keine Wünsche. Was darf aufs Mittagsbrot?", beispiel: "z. B. Brot mit Frischkäse und Gurke", zeile: "„2 Scheiben Brot“, „30 g Frischkäse“", eigen: "Eigenes Mittagsgericht", vote: "Das möchte ich zum Mittagessen",
  },
};

export const renderFruehstueck = (el) => renderBuffet("fruehstueck", el);
export const renderMittag = (el) => renderBuffet("mittag", el);

function renderBuffet(kind, el) {
  const cfg = BUFFETS[kind], T = TEXTE[kind], W = cfg.wort;
  let docs = [], leute = [];
  let editing = null; // Wunsch-Objekt oder {neu: true}

  el.innerHTML = `
    <div class="seg" id="tabs">
      <a class="${kind === "fruehstueck" ? "on" : ""}" href="#fruehstueck"><span data-ic="coffee"></span> Frühstück</a>
      <a class="${kind === "mittag" ? "on" : ""}" href="#mittag"><span data-ic="sandwich"></span> Mittagessen</a>
    </div>
    <h1><span data-ic="${T.ic}"></span> ${W}</h1>
    <p class="muted"><img class="page-mascot" src="${T.mascot}" alt="${T.alt}">${T.intro}</p>
    <div id="status"></div>
    <div id="sat"></div>
    <section class="card" id="quick"></section>
    <div id="form-slot"></div>
    <div id="daumen"></div>
    <div id="wishes"></div>
    <div id="result"></div>
    <details class="card how">
      <summary>So wird gerechnet</summary>
      <ul>
        <li>Es zählen nur die Daumen hoch. Wer bei einem Gericht keinen Daumen hoch gibt, wird dafür nicht eingeplant. Daumen runter ist nur ein Hinweis für die anderen.</li>
        <li>Für jede Person wird pro Mahlzeit einmal „satt“ eingeplant, gleichmäßig verteilt auf alles, was sie gewählt hat. Die Daumen gelten für alle Tage. Bei drei Daumen macht also jedes Gericht ein Drittel satt.</li>
        <li>Jedes Gericht hat einen Sättigungswert. Er wird aus den Zutaten geschätzt, im Vergleich zu Haferflocken mit Skyr (= 1,0), und lässt sich beim Gericht ändern. Je weniger etwas satt macht, desto mehr Portionen gibt es davon, höchstens etwa ${MAXP} pro Person und Gericht. Der Rest geht auf die anderen gewählten Gerichte.</li>
        <li>Wenn du nicht weißt, wie viel Gramm von was in eine Portion gehört (z. B. Haferflocken mit Skyr und Hafermilch), tippe beim Gericht auf „Mengen mit KI ergänzen“.</li>
        <li>Wer noch gar keinen Daumen hoch gegeben hat, für den wird nichts eingekauft. Gerichte ohne Mengen (z. B. Reste) zählen nicht zum Sattwerden.</li>
        <li>Obendrauf kommen ${Math.round((RESERVE - 1) * 100)} % Reserve. Gerechnet wird pro Tag mit allen, die da sind (Kungfu Gang ${GROUP_SIZE} Personen${GAESTE.filter((g) => g.fruehMittag === false).length ? ". " + GAESTE.filter((g) => g.fruehMittag === false).map((g) => esc(g.name)).join(" und ") + " sind bei Frühstück und Mittagessen nicht dabei und zählen hier nicht mit" : ""}).</li>
        <li>Männer und Frauen werden von einer Portion verschieden satt. Der Bedarf wird deshalb mit der Sättigung oben umgerechnet.</li>
        <li>Steht im <a href="#essen">Essensplan</a> für den Tag schon ein warmes Gericht (z. B. Suppe oder Blechpizza), wird der Tag hier nicht gerechnet.</li>
        <li>Die Mengen landen automatisch in der <a href="#einkauf">Einkaufsliste</a>.</li>
      </ul>
    </details>`;
  const $status = el.querySelector("#status");
  const zeigeSat = saettigungKarte(el.querySelector("#sat"));
  const $quick = el.querySelector("#quick"), $slot = el.querySelector("#form-slot");
  const $wishes = el.querySelector("#wishes"), $result = el.querySelector("#result");
  const wishes = () => docs.filter((d) => d.typ === kind).sort((a, b) => (b.stimmen?.length || 0) - (a.stimmen?.length || 0) || (a.erstellt || 0) - (b.erstellt || 0));

  async function create(data) {
    const id = kind.slice(0, 2) + "-" + slug(data.name) + "-" + Date.now().toString(36);
    await set("mahlzeiten", id, { typ: kind, stimmen: [myName()], von: myName(), erstellt: Date.now(), ...data });
  }

  function drawQuick() {
    const have = new Set(wishes().map((w) => w.name.toLowerCase()));
    const free = PRESETS[kind].filter((p) => !have.has(p.name.toLowerCase()));
    $quick.innerHTML = `<h3>Was soll es geben?</h3>
      ${free.length ? `<p class="muted"><small>Tippen, um einen Vorschlag auf die Liste zu setzen. Menge und Sättigung stehen schon drin und lassen sich später ändern.</small></p>
      <div class="presets">${free.map((p) => `<button class="chip preset" type="button" data-preset="${esc(p.name)}"><span data-ic="plus"></span> ${esc(p.name)}</button>`).join("")}</div>` : `<p class="muted"><small>Alle Vorschläge sind schon auf der Liste.</small></p>`}
      <button class="btn small" id="own" type="button"><span data-ic="plus"></span> Eigenes Gericht</button>`;
  }
  $quick.addEventListener("click", async (e) => {
    const pb = e.target.closest("[data-preset]");
    if (pb) {
      const p = PRESETS[kind].find((x) => x.name === pb.dataset.preset);
      await create({ name: p.name, sat: p.sat, satAuto: true, zutaten: p.zutaten.map(parseIngredient) });
      burst(e.clientX, e.clientY); toast(`${p.name} ist auf der Liste`);
    } else if (e.target.closest("#own")) { editing = { neu: true }; showForm(); }
  });

  function showForm(autoKi = false) {
    const w = editing;
    $slot.innerHTML = `
      <form class="card form" id="f">
        <h3>${w.neu ? T.eigen : esc(w.name) + " bearbeiten"}</h3>
        <label>Name<input name="name" required maxlength="60" value="${esc(w.name)}" placeholder="${T.beispiel}"></label>
        <label>Zutaten für 1 Portion <small class="muted">(eine pro Zeile, z. B. ${T.zeile})</small>
          <textarea name="zutaten" rows="4">${esc((w.zutaten || []).map((z) => formatIngredient(z, 1)).join("\n"))}</textarea></label>
        <p><button class="btn small ai-dish ai-wide" type="button" id="ai"><span data-ic="sparkles"></span> <span class="lbl">Mengen mit KI ergänzen</span></button></p>
        <p class="muted"><small>Die KI schlägt für den Namen und die Zutaten oben Gramm und Milliliter für 1 Person vor und schätzt, wie satt das macht. Du kannst alles danach noch ändern.</small></p>
        <p class="ai-status muted" id="ai-status" aria-live="polite"></p>
        <label>Wie satt macht 1 Portion? <small class="muted">(Haferflocken mit Skyr: ${prozentText(1, faktorenVon(docs))})</small>
          <select name="sat">${satOptions(satVon(w), istSatAuto(w), faktorenVon(docs))}</select></label>
        <div class="actions"><button class="btn" type="button" id="cancel">Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
      </form>`;
    const f = $slot.querySelector("#f");
    const $b = f.querySelector("#ai"), $s = f.querySelector("#ai-status");
    let busy = false;
    const ki = async () => {
      const name = f.name.value.trim();
      if (busy) return;
      if (!name) { $s.textContent = "Erst oben den Namen eintragen, z. B. „Haferflocken mit Skyr und Hafermilch“."; return; }
      if (!aiAvailable()) { $s.classList.add("err"); $s.textContent = "Die KI ist hier gerade nicht verfügbar. Trag die Mengen einfach selbst ein."; return; }
      busy = true; $b.disabled = true; $b.classList.add("busy"); $b.querySelector(".lbl").textContent = "Koch-Panda rechnet …"; $s.classList.remove("err"); $s.textContent = "";
      try {
        const r = await generatePortion(name, lines(f.zutaten.value), kind);
        if (!f.isConnected) return;
        f.zutaten.value = r.zutaten.map((z) => formatIngredient(parseIngredient(z), 1)).join("\n");
        f.sat.innerHTML = satOptions(r.sat, false, faktorenVon(docs));
        $s.innerHTML = `<span data-ic="check"></span> KI-Vorschlag eingetragen: 1 Portion macht etwa so satt: ${prozentText(r.sat, faktorenVon(docs))}.${r.hinweis ? " " + esc(r.hinweis) : ""} Prüfen, bei Bedarf ändern und dann auf Speichern tippen.`;
      } catch (err) {
        console.error(err); $s.classList.add("err"); $s.textContent = "Die KI ist gerade nicht erreichbar. Trag die Mengen selbst ein oder versuch es gleich noch mal.";
      } finally { busy = false; $b.disabled = false; $b.classList.remove("busy"); $b.querySelector(".lbl").textContent = "Mengen mit KI ergänzen"; }
    };
    $b.addEventListener("click", ki);
    if (autoKi) ki(); else f.name.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = {
        name: f.name.value.trim(), ...(f.sat.value === "auto" ? { satAuto: true } : { sat: clampSat(f.sat.value), satAuto: false }),
        zutaten: lines(f.zutaten.value).map(parseIngredient),
      };
      if (w.neu) await create(data); else await set("mahlzeiten", w.id, data);
      $slot.innerHTML = ""; editing = null; toast("Gespeichert");
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  function drawWishes() {
    const me = myName(), list = wishes(), fakt = faktorenVon(docs);
    const zaehlt = new Set(personsFor(list, leute).map((p) => p.name));
    if (!list.length) { $wishes.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${T.leer}</p></div>`; return; }
    $wishes.innerHTML = list.map((w) => {
      const voted = (w.stimmen || []).includes(me);
      const downed = (w.dagegen || []).includes(me);
      return `
      <article class="card fr-item" data-id="${w.id}">
        <div class="idea-top">
          <div>
            <h3>${esc(w.name)}</h3>
            <p class="meta">1 Portion: ${esc(portionText(w))}</p>
            <p class="meta">macht satt: Mann etwa ${Math.round(satVon(w) * fakt.mann)} %, Frau etwa ${Math.round(satVon(w) * fakt.frau)} %${istSatAuto(w) ? " (geschätzt)" : ""}</p>
          </div>
          <div class="votes">
            <button class="vote ${voted ? "on" : ""}" data-act="vote" type="button" aria-pressed="${voted}" aria-label="${T.vote}" title="${esc((w.stimmen || []).join(", "))}">
              <span data-ic="thumbs-up"></span><b>${w.stimmen?.length || 0}</b>
            </button>
            <button class="vote down ${downed ? "on" : ""}" data-act="down" type="button" aria-pressed="${downed}" aria-label="Daumen runter: mag ich nicht" title="${esc((w.dagegen || []).join(", "))}">
              <span data-ic="thumbs-down"></span><b>${w.dagegen?.length || 0}</b>
            </button>
          </div>
        </div>
        ${w.stimmen?.length || w.dagegen?.length ? `<p class="meta">${[w.stimmen?.length ? "Eingeplant für: " + w.stimmen.map((n) => esc(n) + (zaehlt.has(n) ? "" : " (isst hier nicht mit, zählt nicht)")).join(", ") : "", w.dagegen?.length ? "Mag nicht: " + w.dagegen.map(esc).join(", ") : ""].filter(Boolean).join(" · ")}</p>` : `<p class="meta">Noch kein Daumen hoch, wird nicht eingekauft.</p>`}
        ${w.stimmen?.length && !hatMengen(w) ? `<p class="meta warn-txt"><span data-ic="triangle-alert"></span> Ohne Mengen wird hierfür nichts eingekauft.</p>` : ""}
        <div class="idea-actions">
          <button class="btn small ${mengenFehlen(w) ? "ai-dish ai-wide" : "ghost"}" data-act="ki" type="button"><span data-ic="sparkles"></span> <span class="lbl">Mengen mit KI ${mengenFehlen(w) ? "ergänzen" : "prüfen"}</span></button>
          <button class="btn small ghost" data-act="edit" type="button">Bearbeiten</button>
          <button class="btn small ghost danger" data-act="del" type="button">Entfernen</button>
        </div>
        ${kommentarHtml("mahlzeiten", w.id, w.kommentare)}
      </article>`;
    }).join("");
  }
  bindKommentare($wishes);
  $wishes.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const w = wishes().find((x) => x.id === b.closest("[data-id]").dataset.id); if (!w) return;
    if (b.dataset.act === "vote") {
      const on = !(w.stimmen || []).includes(myName());
      if (on) { const r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top); }
      await toggleInList("mahlzeiten", w.id, "stimmen", myName(), on);
      if (on && (w.dagegen || []).includes(myName())) await toggleInList("mahlzeiten", w.id, "dagegen", myName(), false);
    } else if (b.dataset.act === "down") {
      const on = !(w.dagegen || []).includes(myName());
      await toggleInList("mahlzeiten", w.id, "dagegen", myName(), on);
      if (on && (w.stimmen || []).includes(myName())) await toggleInList("mahlzeiten", w.id, "stimmen", myName(), false);
    } else if (b.dataset.act === "edit") { editing = w; showForm(); }
    else if (b.dataset.act === "ki") { editing = w; showForm(true); }
    else if (b.dataset.sure) { await remove("mahlzeiten", w.id); toast("Entfernt"); }
    else { b.dataset.sure = "1"; b.textContent = "Wirklich entfernen?"; }
  });

  function drawResult() {
    const list = wishes();
    if (!list.length) { $result.innerHTML = ""; return; }
    const calc = berechne(list, leute, aktiveTage(kind, docs), kind, faktorenVon(docs));
    const days = Object.keys(calc.tage);
    $result.innerHTML = `<h2 class="h2">Das wird gebraucht</h2>
      ${days.map((d) => {
        const t = calc.tage[d], rows = t.rows.filter((r) => r.esser.length).sort((a, b) => b.portionen - a.portionen), ohne = t.rows.filter((r) => !r.esser.length);
        return `<section class="card fr-day"><h3>${esc(dayShort(d))} <small class="muted">gerechnet für ${t.plan.length} von ${t.personen} Personen</small></h3>
          ${rows.map((r) => `
            <div class="fr-row"><div><b>${esc(r.item.name)}</b><small class="muted"> · ${r.esser.length} ${r.esser.length === 1 ? "Person" : "Personen"}: ${r.esser.map(esc).join(", ")}</small></div>
              <div class="fr-qty">${r.portionen ? `${fmtNum(Math.ceil(r.portionen * 2) / 2)} Portionen` : "ohne Mengen"}</div>
              <small class="muted">${r.portionen ? r.item.zutaten.map((z) => esc(formatIngredient(z, r.portionen))).join(", ") : "wird nicht eingekauft"}</small></div>`).join("")}
          ${ohne.length ? `<p class="meta"><small>Ohne Daumen, nicht eingeplant: ${ohne.map((r) => esc(r.item.name)).join(", ")}</small></p>` : ""}
          ${t.hinweise.length ? `<p class="warn"><span data-ic='triangle-alert'></span> Wird davon nicht satt: ${t.hinweise.map((h) => `${esc(h.name)} (${h.fill > 0.005 ? `ca. ${Math.round(h.fill * 100)} %` : "nur Gerichte ohne Mengen gewählt"})`).join(", ")}. Ein weiterer Daumen hoch hilft.</p>` : ""}
          ${t.plan.length ? `<details><summary>Wer bekommt wie viel?</summary>${t.plan.map((p) => `<div class="meta teller"><b>${esc(p.name)}</b>${p.teile.length ? `<ul>${p.teile.map((x) => `<li>${esc(x.name)}: ${esc(tellerText(x))}</li>`).join("")}</ul>` : ": nichts"}</div>`).join("")}<p class="meta"><small>Pro Person gerundet, ohne die ${Math.round((RESERVE - 1) * 100)} % Reserve.</small></p></details>` : ""}
        </section>`;
      }).join("")}
      <p class="center"><a class="btn small" href="#einkauf"><span data-ic="shopping-cart"></span> Zur Einkaufsliste</a></p>`;
  }

  // Wer hat noch keinen Daumen hoch gegeben? Für die Person wird nichts gekauft, also deutlich zeigen.
  function drawDaumen() {
    const list = wishes(), persons = personsFor(list, leute), ohne = persons.filter((p) => p.ohne && !p.offen).map((p) => p.name), frei = persons.filter((p) => p.offen).length;
    const ich = ohne.includes(myName()), andere = ohne.filter((n) => n !== myName());
    el.querySelector("#daumen").innerHTML = !list.length || !(ohne.length || frei) ? "" : `<p class="warn"><span data-ic="triangle-alert"></span> ${[
      ich ? "<b>Du hast noch keinen Daumen hoch gegeben.</b> Für dich wird noch nichts eingekauft." : "",
      andere.length ? `Noch ohne Daumen hoch: ${andere.map(esc).join(", ")}. Für diese Personen wird nichts eingeplant.` : "",
      frei ? `${frei} von ${MAX_FRUEH_MITTAG} Plätzen sind noch ohne Namen und zählen nicht mit.` : ""].filter(Boolean).join(" ")}</p>`;
  }

  function drawStatus() {
    const st = tageStatus(kind, docs);
    $status.innerHTML = `<section class="card"><h3>An diesen Tagen</h3>` + st.map((t) => `<p class="meta"><b>${esc(dayShort(t.day))}</b>: ` + (
      t.status === "buffet" ? `Buffet, wird hier gerechnet <button class="linkbtn" type="button" data-selbst="${esc(t.id)}" data-on="1">macht jeder selbst</button>` :
      t.status === "selbst" ? `nicht zentral, jeder macht selbst. Wird nicht gerechnet und nicht eingekauft. <button class="linkbtn" type="button" data-selbst="${esc(t.id)}" data-on="">doch zentral</button>` :
      t.status === "gericht" ? `schon geplant: ${esc(t.gericht)}. Dafür rechnet diese Seite nichts, damit nichts doppelt gekauft wird. <a href="#essen">Zum Essensplan</a>` :
      `kein ${esc(W)} im Essensplan`) + `</p>`).join("") + `</section>`;
  }
  $status.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-selbst]"); if (!b) return;
    await set("mahlzeiten", b.dataset.selbst, { selbst: !!b.dataset.on });
  });
  const draw = () => { zeigeSat(faktorenVon(docs)); drawStatus(); drawQuick(); drawDaumen(); drawWishes(); drawResult(); };
  const us = [
    watch("mahlzeiten", (l) => { docs = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
