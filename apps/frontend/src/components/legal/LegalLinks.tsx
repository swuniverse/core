import { Link } from 'react-router-dom';
import { t } from '../../lib/i18n';

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav className={className} aria-label={t('Rechtliches und Hilfe')}>
      <Link to="/impressum">{t('Impressum')}</Link>
      <Link to="/datenschutz">{t('Datenschutz')}</Link>
      <Link to="/hilfe">{t('Hilfe')}</Link>
    </nav>
  );
}
