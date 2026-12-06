import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { ActionResult, useActionResult } from './ActionResult';

describe('ActionResult', () => {
  it('folds after six lines like STU and renders BBCode and a continuation link', () => {
    render(
      <MemoryRouter>
        <ActionResult
          messages={[
            '[b]Erste[/b]',
            'Zweite',
            'Dritte',
            'Vierte',
            'Fünfte',
            'Sechste',
            'Siebte',
          ]}
          continueTo="/database"
          continueLabel="Weiter zur Datenbank"
          onClose={() => undefined}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Meldung' })).toBeTruthy();
    expect(screen.getByText('Erste').tagName).toBe('STRONG');
    expect(screen.getByText('Sechste')).toBeTruthy();
    expect(screen.queryByText('Siebte')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mehr anzeigen (1 weitere)' }));
    expect(screen.getByText('Siebte')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Weniger anzeigen' }));
    expect(screen.queryByText('Siebte')).toBeNull();
    expect(screen.getByRole('link', { name: 'Weiter zur Datenbank' }).getAttribute('href')).toBe(
      '/database',
    );
  });

  it('opens a fleet fight log behind "Kampflog einsehen" like STU spacecraft.twig', () => {
    const report = {
      parties: { attacker: [{ id: 1, name: 'A', destroyed: false }], defender: [] },
      rounds: [{ number: 1, lines: [{ kind: 'HIT', text: 'Die A feuert auf die B', emphasis: 'neutral' }] }],
      outcome: { winner: 'attacker', destroyedShipIds: [] },
    };
    render(
      <MemoryRouter>
        <ActionResult messages={['Angriff durchgeführt']} combatReport={report} onClose={() => undefined} />
      </MemoryRouter>,
    );

    expect(screen.queryByText('Die A feuert auf die B')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kampflog einsehen' }));
    expect(screen.getByRole('dialog', { name: 'Kampfbericht' })).toBeTruthy();
    expect(screen.getByText('Die A feuert auf die B')).toBeTruthy();
  });
});

function Harness() {
  const result = useActionResult();
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => result.show(['Persistente Meldung'])}>Anzeigen</button>
      <button type="button" onClick={() => navigate('/next')}>Wechseln</button>
      <ActionResult messages={result.messages} onClose={result.clear} />
    </>
  );
}

describe('useActionResult', () => {
  it('keeps messages on the page and clears them on route changes', () => {
    render(
      <MemoryRouter initialEntries={['/start']}>
        <Routes>
          <Route path="*" element={<Harness />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    expect(screen.getByText('Persistente Meldung')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Wechseln' }));
    expect(screen.queryByText('Persistente Meldung')).toBeNull();
  });
});
