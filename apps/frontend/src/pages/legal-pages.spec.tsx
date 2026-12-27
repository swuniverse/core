import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { applyLocale } from '../lib/i18n';
import { ImprintPage } from './imprint';
import { PrivacyPage } from './privacy';

afterEach(() => applyLocale('de'));

it.each([
  ['Legal Notice', ImprintPage],
  ['Privacy Policy', PrivacyPage],
])('shows the %s completely in English', (title, Page) => {
  applyLocale('en');
  const { container } = render(<MemoryRouter><Page /></MemoryRouter>);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
  // The street name is the only German text left.
  const text = (container.textContent ?? '').replaceAll('Buchenstraße', '');
  expect(text).not.toMatch(/[äöüß]|\b(?:und|der|die|das|wird|werden|nicht|Daten)\b/);
});
