// Kleines Feuerwerk auf einem Canvas. Respektiert "Bewegung reduzieren".
const canvas = document.getElementById("fireworks");
const ctx = canvas.getContext("2d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const colors = ["#f5c542", "#ffde7a", "#ff4d63", "#d7263d", "#ffffff", "#7fd38b"];
let parts = [];
let running = false;
let auto = null;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener("resize", resize);
resize();

export function burst(x = Math.random() * innerWidth, y = innerHeight * (0.15 + Math.random() * 0.3)) {
  if (reduce) return;
  const c = colors[Math.floor(Math.random() * colors.length)];
  const n = 50 + Math.floor(Math.random() * 30);
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n, sp = 1.5 + Math.random() * 3;
    parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c });
  }
  if (!running) { running = true; requestAnimationFrame(loop); }
}

function loop() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (const p of parts) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.04; p.vx *= 0.99; p.life -= 0.012;
    ctx.globalAlpha = Math.max(p.life, 0);
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
  }
  parts = parts.filter((p) => p.life > 0);
  if (parts.length) requestAnimationFrame(loop); else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}

/** party=true: Dauerfeuerwerk (Mitternacht), sonst gelegentlich ein Funke. */
export function startFireworks(party) {
  clearInterval(auto);
  auto = setInterval(() => { if (!document.hidden) burst(); }, party ? 700 : 9000);
  if (party) for (let i = 0; i < 4; i++) setTimeout(burst, i * 250);
}
