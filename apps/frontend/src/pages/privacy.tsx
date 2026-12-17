import { useState } from 'react';
import { isAnalyticsOptedOut, setAnalyticsOptOut } from '../lib/analytics';
import {
  InfoSection,
  OperatorPlaceholder,
  PublicInfoLayout,
} from '../components/legal/PublicInfoLayout';

function AnalyticsOptOutToggle() {
  const [optedOut, setOptedOut] = useState(isAnalyticsOptedOut);
  return (
    <div className="space-y-2">
      <p>
        Status: {optedOut ? 'Statistik ist für diesen Browser deaktiviert.' : 'Statistik ist aktiv.'}
      </p>
      <button
        type="button"
        className="swu-btn swu-btn--primary"
        onClick={() => {
          setAnalyticsOptOut(!optedOut);
          setOptedOut(!optedOut);
        }}
      >
        {optedOut ? 'Statistik aktivieren' : 'Statistik deaktivieren'}
      </button>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <PublicInfoLayout title="Datenschutzerklärung" eyebrow="DATENSCHUTZ">
      <p className="border border-amber-400/50 bg-amber-400/10 p-3 text-amber-100">
        Die hervorgehobenen Betreiberangaben sind Platzhalter und müssen vor einem
        öffentlichen Betrieb ersetzt werden.
      </p>

      <InfoSection title="1. Verantwortlicher">
        <p>
          Tobias Mundinger, Buchenstraße 17, 71287 Weissach, Deutschland
          <br />
          Kontakt: info@swuniverse.net
        </p>
      </InfoSection>

      <InfoSection title="2. Verarbeitete Daten">
        <p>
          Wir verarbeiten die bei der Registrierung angegebenen Kontodaten einschließlich
          Benutzername und E-Mail-Adresse, Authentifizierungs- und Sicherheitshinweise,
          den im Spiel erzeugten Spielstand, Nachrichten und sonstige freiwillig
          eingestellte Inhalte sowie die letzte Aktivität. Beim Zugriff können Server-Logs
          mit IP-Adresse, Zeitpunkt, aufgerufener Ressource, Browserkennung und
          Fehlerangaben entstehen.
        </p>
      </InfoSection>

      <InfoSection title="3. Zwecke und Rechtsgrundlagen">
        <p>
          Die Datenverarbeitung dient der Einrichtung und Durchführung des Spielkontos,
          der Bereitstellung der persistenten Spielwelt, der Kommunikation zwischen
          Spielern, der technischen Sicherheit und Fehleranalyse sowie der Bearbeitung
          von Supportanfragen. Rechtsgrundlagen sind insbesondere Art. 6 Abs. 1 lit. b
          DSGVO für die Bereitstellung des Spiels und Art. 6 Abs. 1 lit. f DSGVO für
          Betriebssicherheit und Missbrauchsprävention. Soweit eine Einwilligung eingeholt
          wird, beruht die Verarbeitung auf Art. 6 Abs. 1 lit. a DSGVO.
        </p>
      </InfoSection>

      <InfoSection title="4. Speicherdauer und Inaktivitätslöschung">
        <p>
          Kontodaten und Spielstände werden grundsätzlich für die Dauer des Spielkontos
          gespeichert. Inaktive und unbestätigte Konten werden nach den geltenden Fristen
          und vorheriger Ankündigung automatisch gelöscht. Server-Logs
          werden nur so lange aufbewahrt, wie dies für Sicherheit und Fehleranalyse
          erforderlich ist. Gesetzliche Aufbewahrungspflichten bleiben unberührt.
        </p>
      </InfoSection>

      <InfoSection title="5. E-Mail-Versand">
        <p>
          E-Mails werden für E-Mail-Bestätigung, Passwort-Wiederherstellung sowie
          Sicherheits- und Kontohinweise versandt. Nachrichtenbenachrichtigungen
          berücksichtigen die persönlichen Einstellungen. Eine
          werbliche Nutzung erfolgt nicht ohne gesonderte Einwilligung.
        </p>
      </InfoSection>

      <InfoSection title="6. Webanalyse mit Matomo">
        <p>
          Zur Reichweitenmessung und Verbesserung des Spiels nutzen wir Matomo. Matomo
          läuft auf unserem eigenen Server; die Daten werden nicht an Dritte
          weitergegeben. Matomo setzt bei uns keine Cookies. Die IP-Adresse wird vor der
          Speicherung um zwei Bytes gekürzt, sodass kein Rückschluss auf einzelne Personen
          möglich ist. Erfasst werden die gekürzte IP-Adresse, aufgerufene Seiten,
          Zeitpunkt des Aufrufs, die zuvor besuchte Seite, Browser und Betriebssystem,
          Bildschirmauflösung und Spracheinstellung.
        </p>
        <p>
          Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse
          liegt in der Analyse und Verbesserung des Angebots. Die Rohdaten werden nach{' '}
          <OperatorPlaceholder>[[BETREIBER: Löschfrist Rohdaten]]</OperatorPlaceholder>{' '}
          gelöscht. Ist im Browser „Do Not Track“ aktiviert, wird nichts erfasst. Darüber
          hinaus kann der Erfassung hier widersprochen werden; die Entscheidung wird im
          lokalen Speicher dieses Browsers abgelegt.
        </p>
        <AnalyticsOptOutToggle />
      </InfoSection>

      <InfoSection title="7. Empfänger und Übermittlung">
        <p>
          Daten werden nicht verkauft. Technische Dienstleister erhalten Daten nur,
          soweit dies für Hosting, Mailversand oder Betrieb notwendig und rechtlich
          abgesichert ist. Die Webanalyse mit Matomo erfolgt auf unserem eigenen Server. Eine Übermittlung an Behörden erfolgt nur bei gesetzlicher
          Verpflichtung.
        </p>
      </InfoSection>

      <InfoSection title="8. Rechte betroffener Personen">
        <p>
          Betroffene Personen haben nach Maßgabe der DSGVO das Recht auf Auskunft,
          Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit
          und Widerspruch. Eine Einwilligung kann jederzeit mit Wirkung für die Zukunft
          widerrufen werden. Außerdem besteht ein Beschwerderecht bei einer zuständigen
          Datenschutzaufsichtsbehörde. Anfragen können an die oben genannte Kontaktadresse
          gerichtet werden.
        </p>
      </InfoSection>
    </PublicInfoLayout>
  );
}
