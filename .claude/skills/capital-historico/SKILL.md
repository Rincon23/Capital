---
name: capital-historico
description: Módulo Histórico do Capital + — a evolução mês a mês dos gastos, o gasto de cada mês contra a média e a renda, as categorias de um mês e cada categoria ao longo dos meses, com os gráficos (Recharts). Use para pedidos sobre a tela Histórico, os gráficos de gastos ou o widget do Histórico na Início.
---

# Histórico

Leia antes a skill `capital-base`. Depende de Categorias.

## O que é para a pessoa

`/historico`, aba **Gastos**: um mês em destaque (gasto contra a média da própria pessoa e % da
renda), barras por mês que se tocam para trocar de mês (com a marca tracejada da renda), as
categorias daquele mês (gasto / limite / sobra, levando ao detalhe da categoria) e uma categoria de
cada vez ao longo dos meses (Gasto × Limite, ou Sobra). Sem gasto em mês nenhum, no lugar do gráfico
de zeros vem a frase com "Lançar gasto" (abre Lançamentos com `?lancar=gasto`).

## Onde está no código

- Tela: `components/screens/HistoricoScreen.tsx` → `components/history/SpendingHistory.tsx` e
  `MonthBars.tsx`; rota `app/(app)/historico/page.tsx`.
- Widget: `components/modules/home/HistoryHomeCard.tsx`.
- Dados: `lib/hooks/useAllMonths.ts`; cálculos de `lib/budget/calculations.ts` (`splitSpending`
  para separar Investimentos).
- Gráficos com `recharts` — antes de desenhar um gráfico novo, leia a skill `dataviz`.
- Teste do servidor: `historyChecks` em `selfTest/checks/month.ts` (rollover, "Não levar",
  fechar todos).
- README: "Dinheiro do mês › Histórico".

## Regras que não podem quebrar

- Em Investimentos as palavras são **"Separou"** e **"Falta investir"**, sem vermelho.
- **As barras e o "Você gastou" somam Investimentos de propósito**: o gasto de um mês inclui o que
  veio do mês anterior (a fatura do cartão), então pode passar do "Total gasto" das Categorias, e
  está certo. Não reabra isso.
- A antiga aba **Investimentos** saiu para o **Invest +** (outro app, outro repositório) — não
  traga investimentos de volta para o Capital +.
- Sem total somado das categorias (regra de `capital-categorias`).

## Decisões do dono

- 2026-10-19: repaginada (barras tocáveis, mês em destaque, uma categoria por vez); tabela, medidores
  de aderência e as três linhas antigas saíram.
- 2026-11-09: investimentos foram para o Invest +.
- 2026-11-20: o Histórico **fica como está** — as barras continuam incluindo Investimentos.
