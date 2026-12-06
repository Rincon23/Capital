---
name: capital-reserva
description: Módulo Reserva do Capital + — a reserva de emergência (quanto tem, a meta, as dívidas, "Falta para a reserva", o plano de recompor a reserva) e a reserva investida (cotas de um ativo, AUPO11 por padrão, divididas em "partes da reserva", Guardar / Retirar, cotação). Use para qualquer pedido sobre reserva de emergência, reserva investida, partes da reserva, recompor a reserva ou a cotação do ativo da reserva.
---

# Reserva (emergência + investida)

Leia antes a skill `capital-base`. Não depende de nenhum módulo (a parte de guardar/retirar
lança gasto, então essa parte precisa de Lançamentos). Grupo "Carteira". Era dois módulos
("Reserva de emergência" e "Reserva investida"); para a pessoa é uma coisa só, com duas abas.

## O que é para a pessoa

`/carteira/caixa`, abas **Emergência** e **Investida** (`?aba=investida`; o antigo
`/carteira/reserva` redireciona). A engrenagem junta tudo: reserva em conta, custos de emergência,
meses da meta e o ativo das cotas.

- **Emergência**: "R$ 8.000 de R$ 12.000" (a reserva já sem as dívidas, contra a meta), barra e
  "Faltam R$ 4.000" ou "Reserva completa ✓". Reserva em conta, investida fora das partes, dívidas e
  meta ficam em "Ver detalhes". Sem custo mensal informado não há meta: a tela pede "Diga quanto
  custa o seu mês e quanto já tem guardado" ("Preencher agora"). **Plano da reserva**: com a reserva
  no vermelho, "R$ 5.000 em 10 meses = R$ 500 por mês"; todo mês um botão lança a parcela.
- **Investida**: o valor das cotas, **Guardar / Retirar** em destaque, cotação e "Atualizar"
  embaixo. Cotas de um ativo divididas em **partes da reserva**, cada uma ligada a uma categoria do
  orçamento.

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
- Tabelas: `cash_settings`, `reserve_plans`, `reserve_contributions`, `investment_reserves`,
  `investment_buckets`, `price_cache`.
- Testes: `lib/budget/__tests__/(reserve|wallet-fixtures)`, `lib/server/__tests__/(walletRepository|quotes)`.
  Teste do servidor: `cashChecks` em `selfTest/checks/wallet.ts`.
- README: "Carteira › Reserva" (completo).

## Regras que não podem quebrar

- **Dívidas**: a do cartão é a soma das faturas **em aberto** (todos os cartões e competências,
  inclusive "Não informado"); a dos parcelados é só o que cai **depois** da competência corrente —
  cada real contado uma vez. Fatura não paga continua pesando na reserva (é o objetivo).
- **Plano da reserva**: a parcela vira um gasto **"Recompor a reserva"** como **Imprevisto**
  (marcado "Recomendado", trocável) — recompor não é investir. O plano **não mexe no saldo** da
  reserva; guarda só o que a pessoa decidiu; quanto voltou e quanto falta vêm sempre da soma das
  parcelas lançadas (pular um mês adia, duas no mesmo mês somam). Desistir não apaga os gastos.
- **Guardar** compra cotas para a parte e lança o gasto na categoria dela; **Retirar** devolve as
  cotas para "fora das partes" e lança um **estorno** (valor negativo, "AUPO11 (retirada)") na
  categoria. Nenhuma parte entrega mais cotas do que tem. Tudo numa transação só.
- Palavras: **"Partes da reserva"**, "+ Nova parte", "Nova/Editar parte da reserva", "Excluir parte
  da reserva", **"fora das partes"**, **"Separar / Retirar"** (decidido em 2026-12-06; até a mudança
  entrar, a tela ainda diz "Guardar / Retirar") — nunca "baldes", "categorias da
  reserva", "reserva livre", "sem categoria" nem "remanejar". No código continua `InvestmentBucket`,
  `investment_buckets`, `bucketId`, âncora `reserva-categorias`.
- Ninguém tem banco pré-marcado como reserva: na Reserva pelos bancos nada vem marcado.
- A tela nunca depende de uma resposta ao vivo da cotação para abrir.

## Decisões do dono

- 2026-10-19: as duas reservas viraram um módulo só, com abas.
- Recompor a reserva é Imprevisto, nunca Investimentos (setembro/2026).
- 2026-11-20: "Partes da reserva" e "fora das partes"; a aba Investida **fica no Capital +** (não
  vai para o Invest +), com AUPO11 como padrão.
- 2026-12-06 (proposta "onde está a reserva + vários investimentos", ainda **não implementada**):
  - A Investida passa a ter **vários investimentos** (ex.: AUPO11 e um fundo aberto sem código na
    B3). **Cada parte da reserva fica num investimento só**, como hoje, e o botão **"Separar /
    Retirar"** (era "Guardar / Retirar") continua dentro da aba Investida.
  - **O fundo aparece igual ao AUPO11**: cotas × valor da cota, com "R$ X por cota · data · fonte"
    e "Atualizar". A cota vem da **CVM pelo CNPJ** (Informe Diário, grátis, sem token, 1–2 dias
    úteis de atraso) ou do banco; as cotas, digitadas ou do banco.
  - A cota da CVM entra no **serviço de cotações do Invest +** (outro repositório).
  - A "Reserva em conta" sai da engrenagem e vira a lista **"Onde está a sua reserva"** na aba
    Emergência (itens com nome, digitados ou do banco); a engrenagem fica com custos e meses.
