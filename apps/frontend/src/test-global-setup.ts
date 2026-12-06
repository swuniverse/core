// Die Specs erwarten Berliner Zeit (die Anwendung zeigt Europe/Berlin).
// Vor dem Start der Worker setzen, damit CI (UTC) und lokale Läufe gleich laufen.
export default function setup() {
  process.env.TZ = 'Europe/Berlin';
}
