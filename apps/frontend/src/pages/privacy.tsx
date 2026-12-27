import { useState } from 'react';
import { isAnalyticsOptedOut, setAnalyticsOptOut } from '../lib/analytics';
import {
  InfoSection,
  PublicInfoLayout,
} from '../components/legal/PublicInfoLayout';
import { t } from '../lib/i18n';

function AnalyticsOptOutToggle() {
  const [optedOut, setOptedOut] = useState(isAnalyticsOptedOut);
  return (
    <div className="space-y-2">
      <p>
        {t('Status:')} {optedOut ? t('Statistik ist für diesen Browser deaktiviert.') : t('Statistik ist aktiv.')}
      </p>
      <button
        type="button"
        className="swu-btn swu-btn--primary"
        onClick={() => {
          setAnalyticsOptOut(!optedOut);
          setOptedOut(!optedOut);
        }}
      >
        {optedOut ? t('Statistik aktivieren') : t('Statistik deaktivieren')}
      </button>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <PublicInfoLayout title={t('Datenschutzerklärung')} eyebrow={t('DATENSCHUTZ')}>
      <InfoSection title={t('1. Verantwortlicher')}>
        <p>
          {t('Tobias Mundinger, Buchenstraße 17, 71287 Weissach, Deutschland')}
          <br />
          {t('Kontakt: info@swuniverse.net')}
        </p>
      </InfoSection>

      <InfoSection title={t('2. Verarbeitete Daten')}>
        <p>
          {t('Wir verarbeiten die bei der Registrierung angegebenen Kontodaten einschließlich Benutzername und E-Mail-Adresse, Authentifizierungs- und Sicherheitshinweise, den im Spiel erzeugten Spielstand, Nachrichten und sonstige freiwillig eingestellte Inhalte sowie die letzte Aktivität. Beim Zugriff können Server-Logs mit IP-Adresse, Zeitpunkt, aufgerufener Ressource, Browserkennung und Fehlerangaben entstehen.')}
        </p>
      </InfoSection>

      <InfoSection title={t('3. Zwecke und Rechtsgrundlagen')}>
        <p>
          {t('Die Datenverarbeitung dient der Einrichtung und Durchführung des Spielkontos, der Bereitstellung der persistenten Spielwelt, der Kommunikation zwischen Spielern, der technischen Sicherheit und Fehleranalyse sowie der Bearbeitung von Supportanfragen. Rechtsgrundlagen sind insbesondere Art. 6 Abs. 1 lit. b DSGVO für die Bereitstellung des Spiels und Art. 6 Abs. 1 lit. f DSGVO für Betriebssicherheit und Missbrauchsprävention. Soweit eine Einwilligung eingeholt wird, beruht die Verarbeitung auf Art. 6 Abs. 1 lit. a DSGVO.')}
        </p>
      </InfoSection>

      <InfoSection title={t('4. Speicherdauer und Inaktivitätslöschung')}>
        <p>
          {t('Kontodaten und Spielstände werden grundsätzlich für die Dauer des Spielkontos gespeichert. Inaktive und unbestätigte Konten werden nach den geltenden Fristen und vorheriger Ankündigung automatisch gelöscht. Server-Logs werden nur so lange aufbewahrt, wie dies für Sicherheit und Fehleranalyse erforderlich ist. Gesetzliche Aufbewahrungspflichten bleiben unberührt.')}
        </p>
      </InfoSection>

      <InfoSection title={t('5. E-Mail-Versand')}>
        <p>
          {t('E-Mails werden für E-Mail-Bestätigung, Passwort-Wiederherstellung sowie Sicherheits- und Kontohinweise versandt. Nachrichtenbenachrichtigungen berücksichtigen die persönlichen Einstellungen. Eine werbliche Nutzung erfolgt nicht ohne gesonderte Einwilligung.')}
        </p>
      </InfoSection>

      <InfoSection title={t('6. Webanalyse mit Matomo')}>
        <p>
          {t('Zur Reichweitenmessung und Verbesserung des Spiels nutzen wir Matomo. Matomo läuft auf unserem eigenen Server; die Daten werden nicht an Dritte weitergegeben. Matomo setzt bei uns keine Cookies. Die IP-Adresse wird vor der Speicherung um zwei Bytes gekürzt, sodass kein Rückschluss auf einzelne Personen möglich ist. Erfasst werden die gekürzte IP-Adresse, aufgerufene Seiten, Zeitpunkt des Aufrufs, die zuvor besuchte Seite, Browser und Betriebssystem, Bildschirmauflösung und Spracheinstellung.')}
        </p>
        <p>
          {t('Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse liegt in der Analyse und Verbesserung des Angebots. Die Rohdaten werden nach 180 Tagen gelöscht. Ist im Browser „Do Not Track“ aktiviert, wird nichts erfasst. Darüber hinaus kann der Erfassung hier widersprochen werden; die Entscheidung wird im lokalen Speicher dieses Browsers abgelegt.')}
        </p>
        <AnalyticsOptOutToggle />
      </InfoSection>

      <InfoSection title={t('7. Empfänger und Übermittlung')}>
        <p>
          {t('Daten werden nicht verkauft. Technische Dienstleister erhalten Daten nur, soweit dies für Hosting, Mailversand oder Betrieb notwendig und rechtlich abgesichert ist. Die Webanalyse mit Matomo erfolgt auf unserem eigenen Server. Eine Übermittlung an Behörden erfolgt nur bei gesetzlicher Verpflichtung.')}
        </p>
      </InfoSection>

      <InfoSection title={t('8. Rechte betroffener Personen')}>
        <p>
          {t('Betroffene Personen haben nach Maßgabe der DSGVO das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Eine Einwilligung kann jederzeit mit Wirkung für die Zukunft widerrufen werden. Außerdem besteht ein Beschwerderecht bei einer zuständigen Datenschutzaufsichtsbehörde. Anfragen können an die oben genannte Kontaktadresse gerichtet werden.')}
        </p>
      </InfoSection>
    </PublicInfoLayout>
  );
}
