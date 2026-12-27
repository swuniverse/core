import { Link } from 'react-router-dom';
import {
  InfoSection,
  PublicInfoLayout,
} from '../components/legal/PublicInfoLayout';
import { t } from '../lib/i18n';

export function ImprintPage() {
  return (
    <PublicInfoLayout title={t('Impressum')} eyebrow={t('RECHTLICHE INFORMATIONEN')}>
      <InfoSection title={t('Angaben gemäß § 5 DDG')}>
        <address className="not-italic">
          Tobias Mundinger
          <br />
          Buchenstraße 17
          <br />
          71287 Weissach
          <br />
          {t('Deutschland')}
        </address>
      </InfoSection>

      <InfoSection title={t('Kontakt')}>
        <p>
          {t('E-Mail')}: <a className="text-swu-primary hover:text-swu-accent" href="mailto:info@swuniverse.net">info@swuniverse.net</a>
        </p>
      </InfoSection>

      <InfoSection title={t('Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV')}>
        <address className="not-italic">
          {t('Tobias Mundinger, Anschrift wie oben')}
        </address>
      </InfoSection>

      <InfoSection title={t('Hinweis')}>
        <p>
          {t('Star Wars Universe ist ein Fan-Projekt und nicht profitorientiert. Das Spiel ist von Star Trek Universe inspiriert, wird aber unabhängig davon betrieben und steht in keiner Verbindung zu dessen Betreibern. Ergänzend gelten die folgenden Copyright- und Markenhinweise.')}
        </p>
      </InfoSection>

      <InfoSection title={t('Copyright und Markenhinweise')}>
        <p>
          {t('Star Wars sowie die zugehörigen Namen, Figuren und Kennzeichen sind eingetragene Marken beziehungsweise Eigentum von Lucasfilm Ltd. und The Walt Disney Company. Dieses nicht kommerzielle Fan-Projekt steht in keiner Verbindung zu Lucasfilm Ltd. oder The Walt Disney Company und wird von diesen weder betrieben noch unterstützt. Eine Verletzung von Urheber- oder Markenrechten ist nicht beabsichtigt.')}
        </p>
        <p>
          {t('© 2026 – heute, SWUniverse-Team')}
        </p>
      </InfoSection>

      <InfoSection title={t('Haftung für Links')}>
        <p>
          {t('Für die Inhalte verlinkter externer Seiten sind ausschließlich deren Betreiber verantwortlich. Werden uns Rechtsverstöße bekannt, entfernen wir die betreffenden Links umgehend.')}
        </p>
      </InfoSection>

      <InfoSection title={t('Datenschutz')}>
        <p>
          {t('Informationen zur Verarbeitung personenbezogener Daten stehen in der')}{' '}
          <Link className="text-swu-primary hover:text-swu-accent" to="/datenschutz">
            {t('Datenschutzerklärung')}
          </Link>
          .
        </p>
      </InfoSection>
    </PublicInfoLayout>
  );
}
