import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { formatDate } from '../lib/format';
import { LegalLinks } from '../components/legal/LegalLinks';
import { DISCORD_URL, WIKI_URL } from '../lib/external-links';
import { factionColor, factionPoster } from '../components/auth/faction-posters';
import { LoginForm } from '../components/auth/LoginForm';
import { LocaleSelect } from '../components/i18n/LocaleSelect';
import { applyLocale, localeTag, t } from '../lib/i18n';

interface GameStatus {
  status: 'ONLINE' | 'MAINTENANCE_ANNOUNCED' | 'MAINTENANCE';
  message: string;
  round?: number | null;
}

interface GalaxyStats {
  settlers: number;
  colonies: number;
  ships: number;
  totalTechs: number;
  shipClasses: number;
  planetTypes: number;
  buildingTypes: number;
}

interface PublicNews {
  id: number;
  title: string;
  renderedText: string;
  links: string[];
  isChangelog: boolean;
  createdAt: string;
}

interface PublicFaction {
  id: number;
  key: string;
  name: string;
  colorPrimary: string;
  playerCount: number;
  isSelectable: boolean;
}

interface InsightImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Visible part of the cropped preview, defaults to the top left corner. */
  position?: string;
}

// Screenshots live under public/landing; the preview is cropped and links to the full image.
const insights: { caption: string; images: InsightImage[] }[] = [
  {
    get caption() { return t('Erkunde deine Nachbarschaft'); },
    images: [
      { src: '/landing/galaxiekarte.webp', get alt() { return t('Galaxiekarte mit Sternen und farbigen Nebeln'); }, width: 990, height: 985 },
    ],
  },
  {
    get caption() { return t('Kartiere Sternensysteme'); },
    images: [
      { src: '/landing/sternensystem.webp', get alt() { return t('Systemkarte mit zwei Sonnen und mehreren Planeten'); }, width: 1069, height: 1108, position: '0 45%' },
    ],
  },
  {
    get caption() { return t('Baue Schiffe nach deinem Bedarf'); },
    images: [
      { src: '/landing/modul-designer.webp', get alt() { return t('Modul-Designer für einen Arquitens Leichten Kreuzer'); }, width: 1558, height: 589 },
    ],
  },
  {
    get caption() { return t('Gründe neue Kolonien'); },
    images: [
      { src: '/landing/kolonieschiff.webp', get alt() { return t('Kolonieschiff der Sentinel-Klasse im Orbit eines mondartigen Planeten'); }, width: 2358, height: 839 },
    ],
  },
  {
    get caption() { return t('Das imperiale Versorgungsamt unterstützt dich (die Rebellen sich aber leider auch)'); },
    images: [
      { src: '/landing/versorgungsstelle.webp', get alt() { return t('Versorgungsstelle mit Rohstoffkursen und Fraktionsschiffen'); }, width: 1175, height: 1130 },
    ],
  },
  {
    get caption() { return t('Ersteigere erfahrene Droiden'); },
    images: [
      { src: '/landing/droiden-handel.webp', get alt() { return t('Droiden-Handel mit laufenden Auktionen'); }, width: 1166, height: 625 },
    ],
  },
  {
    get caption() { return t('Oder hole dir bei den Hutten generalüberholte „Fundschiffe“'); },
    images: [
      { src: '/landing/hutten-deals.webp', get alt() { return t('Hutten-Deals mit herrenlosen Schiffen zum Kauf'); }, width: 1169, height: 979, position: '0 100%' },
    ],
  },
  {
    get caption() { return t('Baue Agrarkolonien, um dein Imperium zu versorgen, und beute andere Kolonien aus, um deine Flotte zu verstärken'); },
    images: [
      { src: '/landing/agrarkolonie.webp', get alt() { return t('Agrarkolonie mit Viehweiden auf einem roten Planeten'); }, width: 816, height: 940, position: '0 70%' },
      { src: '/landing/bergbaukolonie.webp', get alt() { return t('Bergbaukolonie mit Minen und Schmelzen auf einem Mond'); }, width: 829, height: 784, position: '0 100%' },
    ],
  },
];

const STATUS_LABEL: Record<GameStatus['status'], string> = {
  get ONLINE() { return t('Online'); },
  get MAINTENANCE_ANNOUNCED() { return t('Wartung angekündigt'); },
  get MAINTENANCE() { return t('Wartung läuft'); },
};

const STATUS_TONE: Record<GameStatus['status'], string> = {
  ONLINE: 'online',
  MAINTENANCE_ANNOUNCED: 'announced',
  MAINTENANCE: 'maintenance',
};

function NewsLinks({ links }: { links: string[] }) {
  if (links.length === 0) return null;
  return (
    <ul className="mus-news__links">
      {links.map((link) => (
        <li key={link}>
          <a href={link} target="_blank" rel="noopener noreferrer">
            {link}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function LandingPage() {
  const [stats, setStats] = useState<GalaxyStats | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [news, setNews] = useState<PublicNews[]>([]);
  const [factions, setFactions] = useState<PublicFaction[]>([]);
  const [gameStatus, setGameStatus] = useState<GameStatus>({
    status: 'ONLINE',
    message: '',
  });
  const [searchParams] = useSearchParams();
  const statusMessage = searchParams.get('maintenance') || gameStatus.message;
  const vacationActivated = searchParams.get('vacation') === 'activated';
  const canRegister = gameStatus.status !== 'MAINTENANCE';
  const { hash, key } = useLocation();
  const navigationType = useNavigationType();

  // After a logout or an in-app link the previous page's scroll position would remain.
  // POP is back/forward, a page load or a language change: there the browser's position stays.
  useEffect(() => {
    if (navigationType === 'POP') return;
    window.scrollTo(0, 0);
    if (hash === '#login') document.getElementById('login')?.scrollIntoView({ block: 'nearest' });
  }, [navigationType, hash, key]);

  useEffect(() => {
    api.get<GalaxyStats>('/database/overview').then(setStats).catch(() => undefined);
    api
      .get<unknown[]>('/database/online')
      .then((list) => setOnline(Array.isArray(list) ? list.length : null))
      .catch(() => undefined);
    api.get<GameStatus>('/game-status').then(setGameStatus).catch(() => undefined);
    api
      .get<PublicNews[]>('/news')
      .then((items) => setNews(Array.isArray(items) ? items : []))
      .catch(() => undefined);
    api
      .get<PublicFaction[]>('/factions')
      .then((list) => setFactions(Array.isArray(list) ? list.filter((f) => f.isSelectable) : []))
      .catch(() => undefined);
  }, []);


  const ranked = [...factions].sort((a, b) => b.playerCount - a.playerCount);
  const total = ranked.reduce((sum, f) => sum + f.playerCount, 0);
  const [leftFaction, ...rightFactions] = factions;

  function poster(f: PublicFaction) {
    const art = factionPoster(f.key);
    return (
      <figure className="mus-poster" key={f.id} style={factionColor(f.colorPrimary)}>
        {art && <img src={art.src} width={900} height={1350} alt={art.alt} fetchPriority="high" />}
        <figcaption>
          <b>{art?.slogan ?? f.name}</b>
          <span>
            {t('{{name}} · {{playerCount}} Commander', { name: f.name, playerCount: f.playerCount.toLocaleString(localeTag()) })}
          </span>
        </figcaption>
      </figure>
    );
  }

  return (
    <main className="mus">
      <header className="mus-band">
        <div className="mus__wrap mus-band__in">
          <Link className="mus-mark" to="/">
            {t('Star Wars Universe')}
          </Link>
          <section
            className={`mus-status mus-status--${STATUS_TONE[gameStatus.status]}`}
            aria-label={t('Spielstatus')}
          >
            <span>{t('Spielstatus')}</span>
            <span className="mus-status__state">{STATUS_LABEL[gameStatus.status]}</span>
            {gameStatus.round != null && <span>{t('Runde {{round}}', { round: gameStatus.round })}</span>}
            {statusMessage && <span>{statusMessage}</span>}
          </section>
          <nav aria-label={t('Hauptnavigation')}>
            <a href="#einblicke">{t('Einblicke')}</a>
            <a href="#lage">{t('Lage')}</a>
            <a href="#durchsagen">{t('Durchsagen')}</a>
            <a href={WIKI_URL} target="_blank" rel="noopener noreferrer">
              {t('Wiki')}
            </a>
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
              {t('Discord')}
            </a>
            <a className="mus-keep" href="#login">
              {t('Login')}
            </a>
            <LocaleSelect onSelect={applyLocale} />
          </nav>
        </div>
      </header>

      <section className="mus__wrap mus-top" aria-labelledby="hero-title">
        <div className="mus-hero">
          {leftFaction && poster(leftFaction)}
          <div className="mus-desk">
            <h1 id="hero-title">{t('Wer meldet sich zum Dienst?')}</h1>
            <p>
              {t('Ein kostenloses, rundenbasiertes Strategiespiel im Browser. Wähle deine Seite, baue Kolonien aus, rüste Flotten und schreibe deine eigene Geschichte.')}
            </p>
            <p className="mus-promise">{t('Keine Werbung · Keine Premiumfeatures · Kein Pay-to-win')}</p>
            <LoginForm
              className="mus-sheet mus-sheet--desk"
              heading={<h2>{t('Zurück zum Dienst')}</h2>}
              notices={
                vacationActivated && (
                  <div role="status">{t('Urlaubsmodus aktiviert. Er wird in 48 Stunden wirksam.')}</div>
                )
              }
              meta={
                <div className="mus-meta mus-meta--row mus-meta--split">
                  <Link to="/lost-password">{t('Passwort vergessen?')}</Link>
                  {canRegister && <Link to="/register">{t('Neu hier? Registrieren')}</Link>}
                </div>
              }
            />
          </div>
          {rightFactions.map(poster)}
        </div>
        {canRegister && (
          <div className="mus-actions mus-signup">
            <Link className="mus-btn mus-btn--primary" to="/register">
              {t('Registrieren')}
            </Link>
            <span>{t('Deine Seite wählst du bei der Registrierung.')}</span>
          </div>
        )}
      </section>

      <section className="mus-sec mus-sec--tint" id="lage" aria-labelledby="list-title">
        <div className="mus__wrap">
          <h2 id="list-title">
            {t('Lage der Galaxis')}{gameStatus.round != null && t(', Runde {{round}}', { round: gameStatus.round })}
          </h2>
          {ranked.length > 0 && (
            <>
              <div className="mus-split" aria-label={t('Commander je Fraktion')}>
                {ranked.map((f) => (
                  <div
                    key={f.id}
                    style={{ ...factionColor(f.colorPrimary), flexGrow: total > 0 ? f.playerCount : 1 }}
                  >
                    {f.name} {f.playerCount.toLocaleString(localeTag())}
                  </div>
                ))}
              </div>
              {ranked.length > 1 && ranked[0].playerCount > ranked[1].playerCount && (
                <p className="mus-lead">
                  {t('{{name}} führt. {{name2}} zählt auf dich.', { name: ranked[0].name, name2: ranked[ranked.length - 1].name })}
                </p>
              )}
            </>
          )}
          {stats && (
            <dl className="mus-figures" aria-label={t('Zahlen aus dem laufenden Spiel')}>
              <div>
                <dd>{stats.settlers.toLocaleString(localeTag())}</dd>
                <dt>{t('Commander')}</dt>
              </div>
              {online !== null && (
                <div>
                  <dd>{online.toLocaleString(localeTag())}</dd>
                  <dt>{t('gerade online')}</dt>
                </div>
              )}
              <div>
                <dd>{stats.colonies.toLocaleString(localeTag())}</dd>
                <dt>{t('Kolonien')}</dt>
              </div>
              <div>
                <dd>{stats.ships.toLocaleString(localeTag())}</dd>
                <dt>{t('Schiffe im Einsatz')}</dt>
              </div>
              <div>
                <dd>{stats.totalTechs.toLocaleString(localeTag())}</dd>
                <dt>{t('Forschungen')}</dt>
              </div>
            </dl>
          )}
        </div>
      </section>

      <section className="mus-sec" id="einblicke" aria-labelledby="insights-title">
        <div className="mus__wrap">
          <h2 id="insights-title">{t('Einblicke ins Spiel')}</h2>
          <ul className="mus-insights">
            {insights.map(({ caption, images }) => (
              <li key={caption} className={images.length > 1 ? 'mus-insights__wide' : undefined}>
                <figure>
                  <div className="mus-insights__images">
                    {images.map(({ position, alt, ...image }) => (
                      <a key={image.src} href={image.src} target="_blank" rel="noopener noreferrer">
                        <img {...image} alt={t('{{alt}} (Bild vergrößern)', { alt })} loading="lazy" style={{ objectPosition: position }} />
                      </a>
                    ))}
                  </div>
                  <figcaption>{caption}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mus-sec mus-sec--rule" id="durchsagen" aria-labelledby="news-title">
        <div className="mus__wrap">
          <h2 id="news-title">{t('Durchsagen')}</h2>
          {news.length > 0 ? (
            <ul className="mus-news">
              {news.slice(0, 3).map((item) => (
                <li key={item.id}>
                  <p className="mus-news__head">
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                    {item.isChangelog && <span className="mus-news__tag">{t('Changelog')}</span>}
                  </p>
                  <h3>{item.title}</h3>
                  <div
                    className="mus-news__text"
                    dangerouslySetInnerHTML={{ __html: item.renderedText }}
                  />
                  <NewsLinks links={item.links} />
                  <Link to={`/news/${item.id}`}>{t('Weiterlesen')}</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mus-lead">{t('Keine System-News vorhanden.')}</p>
          )}
        </div>
      </section>

      <section
        className="mus-final"
        aria-labelledby="final-title"
        style={factionColor(ranked[ranked.length - 1]?.colorPrimary)}
      >
        <div className="mus__wrap">
          <h2 id="final-title">{t('Die Front wartet nicht.')}</h2>
          <p>{t('Fragen? Die Community hilft im Discord, die Regeln stehen im Wiki.')}</p>
          <div className="mus-actions">
            {canRegister && (
              <Link className="mus-btn mus-btn--primary" to="/register">
                {t('Registrieren')}
              </Link>
            )}
            <a
              className="mus-btn mus-btn--line"
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('Discord beitreten')}
            </a>
            <a
              className="mus-btn mus-btn--line"
              href={WIKI_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('Wiki lesen')}
            </a>
          </div>
        </div>
      </section>

      <footer className="mus-foot">
        <div className="mus__wrap mus-foot__in">
          <span>{t('Star Wars Universe, Open Source {{value}}', { value: new Date().getFullYear() })}</span>
          <LegalLinks />
          <a href="https://github.com/swuniverse" target="_blank" rel="noopener noreferrer">
            {t('GitHub')}
          </a>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            {t('Discord')}
          </a>
          <p className="mus-foot__legal">
            {t('Star Wars ist eine eingetragene Marke von Lucasfilm Ltd. Star Wars Universe ist ein nicht-kommerzielles Fanprojekt ohne Verbindung zu Lucasfilm oder Disney.')}
          </p>
        </div>
      </footer>

      <div className="mus-mobile">
        <a className="mus-btn mus-btn--line" href="#login">
          {t('Login')}
        </a>
        {canRegister && (
          <Link className="mus-btn mus-btn--primary" to="/register">
            {t('Registrieren')}
          </Link>
        )}
      </div>
    </main>
  );
}
