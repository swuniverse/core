import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// sh-AUD-14: UI texts use real umlauts, not ae/oe/ue/ss substitutes.
const SUBSTITUTES =
  /Gebaudetypen|Schliessen|geaendert|rueckgaengig|geloescht|bestaetigen|\bfuer\b|abschliessen|ausloesen/;

describe('German UI spelling', () => {
  it.each(['components/auth/LoginForm.tsx', 'pages/settings.tsx', 'pages/admin.tsx'])(
    '%s has no umlaut substitutes',
    (file) => {
      const source = readFileSync(resolve(__dirname, '..', file), 'utf8');
      expect(source).not.toMatch(SUBSTITUTES);
    },
  );
});
