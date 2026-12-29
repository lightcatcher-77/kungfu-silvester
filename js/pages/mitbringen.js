// Silvester-Buffet: am 31.12. abends bringt jeder 1 bis 2 schöne Sachen mit.
// Einträge in der Sammlung "mahlzeiten" mit typ "mitbring" (name, kategorie, von, notiz), siehe food.js.
// Mit Haken „zentral“ wird es nicht selbst mitgebracht, sondern gemeinsam eingekauft: dann zählen die Zutaten
// (aus einem Rezept, skaliert auf `portionen`, oder selbst eingetragene Gesamtmengen in `zutaten`) in die Einkaufsliste.
import { watch, set, add, remove } from "../store.js";
import { esc, myName, toast, lines } from "../util.js";
import { MITBRING, MITBRING_KATS, mitbringKat, mitbringDoppelt, groupSize, istDa, mealsForDay, isMitbring, parseIngredient, formatIngredient, fmtNum, GROUP_PORTIONS } from "../food.js";
import { faktorenVon, mitbringPortionen, neuerStand } from "../saettigung.js";
import { aiAvailable, generateRecipe } from "../ai.js";
import { burst } from "../fireworks.js";

const slug = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
const MIN = MITBRING.min, MAX = MITBRING.max;

export function renderMitbringen(el) {
  let stored = [], leute = [], rezepte = [];
  let editing = null; // Eintrag oder {neu: true}
  let fuer = myName(); // für wen gerade eingetragen wird

  el.innerHTML = `
    <div class="pagehead"><h1><span data-ic="gift"></span> Silvester-Buffet</h1><button class="btn primary" id="new" type="button">+ Ich bringe mit</button></div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-party.svg" alt="Feiernder Panda"><p class="muted">Am Silvesterabend gibt es ein Buffet, und jeder bringt ein bis zwei schöne Sachen mit. Tragt hier ein, was ihr mitbringt, damit nichts doppelt auf dem Tisch landet. Das Mitgebrachte besorgt jeder selbst. Soll etwas gemeinsam gekauft werden, setz den Haken „Zentral einkaufen“, dann kommt es auf die Einkaufsliste.</p></div>
    <div id="off"></div>
    <section class="card" id="stand"></section>
    <div id="form-slot"></div>
    <div id="list"></div>`;
  const $stand = el.querySelector("#stand"), $slot = el.querySelector("#form-slot"), $list = el.querySelector("#list"), $off = el.querySelector("#off");
  el.querySelector("#new").addEventListener("click", () => { editing = { neu: true, von: fuer || myName() }; showForm(); });

  const items = () => stored.filter((d) => d.typ === "mitbring").sort((a, b) => (a.erstellt || 0) - (b.erstellt || 0));
  /** Wer ist am Silvesterabend da: eingetragene Leute plus alle, die schon etwas mitbringen. */
  function personen() {
    const names = [];
    const add = (n) => { if (n && !names.includes(n)) names.push(n); };
    leute.filter((p) => !p._marker && p.name && p.dabei !== false && istDa(p, MITBRING.tag)).forEach((p) => add(p.name));
    items().forEach((i) => add(i.von));
    return names.sort((a, b) => a.localeCompare(b));
  }
  const vonPerson = (n) => items().filter((i) => i.von === n);

  function drawStand() {
    const list = items(), namen = personen(), me = myName();
    const gruppe = Math.max(groupSize(MITBRING.tag, MITBRING.art), namen.length), minSoll = gruppe * MIN, maxSoll = gruppe * MAX;
    const fertig = namen.filter((n) => vonPerson(n).length >= MIN);
    const fehlt = namen.filter((n) => vonPerson(n).length < MIN);
    const unbekannt = Math.max(0, gruppe - namen.length);
    const mine = vonPerson(me);
    const proKat = MITBRING_KATS.map((k) => ({ ...k, n: list.filter((i) => mitbringKat(i.kategorie).id === k.id).length }));
    const luecken = proKat.filter((k) => !k.n && ["herzhaft", "salat", "suess", "getraenk"].includes(k.id));
    const doppelt = list.filter((i) => mitbringDoppelt(i.name, list, i.id).length);
    $stand.innerHTML = `
      <h3>${list.length} ${list.length === 1 ? "Sache" : "Sachen"} eingetragen</h3>
      <div class="mb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${maxSoll}" aria-valuenow="${list.length}"><span style="width:${Math.min(100, Math.round((list.length / maxSoll) * 100))}%"></span><i style="left:${Math.round((minSoll / maxSoll) * 100)}%" title="Mindestens ${minSoll}"></i></div>
      <p class="meta">Mindestens ${minSoll}, gern bis zu ${maxSoll}. ${gruppe} Leute am Silvesterabend, jeder bringt ${MIN} bis ${MAX} Sachen mit.${list.some((i) => i.zentral) ? ` ${list.filter((i) => i.zentral).length} davon ${list.filter((i) => i.zentral).length === 1 ? "wird" : "werden"} zentral eingekauft (<a href="#einkauf">Einkaufsliste</a>).` : ""}</p>
      <p>${me ? (mine.length >= MAX ? `<span data-ic="check"></span> Du bringst ${mine.map((i) => `<b>${esc(i.name)}</b>`).join(" und ")} mit.` : mine.length ? `<span data-ic="check"></span> Du bringst <b>${esc(mine[0].name)}</b> mit. Eine zweite Sache wäre nice, muss aber nicht.` : `Du hast noch nichts eingetragen.`) : ""}</p>
      ${fertig.length ? `<p class="meta"><span data-ic="check"></span> Dabei: ${fertig.map((n) => `${esc(n)} (${vonPerson(n).length})`).join(", ")}</p>` : ""}
      ${fehlt.length || unbekannt ? `<p class="meta">Noch nichts eingetragen: ${fehlt.map(esc).join(", ")}${unbekannt ? `${fehlt.length ? ", " : ""}${unbekannt} ${unbekannt === 1 ? "Person, die" : "Leute, die"} noch nicht auf der Seite ${unbekannt === 1 ? "ist" : "sind"}` : ""}</p>` : ""}
      <div class="chips mb-kats">${proKat.map((k) => `<span class="chip ${k.n ? "" : "leer"}"><span data-ic="${k.ic}"></span> ${esc(k.label)}: ${k.n}</span>`).join("")}</div>
      ${list.length >= 3 && luecken.length ? `<p class="warn"><span data-ic="lightbulb"></span> Noch nichts bei: ${luecken.map((k) => esc(k.label)).join(", ")}.</p>` : ""}
      ${doppelt.length ? `<p class="warn"><span data-ic="triangle-alert"></span> Vielleicht doppelt: ${[...new Set(doppelt.map((i) => i.name))].map(esc).join(", ")}. Sprecht euch kurz ab.</p>` : ""}`;
  }

  function zentralText(i) {
    const r = rezepte.find((x) => x.id === i.rezeptId);
    if (r) return `Zutaten aus „${r.name}“ für ${fmtNum(mitbringPortionen(i, leute, faktorenVon(stored), r))} Portionen`;
    if (i.zutaten?.length) return i.zutaten.map((z) => formatIngredient(z, 1)).join(", ");
    return "noch keine Zutaten eingetragen";
  }

  function drawList() {
    const list = items(), me = myName();
    if (!list.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch nichts eingetragen. Was bringst du mit?</p></div>`; return; }
    $list.innerHTML = MITBRING_KATS.map((k) => {
      const inKat = list.filter((i) => mitbringKat(i.kategorie).id === k.id);
      if (!inKat.length) return "";
      return `<h2 class="mb-kat"><span data-ic="${k.ic}"></span> ${esc(k.label)} <small class="muted">(${inKat.length})</small></h2>` + inKat.map((i) => {
        const dup = mitbringDoppelt(i.name, list, i.id);
        return `
        <article class="card fr-item ${i.von === me ? "mine" : ""}" data-id="${esc(i.id)}">
          <div class="idea-top">
            <div>
              <h3>${esc(i.name)}</h3>
              <p class="meta">${i.zentral ? "macht" : "bringt"} ${i.von === me ? "<b>du</b>" : esc(i.von || "?")}${i.notiz ? " · " + esc(i.notiz) : ""}</p>
              ${i.zentral ? `<p class="meta"><span data-ic="shopping-cart"></span> Zentral eingekauft: ${esc(zentralText(i))}</p>` : ""}
              ${dup.length ? `<p class="warn"><span data-ic="triangle-alert"></span> Ähnlich: ${dup.map((d) => `${esc(d.name)} (${esc(d.von || "?")})`).join(", ")}</p>` : ""}
            </div>
            <div class="mb-acts">
              <button class="btn small ghost" data-act="edit" type="button" aria-label="Bearbeiten"><span data-ic="pencil"></span></button>
              <button class="btn small ghost danger" data-act="del" type="button" aria-label="Löschen"><span data-ic="trash-2"></span></button>
            </div>
          </div>
        </article>`;
      }).join("");
    }).join("");
  }

  function showForm() {
    const w = editing, namen = personen(), me = myName();
    const opts = [...new Set([w.von || me, me, ...namen].filter(Boolean))];
    const kat = w.kategorie || "herzhaft";
    $slot.innerHTML = `
      <form class="card form" id="f" autocomplete="off">
        <h3>${w.neu ? "Was bringst du mit?" : esc(w.name) + " bearbeiten"}</h3>
        <label>Gericht oder Getränk<input name="name" required maxlength="60" value="${esc(w.name)}" placeholder="z. B. Nudelsalat, Käsespieße, Sekt"></label>
        <p class="warn" id="dup" hidden></p>
        <fieldset class="chips"><legend>Was ist es?</legend>
          ${MITBRING_KATS.map((k) => `<label class="chip"><input type="radio" name="kategorie" value="${k.id}" ${k.id === kat ? "checked" : ""}> <span data-ic="${k.ic}"></span> ${esc(k.label)}</label>`).join("")}
        </fieldset>
        <div class="row2">
          <label>Wer bringt es mit?<select name="von">${opts.map((n) => `<option ${n === (w.von || me) ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
          <label>Notiz <small class="muted">(optional)</small><input name="notiz" maxlength="80" value="${esc(w.notiz)}" placeholder="z. B. vegetarisch, braucht Ofen"></label>
        </div>
        <label class="chip mb-toggle"><input type="checkbox" name="zentral" ${w.zentral ? "checked" : ""}> <span data-ic="shopping-cart"></span> Zentral einkaufen (Zutaten kommen auf die Einkaufsliste)</label>
        <div id="zbox" class="mb-zbox" ${w.zentral ? "" : "hidden"}>
          <label>Rezept aus der Sammlung<select name="rezeptId"><option value="">kein Rezept, Zutaten selbst eintragen</option>
            ${[...rezepte].sort((a, b) => a.name.localeCompare(b.name)).map((r) => `<option value="${esc(r.id)}" ${r.id === w.rezeptId ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
          <p><button class="btn small ai-dish" type="button" id="ai"><span data-ic="sparkles"></span> <span class="lbl">Rezept per KI erstellen</span></button></p>
          <p class="ai-status muted" id="ai-status" aria-live="polite"></p>
          <label id="pbox">Portionen fürs Buffet<input name="portionen" type="number" min="1" step="1" value="${esc(mitbringPortionen(w, leute, faktorenVon(stored), rezepte.find((r) => r.id === w.rezeptId)))}"></label>
          <label id="zlist">Zutaten insgesamt <small class="muted">(eine pro Zeile, z. B. „500 g Nudeln“)</small><textarea name="zutaten" rows="4">${esc((w.zutaten || []).map((z) => formatIngredient(z, 1)).join("\n"))}</textarea></label>
          <p class="muted" id="phint"><small>Beim Buffet gibt es viele Sachen, deshalb reicht ein Gericht meist für etwa die halbe Gruppe. Die Portionen kannst du anpassen.</small></p>
        </div>
        <p class="muted" id="voll" hidden></p>
        <div class="actions"><button class="btn" type="button" id="cancel">Abbrechen</button><button class="btn primary" type="submit">Speichern</button></div>
      </form>`;
    const f = $slot.querySelector("#f"), $dup = f.querySelector("#dup"), $voll = f.querySelector("#voll");
    const check = () => {
      const d = mitbringDoppelt(f.name.value, items(), w.id);
      $dup.hidden = !d.length;
      $dup.innerHTML = d.length ? `<span data-ic="triangle-alert"></span> Gibt es schon: ${d.map((x) => `${esc(x.name)} (${esc(x.von || "?")})`).join(", ")}. Vielleicht lieber etwas anderes?` : "";
      const schon = vonPerson(f.von.value).filter((i) => i.id !== w.id).length;
      $voll.hidden = schon < MAX;
      $voll.innerHTML = `<small>${esc(f.von.value)} hat schon ${schon} Sachen eingetragen. Mehr geht natürlich trotzdem.</small>`;
    };
    f.name.addEventListener("input", check); f.von.addEventListener("change", check); check();
    const $z = f.querySelector("#zbox");
    const syncZ = () => { $z.hidden = !f.zentral.checked; const rz = !!f.rezeptId.value; f.querySelector("#pbox").hidden = !rz; f.querySelector("#zlist").hidden = rz; f.querySelector("#phint").hidden = !rz; };
    f.zentral.addEventListener("change", syncZ); f.rezeptId.addEventListener("change", syncZ); syncZ();
    wireAi(f, syncZ);
    f.name.focus();
    f.querySelector("#cancel").addEventListener("click", () => { $slot.innerHTML = ""; editing = null; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = { name: f.name.value.trim(), kategorie: f.kategorie.value || "sonstiges", von: f.von.value, notiz: f.notiz.value.trim(), zentral: f.zentral.checked };
      if (data.zentral) Object.assign(data, f.rezeptId.value
        ? { rezeptId: f.rezeptId.value, portionen: Number(f.portionen.value) || 0, zutaten: [] }
        : { rezeptId: "", portionen: 0, zutaten: lines(f.zutaten.value.replace(/,/g, "\u0000")).map((l) => parseIngredient(l.replace(/\u0000/g, ","))) });
      if (!data.name) return;
      fuer = data.von;
      if (w.neu) await set("mahlzeiten", "mb-" + slug(data.name) + "-" + Date.now().toString(36), { typ: "mitbring", erstellt: Date.now(), eingetragenVon: myName(), ...data });
      else await set("mahlzeiten", w.id, data);
      $slot.innerHTML = ""; editing = null;
      if (w.neu) { const r = el.querySelector("#new").getBoundingClientRect(); burst(r.left + r.width / 2, r.top + 20); }
      toast(w.neu ? `${data.name} steht auf dem Buffet` : "Gespeichert");
    });
    f.scrollIntoView({ behavior: "smooth" });
  }

  // KI: Rezept aus dem Namen erstellen, in der Rezeptsammlung ablegen und hier auswählen
  function wireAi(f, syncZ) {
    const $b = f.querySelector("#ai"), $s = f.querySelector("#ai-status");
    let busy = false;
    $b.addEventListener("click", async () => {
      const wunsch = f.name.value.trim();
      if (busy) return;
      if (!wunsch) { $s.textContent = "Erst oben eintragen, was es geben soll."; return; }
      if (!aiAvailable()) { $s.classList.add("err"); $s.textContent = "Die KI ist hier gerade nicht verfügbar. Trag die Zutaten einfach selbst ein."; return; }
      busy = true; $b.disabled = true; $b.classList.add("busy"); $b.querySelector(".lbl").textContent = "Koch-Panda denkt nach …"; $s.classList.remove("err"); $s.textContent = "";
      try {
        const r = await generateRecipe(wunsch + " (für ein Silvester-Buffet)", []);
        const id = await add("rezepte", { name: r.name, portionen: GROUP_PORTIONS, dauer: r.dauer || 0, link: "", zutaten: r.zutaten.map(parseIngredient), zubereitung: r.zubereitung, tags: r.tags, satStand: neuerStand(faktorenVon(stored)), von: myName() });
        if (!f.isConnected) { toast(`„${r.name}“ liegt jetzt in der Rezeptsammlung`); return; }
        if (![...f.rezeptId.options].some((o) => o.value === id)) f.rezeptId.add(new Option(r.name, id));
        f.rezeptId.value = id; syncZ();
        $s.innerHTML = `<span data-ic="check"></span> „${esc(r.name)}“ ist jetzt in der <a href="#rezepte/${encodeURIComponent(id)}">Rezeptsammlung</a> und hier ausgewählt. Noch auf Speichern tippen.`;
      } catch (err) {
        console.error(err); $s.classList.add("err"); $s.textContent = "Die KI ist gerade nicht erreichbar. Trag die Zutaten selbst ein oder versuch es gleich noch mal.";
      } finally { busy = false; $b.disabled = false; $b.classList.remove("busy"); $b.querySelector(".lbl").textContent = "Rezept per KI erstellen"; }
    });
  }

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = items().find((x) => x.id === b.closest("[data-id]").dataset.id); if (!i) return;
    if (b.dataset.act === "edit") { editing = i; showForm(); }
    else if (b.dataset.act === "del") {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.innerHTML = "Wirklich löschen?"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.innerHTML = `<span data-ic="trash-2"></span>`; } }, 3000); return; }
      await remove("mahlzeiten", i.id); toast(`${i.name} entfernt`);
    }
  });

  function draw() {
    const slot = mealsForDay(MITBRING.tag, stored).find((m) => m.art === MITBRING.art);
    $off.innerHTML = slot && !isMitbring(slot) ? `<p class="warn"><span data-ic="triangle-alert"></span> Im <a href="#essen">Essensplan</a> ist das Buffet für Silvester gerade ausgeschaltet. Die Liste bleibt trotzdem hier.</p>` : "";
    drawStand(); drawList();
  }

  const us = [
    watch("mahlzeiten", (l) => { stored = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
    watch("rezepte", (l) => { rezepte = l.filter((r) => !r._marker); draw(); }),
  ];
  return () => us.forEach((u) => u && u());
}
