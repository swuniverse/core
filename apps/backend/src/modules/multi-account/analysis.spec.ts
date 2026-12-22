import { assess } from './analysis';
const config = {
  enabled: true,
  devices: true,
  economy: true,
  days: 30,
  seconds: 120,
  switches: 5,
  alert: 40,
  critical: 80,
};
const pair = {
  days: 10,
  devices: 0,
  changes: 0,
  deliveries: 0,
  recipient: null,
  suppliers: 0,
  registrations: 0,
  household: 'Kein',
};
test('IP alone is capped and never treated as proof', () => {
  expect(assess(pair, config).score).toBe(15);
  expect(assess({ ...pair, days: 1 }, config).score).toBe(5);
});
test('households suppress only network evidence', () => {
  const evidence = { ...pair, devices: 1, changes: 5, deliveries: 3 };
  expect(assess(evidence, config).score).toBe(90);
  expect(assess({ ...evidence, household: 'Bestätigt' }, config).score).toBe(
    75,
  );
  expect(assess({ ...evidence, changes: 4 }, config).score).toBe(70);
});
test('a supply network alone cannot trigger a critical case', () => {
  const supply = {
    ...pair,
    days: 0,
    deliveries: 3,
    recipient: 5,
    suppliers: 3,
  };
  expect(assess(supply, config).score).toBe(40);
  expect(assess({ ...supply, devices: 1, changes: 5 }, config).score).toBe(95);
});
