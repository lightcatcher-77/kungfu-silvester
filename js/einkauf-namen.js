// Einkaufsliste zusammenfassen (Daniel, 30.12.): Was im Laden dasselbe ist, steht nur einmal auf der Liste.
// Betrifft nur die Einkaufsliste. Rezepte, Wünsche und die Mengenberechnung bleiben unverändert.
// [Muster, Name auf der Liste, Umrechnung { Einheit: [Faktor, neue Einheit] }, nur bei diesen Gerichten]
// Umrechnungen sind Küchenmaße: 1 EL = 15 ml/g, 1 Scheibe Käse = 25 g, 1 Gurke = 400 g, 1 Scheibe Brot = 50 g, 1 Flasche Essig = 750 ml, 1 TL Salz = 12 Prisen.
const EL_G = { EL: [15, "g"], TL: [5, "g"], Prise: [0.4, "g"] };
const EL_ML = { EL: [15, "ml"], TL: [5, "ml"] };
const REGELN = [
  [/^gemüse$/, "Karotten", null, /gemüse-?sticks/i], // Gemüsesticks sind bei uns einfach Karotten
  [/^(möhren?|karotten?|mohrrüben?)$/, "Karotten", { "": [100, "g"] }],
  [/^(gurken?|salatgurken?)$/, "Gurke", { g: [1 / 400, ""] }],
  [/^brot$/, "Brot", { g: [1 / 50, "Scheiben"], Scheibe: [1, "Scheiben"] }],
  [/^toast(brot)?$/, "Toast", { g: [1 / 25, "Scheiben"], Scheibe: [1, "Scheiben"] }],
  [/^tomaten?$/, "Tomaten", { "": [100, "g"] }],
  [/^kartoffeln?$/, "Kartoffeln", { "": [100, "g"] }],
  [/^zwiebeln?$/, "Zwiebeln", { g: [1 / 80, ""] }],
  [/^(apfel|äpfel)$/, "Äpfel", { g: [1 / 150, ""] }],
  [/^bananen?$/, "Bananen", { g: [1 / 120, ""] }],
  [/^(köpfe |kopf )?(salatkopf|kopfsalat)$/, "Kopfsalat"],
  [/^(wurst-?aufschnitt|aufschnittwurst|wurst)$/, "Wurst-Aufschnitt"],
  [/^(käse|schnittkäse|käse-?aufschnitt|scheibenkäse)$/, "Käse in Scheiben", { Scheiben: [25, "g"], Scheibe: [25, "g"] }],
  [/^(rinderhack|rinderhackfleisch)$/, "Rinderhackfleisch"],
  [/^(sahne|schlagsahne)$/, "Schlagsahne", EL_ML],
  [/^butter$/, "Butter", EL_G],
  [/^zucker$/, "Zucker", EL_G],
  [/^(öl|pflanzenöl|sonnenblumenöl|rapsöl)$/, "Pflanzenöl", EL_ML],
  [/^(essig|apfelessig)$/, "Apfelessig", { EL: [15 / 750, "Flasche"], ml: [1 / 750, "Flasche"] }],
  [/^gemüsebrühe\b.*$/, "Gemüsebrühe"],
  [/^salz$/, "Salz", { Prise: [1 / 12, "TL"] }],
  [/^(schwarzer )?pfeffer$/, "Pfeffer", { TL: [12, "Prise"] }],
  [/^stern ?anis$/, "Sternanis"],
  [/^tassen$/, "Tassen Milchreis", null, /milchreis/i], // im Rezept steht nur „2 Tassen“
];

/** Zutat -> Positionen auf der Einkaufsliste: [{ name, menge, einheit }]. gerichte: Namen der Gerichte, für die sie gebraucht wird. */
export function zusammenfassen(name, menge, einheit, gerichte = []) {
  const n = String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!/[a-zäöüß]/.test(n)) return []; // Tippfehler wie „0“
  if (/^salz (und|&) pfeffer$/.test(n)) return ["Salz", "Pfeffer"].flatMap((x) => zusammenfassen(x, menge, einheit, gerichte));
  const r = REGELN.find(([re, , , nur]) => re.test(n) && (!nur || (gerichte.length && gerichte.every((g) => nur.test(g)))));
  if (!r) return [{ name, menge, einheit }];
  const [f, e] = r[2]?.[einheit] || [1, einheit];
  return [{ name: r[1], menge: menge * f, einheit: e }];
}
