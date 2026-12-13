// Abendessen: Gerichte aus der Rezeptsammlung per Daumen hoch/runter wählen, bestes zuerst, dann einem Tag zuordnen.
import { watch, set, toggleInList } from "../store.js";
import { esc, myName, dayShort, toast } from "../util.js";
import { DEFAULT_SLOTS, slotId, mealsForDay, GROUP_PORTIONS, fmtNum, isMitbring } from "../food.js";
import { burst } from "../fireworks.js";

const ART = "Abendessen";
const quote = (r) => { const h = r.stimmen?.length || 0, d = r.dagegen?.length || 0; return h + d ? h / (h + d) : null; };
const pct = (q) => (q === null ? "–" : Math.round(q * 100) + " %");
/** Beste zuerst: Quote, bei Gleichstand mehr Stimmen, dann Name. Ohne Stimmen ans Ende. */
export function rangliste(rezepte) {
  const n = (r) => (r.stimmen?.length || 0) + (r.dagegen?.length || 0);
  return [...rezepte].sort((a, b) => (quote(b) ?? -1) - (quote(a) ?? -1) || n(b) - n(a) || (b.stimmen?.length || 0) - (a.stimmen?.length || 0) || a.name.localeCompare(b.name));
}

export function renderAbendessen(el) {
  let rezepte = [], stored = [];
  let picking = null; // Rezept-ID, das gerade einem Tag zugeordnet wird
  const alleTage = [...new Set(DEFAULT_SLOTS.filter((s) => s.art === ART).map((s) => s.tag))];
  // Abende mit Mitbring-Buffet (Silvester) bekommen kein Rezept zugeordnet
  let tage = alleTage;

  el.innerHTML = `
    <div class="pagehead"><h1><span data-ic="utensils"></span> Abendessen</h1><a class="btn primary" href="#rezepte">+ Neues Rezept</a></div>
    <div class="chef-row"><img class="page-mascot" src="img/panda-chef.svg" alt="Koch-Panda"><p class="muted">Gerichte aus der Rezeptsammlung bekommen Daumen hoch oder runter. Oben steht das Gericht mit der besten Quote. Das ordnest du dann einem Abend zu. Silvester ist <a href="#buffet">Buffet-Abend</a>, da bringt jeder etwas mit.</p></div>
    <div id="list"></div>`;
  const $list = el.querySelector("#list");

  const geplant = (rid) => tage.filter((t) => mealsForDay(t, stored).some((m) => m.art === ART && m.rezeptId === rid && !isMitbring(m)));

  function draw() {
    const me = myName();
    if (!rezepte.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Noch keine Rezepte. Lege in der Rezeptsammlung ein Gericht an, dann kann abgestimmt werden.</p></div>`; return; }
    const rank = rangliste(rezepte);
    const topId = rank.find((r) => quote(r) !== null && !geplant(r.id).length)?.id;
    $list.innerHTML = rank.map((r, i) => {
      const voted = (r.stimmen || []).includes(me), downed = (r.dagegen || []).includes(me);
      const q = quote(r), plan = geplant(r.id);
      return `
      <article class="card fr-item ${r.id === topId ? "focus" : ""}" data-id="${r.id}">
        <div class="idea-top">
          <div>
            <h3>${q !== null ? `<span class="muted">${i + 1}.</span> ` : ""}${esc(r.name)}</h3>
            <p class="meta">Quote ${pct(q)} · ${fmtNum(r.portionen)} Portionen im Rezept${r.dauer ? " · " + r.dauer + " Min" : ""}${r.id === topId ? " · <b>aktuell vorn</b>" : ""}</p>
            ${plan.length ? `<p class="meta"><span data-ic="check"></span> Eingeplant: ${plan.map(dayShort).map(esc).join(", ")}</p>` : ""}
          </div>
          <div class="votes">
            <button class="vote ${voted ? "on" : ""}" data-act="vote" type="button" aria-pressed="${voted}" aria-label="Daumen hoch" title="${esc((r.stimmen || []).join(", "))}"><span data-ic="thumbs-up"></span><b>${r.stimmen?.length || 0}</b></button>
            <button class="vote down ${downed ? "on" : ""}" data-act="down" type="button" aria-pressed="${downed}" aria-label="Daumen runter" title="${esc((r.dagegen || []).join(", "))}"><span data-ic="thumbs-down"></span><b>${r.dagegen?.length || 0}</b></button>
          </div>
        </div>
        ${r.stimmen?.length || r.dagegen?.length ? `<p class="meta">${[r.stimmen?.length ? "Dafür: " + r.stimmen.map(esc).join(", ") : "", r.dagegen?.length ? "Dagegen: " + r.dagegen.map(esc).join(", ") : ""].filter(Boolean).join(" · ")}</p>` : ""}
        <div class="idea-actions">
          <button class="btn small ${r.id === topId ? "" : "ghost"}" data-act="pick" type="button">${r.id === topId ? "Übernehmen und Tag zuordnen" : "Tag zuordnen"}</button>
          <a class="btn small ghost" href="#rezepte/${esc(r.id)}">Rezept ansehen</a>
        </div>
        ${picking === r.id ? `<div class="chips pickdays">${tage.map((t) => {
          const cur = mealsForDay(t, stored).find((m) => m.art === ART && (m.gericht || m.rezeptId));
          const same = cur?.rezeptId === r.id;
          return `<button class="btn small ghost" type="button" data-act="day" data-day="${t}">${esc(dayShort(t))}${same ? " (schon drin)" : cur ? " (ersetzt " + esc(cur.gericht || "Gericht") + ")" : ""}</button>`;
        }).join("")}</div>` : ""}
      </article>`;
    }).join("");
  }

  $list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const r = rezepte.find((x) => x.id === b.closest("[data-id]").dataset.id); if (!r) return;
    const me = myName();
    if (b.dataset.act === "vote") {
      const on = !(r.stimmen || []).includes(me);
      if (on) { const rc = b.getBoundingClientRect(); burst(rc.left + rc.width / 2, rc.top); }
      await toggleInList("rezepte", r.id, "stimmen", me, on);
      if (on && (r.dagegen || []).includes(me)) await toggleInList("rezepte", r.id, "dagegen", me, false);
    } else if (b.dataset.act === "down") {
      const on = !(r.dagegen || []).includes(me);
      await toggleInList("rezepte", r.id, "dagegen", me, on);
      if (on && (r.stimmen || []).includes(me)) await toggleInList("rezepte", r.id, "stimmen", me, false);
    } else if (b.dataset.act === "pick") { picking = picking === r.id ? null : r.id; draw(); }
    else if (b.dataset.act === "day") {
      const tag = b.dataset.day, id = slotId(tag, ART);
      const slot = DEFAULT_SLOTS.find((s) => s.id === id);
      const old = stored.find((m) => m.id === id) || {};
      await set("mahlzeiten", id, { tag, art: ART, zeit: old.zeit || slot?.zeit || "19:00", rezeptId: r.id, gericht: r.name, portionen: 0, ausgeblendet: false });
      picking = null; toast(`${r.name} gibt es am ${dayShort(tag)}`);
    }
  });

  const us = [
    watch("rezepte", (l) => { rezepte = l.filter((r) => !r._marker); draw(); }),
    watch("mahlzeiten", (l) => { stored = l; tage = alleTage.filter((t) => !mealsForDay(t, stored).some((m) => m.art === ART && isMitbring(m))); draw(); }),
  ];
  return () => us.forEach((u) => u && u());
}
