import { describe, expect, it } from 'vitest';
import {
  bankTextOf,
  becameLabel,
  cardNumberLabel,
  hideDocuments,
  operationLabel,
  paymentMethodLabel,
  rateLabel,
  transactionStatusLabel,
} from '../data';

describe('Ver tudo do banco: words', () => {
  it('hides every CPF and CNPJ, formatted, bare or masked', () => {
    expect(hideDocuments('PIX ENVIADO 123.456.789-00 ANA')).toBe('PIX ENVIADO ••• ANA');
    expect(hideDocuments('Pix 12345678900')).toBe('Pix •••');
    expect(hideDocuments('Pix ***.456.789-**')).toBe('Pix •••');
    expect(hideDocuments('LOJA 12.345.678/0001-90')).toBe('LOJA •••');
    expect(hideDocuments('LOJA 12345678000190')).toBe('LOJA •••');
    // Short numbers, dates and values stay.
    expect(hideDocuments('COMPRA 12/10 R$ 45,90 PARC 03/10')).toBe('COMPRA 12/10 R$ 45,90 PARC 03/10');
  });

  it("shows the bank's own text only when it says more, without documents", () => {
    expect(bankTextOf('PIX RECEBIDO', 'PIX RECEBIDO')).toBeNull();
    expect(bankTextOf('Pix recebido', 'Transferência Recebida|Ana Lima')).toBe('Transferência Recebida · Ana Lima');
    expect(bankTextOf('Pix', 'PIX ENVIADO 123.456.789-00')).toBe('PIX ENVIADO •••');
    expect(bankTextOf('Pix', null)).toBeNull();
  });

  it('says what a transaction became in the Capital', () => {
    expect(becameLabel('expense', 0)).toBe('Lançado como gasto');
    expect(becameLabel('ignored', 0)).toBe('Ignorado na conferência');
    expect(becameLabel(null, 2)).toBe('Ligado na conferência');
    expect(becameLabel(null, 0)).toBe('Nada decidido na conferência');
    expect(becameLabel(null, 0, 'Pagamento de fatura: as compras já contam no cartão')).toBe(
      'Deixado de fora: Pagamento de fatura',
    );
  });

  it('names operations, payment methods and statuses in plain words', () => {
    expect(operationLabel('PAGAMENTO_FATURA')).toBe('Pagamento de fatura');
    expect(operationLabel('ALGO_NOVO_DO_BANCO')).toBe('Algo novo do banco');
    expect(operationLabel(null)).toBeNull();
    expect(paymentMethodLabel('PIX')).toBe('Pix');
    expect(transactionStatusLabel('PENDING', 'card')).toBe('Ainda sem fatura fechada');
    expect(transactionStatusLabel('PENDING', 'checking')).toBe('Pendente');
    expect(transactionStatusLabel('POSTED', 'checking')).toBe('Confirmada');
  });

  it('says rates and card numbers the way people say them', () => {
    expect(rateLabel({ rate: 110, rateType: 'CDI' })).toBe('110% do CDI');
    expect(rateLabel({ rate: 100, rateType: 'IPCA', fixedAnnualRate: 6.5 })).toBe('IPCA + 6,5% a.a.');
    expect(rateLabel({ fixedAnnualRate: 10.5 })).toBe('10,5% a.a.');
    expect(rateLabel({})).toBeNull();
    expect(cardNumberLabel('1234')).toBe('final 1234');
    expect(cardNumberLabel('**** **** **** 9876')).toBe('final 9876');
    expect(cardNumberLabel(null)).toBeNull();
  });
});
