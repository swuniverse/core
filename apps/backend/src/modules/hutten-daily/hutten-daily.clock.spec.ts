import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { HuttenDailyClock, huttenTestToolsEnabled } from './hutten-daily.clock';
import { activePrimaryEvent } from './hutten-daily.events';

const REAL = new Date('2026-12-05T10:00:00Z');

describe('HuttenDailyClock', () => {
  it('liefert ohne gesetztes Datum die echte Zeit', () => {
    const clock = new HuttenDailyClock(() => REAL);
    expect(clock.now()).toEqual(REAL);
    expect(clock.state().simulated).toBe(false);
  });

  it('setzt das Datum auf kurz nach der Ziehung (03:00 Berlin) des Tages', () => {
    const clock = new HuttenDailyClock(() => REAL);
    clock.setDate('2026-11-12', true);
    expect(clock.now().toISOString()).toBe('2026-11-12T02:00:10.000Z');
    clock.setDate('2026-07-15', true);
    expect(clock.now().toISOString()).toBe('2026-07-15T01:00:10.000Z');
  });

  it('lässt die simulierte Zeit mit der echten weiterlaufen', () => {
    let real = REAL;
    const clock = new HuttenDailyClock(() => real);
    clock.setDate('2026-11-12', true);
    real = new Date(REAL.getTime() + 60_000);
    expect(clock.now().toISOString()).toBe('2026-11-12T02:01:10.000Z');
  });

  it('erlaubt, Weihnachten und Ostern zu simulieren', () => {
    const clock = new HuttenDailyClock(() => REAL);
    clock.setDate('2026-12-10', true);
    expect(activePrimaryEvent(clock.now())).toBe('LIFE_DAY_GIFT');
    clock.setDate('2026-04-06', true);
    expect(activePrimaryEvent(clock.now())).toBe('SPRING_CAPSULE');
    clock.setDate('2026-06-01', true);
    expect(activePrimaryEvent(clock.now())).toBeNull();
  });

  it('kehrt mit null zur echten Zeit zurück', () => {
    const clock = new HuttenDailyClock(() => REAL);
    clock.setDate('2026-11-12', true);
    clock.setDate(null, true);
    expect(clock.now()).toEqual(REAL);
    expect(clock.isSimulated()).toBe(false);
  });

  it('weist ungültige Daten ab und ist in Produktion gesperrt', () => {
    const clock = new HuttenDailyClock(() => REAL);
    expect(() => clock.setDate('12.11.2026', true)).toThrow(BadRequestException);
    expect(() => clock.setDate('2026-13-45', true)).toThrow(BadRequestException);
    expect(() => clock.setDate('2026-11-12', false)).toThrow(ForbiddenException);
  });
});

describe('Testwerkzeuge', () => {
  it('sind nur außerhalb der Produktion verfügbar', () => {
    expect(huttenTestToolsEnabled('production')).toBe(false);
    expect(huttenTestToolsEnabled('development')).toBe(true);
    expect(huttenTestToolsEnabled(undefined)).toBe(true);
  });

  it('der Zustand meldet, ob die Konsole angezeigt werden soll', () => {
    expect(new HuttenDailyClock(() => REAL).state().enabled).toBe(huttenTestToolsEnabled());
  });
});
