import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import App from './app/app';
import { LocaleRoot } from './components/i18n/LocaleRoot';
import { initLocale } from './lib/i18n';

initLocale();

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement,
);

root.render(
  <StrictMode>
    <LocaleRoot>
      <App />
    </LocaleRoot>
  </StrictMode>,
);
