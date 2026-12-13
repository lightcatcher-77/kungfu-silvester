// Konfiguration aus der Firebase-Konsole. Sie ist nicht geheim: Der Schutz der Daten
// passiert über die Firestore-Regeln (siehe firestore.rules) und den geheimen Gruppen-Code im Link.
export const firebaseConfig = {
  apiKey: "AIzaSyDka46126qFofXs_0teWrCUtlDuzXJFwA4",
  authDomain: "kung-fu-silvester-2dab5.firebaseapp.com",
  projectId: "kung-fu-silvester-2dab5",
  storageBucket: "kung-fu-silvester-2dab5.firebasestorage.app",
  messagingSenderId: "983306467905",
  appId: "1:983306467905:web:5e217a84edd39426d524c0",
};

// Optional: reCAPTCHA-v3-Websiteschlüssel für Firebase App Check (schützt die KI vor Missbrauch).
// Leer lassen, solange App Check für Firebase AI Logic nicht erzwungen wird.
export const appCheckSiteKey = "";
