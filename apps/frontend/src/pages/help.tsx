import { InfoSection, PublicInfoLayout } from '../components/legal/PublicInfoLayout';
import { DISCORD_URL, WIKI_URL } from '../lib/external-links';
import { t } from '../lib/i18n';

export function HelpPage() {
  return (
    <PublicInfoLayout title={t('Hilfe')} eyebrow={t('ERSTE SCHRITTE')}>
      <p>
        {t('Du brauchst Hilfe? Keine Panik. Diese Kurzanleitung führt durch die wichtigsten Spielbereiche. Ausführliche Daten und Tipps findest du im')}{' '}
        <a className="text-swu-accent underline" href={WIKI_URL} target="_blank" rel="noopener noreferrer">
          {t('Wiki')}
        </a>{' '}
        {t('und Unterstützung aus der Community im')}{' '}
        <a className="text-swu-accent underline" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
          {t('Discord')}
        </a>.
      </p>

      <InfoSection title={t('1. Registrierung und Fraktion')}>
        <p>
          {t('Lege ein Konto an, wähle ein sicheres Passwort und entscheide dich für die Rebellenallianz oder das Galaktische Imperium. Deine Fraktion bestimmt deine Seite im galaktischen Konflikt.')}
        </p>
      </InfoSection>

      <InfoSection title={t('2. Heimatwelt beanspruchen')}>
        <p>
          {t('Nach dem ersten Login führt dich die Heimatwelt-Auswahl zu deiner ersten Kolonie. Prüfe Standort und Planetenklasse und beanspruche anschließend die Welt.')}
        </p>
      </InfoSection>

      <InfoSection title={t('3. Kolonie entwickeln')}>
        <p>
          {t('Baue Energieversorgung, Lager und Produktionsgebäude auf geeigneten Feldern. Behalte Energie, Bevölkerung, Arbeiter und Waren im Blick. Mehrmals am Tag rechnet der Haupttick Produktion und Forschung weiter.')}
        </p>
      </InfoSection>

      <InfoSection title={t('4. Forschung planen')}>
        <p>
          {t('Forschung schaltet neue Gebäude, Schiffsklassen und Systeme frei. Setze eine gesperrte Forschung als Ziel, dann werden fehlende Voraussetzungen eingeplant und nacheinander erforscht.')}
        </p>
      </InfoSection>

      <InfoSection title={t('5. Schiffe einsetzen')}>
        <p>
          {t('Zu deiner ersten Kolonie bekommst du ein Schiff geschenkt. Weitere baust du auf einer Landeplattform oder in einer Werft. Jedes Modul belastet den Reaktor, zusammen sind höchstens 100 % möglich. Weise Crew zu und prüfe Energie, Hülle, Schilde und Systeme. Nutze Sensoren und die Karte, bevor du navigierst oder einen Kampf beginnst.')}
        </p>
      </InfoSection>

      <InfoSection title={t('6. HoloNet nutzen')}>
        <p>
          {t('Im HoloNet veröffentlichst du Nachrichten und Diskussionen für die Community. Persönliche Nachrichten eignen sich für direkte Absprachen mit anderen Spielern.')}
        </p>
      </InfoSection>

      <InfoSection title={t('7. Allianz finden')}>
        <p>
          {t('Eine Allianz verbindet Spieler derselben Fraktion. Du kannst dich bewerben oder selbst eine Allianz gründen. Präsident, Vize und Diplomat verwalten Mitglieder, Ämter und diplomatische Beziehungen.')}
        </p>
      </InfoSection>

      <InfoSection title={t('8. Tutorial im Spiel')}>
        <p>
          {t('Neue Spieler werden auf den wichtigsten Seiten durch das Spiel geführt. Die Liste „Erste Schritte“ auf dem Maindesk zeigt, was als Nächstes ansteht. Mit dem Fragezeichen oben im Spiel startest du das Tutorial einer Seite jederzeit neu.')}
        </p>
      </InfoSection>
    </PublicInfoLayout>
  );
}
