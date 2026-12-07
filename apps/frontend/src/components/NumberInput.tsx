import type { FocusEvent, InputHTMLAttributes } from 'react';

type NumberInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

/** Number field that phones can overwrite: numeric keyboard and the whole value selected on focus. */
export function NumberInput({ onFocus, step, inputMode, ...props }: NumberInputProps) {
  const decimal = step !== undefined && step !== 'any' && !Number.isInteger(Number(step));
  return (
    <input
      {...props}
      type="number"
      step={step}
      inputMode={inputMode ?? (decimal || step === 'any' ? 'decimal' : 'numeric')}
      onFocus={(event: FocusEvent<HTMLInputElement>) => {
        event.currentTarget.select();
        onFocus?.(event);
      }}
    />
  );
}
