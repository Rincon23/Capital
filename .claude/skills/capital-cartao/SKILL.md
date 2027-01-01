---
name: capital-cartao
description: Módulo Cartão do Capital + — cartões de crédito, a pergunta "A compra foi no cartão?", compras parceladas (contar tudo no mês ou uma parcela por mês), adiantar parcelas, a fatura de cada mês, "Fatura paga", a fatura "Não informado", vencimento e os avisos da fatura no celular. Use para qualquer pedido sobre cartão, fatura, parcelamento ou parcelas.
---

# Cartão

Leia antes a skill `capital-base`. Depende de Lançamentos. **Tudo do cartão é um módulo só**
(cartões, parcelamento e fatura): não separe em módulos.

## O que é para a pessoa

`/cartao`, três abas no jeito de um app de banco (`?aba=fatura|parcelados|cartoes`):
**Fatura** (um mês por vez, troca deslizando), **Parcelados** (os meses à frente, compras em
andamento, "+" para uma compra parcelada que já vinha sendo paga) e **Cartões** (cadastro,
dia do vencimento, aviso). Os antigos `/carteira/cartoes` e `/carteira/parcelados` redirecionam.

## Onde está no código

- Tela: `components/screens/CartaoScreen.tsx` (`CardTab`), rota `app/(app)/cartao/`.
- Peças: `components/card/*` (`CardFormSheet`, `InstallmentFormSheet`, `InstallmentEditor`,
  `InstallmentOptions`, `AdvanceInstallmentSheet`, `ClosedMonthsNotice`), `components/cards/CardsProvider.tsx`,
  `components/ui/CardPicker.tsx`; a parte de cartão do `components/month/ExpenseFormSheet.tsx`.
- Regras puras: `lib/budget/bill.ts` (a fatura), `cards.ts` (vencimento),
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
- Valor de cada cobrança é `chargeAmount(plan, n)` (`installments.ts`): centavos redondos, a última
  absorve a diferença, a soma é sempre o total da compra. Nunca use `total / n` direto.
- Editar uma compra parcelada não pode mudar cobrança, categoria nem parcelas já pagas que a pessoa não
  tocou. Ao criar, a 1ª cobrança segue a data e o cartão até a pessoa mexer nela.
- O valor do parcelado pode ser digitado como **"O total"** (padrão) ou **"De cada parcela"**, ao lançar e
  ao editar; trocar não mexe no número digitado, e a prévia mostra o total (pedido do dono, 2027-01-01).
- Sem cartão cadastrado, a pergunta do cartão oferece "+ Cadastrar cartão" ali mesmo (`CardPicker`).
- Adiantar parcelas: pergunta o desconto; as adiantadas saem do **fim**; o pago vira um lançamento
  "Adiantamento · …" (em "uma parcela por mês" conta na categoria; em "tudo no mês" entra como Fora
  do orçamento). Valor e número de parcelas da compra não são reescritos.
- **Nenhuma fatura sai sozinha** — nem a "Não informado". Só "Marcar como paga" (na notificação, "Fatura paga ✅") tira da dívida; faturas
  abertas de meses diferentes aparecem somadas, cada uma na sua linha, e os avisos insistem.
  "Não informado" funciona como um cartão (`UNASSIGNED_CARD_ID`), só não tem vencimento nem aviso.
- **Mês fechado trava a compra inteira**: parcelado com parcela em mês fechado não pode ser criado,
  editado nem excluído (formulário e API 409), e o formulário oferece "Abrir, salvar e fechar de novo". Editar uma
  parcela sozinha num mês aberto pode.
- Vencimento sempre calculado: dia do cartão no mês seguinte (ou no mesmo), último dia em mês
  curto, **sábado/domingo passa para segunda** (feriado não). Excluir cartão não apaga compras: vão
  para "Não informado".
- **O limite do cartão não aparece nem é pedido** (2027-01-01); `cards.limit` ficou no banco, sem uso.
- Avisos: antecedência por cartão (no dia, 1, 2, 3, 5 ou 7 dias), no vencimento e, até marcar como
  paga, uma vez por dia por até uma semana. Horário e "insistir" na engrenagem.
- Com o módulo Bancos (só para quem tem acesso): linha "N compras do banco não estão aqui ·
  Conferir", ⚠ "Sem conferir com o banco" em cartão sem ligação. **Com banco ligado vale o número do banco** (`lib/budget/bankCards.ts`): total da fatura
  fechada e dívida. A conferência é do chat `capital-bancos`.

## Decisões do dono

- 2026-09: um módulo só para cartão; "Não informado" igual a um cartão; nenhuma fatura sai sozinha
  (ele pediu e depois desfez a "Não informado" sair no dia 1º).
- "À vista" recomendado e pré-escolhido, "em parcelas" tem que funcionar de verdade.
- Ao desenhar telas do cartão, inspire-se no app de fatura de um banco.
- 2026-11-10: dívida vinda do banco — escolheu "Mostrar ao lado" (trocado em 2027-01-01).
- 2027-01-01: **a fatura e a dívida usam o banco, no lugar da soma** ("às vezes esquecemos de colocar
  e tá tudo bem", mas a dívida tem que ser a de verdade). Fechada = total do banco; aberta = soma do
  lançado (o banco não manda); dívida = saldo do banco, que já inclui as parcelas futuras
  (conferido com Nubank, BTG e Amazon). **Nunca some lançamentos na dívida de um cartão ligado**
  ("nunca bate"), nem com saldo antigo. Fatura que a pessoa marcou como paga fica paga e sai da dívida.
- 2027-01-01: **o app não mostra limite de cartão** (vale sobre a barra do limite de 2026-12-06). No
  lugar, "Dívida total no banco" nos cartões ligados.
- 2026-12-06 (fase 2, "Aceito todas"):
  - **A fatura leva o nome do mês em que vence** (status: Aberta, Fechada, Atrasada, Paga, Próxima — um
    selo em cada fatura). Só a fatura aberta e as próximas mudam; **as que já passaram ficam como
    estavam** (`pinPastBills` ao mudar os dias do cartão; migração única `cardBillByDueMigration` em
    `instrumentation.ts`, marca em `job_runs`, que adiantou "Fatura paga" e avisos um mês e deu
    `bill_offset` 1 aos parcelados já começados em cartão "mês seguinte").
  - Cartão: "Vence no dia" e **"Fecha no dia" opcional, com "Não sei"** e um ⓘ sobre o "melhor dia de
    compra"; a escolha "mesmo mês / mês seguinte" saiu. Com Bancos, sugestão "Usar" com os dias do banco.
    Regra: fecha antes do vencimento (C<D) → vence no mesmo mês do fechamento; C≥D → no mês seguinte;
    o dia do fechamento ainda entra na fatura. Sem dia de fechamento vale a regra antiga (`dueMonth`).
  - A compra vai para a fatura pela **data da compra** (nunca hoje); no formulário, "Vai para a fatura
    que vence em …" com ‹ › para trocar (±2, só compra em 1×) — trocada à mão fica em `expenses.bill_month`.
    **O orçamento continua no mês da compra.** "Não informado" leva o nome do mês das compras.
  - Parcelado: a 1ª cobrança vem da data da compra (`nextChargeDate`, nunca antes da compra) — o
    defeito do parcelado uma fatura depois da compra em 1× acabou.
  - Tela Fatura: **um cartão por vez, em chips** (sem "Todos"); nunca somar cartões, nem no widget da
    Início (mostra a próxima fatura a pagar e as contagens "Atrasadas" / "Faturas a pagar").
  - Barra do limite: "No banco: R$ X usados de R$ Y" quando o cartão está ligado a um banco (substitui
    o "No banco" ao lado da fatura). O limite conta as faturas não pagas, inclusive compras em 1×
    trocadas para uma fatura futura.
  - Comparação com o banco (`lib/banks/cardBill.ts`, `cardBillCheck`): fatura fechada → total do banco,
    "Faltam aqui" (1× com "Lançar"; parcela com "Conferir") e "O banco pôs em outra fatura" com
    "Mover para a de dd/mm"; fatura aberta → só contagens. **Nada muda sozinho.**
    Juntar: primeiro o que a pessoa ligou, depois mesma parcela (±0,05), depois mesmo valor até 3 dias.
