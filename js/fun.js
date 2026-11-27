// Lustige Extras: Sprüche, Glückskekse, Panda-Sprechblasen

export const FORTUNES = [
  "Wer zuletzt den Abwasch macht, lacht am besten. Oder gar nicht.",
  "Ein weiser Panda isst die Teigtasche, bevor sie kalt wird.",
  "Dein Bleigießen zeigt: ein Kartoffelsalat. Das Jahr wird solide.",
  "Der Weg zum Kühlschrank ist das Ziel.",
  "Wer um Mitternacht nicht anstößt, muss den Raclette-Grill putzen.",
  "Die stärkste Kampfkunst ist das Aufstehen am 1. Januar.",
  "Heute ist ein guter Tag, um jemandem den letzten Pfannkuchen zu überlassen. Morgen nicht.",
  "Der Meister sagt: Gute Vorsätze halten bis zum Brunch.",
  "Wer die Einkaufsliste abhakt, wird von der Gang verehrt.",
  "Inneren Frieden findest du zwischen Sofa und Snackschale.",
  "Ein Sektkorken fliegt nur so weit, wie du ihn lässt.",
  "Auch der längste Spieleabend beginnt mit einem Würfel.",
  "Lass die Böller sprechen, nicht die Diskussion über Spielregeln.",
  "Wer kocht, muss nicht spülen. So steht es geschrieben.",
  "Dein Glückstag: der 2. Januar. Da gibt es Reste.",
  "Der Bambus biegt sich, aber er bricht nicht. Anders als das letzte Sektglas.",
  "Im neuen Jahr wirst du einen Kung-Fu-Tritt lernen. Vermutlich gegen die Tischkante.",
  "Wahre Stärke ist, nach Mitternacht noch Wizard zu gewinnen.",
];

export const BATTLE_CRIES = ["Hai-ya!", "Hu-ah!", "Wa-taaa!", "Frohes Neues!", "Noch 'ne Teigtasche?", "Kampfpanda bereit!", "Prost!", "Kung Fu Gang forever!"];

export const COUNTDOWN_LINES = [
  "Noch genug Zeit, um Wunderkerzen zu horten.",
  "Der Panda trainiert schon für Mitternacht.",
  "Jetzt Ideen eintragen, sonst gibt's nur Dinner for One.",
  "Wer jetzt plant, chillt später.",
  "Die Raclette-Pfännchen werden schon nervös.",
];

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Kleine Sprechblase über einem Element. */
export function speech(el, text) {
  const r = el.getBoundingClientRect();
  const b = document.createElement("div");
  b.className = "speech";
  b.textContent = text;
  b.style.left = Math.max(126, Math.min(innerWidth - 126, r.left + r.width / 2)) + "px";
  b.style.top = r.top + window.scrollY - 8 + "px";
  document.body.append(b);
  setTimeout(() => b.remove(), 2200);
}

/** Leerer Zustand mit schlafendem Panda. */
export const emptyState = (text) =>
  `<div class="card empty"><img class="sleepy" src="img/panda-sleep.svg" alt="Schlafender Panda"><p>${text}</p></div>`;
