// Erzeugt die Live-Abo-Dateien (.ics) aus Firestore. Läuft im GitHub-Job (siehe .github/workflows/kalender-abo.yml).
// Braucht nur das Secret KS_GROUP (Gruppen-Code aus dem geheimen Link). Ablage: ics/<geheimer-ordner>/<person>.ics
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { buildIcsFrom } from "../js/ics-core.js";
import { firebaseConfig as cfg } from "../js/firebase-config.js";

const group = process.env.KS_GROUP;
if (!group || group.length < 12) { console.log("KS_GROUP fehlt, nichts zu tun."); process.exit(0); }

// Anonyme Anmeldung wie in der Seite, dann lesen mit den normalen Firestore-Regeln
const auth = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.apiKey}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }),
}).then((r) => r.json());
if (!auth.idToken) { console.error("Anmeldung fehlgeschlagen", JSON.stringify(auth).slice(0, 200)); process.exit(1); }

const val = (v) => {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)]));
  return null;
};
async function list(col) {
  const out = []; let token = "";
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/gruppen/${encodeURIComponent(group)}/${col}?pageSize=300${token ? "&pageToken=" + token : ""}`;
    const res = await fetch(url, { headers: { authorization: "Bearer " + auth.idToken } });
    if (!res.ok) { console.error(col, res.status, (await res.text()).slice(0, 200)); process.exit(1); }
    const j = await res.json();
    for (const d of j.documents || []) out.push({ id: d.name.split("/").pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, val(v)])) });
    token = j.nextPageToken || "";
  } while (token);
  return out;
}
const [programm, stored, rezepte, leute] = await Promise.all([list("programm"), list("mahlzeiten"), list("rezepte"), list("leute")]);
const data = { programm, stored, rezepte };

const slug = (n) => (n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "person";
const token = createHash("sha256").update("ks-ics:" + group).digest("hex").slice(0, 24);
const dir = `ics/${token}`;
mkdirSync(dir, { recursive: true });

// Nur schreiben, wenn sich der Inhalt geändert hat (sonst gäbe es jedes Mal einen neuen Commit)
function write(file, opts, me) {
  const probe = buildIcsFrom(data, opts, me, { stamp: "20000101T000000Z", seq: 0 }).text;
  const hash = createHash("sha256").update(probe).digest("hex").slice(0, 16);
  const path = `${dir}/${file}`;
  if (existsSync(path) && readFileSync(path, "utf8").includes("X-KS-HASH:" + hash)) return false;
  const now = new Date(); const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getUTCFullYear()}${p2(now.getUTCMonth() + 1)}${p2(now.getUTCDate())}T${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}00Z`;
  const seq = Math.floor((now - new Date("2026-11-01")) / 60000);
  const text = buildIcsFrom(data, opts, me, { stamp, seq }).text.replace("END:VCALENDAR", `X-KS-HASH:${hash}\r\nEND:VCALENDAR`);
  writeFileSync(path, text);
  return true;
}
let n = 0;
// alle: Programm, Mahlzeiten, alle Dienste und Zeiten
if (write("alle.ics", { programm: true, mahlzeiten: true, dienste: "alle", zeiten: true }, "")) n++;
for (const p of leute.filter((x) => x.name)) {
  if (write(`${slug(p.name)}.ics`, { programm: true, mahlzeiten: false, dienste: "meine", zeiten: true }, p.name)) n++;
}
console.log(`Fertig, ${n} Dateien geändert, Ordner ${dir}`);
