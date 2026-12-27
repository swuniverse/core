import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { PublicInfoLayout } from '../components/legal/PublicInfoLayout';
import { formatDate } from '../lib/format';
import { api } from '../services/api';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

interface PublicNews {
  id: number;
  title: string;
  renderedText: string;
  links: string[];
  isChangelog: boolean;
  createdAt: string;
}

/** Einzelne System-News, Ziel des Versions-Links in der Sidebar. */
export function NewsPage() {
  const { id } = useParams();
  const [news, setNews] = useState<PublicNews | null>(null);
  const [failed, setFailed] = useState(false);

  useLiveEffect((background) => {
    if (!background) {
      setNews(null);
      setFailed(false);
    }
    api
      .get<PublicNews>(`/news/${id}`)
      .then(setNews)
      .catch(() => setFailed(true));
  }, [id]);

  return (
    <PublicInfoLayout
      title={news?.title ?? t('System-News')}
      eyebrow={news?.isChangelog ? 'CHANGELOG' : 'SYSTEM-NEWS'}
    >
      {failed && <p>{t('Diese News gibt es nicht.')}</p>}
      {!news && !failed && <p className="text-swu-muted">{t('Lade News…')}</p>}
      {news && (
        <>
          <time className="text-swu-muted" dateTime={news.createdAt}>
            {formatDate(news.createdAt)}
          </time>
          <div
            className="swu-news__text"
            dangerouslySetInnerHTML={{ __html: news.renderedText }}
          />
          {news.links.length > 0 && (
            <ul className="space-y-1">
              {news.links.map((link) => (
                <li key={link}>
                  <a
                    className="text-swu-primary hover:text-swu-accent"
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {link}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </PublicInfoLayout>
  );
}
