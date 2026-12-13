// Dienste: wer spült, putzt, bereitet Frühstück und Mittagessen vor. Fair verteilt, neu würfeln, von Hand tauschen.
import { watch, set } from "../store.js";
import { esc, myName, DAYS, todayOrFirst, ls, toast } from "../util.js";
import { istDa, machtDienste } from "../food.js";
import { PLAN_ID, DIENSTE, planDoc, diensteFuerTag, wuerfeln, aufwand } from "../dienste.js";
import { burst } from "../fireworks.js";

export function renderDienste(el) {
  let stored = [], leute = [];
  let day = ls.get("ks:dienstday") || todayOrFirst();
  if (!DAYS.some((d) => d.id === day)) day = DAYS[0].id;
  let picking = null; // { id, name } Chip, der gerade getauscht wird

  el.innerHTML = `
    <h1><span data-ic="list-checks"></span> Dienste</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-chef.svg" alt="Koch-Panda">Wer spült, wer putzt, wer macht Frühstück und Mittagessen fertig? Die Seite verteilt alles fair auf alle, niemand ist am selben Tag zweimal im gleichen Dienst. Frühstück und Mittagessen bereiten immer zwei Leute vor. Tipp auf einen Namen, um zu tauschen.</p>
    <section class="card" id="mine"></section>
    <div class="seg days">${DAYS.map((d) => `<button type="button" data-day="${d.id}">${d.short}</button>`).join("")}</div>
    <div class="actions" id="actions"></div>
    <div id="list"></div>
    <section class="card" id="fair"></section>`;
  const $list = el.querySelector("#list"), $mine = el.querySelector("#mine"), $fair = el.querySelector("#fair"), $act = el.querySelector("#actions");
  const anwesend = (n, tag, morgens) => istDa(leute.find((p) => p.name === n) || { name: n }, tag, morgens);
  const namen = () => leute.filter((p) => !p._marker && p.name && p.dabei !== false && machtDienste(p)).map((p) => p.name).sort((a, b) => a.localeCompare(b));
  const setDay = (d) => { day = d; ls.set("ks:dienstday", d); picking = null; el.querySelectorAll("[data-day]").forEach((b) => b.classList.toggle("on", b.dataset.day === d)); draw(); };
  el.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => setDay(b.dataset.day)));

  const save = (plan) => set("mahlzeiten", PLAN_ID, { typ: "dienst", plan });

  function draw() {
    const doc = planDoc(stored), plan = doc?.plan || null, ns = namen();
    el.querySelectorAll("[data-day]").forEach((b) => b.classList.toggle("on", b.dataset.day === day));
    // Meine Dienste
    const me = myName();
    const meine = DAYS.flatMap((d) => diensteFuerTag(d.id, stored).filter((x) => x.namen.includes(me) || x.helfer.includes(me)).map((x) => ({ ...x, kurz: d.short })));
    $mine.innerHTML = `<h3>Deine Dienste</h3>` + (!plan && !meine.length ? `<p class="muted">Noch kein Plan.</p>` : meine.length
      ? `<ul class="tx">${meine.map((x) => `<li><span data-ic="${x.icon}"></span> <b>${esc(x.kurz)}</b> ${x.zeit ? esc(x.zeit) + " Uhr" : ""} · ${esc(x.name)}</li>`).join("")}</ul>`
      : `<p class="muted">Du hast keinen Dienst. Genieß es.</p>`);
    // Aktionen
    $act.innerHTML = !plan
      ? `<button class="btn primary" data-act="all" type="button"><span data-ic="sparkles"></span> Plan für alle Tage erstellen</button>`
      : `<button class="btn" data-act="day" type="button"><span data-ic="sparkles"></span> Diesen Tag neu würfeln</button><button class="btn ghost" data-act="all" type="button">Alles neu würfeln</button>`;
    if (!ns.length) { $list.innerHTML = `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>Trag zuerst Leute unter <a href="#leute">Leute</a> ein, dann kann ich verteilen.</p></div>`; $fair.innerHTML = ""; return; }
    const dienste = diensteFuerTag(day, stored).sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));
    $list.innerHTML = dienste.map((d) => `
      <article class="card dienst" data-id="${d.id}">
        <div class="idea-top"><div>
          <h3><span data-ic="${d.icon}"></span> ${esc(d.name)}</h3>
          <p class="meta">${d.zeit ? esc(d.zeit) + " Uhr · " : ""}${d.n} ${d.n === 1 ? "Person" : "Personen"} · <small>${esc(d.hinweis)}</small></p>
        </div></div>
        ${d.team ? `<div class="chips dienst-chips">${d.namen.map((n) => `<span class="chip ${n === me ? "on" : ""}">${esc(n)}</span>`).join("")}</div>
        <p class="meta"><small>Übernimmt das Team aus dem <a href="#essen">Essensplan</a> (Hauptverantwortlich und „Ich mache mit“), deshalb wird hier niemand gewürfelt.</small></p>` : plan ? `<div class="chips dienst-chips">${d.namen.map((n) => `<button type="button" class="chip ${n === me ? "on" : ""}" data-chip="${esc(n)}">${esc(n)}</button>`).join("") || `<small class="muted">noch niemand</small>`}</div>` : ""}
        ${d.helfer.length ? `<p class="meta"><small>Dazu aus dem Essensplan (Hauptverantwortlich oder „Ich mache mit“): ${d.helfer.map(esc).join(", ")}</small></p>` : ""}
        ${picking && picking.id === d.id ? `<div class="pick-box"><p class="meta">Wer soll statt <b>${esc(picking.name)}</b> ran? Wer an dem Tag schon einen Dienst hat, tauscht mit.</p>
          <div class="chips">${ns.filter((n) => n !== picking.name && !d.namen.includes(n)).map((n) => `<button type="button" class="chip" data-new="${esc(n)}">${esc(n)}</button>`).join("")}<button type="button" class="chip" data-cancel>Abbrechen</button></div></div>` : ""}
      </article>`).join("");
    // Fairness
    if (plan) {
      const a = aufwand(plan, ns, stored);
      const maxM = Math.max(1, ...ns.map((n) => a[n]?.minuten || 0));
      $fair.innerHTML = `<h3>Wer macht wie viel?</h3><p class="muted"><small>Über alle Tage gerechnet. Ziel: möglichst gleich viel für alle.</small></p>` +
        ns.map((n) => `<div class="fair-row"><span class="fair-name">${esc(n)}</span><span class="fair-bar"><i style="width:${Math.round(((a[n]?.minuten || 0) / maxM) * 100)}%"></i></span><small>${a[n]?.anzahl || 0}× · ${Math.round((a[n]?.minuten || 0) / 6) / 10} Std</small></div>`).join("");
    } else $fair.innerHTML = "";
  }

  $act.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const plan = planDoc(stored)?.plan;
    if (b.dataset.act === "day") { await save(wuerfeln(namen(), stored, day, plan, anwesend)); toast("Tag neu gewürfelt"); }
    else if (plan && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Wirklich? Handänderungen gehen verloren"; return; }
    else { await save(wuerfeln(namen(), stored, null, {}, anwesend)); toast("Dienste verteilt"); }
    burst(e.clientX, e.clientY);
  });

  $list.addEventListener("click", async (e) => {
    const card = e.target.closest("[data-id]"); if (!card) return;
    const id = card.dataset.id;
    const plan = planDoc(stored)?.plan; if (!plan) return;
    if (e.target.closest("[data-cancel]")) { picking = null; draw(); return; }
    const chip = e.target.closest("[data-chip]");
    if (chip) { picking = picking?.name === chip.dataset.chip && picking.id === id ? null : { id, name: chip.dataset.chip }; draw(); return; }
    const nw = e.target.closest("[data-new]");
    if (nw && picking) {
      const neu = nw.dataset.new, alt = picking.name;
      const tag = JSON.parse(JSON.stringify(plan[day] || {}));
      // Hat die neue Person am selben Tag schon einen anderen Dienst? Dann tauschen (alter Name übernimmt diesen)
      const other = Object.keys(tag).find((k) => k !== id && tag[k].includes(neu) && !tag[k].includes(alt));
      tag[id] = tag[id].map((n) => (n === alt ? neu : n));
      if (other) tag[other] = tag[other].map((n) => (n === neu ? alt : n));
      picking = null;
      await save({ ...plan, [day]: tag });
      toast(other ? `${neu} und ${alt} getauscht` : `${neu} übernimmt`);
    }
  });

  setDay(day);
  const us = [
    watch("mahlzeiten", (l) => { stored = l; draw(); }),
    watch("leute", (l) => { leute = l; draw(); }),
  ];
  return () => us.forEach((u) => u());
}
