// Figuren der Gang: eigene Charaktere mit eigenen Namen, angelehnt an traditionelle Kung-Fu-Tierstile.
// Jede Figur kann als Profil-Icon gewählt werden und gibt Sprüche für Dojo und Seiten-Tipps.
import { pick, speech } from "./fun.js";
import { burst } from "./fireworks.js";
import { esc } from "./util.js";

export const FIGUREN = [
  { id: "panda", name: "Panda", img: "img/panda.svg" },
  // Nur für Rara reserviert: andere sehen den Löwen nicht in der Auswahl und können ihn nicht speichern.
  { id: "loewe", name: "Löwe", img: "img/rara-loewe.svg", nur: "rara" },
  { id: "tiger", name: "Tiger", meister: "Meister Brummbart", stil: "Stil des Tigers", img: "img/meister-tiger.svg", seite: "essen",
    tipps: ["Zu wenig Soße? Das gibt es bei mir nicht.", "Ein Tiger plant zuerst den Nachschlag.", "Wer kocht, hat Kraft. Wer spült, hat meinen Respekt."],
    sprueche: ["Rrrraclette!", "Ich trage heute alles. Außer dem Abwasch.", "Kraft ist, wenn der Topf nicht mehr schwer ist."] },
  { id: "kranich", name: "Kranich", meister: "Meisterin Federleicht", stil: "Stil des Kranichs", img: "img/meister-kranich.svg", seite: "programm",
    tipps: ["Auf einem Bein lässt sich auch ein Zeitplan halten.", "Pünktlich ist, wer vor dem Sektkorken da ist.", "Ein Punkt pro Stunde, der Rest ist Kranich-Pause."],
    sprueche: ["Balance ist, den Sekt nicht zu verschütten.", "Ich stehe über den Dingen. Meistens auf einem Bein.", "Sanft wie eine Feder, laut wie ein Böller."] },
  { id: "leopard", name: "Leopard", meister: "Meister Tupfi", stil: "Stil des Leoparden", img: "img/meister-leopard.svg", seite: "ideen",
    tipps: ["Schnell vorschlagen, langsam abstimmen.", "Meine beste Idee hatte ich, als ich sie schon umgesetzt hatte.", "Jede Idee hat Punkte. Ich auch."],
    sprueche: ["Zack, schon da!", "Ich war schneller als dieser Satz.", "Tupfen sind kein Muster, sondern ein Lebensstil."] },
  { id: "schlange", name: "Schlange", meister: "Meisterin Zischelia", stil: "Stil der Schlange", img: "img/meister-schlange.svg", seite: "einkauf",
    tipps: ["Ich schlängle mich durchs Regal und komme mit allem zurück.", "Ssssspar-Tipp: erst die Liste lesen, dann den Laden.", "Wer abhakt, ssssiegt."],
    sprueche: ["Ssssilvester!", "Ich passe in jede Einkaufstasche.", "Geschmeidig bleiben, auch nach Mitternacht."] },
  { id: "drache", name: "Drache", meister: "Funkel", stil: "Stil des Drachen", img: "img/meister-drache.svg", seite: "kosten",
    tipps: ["Ich hüte den Goldschatz. Teilen können wir trotzdem.", "Rechne genau, dann bleibt die Gang freundlich.", "Mein Schatz? Eigentlich euer Geld. Ich rechne nur."],
    sprueche: ["Puff! Frohes Neues!", "Ein kleiner Drache, ein großer Böller.", "Ich spucke nur Funken. Versprochen."] },
  { id: "schildkroete", name: "Schildkröte", meister: "Meister Bedächtig", stil: "Stil der Schildkröte", img: "img/meister-schildkroete.svg", seite: "rezepte",
    tipps: ["Gut Ding will Weile haben. Gutes Chili auch.", "Wer langsam rührt, brennt nichts an.", "Ich bin nicht langsam. Ich bin schon im nächsten Jahr."],
    sprueche: ["Immer mit der Ruhe.", "Ich komme an. Irgendwann um Mitternacht.", "Mein Panzer ist mein Zuhause. Euer Haus ist auch okay."] },
  { id: "mantis", name: "Gottesanbeterin", meister: "Meisterin Halmine", stil: "Stil der Gottesanbeterin", img: "img/meister-mantis.svg", seite: "dienste",
    tipps: ["Erst still stehen, dann zuschlagen: so räumt man eine Küche auf.", "Zwei Scheren, null Krümel.", "Ein sauberer Schnitt spart drei Wischbewegungen."],
    sprueche: ["Ich warte. Und dann bin ich ganz schnell fertig.", "Händchen hoch, wer spült!", "Geduld ist, wenn man sich nicht bewegt und trotzdem gewinnt."] },
];
export const MASTERS = FIGUREN.filter((f) => f.meister);
export const figurById = (id) => FIGUREN.find((f) => f.id === id) || FIGUREN[0];
const pid = (n) => (n || "").toLowerCase().trim().replace(/[^a-zäöüß0-9]+/g, "-");
/** Darf diese Person die Figur haben? Reservierte Figuren nur für ihre Besitzerin. */
export const darfFigur = (f, name) => !f?.nur || f.nur === pid(name);
/** Figur-ID prüfen: reservierte Figur bei anderen Namen wird zum Panda. */
export const erlaubteFigur = (id, name) => { const f = figurById(id); return darfFigur(f, name) ? f.id : "panda"; };
export const figurImg = (id, cls = "") => `<img class="figur-ico ${cls}" src="${figurById(id).img}" alt="" width="40" height="40" loading="lazy">`;

/** Auswahl der Profilfigur als Radio-Gruppe (Name: figur). */
export function figurPicker(selected = "panda", name = "") {
  const sel = erlaubteFigur(selected, name);
  return `<fieldset class="figur-pick"><legend>Deine Figur</legend>${FIGUREN.filter((f) => darfFigur(f, name)).map((f) => `
    <label class="figur"><input class="sr" type="radio" name="figur" value="${f.id}" ${f.id === sel ? "checked" : ""}>
      <img src="${f.img}" alt="" width="48" height="48" loading="lazy"><span>${esc(f.name)}</span></label>`).join("")}</fieldset>`;
}

/** Tipp-Karte eines Meisters unten auf einer Seite; Tippen zeigt einen neuen Spruch. */
export function masterTip(page) {
  const m = MASTERS.find((f) => f.seite === page);
  if (!m) return null;
  const el = document.createElement("aside");
  el.className = "master-tip";
  let last = "";
  const next = () => { let t; do { t = pick(m.tipps); } while (t === last && m.tipps.length > 1); last = t; return t; };
  const render = () => {
    el.innerHTML = `<img class="master-img" src="${m.img}" alt="${esc(m.meister)}" width="72" height="72" loading="lazy">
      <div class="bubble"><b>${esc(m.meister)}</b><small> · ${esc(m.stil)}</small><p>${esc(next())}</p></div>`;
  };
  render();
  el.addEventListener("click", (e) => {
    render(); const img = el.querySelector(".master-img");
    img.classList.add("hop"); setTimeout(() => img.classList.remove("hop"), 500);
    burst(e.clientX, e.clientY);
  });
  return el;
}
