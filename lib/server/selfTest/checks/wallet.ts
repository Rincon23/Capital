import { cardBillMonth, nextChargeDate } from '../../../budget/cards';
import { nextMonth } from '../../../budget/date';
import { createId } from '../../../budget/id';
import { recurringChecklist } from '../../../budget/recurring';
import { RESERVE_CONTRIBUTION_LABEL } from '../../../budget/reserve';
import type { CreditCard } from '../../../budget/types';
import { fetchQuote } from '../../quotes';
import { DEFAULT_TICKER } from '../../walletRepository';
import { expect, expectEqual, type SelfCheck } from '../check';

/** Cartão, Contas do mês and Reserva: what the Carteira screens read from `getSnapshot`. */

function card(): CreditCard {
  return {
    id: createId(),
    name: 'Cartão do autoteste',
    dueDay: 10,
    dueMonth: 'next',
    closingDay: 3,
    notifyEnabled: false,
    notifyBeforeDays: 0,
    isDefault: true,
    order: 0,
  };
}

export const cardChecks: SelfCheck[] = [
  {
    id: 'card.bill',
    name: 'Fatura soma compras e parcelas pelo fechamento, e sai da dívida quando paga',
    run: ({ scratch }) =>
      scratch(async ({ budget, wallet, month, today }) => {
        // Fecha dia 3, vence dia 10: the bill of a purchase made today, named by its due month.
        const gold = card();
        await wallet.saveCard(gold);
        const open = cardBillMonth(gold, today);
        await budget.saveExpense(month, {
          id: createId(),
          categoryKind: 'fixedCost',
          description: 'Farmácia',
          amount: 200,
          date: today,
          singleInstallmentCard: true,
          cardId: gold.id,
        });
        // 3 × R$ 100 bought today: the first charge on the same bill as the purchase in 1×.
        await wallet.saveInstallment({
          id: createId(),
          name: 'Fone',
          categoryKind: 'fixedCost',
          purchaseDate: today,
          firstDebitDate: nextChargeDate(gold, today),
          count: 3,
          totalAmount: 300,
          accounting: 'installment',
          cardId: gold.id,
        });
        // One moved by hand to the next bill ("Vai para a fatura que vence em …").
        await budget.saveExpense(month, {
          id: createId(),
          categoryKind: 'fixedCost',
          description: 'Mercado',
          amount: 50,
          date: today,
          singleInstallmentCard: true,
          cardId: gold.id,
          billMonth: nextMonth(open),
        });

        const snapshot = await wallet.getSnapshot();
        const bill = (target: string) =>
          snapshot.bills.find((item) => item.cardId === gold.id && item.month === target);
        expectEqual(bill(open)?.total, 300, 'Fatura aberta (compra + 1ª parcela, no mesmo vencimento)');
        expectEqual(bill(open)?.status, 'open', 'Selo da fatura aberta');
        expectEqual(bill(nextMonth(open))?.total, 150, 'Fatura seguinte (2ª parcela + compra trocada)');
        expectEqual(bill(nextMonth(open))?.status, 'next', 'Selo da fatura seguinte');
        const lines = await wallet.getBillLines(open);
        expectEqual(
          lines.filter((line) => line.cardId === gold.id).length,
          2,
          'Linhas da fatura aberta (compra e 1ª parcela)',
        );
        // The Reserva keeps debts as negative amounts: the bills after the open one are not debt yet.
        expectEqual(Math.abs(snapshot.cash.report.installmentDebt), 200, 'Parcelas que ainda vêm');

        const debt = Math.abs(snapshot.cash.report.cardDebt);
        await wallet.payBill({ cardId: gold.id, month: open });
        const after = await wallet.getSnapshot();
        const paid = after.bills.find((item) => item.cardId === gold.id && item.month === open);
        expect(paid?.paid, '"Fatura paga" não marcou a fatura como paga.');
        expectEqual(
          Math.abs(after.cash.report.cardDebt),
          debt - 300,
          'Dívida do cartão depois de pagar a fatura',
        );
      }),
  },
];

export const recurringChecks: SelfCheck[] = [
  {
    id: 'recurring.launch',
    name: 'Conta do mês lança uma vez só',
    run: ({ scratch }) =>
      scratch(async ({ budget, wallet, month, today }) => {
        const id = createId();
        await wallet.saveRecurring({
          id,
          categoryKind: 'fixedCost',
          description: 'Internet',
          amount: 99.9,
          card: false,
          dueDay: 5,
        });
        expectEqual(await wallet.launchRecurring(id, month, today), 'launched', 'Primeiro "Lançar"');
        expectEqual(
          await wallet.launchRecurring(id, month, today),
          'already',
          'Segundo "Lançar" no mesmo mês',
        );

        const launched =
          (await budget.getMonth(month))?.expenses.filter((item) => item.recurringId === id) ?? [];
        expectEqual(launched.length, 1, 'Gastos lançados da conta');
        expectEqual(launched[0]?.amount, 99.9, 'Valor lançado');

        const snapshot = await wallet.getSnapshot();
        const checklist = recurringChecklist(snapshot.recurring, snapshot.recurringLaunches, month, today);
        expectEqual(checklist.pending.length, 0, 'Contas que faltam pagar');
        expectEqual(checklist.done.length, 1, 'Contas já pagas');
      }),
  },
];

export const cashChecks: SelfCheck[] = [
  {
    id: 'cash.report',
    name: 'Reserva: quanto tem e quanto falta',
    run: ({ scratch }) =>
      scratch(async ({ wallet }) => {
        await wallet.savePlace({ id: 'autoteste-conta', name: 'Conta', amount: 3000 });
        await wallet.savePlace({ id: 'autoteste-casa', name: 'Em casa', amount: null });
        await wallet.saveAsset({ id: 'autoteste-saldo', name: 'Previdência', quotas: null, manualValue: 2000 });
        await wallet.saveCashSettings({
          emergencyCosts: [
            { label: 'Aluguel', amount: 1500 },
            { label: 'Mercado', amount: 500 },
          ],
          reserveMultiplier: 6,
        });
        const { report } = (await wallet.getSnapshot()).cash;
        expectEqual(report.monthlyCost, 2000, 'Custo de um mês sem renda');
        expectEqual(report.expectedReserve, 12000, 'Reserva ideal (6 meses)');
        expectEqual(report.totalReserve, 5000, 'Reserva que já tem');
        expectEqual(report.gap, -7000, 'Quanto falta');
      }),
  },
  {
    id: 'cash.investments',
    name: 'Reserva investida: vários investimentos e as partes da reserva',
    run: ({ scratch }) =>
      scratch(async ({ budget, wallet }) => {
        const topicId = (await budget.getSettings()).topics[0]?.id;
        await wallet.saveAsset({ id: 'autoteste-cotas', name: 'Fundo', quotas: 100, manualPrice: 10 });
        await wallet.saveAsset({ id: 'autoteste-saldo', name: 'Previdência', quotas: null, manualValue: 500 });
        await wallet.saveBucket({ id: 'autoteste-parte', name: 'Viagem', topicId, assetId: 'autoteste-cotas', quotas: 20 });
        const { investments, cash } = await wallet.getSnapshot();
        expectEqual(investments.totalValue, 1500, 'Valor dos dois investimentos');
        expectEqual(investments.freeValue, 1300, 'Fora das partes');
        expectEqual(investments.buckets[0]?.value, 200, 'Valor da parte');
        expectEqual(cash.report.investedReserve, 1300, 'Investida que conta na emergência');
        const refused = await wallet.deleteAsset('autoteste-cotas').then(
          () => false,
          () => true,
        );
        expect(refused, 'Excluiu um investimento com cotas nas partes (as partes se perderiam).');
        expectEqual((await wallet.getSnapshot()).investments.buckets.length, 1, 'Partes depois da recusa');
      }),
  },
  {
    id: 'cash.plan',
    name: 'Plano de recompor a reserva lança a parcela no mês',
    run: ({ scratch }) =>
      scratch(async ({ budget, wallet, month, today }) => {
        await wallet.saveReservePlan({ targetAmount: 1200, months: 6, startMonth: month });
        expectEqual((await wallet.getSnapshot()).cash.plan?.monthly, 200, 'Parcela do plano');
        await wallet.contributeToReserve({ amount: 200, month, date: today, categoryKind: 'unforeseen' });

        const plan = (await wallet.getSnapshot()).cash.plan;
        expectEqual(plan?.contributed, 200, 'Já voltou para a reserva');
        expectEqual(plan?.remaining, 1000, 'Ainda falta');
        const launched = (await budget.getMonth(month))?.expenses.find(
          (item) => item.description === RESERVE_CONTRIBUTION_LABEL,
        );
        expectEqual(launched?.amount, 200, 'Gasto "Recompor a reserva" no mês');
      }),
  },
  {
    id: 'cash.quotes',
    name: 'Cotação da reserva investida (serviço do Invest +)',
    external: true,
    async run() {
      const quote = await fetchQuote(DEFAULT_TICKER);
      expect(quote.price > 0, `A cotação de ${DEFAULT_TICKER} veio zerada.`);
    },
  },
];
