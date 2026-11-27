import { watch, add, remove } from "../store.js";
import { esc, myName, toast } from "../util.js";

const eur = (n) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });

/** Wer muss wem wie viel zahlen? Möglichst wenige Überweisungen (gierig). */
export function settle(ausgaben) {
  const bal = new Map();
  const addTo = (n, v) => bal.set(n, (bal.get(n) || 0) + v);
  for (const a of ausgaben) {
    const fuer = a.fuer?.length ? a.fuer : [a.zahler];
    addTo(a.zahler, a.betrag);
    for (const n of fuer) addTo(n, -a.betrag / fuer.length);
  }
  const deb = [...bal].filter(([, v]) => v < -0.005).map(([n, v]) => [n, -v]).sort((a, b) => b[1] - a[1]);
  const cred = [...bal].filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const tx = [];
  let i = 0, j = 0;
  while (i < deb.length && j < cred.length) {
    const amt = Math.min(deb[i][1], cred[j][1]);
    tx.push({ von: deb[i][0], an: cred[j][0], betrag: Math.round(amt * 100) / 100 });
    deb[i][1] -= amt; cred[j][1] -= amt;
    if (deb[i][1] < 0.005) i++;
    if (cred[j][1] < 0.005) j++;
  }
  return { bal, tx };
}

export function renderKosten(el) {
  let ausgaben = [], leute = [];
  el.innerHTML = `
    <h1><span data-ic="wallet"></span> Kosten</h1>
    <p class="muted"><img class="page-mascot" src="img/panda-coins.svg" alt="Panda mit Goldmünzen">Trag ein, was du bezahlt hast. Die Seite rechnet aus, wer wem was überweist.</p>
    <form class="card form" id="f"></form>
    <section class="card gold" id="settle"></section>
    <div id="list"></div>`;
  const f = el.querySelector("#f");

  const names = () => [...new Set([myName(), ...leute.map((p) => p.name), ...ausgaben.flatMap((a) => [a.zahler, ...(a.fuer || [])])])].filter(Boolean).sort((a, b) => a.localeCompare(b));

  function drawForm() {
    const n = names();
    f.innerHTML = `
      <h3>Neue Ausgabe</h3>
      <div class="row2">
        <label>Betrag in €<input name="betrag" inputmode="decimal" required placeholder="42,50"></label>
        <label>Bezahlt von<select name="zahler">${n.map((x) => `<option ${x === myName() ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
      </div>
      <label>Wofür?<input name="beschreibung" required maxlength="80" placeholder="z. B. Großeinkauf Rewe"></label>
      <fieldset class="chips"><legend>Für wen? <small class="muted">(Standard: alle)</small></legend>
        ${n.map((x) => `<label class="chip"><input type="checkbox" name="fuer" value="${esc(x)}" checked>${esc(x)}</label>`).join("")}
      </fieldset>
      <div class="actions"><button class="btn primary" type="submit">Eintragen</button></div>`;
  }
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const betrag = parseFloat(f.betrag.value.replace(/\./g, "").replace(",", "."));
    if (!(betrag > 0)) { f.betrag.focus(); return toast("Bitte einen Betrag eingeben"); }
    const fuer = [...f.querySelectorAll("[name=fuer]:checked")].map((c) => c.value);
    await add("ausgaben", { betrag, zahler: f.zahler.value, beschreibung: f.beschreibung.value.trim(), fuer, von: myName() });
    toast("Eingetragen"); drawForm();
  });

  function draw() {
    const { bal, tx } = settle(ausgaben);
    const total = ausgaben.reduce((s, a) => s + a.betrag, 0);
    el.querySelector("#settle").innerHTML = `
      <h3>Ausgleich</h3>
      <p class="muted">Gesamt: <b>${eur(total)}</b></p>
      ${tx.length ? `<ul class="tx">${tx.map((t) => `<li><b>${esc(t.von)}</b> <span data-ic='arrow-right'></span> <b>${esc(t.an)}</b>: ${eur(t.betrag)}</li>`).join("")}</ul>` : `<p>Alles ausgeglichen.</p>`}
      ${bal.size ? `<details><summary>Stand pro Person</summary><ul class="tx">${[...bal].sort((a, b) => b[1] - a[1]).map(([n, v]) => `<li>${esc(n)}: <span class="${v >= 0 ? "pos" : "neg"}">${v >= 0 ? "+" : ""}${eur(v)}</span></li>`).join("")}</ul></details>` : ""}`;
    el.querySelector("#list").innerHTML = [...ausgaben].sort((a, b) => (b.erstellt || 0) - (a.erstellt || 0)).map((a) => `
      <div class="card person" data-id="${a.id}">
        <div><b>${esc(a.beschreibung)}</b> · ${eur(a.betrag)}
          <p class="meta">bezahlt von ${esc(a.zahler)} · für ${a.fuer?.length === names().length ? "alle" : (a.fuer || []).map(esc).join(", ")}</p></div>
        ${a.von === myName() || a.zahler === myName() ? `<button class="btn small ghost danger" data-del type="button">Löschen</button>` : ""}
      </div>`).join("");
  }
  el.querySelector("#list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del]"); if (!b) return;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Sicher?"; return; }
    await remove("ausgaben", b.closest("[data-id]").dataset.id);
  });

  const us = [
    watch("ausgaben", (l) => { ausgaben = l; draw(); if (!f.contains(document.activeElement)) drawForm(); }),
    watch("leute", (l) => { leute = l; draw(); if (!f.contains(document.activeElement)) drawForm(); }),
  ];
  return () => us.forEach((u) => u());
}
