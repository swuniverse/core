import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NumberInput } from './NumberInput';

describe('NumberInput', () => {
  it('selects the whole value on focus so typing replaces it', () => {
    const onFocus = vi.fn();
    render(<NumberInput aria-label="Menge" defaultValue={0} onFocus={onFocus} />);
    const input = screen.getByLabelText('Menge') as HTMLInputElement;
    const select = vi.spyOn(input, 'select');

    fireEvent.focus(input);

    expect(select).toHaveBeenCalled();
    expect(onFocus).toHaveBeenCalled();
    expect(input.type).toBe('number');
    expect(input.inputMode).toBe('numeric');
  });

  it('offers a decimal keyboard for fractional steps', () => {
    render(<NumberInput aria-label="Rate" step={0.1} defaultValue={1} />);
    expect((screen.getByLabelText('Rate') as HTMLInputElement).inputMode).toBe('decimal');
  });
});
