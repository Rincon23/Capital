'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { amountToInputValue, formatAmountTyping, parseAmountInput } from '@/lib/budget';

/** Whatever the field was given ("144,8", "100", "1.234,56"), shown the way it is typed: "144,80". */
function display(value: string): string {
  return value.trim() === '' ? '' : formatAmountTyping(amountToInputValue(parseAmountInput(value)));
}

/**
 * How every amount field is typed, like in a bank app: only digits, filling in from the cents, so
 * the comma (and the thousands dots) appear on their own and the cursor stays at the end. Coming
 * into a field that already has an amount selects it whole — what is typed takes its place, instead
 * of joining it (55,00 and "80" is 80, not 5.500,80) — and a second tap goes to the end, to fix the
 * last digits.
 */
function useAmountTyping(value: string, onChange: (value: string) => void) {
  const input = useRef<HTMLInputElement>(null);
  /** The amount was selected by coming into the field, and nothing happened in it since. */
  const whole = useRef(false);
  const shown = display(value);

  // The dots and the comma move as the digits come in; the cursor always goes back to the end.
  useLayoutEffect(() => {
    const element = input.current;
    if (element && document.activeElement === element && !whole.current) {
      element.setSelectionRange(shown.length, shown.length);
    }
  }, [shown]);

  /** The click that brought the person in comes after the focus and must not undo the selection. */
  const arriving = useRef(false);

  function selectAll() {
    whole.current = true;
    input.current?.setSelectionRange(0, input.current.value.length);
  }

  function toEnd() {
    whole.current = false;
    const element = input.current;
    if (element) element.setSelectionRange(element.value.length, element.value.length);
  }

  return {
    ref: input,
    type: 'text',
    inputMode: 'numeric',
    autoComplete: 'off',
    value: shown,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      whole.current = false;
      onChange(formatAmountTyping(event.target.value));
    },
    onPointerDown: () => {
      arriving.current = document.activeElement !== input.current;
    },
    onFocus: () => (shown === '' ? toEnd() : selectAll()),
    onClick: () => {
      if (arriving.current && shown !== '') selectAll();
      else toEnd();
      arriving.current = false;
    },
  } as const;
}

/** The amount of a form: the big one, at the top of it. */
export function AmountInput({
  value,
  onChange,
  autoFocus,
  label = 'Valor em reais',
  trailing,
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  /** Names the field when the sheet has more than one amount (e.g. "Valor total da compra"). */
  label?: string;
  /** Something small at the end of the row, e.g. the card toggle of the expense form. */
  trailing?: ReactNode;
}) {
  const typing = useAmountTyping(value, onChange);

  return (
    <div className="border-border bg-background focus-within:ring-primary flex items-center gap-2 rounded-xl border px-4 py-3 focus-within:ring-2">
      <span className="text-muted text-xl font-semibold">R$</span>
      <input
        {...typing}
        autoFocus={autoFocus}
        placeholder="0,00"
        className="text-foreground w-full min-w-0 bg-transparent text-3xl font-semibold tabular-nums outline-none"
        aria-label={label}
      />
      {trailing}
    </div>
  );
}

/** An amount among other fields (the limit of a card, a cost in a list), typed the same way. */
export function AmountField({
  value,
  onChange,
  className,
  placeholder = '0,00',
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  placeholder?: string;
  /** For a field without a `<label>` around it. */
  ariaLabel?: string;
}) {
  const typing = useAmountTyping(value, onChange);
  return <input {...typing} placeholder={placeholder} aria-label={ariaLabel} className={className} />;
}

/** `onFocus` of a small number field: what is typed takes the place of what was there. */
export function selectOnFocus(event: React.FocusEvent<HTMLInputElement>) {
  event.currentTarget.select();
}
