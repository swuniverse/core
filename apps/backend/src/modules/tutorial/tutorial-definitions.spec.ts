import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TUTORIAL_VIEWS } from '@swuniverse/shared';
import { TUTORIAL_DEFINITIONS, validateTutorialDefinitions } from './tutorial-definitions';

const FRONTEND = resolve(__dirname, '../../../../frontend/src');
const source = readdirSync(FRONTEND, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx') && !file.endsWith('.spec.tsx'))
  .map((file) => readFileSync(join(FRONTEND, file), 'utf8'))
  .join('\n');
const steps = Object.values(TUTORIAL_DEFINITIONS.views).flatMap((view) => [...view]);

describe('tutorial definitions', () => {
  it('rejects duplicate step ids', () => {
    const step = { id: 'welcome', title: 'A', text: 'A' };
    expect(() =>
      validateTutorialDefinitions({ version: 1, views: { maindesk: [step], colony: [step] } }),
    ).toThrow('Duplicate tutorial step id "welcome"');
  });

  it('explains every tutorial view and fits the saved step column', () => {
    validateTutorialDefinitions(TUTORIAL_DEFINITIONS);
    for (const view of TUTORIAL_VIEWS)
      expect(TUTORIAL_DEFINITIONS.views[view]?.length).toBeGreaterThan(0);
    expect(steps.filter((step) => step.id.length > 64)).toEqual([]);
  });

  it('highlights only targets the frontend has', () => {
    const missing = steps
      .flatMap((step) => step.targets ?? [])
      .filter((target) => !source.includes(`data-tutorial="${target}"`));
    expect(missing).toEqual([]);
  });

  it('waits only for events the frontend sends', () => {
    const unknown = steps
      .flatMap((step) => step.waitFor ?? [])
      .filter((event) => !source.includes(`tutorialEvent('${event}')`));
    expect(unknown).toEqual([]);
  });

  it('has an English text for every title and text', () => {
    const english = readFileSync(join(FRONTEND, 'locales/server.ts'), 'utf8');
    const untranslated = steps
      .flatMap((step) => [step.title, step.text])
      .filter((text) => !english.includes(`  '${text}':`));
    expect(untranslated).toEqual([]);
  });
});
