'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { UNASSIGNED_CARD_LABEL, type CreditCard } from '@/lib/budget';
import { walletRepository } from '@/lib/storage';
import { CardFormSheet } from '@/components/card/CardFormSheet';
import { useCards } from '@/components/cards/CardsProvider';
import { Chip } from './Chip';

/**
 * Which card a purchase went on. It shows up wherever something is marked as a card purchase —
 * the expense form, the recurring templates, the instalment plans — so the bill of each card
 * knows what belongs to it.
 *
 * "Não informar" is always there, next to the cards: nothing in Capital is compulsory, and
 * choosing it is a first-class answer, not a gap. Those purchases form the "Não informado" bill,
 * which is paid like any other. With no card registered yet, the question comes with a way to
 * register one right here, without losing the purchase being typed.
 */
export function CardPicker({
  cards,
  value,
  onChange,
  label = 'Em qual cartão?',
  tourAnchor,
}: {
  cards: CreditCard[];
  value: string | undefined;
  onChange: (cardId: string | undefined) => void;
  label?: string;
  tourAnchor?: string;
}) {
  const { refresh } = useCards();
  const [creating, setCreating] = useState(false);
  /** The card just registered here, chosen as soon as the list has it. */
  const created = useRef<string | null>(null);
  useEffect(() => {
    if (!created.current || !cards.some((card) => card.id === created.current)) return;
    const id = created.current;
    created.current = null;
    onChange(id);
  }, [cards, onChange]);

  return (
    <div data-tour={tourAnchor}>
      <p className="text-muted mb-2 text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {cards.map((card) => (
          <Chip
            key={card.id}
            label={card.name}
            selected={value === card.id}
            onClick={() => onChange(card.id)}
          />
        ))}
        {cards.length === 0 && (
          <Chip label="+ Cadastrar cartão" selected={false} onClick={() => setCreating(true)} />
        )}
        <Chip label="Não informar" selected={value === undefined} onClick={() => onChange(undefined)} />
      </div>
      {value === undefined && (
        <p className="text-muted mt-2 text-xs">
          Entra na fatura &ldquo;{UNASSIGNED_CARD_LABEL}&rdquo;, que só sai quando for paga.
        </p>
      )}

      {/* Out of the purchase's own form (a form cannot hold another), and its "Salvar" stays its own. */}
      {creating &&
        createPortal(
          <div onSubmit={(event) => event.stopPropagation()}>
            <CardFormSheet
              isFirst
              order={0}
              onClose={() => setCreating(false)}
              onSave={async (card) => {
                await walletRepository.saveCard(card);
                created.current = card.id;
                await refresh();
                setCreating(false);
              }}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
