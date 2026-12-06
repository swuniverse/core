import { fightLogFor, fightLogRecipients } from './fight-log-messages';

// Ships 1 (user 10) attacks; 2 (user 20) and docked station 3 (user 30) defend.
const owners = new Map([
  [1, 10],
  [2, 20],
  [3, 30],
]);
const report = {
  rounds: [
    {
      lines: [
        { text: 'Aktionen der Station', sourceId: 3 },
        { text: 'Die Schilde wurden aktiviert', sourceId: 3 },
        { text: 'Die Angreifer feuert mit einem Phaser auf die Frachter', sourceId: 1, targetId: 2 },
        { text: '- Schilde fallen auf 0', sourceId: 2 },
        { text: '-- Das Schiff wurde zerstört!', sourceId: 2 },
        { text: 'Die Station feuert mit einem Phaser auf die Angreifer', sourceId: 3, targetId: 1 },
        { text: 'Die Angreifer wurde verfehlt', sourceId: 3, targetId: 1 },
      ],
    },
    {
      lines: [{ text: 'Die Angreifer feuert mit einem Phaser auf die Station', sourceId: 1, targetId: 3 }],
    },
  ],
};

describe('fight log messages (STU MessageCollection)', () => {
  it('addresses every player that was shot at, once', () => {
    expect(fightLogRecipients(report, owners)).toEqual([20, 10, 30]);
  });

  it('gives a player only the shots they fired or took plus the preparation lines', () => {
    expect(fightLogFor(report, owners, 20)).toBe(
      [
        'Aktionen der Station',
        'Die Schilde wurden aktiviert',
        'Die Angreifer feuert mit einem Phaser auf die Frachter',
        '- Schilde fallen auf 0',
        '-- Das Schiff wurde zerstört!',
      ].join('\n'),
    );
    expect(fightLogFor(report, owners, 30)).toBe(
      [
        'Aktionen der Station',
        'Die Schilde wurden aktiviert',
        'Die Station feuert mit einem Phaser auf die Angreifer',
        'Die Angreifer wurde verfehlt',
        'Die Angreifer feuert mit einem Phaser auf die Station',
      ].join('\n'),
    );
  });

  it('has no recipient for a fight without shots', () => {
    expect(fightLogRecipients({ rounds: [{ lines: [report.rounds[0].lines[0]] }] }, owners)).toEqual([]);
  });
});
