---
name: capital-cartao
description: Módulo Cartão do Capital + — cartões de crédito, a pergunta "A compra foi no cartão?", compras parceladas (contar tudo no mês ou uma parcela por mês), adiantar parcelas, a fatura de cada mês, "Fatura paga", a fatura "Não informado", limite, vencimento e os avisos da fatura no celular. Use para qualquer pedido sobre cartão, fatura, parcelamento ou parcelas.
---

# Cartão

Leia antes a skill `capital-base`. Depende de Lançamentos. **Tudo do cartão é um módulo só**
(cartões, parcelamento e fatura): não separe em módulos.

## O que é para a pessoa

`/cartao`, três abas no jeito de um app de banco (`?aba=fatura|parcelados|cartoes`):
**Fatura** (um mês por vez, troca deslizando), **Parcelados** (os meses à frente, compras em
andamento, "+" para uma compra parcelada que já vinha sendo paga) e **Cartões** (cadastro, limite,
dia do vencimento, aviso). Os antigos `/carteira/cartoes` e `/carteira/parcelados` redirecionam.

## Onde está no código

- Tela: `components/screens/CartaoScreen.tsx` (`CardTab`), rota `app/(app)/cartao/`.
- Peças: `components/card/*` (`CardFormSheet`, `InstallmentFormSheet`, `InstallmentEditor`,
  `InstallmentOptions`, `AdvanceInstallmentSheet`, `ClosedMonthsNotice`), `components/cards/CardsProvider.tsx`,
  `components/ui/CardPicker.tsx`; a parte de cartão do `components/month/ExpenseFormSheet.tsx`.
- Regras puras: `lib/budget/bill.ts` (a fatura), `cards.ts` (vencimento, limite disponível),
  `installments.ts` (`activeChargeRange`, `paid_count`, `advanced_count`).
- Servidor: `lib/server/walletRepository.ts` (`saveCard`, `deleteCard`, `payBill`, `unpayBill`,
  `saveCardSettings`, `saveInstallment`, `advanceInstallment`, `replaceExpenseWithInstallment`,
  `deleteInstallment`), `cardBills.ts` (avisos, job por minuto), `cardActionToken.ts` (botão
  "Fatura paga ✅" da notificação), `cardModuleMigration.ts`.
- API: `app/api/v1/wallet/cards/**`, `wallet/installments/**`.
- Testes: `lib/budget/__tests__/(bill|cards|installments|wallet-fixtures)`, `lib/server/__tests__/(cardBills|cardModule|walletRepository)`.
  Teste do servidor: `cardChecks` em `selfTest/checks/wallet.ts`.
- README: "O módulo Cartão" (completo) e "Dinheiro do mês › Cartão".

## Regras que não podem quebrar

- **Fatura × orçamento são contas diferentes.** Fatura = o que o banco cobra na competência, sempre a
  parcela (`bill.ts`). Orçamento = o que consome categoria, decidido pela forma de contabilizar.
- Parcelado oferece **sempre as duas formas**: "Contar tudo neste mês (recomendado)" — padrão,
  `upfront` — e "Contar uma parcela por mês" — `installment`, que precisa lançar de verdade a
  parcela na categoria de cada mês. Nunca tire uma nem troque a recomendação. A palavra "à vista"
  fica só para o pagamento. `1 vez` não cria parcelamento.
- Compra que já vinha sendo paga: "Começar a contar de agora (recomendado)" (parcelas pagas ficam
  fora de tudo, trava em uma parcela por mês) ou "Lançar tudo retroativo".
- Adiantar parcelas: pergunta o desconto; as adiantadas saem do **fim**; o pago vira um lançamento
  "Adiantamento · …" (em "uma parcela por mês" conta na categoria; em "tudo no mês" entra como Fora
  do orçamento). Valor e número de parcelas da compra não são reescritos.
- **Nenhuma fatura sai sozinha** — nem a "Não informado". Só "Fatura paga" tira da dívida; faturas
  abertas de meses diferentes aparecem somadas, cada uma na sua linha, e os avisos insistem.
  "Não informado" funciona como um cartão (`UNASSIGNED_CARD_ID`), só não tem vencimento nem aviso.
- **Mês fechado trava a compra inteira**: parcelado com parcela em mês fechado não pode ser criado,
  editado nem excluído (formulário e API 409), e a tela leva até o mês para "Reabrir". Editar uma
  parcela sozinha num mês aberto pode.
- Vencimento sempre calculado: dia do cartão no mês seguinte (ou no mesmo), último dia em mês
  curto, **sábado/domingo passa para segunda** (feriado não). Excluir cartão não apaga compras: vão
  para "Não informado".
- Limite é opcional; em branco nada aparece. `disponível = limite − faturas em aberto − parcelas futuras`.
- Avisos: antecedência por cartão (no dia, 1, 2, 3, 5 ou 7 dias), no vencimento e, até marcar como
  paga, uma vez por dia por até uma semana. Horário e "insistir" na engrenagem.
- Com o módulo Bancos (só para quem tem acesso): linha "N compras do banco não estão aqui ·
  Conferir", ⚠ "Sem conferir com o banco" em cartão sem ligação, e "No banco R$ X" **ao lado** do
  total da fatura de hoje, nunca no lugar (`cardDebts`). A conferência é do chat `capital-bancos`.

## Decisões do dono

- 2026-09: um módulo só para cartão; "Não informado" igual a um cartão; nenhuma fatura sai sozinha
  (ele pediu e depois desfez a "Não informado" sair no dia 1º).
- "À vista" recomendado e pré-escolhido, "em parcelas" tem que funcionar de verdade.
- Ao desenhar telas do cartão, inspire-se no app de fatura de um banco.
- 2026-11-10: dívida vinda do banco — escolheu **"Mostrar ao lado"**; ainda falta comparar com o app
  de um banco real. Usar o saldo do banco **no lugar** da soma está pendente de decisão dele.
