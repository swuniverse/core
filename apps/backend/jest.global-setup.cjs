// Specs mit Tageszeit-Logik erwarten Berliner Zeit (Europe/Berlin).
// Vor dem Start der Worker setzen, damit CI (UTC) und lokale Läufe gleich laufen.
module.exports = async () => {
  process.env.TZ = 'Europe/Berlin';
};
