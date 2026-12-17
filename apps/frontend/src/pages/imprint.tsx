import { Link } from 'react-router-dom';
import {
  InfoSection,
  PublicInfoLayout,
} from '../components/legal/PublicInfoLayout';

export function ImprintPage() {
  return (
    <PublicInfoLayout title="Impressum" eyebrow="RECHTLICHE INFORMATIONEN">
      <InfoSection title="Angaben gemäß § 5 DDG">
        <address className="not-italic">
          Tobias Mundinger
          <br />
          Buchenstraße 17
          <br />
          71287 Weissach
          <br />
          Deutschland
        </address>
      </InfoSection>

      <InfoSection title="Kontakt">
        <p>
          E-Mail: <a className="text-swu-primary hover:text-swu-accent" href="mailto:info@swuniverse.net">info@swuniverse.net</a>
        </p>
      </InfoSection>

      <InfoSection title="Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV">
        <address className="not-italic">
          Tobias Mundinger, Anschrift wie oben
        </address>
      </InfoSection>

      <InfoSection title="Hinweis">
        <p>
          Star Wars Universe ist ein Fan-Projekt und nicht profitorientiert. Das Spiel ist
          von Star Trek Universe inspiriert, wird aber unabhängig davon betrieben und steht
          in keiner Verbindung zu dessen Betreibern. Ergänzend gelten die folgenden
          Copyright- und Markenhinweise.
        </p>
      </InfoSection>

      <InfoSection title="Copyright und Markenhinweise">
        <p>
          Star Wars sowie die zugehörigen Namen, Figuren und Kennzeichen sind eingetragene
          Marken beziehungsweise Eigentum von Lucasfilm Ltd. und The Walt Disney Company.
          Dieses nicht kommerzielle Fan-Projekt steht in keiner Verbindung zu Lucasfilm
          Ltd. oder The Walt Disney Company und wird von diesen weder betrieben noch
          unterstützt. Eine Verletzung von Urheber- oder Markenrechten ist nicht
          beabsichtigt.
        </p>
        <p>
          © 2026 – heute,
          SWUniverse-Team
        </p>
      </InfoSection>

      <InfoSection title="Haftung für Links">
        <p>
          Für die Inhalte verlinkter externer Seiten sind ausschließlich deren Betreiber
          verantwortlich. Werden uns Rechtsverstöße bekannt, entfernen wir die
          betreffenden Links umgehend.
        </p>
      </InfoSection>

      <InfoSection title="Datenschutz">
        <p>
          Informationen zur Verarbeitung personenbezogener Daten stehen in der{' '}
          <Link className="text-swu-primary hover:text-swu-accent" to="/datenschutz">
            Datenschutzerklärung
          </Link>
          .
        </p>
      </InfoSection>
    </PublicInfoLayout>
  );
}
