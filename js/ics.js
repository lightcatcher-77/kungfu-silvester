// Kalender-Export (.ics) für Apple/Google/Outlook-Kalender. Wird im Browser erzeugt, die Daten verlassen die Seite nicht.
import { getList } from "./store.js";
import { mealsForDay } from "./food.js";
import { diensteFuerTag, kochBloecke } from "./dienste.js";
import { DAYS } from "./util.js";

const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const toMin = (z) => { const [h, m] = z.split(":").map(Number); return (h < 3 ? h + 24 : h) * 60 + m; };
// Lokale Zeit ohne Zeitzone ("schwebend"): erscheint auf jedem Gerät zur gleichen Uhrzeit
function stamp(tag, min) {
  const [y, mo, d] = tag.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, 0, min, 0));
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`;
}
function dayStamp(tag, plus = 0) {
  const [y, mo, d] = tag.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + plus));
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`;
}
function fold(line) {
  const out = []; let cur = "";
  for (const ch of line) { if (new TextEncoder().encode(cur + ch).length > 73) { out.push(cur); cur = " " + ch; } else cur += ch; }
  out.push(cur); return out.join("\r\n");
}

/** opts: { programm, mahlzeiten, dienste: "alle"|"meine"|"keine", zeiten: bool }; me: Name der Person */
export async function buildIcs(opts, me) {
  const [programm, stored, rezepte] = await Promise.all([getList("programm"), getList("mahlzeiten"), getList("rezepte")]);
  const ev = [];
  const add = (uid, titel, tag, start, dur, extra = {}) => ev.push({ uid, titel, tag, start, dur, ...extra });
  if (opts.programm) for (const p of programm) {
    if (!p.tag || !p.titel) continue;
    const lines = [p.beschreibung, p.verantwortlich && `Verantwortlich: ${p.verantwortlich}`, p.mitbringen?.length && `Mitbringen: ${p.mitbringen.join(", ")}`].filter(Boolean).join("\n");
    if (p.zeit) add("prog-" + p.id, p.titel, p.tag, toMin(p.zeit), Math.max(Number(p.dauer) || 60, 15), { beschr: lines });
    else add("prog-" + p.id, p.titel, p.tag, null, 0, { beschr: lines });
  }
  for (const d of DAYS) {
    if (opts.mahlzeiten) for (const m of mealsForDay(d.id, stored)) {
      if (!m.zeit) continue;
      add("meal-" + m.id, `${m.art}${m.gericht ? ": " + m.gericht : ""}`, d.id, toMin(m.zeit), 60, { beschr: (m.koeche || []).length ? "Köche: " + m.koeche.join(", ") : "" });
    }
    if (opts.dienste !== "keine") for (const x of diensteFuerTag(d.id, stored)) {
      const alle = [...x.namen, ...x.helfer];
      if (!x.zeit || !alle.length) continue;
      if (opts.dienste === "meine" && !alle.includes(me)) continue;
      add(`dienst-${d.id}-${x.id}`, `Dienst: ${x.name}`, d.id, x.start, x.dauer, { beschr: "Dabei: " + alle.join(", ") });
    }
    if (opts.zeiten) for (const k of kochBloecke(d.id, stored, rezepte)) {
      if (opts.dienste === "meine" && !k.namen.includes(me)) continue;
      add(`koch-${d.id}-${k.art}`, `Kochen: ${k.gericht || k.art}`, d.id, k.start, k.dauer, { beschr: `${k.kochen} Min Zubereitung plus Puffer. Köche: ${k.namen.join(", ")}` });
    }
  }
  const now = new Date(); const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kungfu Gang Silvester//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Kungfu Gang Silvester", "X-WR-TIMEZONE:Europe/Berlin"];
  for (const e of ev) {
    out.push("BEGIN:VEVENT", `UID:${e.uid}@kungfu-silvester`, `DTSTAMP:${dtstamp}`, `SUMMARY:${esc(e.titel)}`);
    if (e.start == null) out.push(`DTSTART;VALUE=DATE:${dayStamp(e.tag)}`, `DTEND;VALUE=DATE:${dayStamp(e.tag, 1)}`);
    else out.push(`DTSTART:${stamp(e.tag, e.start)}`, `DTEND:${stamp(e.tag, e.start + e.dur)}`);
    if (e.beschr) out.push(`DESCRIPTION:${esc(e.beschr)}`);
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return { text: out.map(fold).join("\r\n") + "\r\n", count: ev.length };
}

export async function downloadIcs(opts, me) {
  const { text, count } = await buildIcs(opts, me);
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = "kungfu-silvester.ics"; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return count;
}
