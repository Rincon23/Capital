import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AmountInput } from '../AmountInput';

function Field({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <AmountInput value={value} onChange={setValue} />;
}

function selection() {
  const input = screen.getByLabelText<HTMLInputElement>('Valor em reais');
  return [input.selectionStart, input.selectionEnd];
}

/** A tap: the focus comes between the pointer going down and the click. */
function tap() {
  const input = screen.getByLabelText('Valor em reais');
  fireEvent.pointerDown(input);
  input.focus();
  fireEvent.click(input);
}

describe('AmountInput', () => {
  it('tocar num valor que já existe seleciona tudo; o segundo toque vai para o fim', () => {
    render(<Field initial="55,00" />);
    tap();
    expect(selection()).toEqual([0, 5]);
    tap();
    expect(selection()).toEqual([5, 5]);
  });

  it('o que se digita entra pelos centavos, com o cursor no fim', () => {
    render(<Field initial="55,00" />);
    tap();
    fireEvent.change(screen.getByLabelText('Valor em reais'), { target: { value: '8' } });
    expect(screen.getByLabelText('Valor em reais')).toHaveValue('0,08');
    expect(selection()).toEqual([4, 4]);
  });
});
