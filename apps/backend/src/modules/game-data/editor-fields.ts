import { BadRequestException } from '@nestjs/common';

export function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw new BadRequestException('Ungültiger Wert für ' + field);
}

export function object(value: unknown): value is object {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function fields(value: unknown, names: string) {
  check(object(value), 'Daten');
  const allowed = names.split(' ');
  for (const key of Object.keys(value)) check(allowed.includes(key), key);
}

export function integer(n: unknown, min = 0): n is number {
  return (
    typeof n === 'number' && Number.isInteger(n) && n >= min && n <= 2147483647
  );
}

export function numbers(value: object, names: string) {
  for (const key of names.split(' '))
    check(integer(Reflect.get(value, key)), key);
}

export function name(value: unknown, length: number) {
  return (
    typeof value === 'string' &&
    value.trim() &&
    value.length <= length &&
    !value.includes('\0')
  );
}
