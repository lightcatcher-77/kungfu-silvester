// Versteckte Easter Eggs rund um den Kung-Fu-Panda. Alles eigene Ideen und Sprüche.
import { burst } from "./fireworks.js";
import { toast, ls } from "./util.js";
import { speech, pick } from "./fun.js";

const EGGS = {
  kungfu: "Kung-Fu-Modus",
  bambus: "Bambus-Regen",
  wirbel: "Geheimer Wirbeltritt",
  goldkeks: "Goldener Glückskeks",
  teigtasche: "Teigtaschen-Sturm",
  versteck: "Versteck-Panda",
  mitternacht: "Mitternachts-Feuerwerk",
  meister: "Meister-Gruß",
  dojo: "Dojo-Runde",
};
const TOTAL = Object.keys(EGGS).length;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function eggCount() {
  let got = [];
  try { got = JSON.parse(ls.get("ks:eggs") || "[]"); } catch {}
  return { got: got.length, total: TOTAL };
}

export const foundEgg = (key) => found(key);
function found(key) {
  let got = [];
  try { got = JSON.parse(ls.get("ks:eggs") || "[]"); } catch {}
  const isNew = !got.includes(key);
  if (isNew) { got.push(key); ls.set("ks:eggs", JSON.stringify(got)); }
  const msg = `${EGGS[key]}! Easter Egg ${got.length} von ${TOTAL}`;
  setTimeout(() => toast(got.length === TOTAL && isNew ? "Alle Easter Eggs gefunden. Du bist jetzt Großmeister der Gang!" : msg), 300);
  if (got.length === TOTAL && isNew && !calm) for (let i = 0; i < 8; i++) setTimeout(() => burst(), i * 250);
}

/** Lässt Bilder von oben herunterregnen. */
function rain(src, n = 24, cls = "") {
  if (calm) return;
  for (let i = 0; i < n; i++) {
    const d = document.createElement("img");
    d.src = src; d.alt = ""; d.className = "egg-rain " + cls;
    d.style.left = Math.random() * 100 + "vw";
    d.style.animationDuration = 1.8 + Math.random() * 1.6 + "s";
    d.style.animationDelay = Math.random() * 0.8 + "s";
    d.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg");
    document.body.append(d);
    setTimeout(() => d.remove(), 4500);
  }
}

// 1) Fünfmal schnell aufs Panda-Logo tippen: Kung-Fu-Modus
function kungfuMode() {
  found("kungfu");
  if (calm) return;
  document.body.classList.add("kungfu-mode");
  const p = document.createElement("img");
  p.src = "img/panda-kick.svg"; p.alt = ""; p.className = "flying-panda";
  document.body.append(p);
  setTimeout(() => { p.remove(); document.body.classList.remove("kungfu-mode"); }, 2200);
}

// 2) "panda" tippen oder den Meister-Code (↑↑↓↓←→←→BA): Bambus-Regen
const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

// 6) Versteck-Panda: guckt einmal pro Sitzung nach einer Weile unten rechts hervor
function peek() {
  if (sessionStorage.getItem("ks:peek")) return;
  sessionStorage.setItem("ks:peek", "1");
  const p = document.createElement("button");
  p.type = "button"; p.className = "peek-panda"; p.setAttribute("aria-label", "Versteckter Panda");
  p.innerHTML = '<img src="img/panda.svg" alt="">';
  document.body.append(p);
  requestAnimationFrame(() => p.classList.add("show"));
  const gone = setTimeout(() => { p.classList.remove("show"); setTimeout(() => p.remove(), 600); }, 9000);
  p.addEventListener("click", () => {
    clearTimeout(gone);
    speech(p, pick(["Ich war nie hier!", "Psst, ich trainiere Tarnung.", "Mist, entdeckt!"]));
    found("versteck");
    p.classList.remove("show"); setTimeout(() => p.remove(), 600);
  });
}

export function initEggs() {
  // Logo-Tipps zählen
  let taps = [];
  document.querySelector(".brand img")?.addEventListener("click", () => {
    const now = Date.now();
    taps = taps.filter((t) => now - t < 2500); taps.push(now);
    if (taps.length >= 5) { taps = []; kungfuMode(); }
  });

  // Tastatur: Wort "panda" oder Meister-Code
  let typed = "", seq = [];
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea, select")) return;
    seq = [...seq, e.key].slice(-CODE.length);
    if (seq.join() === CODE.join()) { seq = []; rain("img/bamboo.svg", 18, "bamboo"); found("bambus"); }
    if (e.key.length === 1) {
      typed = (typed + e.key.toLowerCase()).slice(-5);
      if (typed === "panda") { typed = ""; rain("img/bamboo.svg", 18, "bamboo"); found("bambus"); }
    }
  });

  // Langes Drücken auf das Maskottchen: Wirbeltritt
  let press;
  document.addEventListener("pointerdown", (e) => {
    const m = e.target.closest(".hero .mascot");
    if (!m) return;
    press = setTimeout(() => {
      m._longPress = true;
      m.classList.remove("kick", "spin"); void m.offsetWidth; m.classList.add("spin");
      speech(m, "Wirbeltritt des Bambusmeisters!");
      const r = m.getBoundingClientRect();
      if (!calm) for (let i = 0; i < 3; i++) setTimeout(() => burst(r.left + r.width / 2, r.top + r.height / 2), i * 200);
      found("wirbel");
    }, 800);
  });
  document.addEventListener("click", (e) => {
    const m = e.target.closest(".hero .mascot");
    if (m?._longPress) { m._longPress = false; e.stopPropagation(); }
  }, true);
  document.addEventListener("contextmenu", (e) => { if (e.target.closest(".hero .mascot")) e.preventDefault(); });
  ["pointerup", "pointercancel"].forEach((t) => document.addEventListener(t, () => clearTimeout(press)));

  // Glückskeks siebenmal knacken: goldener Keks
  let cracks = 0;
  document.addEventListener("click", (e) => {
    if (e.target.closest("#crack")) {
      cracks++;
      if (cracks === 7) {
        cracks = 0;
        const card = document.querySelector("#fortune");
        card?.classList.add("golden");
        const f = document.querySelector("#fortune-text");
        if (f) f.textContent = pick([
          "Goldener Keks! Du darfst dir heute das Programm für eine Stunde aussuchen.",
          "Goldener Keks! Wer ihn findet, muss heute nicht abtrocknen.",
          "Goldener Keks! Dein Kung-Fu ist stark, dein Hunger noch stärker.",
        ]);
        found("goldkeks");
      }
    }
    // Mitternacht: in der ersten halben Stunde 2027 knallt jeder Tipp
    const now = Date.now(), ny = Date.UTC(2026, 11, 31, 23, 0); // 00:00 Uhr deutscher Zeit
    if (now >= ny && now < ny + 30 * 60000 && !calm) {
      burst(e.clientX, e.clientY);
      if (!sessionStorage.getItem("ks:mn")) { sessionStorage.setItem("ks:mn", "1"); found("mitternacht"); }
    }
  });

  // Rezeptsuche nach Teigtaschen
  document.addEventListener("input", (e) => {
    if (e.target.id !== "q") return;
    const v = e.target.value.toLowerCase();
    if (/teigtasche|dumpling|jiaozi|gyoza/.test(v) && !e.target.dataset.egg) {
      e.target.dataset.egg = "1"; rain("img/dumpling.svg", 22, "dumpling"); found("teigtasche");
    }
  });

  // Versteck-Panda nach 40 Sekunden
  setTimeout(peek, 40000);

  // Konsole für Neugierige
  console.log("%c  (o)(o)\n ( •ᴥ• )  Hai-ya! Du hast die Konsole gefunden.\n  /   \\   Meister-Gruß freigeschaltet: tippe kungfuGruss() ein.", "color:#f5c542;font:bold 14px monospace");
  window.kungfuGruss = () => { found("meister"); rain("img/panda.svg", 14, "dumpling"); return "Verbeugung angenommen. Die Gang grüßt zurück!"; };
}
