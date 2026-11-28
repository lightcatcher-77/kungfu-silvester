// Dauer-Eingabe als Stunden und Minuten (Minuten im 5er-Takt, auch tippbar). Das versteckte Feld "dauer" enthält die Gesamtminuten.
export const dauerHtml = () => `
        <div class="dur" id="dur">
          <span class="dur-title">Dauer</span>
          <div class="dur-box"><button type="button" data-step="h-" aria-label="Eine Stunde weniger">−</button><input name="dh" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="Stunden"><small>Std</small><button type="button" data-step="h+" aria-label="Eine Stunde mehr">+</button></div>
          <div class="dur-box"><button type="button" data-step="m-" aria-label="Fünf Minuten weniger">−</button><input name="dm" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="Minuten"><small>Min</small><button type="button" data-step="m+" aria-label="Fünf Minuten mehr">+</button></div>
          <input type="hidden" name="dauer">
        </div>`;

  export function wireDuration(f, total) {
  const box = f.querySelector("#dur");
  const h = f.dh, m = f.dm;
  const set = (t) => { t = Math.max(0, Math.min(24 * 60, Math.round(t / 5) * 5)); h.value = Math.floor(t / 60); m.value = String(t % 60).padStart(2, "0"); f.dauer.value = t; };
  const read = () => (parseInt(h.value, 10) || 0) * 60 + (parseInt(m.value, 10) || 0);
  set(total);
  for (const el of [h, m]) {
    el.addEventListener("input", () => { el.value = el.value.replace(/\D/g, ""); f.dauer.value = read(); });
    el.addEventListener("change", () => set(read()));
    el.addEventListener("focus", () => el.select());
  }
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]"); if (!b) return;
    const d = { "h-": -60, "h+": 60, "m-": -5, "m+": 5 }[b.dataset.step];
    set(read() + d);
  });
  f.addEventListener("submit", () => set(read()), true);
}

