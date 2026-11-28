// Kommentarbereich unter Gerichten und Programmpunkten. Die Kommentare liegen als Liste im Feld "kommentare" des jeweiligen Dokuments.
import { appendItem, removeItemById } from "./store.js";
import { esc, myName, ls, toast, dayShort } from "./util.js";
import { figurImg } from "./figuren.js";

const offen = new Set(), entwuerfe = new Map();
const key = (c, i) => c + "/" + i;

function wann(t) {
  const d = new Date(t), diff = (Date.now() - t) / 60000;
  if (diff < 1) return "gerade eben";
  if (diff < 60) return `vor ${Math.floor(diff)} Min`;
  if (diff < 24 * 60) return `vor ${Math.floor(diff / 60)} Std`;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}. ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
const meineFigur = () => { try { return JSON.parse(ls.get("ks:profil") || "{}").figur || "panda"; } catch { return "panda"; } };

/** HTML des Kommentarbereichs. base: Felder für ein noch nicht gespeichertes Dokument (z. B. Standard-Mahlzeit). */
export function kommentarHtml(col, id, list = [], base = {}) {
  const k = key(col, id), l = [...(list || [])].sort((a, b) => a.zeit - b.zeit), me = myName();
  return `<details class="komm" data-kcol="${esc(col)}" data-kid="${esc(id)}" data-kbase="${esc(JSON.stringify(base))}" ${offen.has(k) ? "open" : ""}>
    <summary><span data-ic="message-circle"></span> Kommentare${l.length ? ` (${l.length})` : ""}</summary>
    ${l.length ? `<ul class="komm-list">${l.map((c) => `<li>${figurImg(c.figur, "komm-ico")}<div><b>${esc(c.von)}</b> <small class="muted">${esc(wann(c.zeit))}</small>
      <p>${esc(c.text)}</p></div>${c.von === me ? `<button type="button" class="komm-del" data-kdel="${esc(c.id)}" aria-label="Kommentar löschen"><span data-ic="trash-2"></span></button>` : ""}</li>`).join("")}</ul>` : `<p class="muted"><small>Noch keine Kommentare.</small></p>`}
    <form class="komm-form"><textarea name="text" rows="2" maxlength="500" placeholder="Kommentar schreiben">${esc(entwuerfe.get(k) || "")}</textarea><button class="btn small primary" type="submit">Senden</button></form>
  </details>`;
}

/** Hängt die Ereignisse an einen Container; wirkt auf alle Kommentarbereiche darin (auch nach Neuzeichnen). */
export function bindKommentare(root) {
  const info = (t) => { const d = t.closest(".komm"); return d && { d, col: d.dataset.kcol, id: d.dataset.kid, base: JSON.parse(d.dataset.kbase || "{}") }; };
  root.addEventListener("toggle", (e) => { const i = e.target.classList?.contains("komm") && info(e.target); if (i) e.target.open ? offen.add(key(i.col, i.id)) : offen.delete(key(i.col, i.id)); }, true);
  root.addEventListener("input", (e) => { const i = e.target.name === "text" && info(e.target); if (i) entwuerfe.set(key(i.col, i.id), e.target.value); });
  root.addEventListener("submit", async (e) => {
    const form = e.target.closest(".komm-form"); if (!form) return;
    e.preventDefault();
    const i = info(form), text = form.text.value.trim(); if (!i || !text) return;
    entwuerfe.delete(key(i.col, i.id)); form.text.value = ""; offen.add(key(i.col, i.id));
    try { await appendItem(i.col, i.id, "kommentare", { id: Math.random().toString(36).slice(2, 10), von: myName(), figur: meineFigur(), text: text.slice(0, 500), zeit: Date.now() }, i.base); }
    catch (err) { console.error(err); toast("Kommentar konnte nicht gespeichert werden"); }
  });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-kdel]"); if (!b) return;
    const i = info(b); if (!i) return;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.classList.add("sure"); return; }
    try { await removeItemById(i.col, i.id, "kommentare", b.dataset.kdel); } catch (err) { console.error(err); toast("Löschen hat nicht geklappt"); }
  });
}
