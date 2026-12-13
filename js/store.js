// Datenschicht: Firestore, wenn konfiguriert, sonst Demo-Modus mit localStorage.
// Alle Daten liegen unter gruppen/<code>/<sammlung>/<dokument>.
import { firebaseConfig, appCheckSiteKey } from "./firebase-config.js";

export const FB = "https://www.gstatic.com/firebasejs/12.6.0/";
let mode = "demo";
let fs = null;     // Firestore-Funktionen
let db = null;
let group = null;
let fbApp = null;

/** Die Firebase-App (null im Demo-Modus), z. B. für die KI-Funktion. */
export function getFirebaseApp() { return fbApp; }

export function isDemo() { return mode === "demo"; }

export async function initStore(groupCode) {
  group = groupCode;
  if (!firebaseConfig) return;
  const [{ initializeApp }, auth, firestore] = await Promise.all([
    import(FB + "firebase-app.js"),
    import(FB + "firebase-auth.js"),
    import(FB + "firebase-firestore.js"),
  ]);
  const app = initializeApp(firebaseConfig);
  fbApp = app;
  if (appCheckSiteKey) {
    try {
      const { initializeAppCheck, ReCaptchaV3Provider } = await import(FB + "firebase-app-check.js");
      initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
    } catch (err) { console.warn("App Check nicht gestartet:", err); }
  }
  await mitZeitlimit(auth.signInAnonymously(auth.getAuth(app)), 15000, "Anmeldung bei Firebase");
  db = firestore.initializeFirestore(app, {
    localCache: firestore.persistentLocalCache({ tabManager: firestore.persistentMultipleTabManager() }),
  });
  fs = firestore;
  mode = "firebase";
}

function mitZeitlimit(p, ms, was) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(`${was} dauert zu lange`), { code: "timeout" })), ms))]);
}

const col = (name) => fs.collection(db, "gruppen", group, name);

// ---- Demo-Modus ----
const listeners = new Map();
const demoKey = (name) => `ks:${group}:${name}`;
function demoRead(name) {
  try { return JSON.parse(localStorage.getItem(demoKey(name))) || {}; } catch { return {}; }
}
function demoWrite(name, data) {
  try { localStorage.setItem(demoKey(name), JSON.stringify(data)); } catch {}
  (listeners.get(name) || []).forEach((cb) => cb(toList(data)));
}
const toList = (obj) => Object.entries(obj).map(([id, v]) => ({ id, ...v }));
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// Zeigt Datenbank-Fehler sichtbar oben auf der Seite an, statt dass die Seite leer bleibt.
let fehlerGezeigt = false;
export function zeigeDbFehler(err) {
  if (fehlerGezeigt) return;
  fehlerGezeigt = true;
  const code = err?.code || err?.name || "unbekannt";
  const text = code === "resource-exhausted"
    ? "Die Datenbank hat ihr Tageslimit erreicht (kostenloser Firebase-Tarif). Ab etwa 9 Uhr morgens geht es wieder."
    : code === "permission-denied"
      ? "Die Datenbank verweigert den Zugriff (Regeln oder App Check in Firebase prüfen)."
      : "Die Datenbank antwortet gerade nicht. Bitte Seite neu laden.";
  const b = document.createElement("div");
  b.className = "banner"; b.id = "db-fehler";
  b.textContent = `${text} (Fehlercode: ${code})`;
  b.style.margin = "10px 14px 0";
  const main = document.querySelector("main");
  if (main) main.before(b); else document.body.prepend(b);
}

// ---- Öffentliche API ----
/** Ruft cb bei jeder Änderung mit der ganzen Liste auf. Gibt eine Abmelde-Funktion zurück. */
export function watch(name, cb) {
  if (mode === "firebase") {
    return fs.onSnapshot(col(name), (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), (err) => {
      console.error(`Lesen von „${name}“ fehlgeschlagen`, err);
      zeigeDbFehler(err);
    });
  }
  const arr = listeners.get(name) || [];
  arr.push(cb);
  listeners.set(name, arr);
  cb(toList(demoRead(name)));
  return () => listeners.set(name, (listeners.get(name) || []).filter((f) => f !== cb));
}

export async function add(name, data) {
  const doc = { ...data, erstellt: Date.now() };
  if (mode === "firebase") return (await fs.addDoc(col(name), doc)).id;
  const all = demoRead(name); const id = newId(); all[id] = doc; demoWrite(name, all); return id;
}

/** Legt ein Dokument mit fester id an oder ergänzt es. */
/** Liest ein einzelnes Dokument (oder null). */
export async function getOne(name, id) {
  if (mode === "firebase") { const d = await fs.getDoc(fs.doc(col(name), id)); return d.exists() ? { id: d.id, ...d.data() } : null; }
  const all = demoRead(name); return all[id] ? { id, ...all[id] } : null;
}

export async function set(name, id, data) {
  if (mode === "firebase") return fs.setDoc(fs.doc(col(name), id), data, { merge: true });
  const all = demoRead(name); all[id] = { ...(all[id] || { erstellt: Date.now() }), ...data }; demoWrite(name, all);
}

export async function update(name, id, data) {
  if (mode === "firebase") return fs.updateDoc(fs.doc(col(name), id), data);
  const all = demoRead(name); all[id] = { ...all[id], ...data }; demoWrite(name, all);
}

export async function remove(name, id) {
  if (mode === "firebase") return fs.deleteDoc(fs.doc(col(name), id));
  const all = demoRead(name); delete all[id]; demoWrite(name, all);
}

/** Fügt einen Namen zu einem Listenfeld hinzu oder entfernt ihn (z. B. Stimmen). */
export async function toggleInList(name, id, field, value, on) {
  if (mode === "firebase") {
    return fs.updateDoc(fs.doc(col(name), id), { [field]: on ? fs.arrayUnion(value) : fs.arrayRemove(value) });
  }
  const all = demoRead(name); const set = new Set(all[id]?.[field] || []);
  on ? set.add(value) : set.delete(value);
  all[id] = { ...all[id], [field]: [...set] }; demoWrite(name, all);
}

/** Liest eine ganze Sammlung einmalig (ohne Live-Updates). */
export async function getList(name) {
  if (mode === "firebase") { const snap = await fs.getDocs(col(name)); return snap.docs.map((d) => ({ id: d.id, ...d.data() })); }
  return toList(demoRead(name));
}

/** Hängt ein Objekt an ein Listenfeld an (z. B. Kommentare). base: Felder, die das Dokument bekommt, falls es noch nicht existiert. */
export async function appendItem(name, id, field, item, base = {}) {
  if (mode === "firebase") return fs.setDoc(fs.doc(col(name), id), { ...base, [field]: fs.arrayUnion(item) }, { merge: true });
  const all = demoRead(name); const cur = all[id] || { erstellt: Date.now(), ...base };
  all[id] = { ...cur, [field]: [...(cur[field] || []), item] }; demoWrite(name, all);
}

/** Entfernt aus einem Listenfeld alle Objekte mit der angegebenen id. */
export async function removeItemById(name, id, field, itemId) {
  const cur = await getOne(name, id); if (!cur) return;
  const next = (cur[field] || []).filter((x) => x.id !== itemId);
  if (mode === "firebase") return fs.updateDoc(fs.doc(col(name), id), { [field]: next });
  const all = demoRead(name); all[id] = { ...all[id], [field]: next }; demoWrite(name, all);
}
