---
name: capital-categorias
description: Módulo Categorias do Capital + — as 4 categorias fixas (Prazeres, Investimentos, Metas, Conhecimentos) e as especiais, as % da renda, limite e sobra, custos fixos e imprevistos divididos entre as categorias, fechar e reabrir o mês (a sobra que passa), o detalhe de uma categoria e as perguntas da primeira visita. Use para qualquer pedido sobre o orçamento por categorias, a virada do mês ou as fórmulas do orçamento.
---

# Categorias (o orçamento)

Leia antes a skill `capital-base`. Depende de Lançamentos; Histórico depende dele.
Nunca chame de "orçamento por envelopes": é **orçamento por categorias**.

## O que é para a pessoa

`/mes/[mês]/categorias`, em ordem: no topo **Renda** e **Total gasto** (o que foi para
Investimentos fica fora, numa linha "Fora isso, você separou R$ X para investir"); as quatro
categorias, cada card com a **Sobra** ("Passou" ao estourar; "Falta investir" em Investimentos) e, havendo
contas do mês por lançar, "Depois das contas: R$ X" (`TopicStanding`, `usePendingBills`,
`pendingBillsByTopic`), em destaque sobre a barra do limite ("20% da renda" no canto,
"Gastou" e "Limite" pequenos); custos fixos e imprevistos com quanto cada categoria paga; e, no fim,
fechar o mês. Detalhe em `/mes/[mês]/categoria/[id]`. Sem renda no mês, aviso com "Registrar renda".

## Onde está no código

- Telas: `components/screens/CategoriasScreen.tsx`, `CategoryDetailScreen.tsx`; peças em
  `components/month/` (`TopicCard`, `FixedCostsCard`, `SummaryHeader`, `CloseMonthSheet`,
  `ClosePastMonths`, `ClosedMonthBanner`, `MonthActions`).
- Perguntas da primeira visita e "Ajustar as %": `components/onboarding/OnboardingWizard.tsx`
  (via `useModuleIntro(..., { withSetup: true })`, aviso `intro:budget`); engrenagem
  `components/settings/CategoriesSettings.tsx`.
- Fórmulas puras: `lib/budget/calculations.ts`, `rollover.ts` (`carrySource`, `cascadeCarryIn`,
  `createMonthData`), `validation.ts` (soma 100%), `topics.ts` (`DEFAULT_TOPICS`, `FORMER_NAMES`,
  `FIXED_COST_TIP`, `withFixedText`, `enforceFixedTopics`), `categories.ts` (especiais,
  `FORMER_SPECIAL_LABELS`), `colors.ts`, `money.ts`, `date.ts`.
- Servidor: `budgetRepository.ts` (`closeMonth`, `closeMonthsBefore`, `reopenMonth`, `monthsToClose`,
  `recascadeAll`, `applyFixedTopics`), `monthEnd.ts` (`MONTH_NOT_OVER`), `fixedTopicsMigration.ts`,
  `carryOnCloseMigration.ts`, `fixedCostLabelMigration.ts`. Rotas `api/v1/months/[month]/(close|reopen|close-before|to-close)`.
- Hook da virada: `lib/hooks/useMonthsToClose.ts` (botões no widget da Início e no topo da tela).
- Testes: `lib/budget/__tests__/(calculations|rollover|topics|validation…)`, `components/month/__tests__/(CloseMonthSheet|ClosePastMonths)`,
  `components/onboarding/__tests__`, `components/settings/__tests__`, `lib/server/__tests__/(budgetRepository|monthEnd|fixedTopicsMigration)`.
  Teste do servidor: `budgetChecks` em `selfTest/checks/month.ts`.
- README: "Categorias", "Dinheiro do mês › Categorias", "Camada de dados" e "Checklist de aderência › Fórmulas".

## Fórmulas

- `proportionalFixed(t) = (fixedTotal + unforeseenTotal) × pct(t)`
- `available(t) = incomeTotal × pct(t) − proportionalFixed(t) + carryIn(t)` (o **Limite**)
- `remaining(t) = available(t) − spent(t)` (a **Sobra**); `carryIn` do mês N = sobra do N−1, inclusive negativa.
- Renda direcionada (`Income.topicId`) vai inteira para a categoria, sem passar pelas %.
- `topicsSnapshot` guarda a % de cada mês: mudar a configuração não altera meses passados.

## Regras que não podem quebrar

- **4 categorias fixas**: ninguém cria, apaga, arquiva ou renomeia; descrições fixas. Só a **%** e a
  **cor** são da pessoa (o servidor ignora o resto: `enforceFixedTopics`). Textos exatos:
  Prazeres — "Passeios, presentes, restaurantes e o que poderia esperar, mas você quer agora.";
  Investimentos — "Qualquer investimento que faça o seu dinheiro render.";
  Metas — "As conquistas maiores: casa, carro, casamento, aniversário, viagem.";
  Conhecimentos — "Tudo que agrega conhecimento: cursos, livros, eventos." (`preset` de Prazeres
  continua `diversos`). Nome antigo se troca na leitura (`withFixedText`), sem regravar o banco.
- **Especiais** (Custos Fixos, Imprevistos, Reembolso, Fora do orçamento): nome fixo, só a cor.
- **Custo fixo**: gasto de todo mês maior que o limite médio da categoria vai para Custos Fixos —
  **nunca ilustre com um valor fixo** (depende de quanto cada categoria recebe).
- Recompor a reserva é **Imprevisto**, nunca Investimentos.
- **Investimentos** não é gasto na tela: "Separou para investir", o que resta é "Falta investir"
  (não "Sobra"), sem vermelho. A matemática continua contando como gasto.
- **Nenhum total somado** das categorias (nem "Ainda posso gastar", nem "Para as categorias", nem
  linha "Total" no fechar mês).
- **A sobra só passa com o mês fechado** (`carrySource`: só `closed && !leftoversDropped`). Reabrir
  devolve a sobra ao mês e recalcula em cascata. Ao fechar: "Levar a sobra para {mês}?" →
  "Não levar" / "Levar a sobra" (`leftovers_dropped` no mês fechado).
- **Um mês só fecha depois que acabou**: mês de hoje e seguintes não têm botão ("Você fecha
  novembro quando o mês acabar") e a API recusa (`MONTH_NOT_OVER`, contando o mês de quem está mais
  adiantado no fuso). Com vários abertos: "Fechar todos os meses anteriores" e "Fechar só {mês}".
- Perguntas da primeira visita: uma por tela, cada uma com exemplo (renda, custos fixos,
  imprevistos, %). Os custos ali são **previsão** — nada é lançado. Os custos fixos ficam em
  `fixedCostsEstimate` e entram no "Depois das contas" até serem lançados ou cadastrados
  (`fixedCostsStillExpected`, sem contar duas vezes); só o que a pessoa digitou é guardado. Renda começa vazia (com exemplo). Elas **abrem sozinhas** na
  primeira visita — é o "tour inicial" do dono; o tour spotlight nunca.

## Decisões do dono

- 2026-10-18: sem total somado em lugar nenhum.
- 2026-11-01: sobra só passa com mês fechado (a versão de passar sozinha foi rejeitada).
- 2026-11-10: categorias fixas, "Prazeres", especiais sem renomear, "Reembolso", "Ajustar as %".
- 2026-11-16: Investimentos fora do "Total gasto"; mês não fecha antes de acabar (também na API).
