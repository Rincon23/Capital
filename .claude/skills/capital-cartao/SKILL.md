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
