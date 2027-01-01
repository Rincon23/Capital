---
name: capital-reserva
description: Módulo Reserva do Capital + — a reserva de emergência (quanto tem, a meta, as dívidas, "Falta para a reserva", o plano de recompor a reserva, e "Onde está a sua reserva": os lugares do dinheiro) e a reserva investida (um ou mais investimentos — AUPO11, um fundo pelo CNPJ, um investimento do banco — divididos em "partes da reserva", Separar / Retirar, cotação da B3 e cota da CVM). Use para qualquer pedido sobre reserva de emergência, reserva investida, partes da reserva, recompor a reserva ou a cotação dos investimentos da reserva.
---

# Reserva (emergência + investida)

Leia antes a skill `capital-base`. Não depende de nenhum módulo (a parte de guardar/retirar
lança gasto, então essa parte precisa de Lançamentos). Grupo "Carteira". Era dois módulos
("Reserva de emergência" e "Reserva investida"); para a pessoa é uma coisa só, com duas abas.

## O que é para a pessoa

`/carteira/caixa`, abas **Emergência** e **Investida** (`?aba=investida`; o antigo
`/carteira/reserva` redireciona). A engrenagem fica só com a meta (custos de um mês sem renda e
meses).

- **Emergência**: "R$ 8.000 de R$ 12.000" (a reserva já sem as dívidas, contra a meta), barra e
  "Faltam R$ 4.000" ou "Reserva completa ✓". Logo abaixo, **"Onde está a sua reserva"**: lugares com
  nome e valor (digitado, "Não informar", ou do banco, que segue o saldo), "+ Adicionar" (Conta ou
  dinheiro guardado / Do banco / Investimento em cotas), a linha "Reserva investida (só o que está
  fora das partes)" e o "Total guardado". **Plano da reserva**: com a reserva no vermelho,
  "R$ 5.000 em 10 meses = R$ 500 por mês"; todo mês um botão lança a parcela.
- **Investida**: vários investimentos (Na bolsa, Fundo (CNPJ), Do banco, Digitar), cada um como o
  AUPO11: cotas × cota, "R$ X por cota · data · fonte", "Atualizar" e "Comprar ou vender".
  **Separar / Retirar** e "+ Investimento" no topo. As cotas são divididas em **partes da
  reserva**, cada uma num investimento só e ligada a uma categoria do orçamento.

## Onde está no código

- Tela: `components/screens/CaixaScreen.tsx` (`ReserveTab`), `components/wallet/InvestedReserve.tsx`,
  `components/wallet/WalletProvider.tsx`; rota `app/(app)/carteira/caixa/page.tsx`.
- Widget: `CashHomeCard` em `components/modules/home/WalletCards.tsx`.
- Regras puras: `lib/budget/cash.ts` (`computeCashReport`, `DEFAULT_RESERVE_MULTIPLIER = 6`),
  `reserve.ts` (o plano: `summarizeReservePlan`, `RESERVE_CONTRIBUTION_LABEL`), `investments.ts`
  (`summarizeInvestments`, `freeReserveQuotas`, `isPriceStale`).
- Servidor: `walletRepository.ts` (`getSnapshot`, `saveCashSettings`, `saveReservePlan`,
  `deleteReservePlan`, `contributeToReserve`, `setTicker`, `tradeQuotas`, `saveBucket`,
  `deleteBucket`, `allocate`, `refreshPrice`; `DEFAULT_TICKER = 'AUPO11'`), `quotes.ts` (a cotação
  vem do serviço de cotações do **Invest +**: `QUOTES_SERVICE_URL`/`QUOTES_SERVICE_TOKEN`; sem
  resposta, último preço), `reserveModuleMigration.ts`.
- Reserva pelos bancos: `lib/server/banks/repository.ts` (`writeReserve`, `feeds_reserve`), rota
  `api/v1/banks/reserve` — a parte do Open Finance é do chat `capital-bancos`.
- API: `app/api/v1/wallet/(cash|investments/**|reserve/**)`.
- Lugares: `reserve_places` (nome, valor ou null = "Não informar", ou ligado a bank_account /
  bank_investment, que segue o saldo do banco; `writeReserve` copia o saldo depois de cada leitura).
  A soma dos lugares é `CashReport.reserveAccount`.
- Investimentos: `reserve_assets` (ticker OU cnpj, bankInvestmentId, quotas — null = só o saldo —,
  manualPrice, manualValue). `investment_buckets.asset_id` diz de qual investimento é a parte.
- Código: `lib/server/reserveRepository.ts` (tudo da reserva; a walletRepository só delega),
  `lib/budget/investments.ts` (`summarizeAsset`/`summarizeInvestments`), `lib/budget/cash.ts`
  (`summarizePlace`/`sumPlaces`), telas `components/wallet/ReservePlaces.tsx` e
  `components/wallet/InvestedReserve.tsx`.
- Rotas novas: PUT/DELETE `/api/v1/wallet/reserve/places/{id}`, PUT/DELETE
  `/api/v1/wallet/investments/assets/{id}`, POST `/api/v1/wallet/investments/assets/{id}/quotas`.
  As antigas (ticker, quotas, cash com reserveAccountAmount) ficaram para app em cache.
- Cota de um investimento, nesta ordem: mercado (B3 pelo código, CVM pelo CNPJ — chave
  "CVM:<14 dígitos>" no price_cache, com `quote_date`) → a cota do banco → a digitada. As cotas vêm
  do banco quando ele manda quantity > 0. Velha: B3 > 1 h, CVM > 7 dias, banco sem leitura > 48 h.
  Auto-atualização ao abrir: B3 15 min, CVM 3 h.
- A cota da CVM vem do serviço de cotações do Invest + (`lib/server/cvmFunds.ts` lá: Informe
  Diário baixado 1×/dia depois das 9h, tabela `fund_quotas`).
- Colunas antigas sem uso: `investment_reserves`, `cash_settings.reserve_account_amount`,
  `feeds_reserve` dos bancos (a migração `lib/server/reserveAssetsMigration.ts`, job
  'reserve-assets', copiou: ativo → investimento 'principal'; marcados nos bancos → lugares
  'banco-<id>'; senão a "Reserva em conta" > 0 → lugar 'reserva-em-conta').
- Teste do servidor: `cash.report` (lugares + só o saldo) e `cash.investments` (dois investimentos,
  uma parte), em `cashChecks` (`selfTest/checks/wallet.ts`).
- Tabelas: `cash_settings`, `reserve_plans`, `reserve_contributions`, `reserve_places`,
  `reserve_assets`, `investment_buckets`, `price_cache` (migração `0040_reserva_varios_investimentos`).
- Testes: `lib/budget/__tests__/(reserve|reserve-investments|wallet-fixtures)`,
  `lib/server/__tests__/(walletRepository|quotes|reserveAssetsMigration)`.
- README: "Carteira › Reserva" (completo).

## Regras que não podem quebrar

- **Dívidas**: a de um cartão ligado a um banco é o saldo do banco (2027-01-01, `cardDebts` em
  `lib/budget/bankCards.ts`; as parcelas futuras já estão nele; "Dívida dos parcelados" é só dos cartões sem banco). Dos outros, a do cartão é a soma das faturas **em aberto** (todos os cartões e competências,
  inclusive "Não informado"); a dos parcelados é só o que cai **depois** da competência corrente —
  cada real contado uma vez. Fatura não paga continua pesando na reserva (é o objetivo).
- **Plano da reserva**: a parcela vira um gasto **"Recompor a reserva"** como **Imprevisto**
  (marcado "Recomendado", trocável) — recompor não é investir. O plano **não mexe no saldo** da
  reserva; guarda só o que a pessoa decidiu; quanto voltou e quanto falta vêm sempre da soma das
  parcelas lançadas (pular um mês adia, duas no mesmo mês somam). Desistir não apaga os gastos.
- **Guardar** compra cotas para a parte e lança o gasto na categoria dela; **Retirar** devolve as
  cotas para "fora das partes" e lança um **estorno** (valor negativo, "AUPO11 (retirada)") na
  categoria. Nenhuma parte entrega mais cotas do que tem. Tudo numa transação só.
- Palavras: **"Onde está a sua reserva"**, **"Partes da reserva"**, "+ Nova parte", "Nova/Editar
  parte da reserva", "Excluir parte da reserva", **"fora das partes"**, **"Separar / Retirar"** (foi
  "Guardar / Retirar" até 2026-12-06) — nunca "baldes", "categorias da reserva", "reserva livre",
  "sem categoria" nem "remanejar". No código continua `InvestmentBucket`, `investment_buckets`,
  `bucketId`, âncora `reserva-categorias`.
- **Nada conta duas vezes**: um investimento do banco é um lugar de "Onde está a sua reserva" ou um
  investimento da Investida, nunca os dois (servidor recusa com ALREADY_IN_RESERVE; índices únicos).
- **Cada parte da reserva fica num investimento só**; um investimento "só o saldo" (sem cotas) não
  recebe partes.
- **Nunca excluir um investimento com cotas nas partes.** Cotas numa parte são dinheiro que o
  orçamento já gastou: só saem por "Retirar" (com o estorno). O servidor recusa (`deleteAsset` →
  400 ASSET_HAS_PARTS, mensagem de `fullPartsMessage`) e a tela leva para "Retirar" na parte cheia;
  partes com 0 cotas saem junto. "Retirar tudo" zera a parte (sobra de menos de meio centavo vira 0).
  (2026-12-11: o dono perdeu Metas e Conhecimentos ao excluir o AUPO11; recuperado pelo backup.)
- Ninguém tem banco pré-marcado como reserva: na Reserva pelos bancos nada vem marcado.
- A tela nunca depende de uma resposta ao vivo da cotação para abrir.

## Decisões do dono

- 2026-10-19: as duas reservas viraram um módulo só, com abas.
- Recompor a reserva é Imprevisto, nunca Investimentos (setembro/2026).
- 2026-11-20: "Partes da reserva" e "fora das partes"; a aba Investida **fica no Capital +** (não
  vai para o Invest +), com AUPO11 como padrão.
- 2026-12-06 (implementado em 2026-12-07):
  - A Investida tem **vários investimentos**: Na bolsa, Fundo (CNPJ), Do banco, Digitar.
    **Cada parte da reserva fica num investimento só**. O botão **"Separar / Retirar"** (era
    "Guardar / Retirar") fica no topo da aba Investida, com "+ Investimento" ao lado.
  - **O fundo aparece igual ao AUPO11**: cotas × valor da cota e "R$ X por cota · data · fonte",
    com "Atualizar". A cota vem da CVM pelo CNPJ, que a pessoa digita. Enquanto a CVM não traz,
    vale a cota do banco ou a digitada, e a tela avisa.
  - A cota da CVM é buscada pelo **serviço de cotações do Invest +**.
  - A "Reserva em conta" saiu da engrenagem e virou a lista **"Onde está a sua reserva"**, na aba
    Emergência; a engrenagem ficou só com a meta.
