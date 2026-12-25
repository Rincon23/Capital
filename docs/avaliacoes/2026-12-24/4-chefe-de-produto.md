# Capital +: o que vale mudar (rodada de 24/12/2026)

Li os três relatórios, as skills, as decisões do dono e o código. Não rodei o app: "confirmado" aqui quer dizer lido no código, não repetido na tela.

# PARTE 1. Para o dono

## Os 5 mais importantes

**1. Corrigir uma compra parcelada pode mudar as suas contas**
- **Problema:** você abre uma compra que já teve parcela vencida, só para arrumar o nome. O app diz "Essa compra já começou" e já deixa marcado "Começar a contar de agora". Se salvar assim, o valor sai do mês da compra e as parcelas vencidas somem das faturas. Se o mês da compra estiver fechado, o app recusa.
- **Quem viu:** o Novato, num tênis comprado no mesmo dia. O resto achei no código.
- **Solução:** essa pergunta só aparece ao cadastrar uma compra antiga. Editar nunca muda o jeito de contar. Escolher o cartão depois acerta a primeira cobrança sozinho.
- **Texto na tela:** nenhum novo; some o aviso errado.
- **Tamanho** M · **Risco** médio (mexe com dinheiro) · **Chat** Cartão
- **Prova:** "Você comprou um tênis em 3x hoje. Cadastre o cartão e ponha a compra nele." Hoje são uns 13 toques e um susto. Deve dar 3 faturas, sem "já caiu".

**2. Digitar um valor novo gruda no antigo**
- **Problema:** corrigir R$ 112,27 para R$ 90,40 virou R$ 1.122.790,40. No limite do cartão é pior: diz "Cartão salvo" e não muda nada.
- **Quem viu:** o Dia a dia em 4 campos; o Novato salvou uma renda de 30 milhões.
- **Solução:** tocar num valor já preenchido seleciona tudo, e o número novo substitui. Um segundo toque põe o cursor no fim. Lançar pelos centavos continua igual. O limite do cartão e os custos da Reserva passam a usar o mesmo campo. "Em quantas vezes" começa vazio, com "Ex.: 10".
- **Tamanho** M · **Risco** baixo; testar em Android e iPhone de verdade · **Chat** Interface
- **Prova:** "O mercado foi R$ 90,40, não R$ 55. Corrija." Tem que sair certo de primeira.

**3. "Excluir" apaga na hora, sem perguntar**
- **Problema:** o botão fica colado no Salvar e não tem volta. Vale para gasto, renda e compra parcelada, que some de todos os meses. O resto do app já pergunta.
- **Quem viu:** o Dia a dia, 2 vezes. Renda e parcelada achei no código.
- **Solução:** a mesma pergunta que já existe no app.
- **Texto:** "Excluir Mercado? R$ 55,00 sai de dezembro." Na parcelada: "Apaga as 3 parcelas, em todos os meses." Botões "Manter" e "Excluir".
- **Tamanho** P · **Risco** baixo · **Chat** Lançamentos (e Cartão, na parcelada)
- **Prova:** "Apague a padaria. Depois toque em Excluir em outro gasto e desista."

**4. O app aberto não se atualiza, nem quando o mês vira**
- **Problema:** se ele ficou aberto no celular, ao voltar mostra os números de antes. Se o mês virou, a Início continua no mês passado. Um gasto lançado em 1º de janeiro pode entrar com a data de 1º de dezembro.
- **Quem viu:** o Design viu R$ 355 e depois R$ 7.510. A parte da virada do mês achei no código.
- **Solução:** ao voltar para o app, ele busca os números em silêncio, sem tela de espera. Na Início, vai para o mês de hoje.
- **Tamanho** M · **Risco** médio: não pode fechar nem limpar um formulário aberto · **Chat** Interface
- **Prova:** deixar a Início aberta, lançar um gasto em outra aba e voltar. O total já deve estar certo.
- **Vale fazer antes do dia 1º.**

**5. A "Sobra" engana**
- **Problema:** é a pergunta principal, "quanto ainda posso gastar?", e o Novato ficou sem resposta. O app mostrava "Sobra R$ 289" em Prazeres, mas o aluguel já cadastrado ainda ia tirar R$ 200. Quando estoura, aparece "Sobra −R$ 671,73".
- **Quem viu:** Novato e Design.
- **Solução:** cada categoria diz a própria situação, na Início e em Categorias. Continua sem total somado e sem mudar nenhuma conta.
- **Texto:** "Sobra R$ 289,00", "Passou R$ 671,73" (em vermelho, sem o menos) ou "Falta investir R$ 729,66". Em Categorias, se falta conta: "Depois das contas: R$ 89,00". No alto, no lugar da frase atual: "Faltam R$ 1.000,00 em contas do mês ›".
- **Tamanho** M · **Risco** médio (conta nova, só de leitura) · **Chat** Categorias (e Início)
- **Prova:** "Você ganha R$ 3.000 e tem aluguel de R$ 1.000. Quanto ainda dá para o lazer?" Com os dados do Novato, a resposta certa é R$ 89.

## Rápidos de arrumar
1. **Data de outro mês:** trocar "fora de 2026-12. Tudo bem…" por "Conta em dezembro, mesmo com data de novembro." (Lançamentos)
2. **Cortes na tela:** o botão "Instalar o app" vaza para o lado, e "Configurações" sai cortado no menu. (Conta e Interface)
3. **Textos que enganam:** "Fatura paga" vira "Marcar como paga"; tirar "ainda não lançada" da fatura; no Calendário, "Nenhum lembrete com data até 23/01"; nas boas-vindas, "Saiba quanto ainda dá para gastar em cada categoria."
4. **Centavos das parcelas:** a última acerta a diferença. 5x de R$ 499,99 deixa de somar R$ 500,00. É o maior desta lista. (Cartão)
5. **"Ajustar as %":** diz que desconta imprevistos, mas não desconta os do mês. (Categorias)
6. **Compra no cartão sem cartão cadastrado:** mostrar "Em qual cartão?" com "+ Cadastrar cartão" e "Não informar". (Lançamentos)
7. **Salvou e não avisou:** compra parcelada ganha aviso, e a engrenagem da Reserva fecha ao salvar. (Lançamentos e Reserva)
8. **Cartão na Início:** tocar abre a fatura que ele mostra, não a do cartão padrão. (Cartão)

## Vale repensar (só se você quiser)
**Gasto com data de um mês que você nunca usou no app.** Em 03/11 você decidiu que ele fica no mês da tela, para não cortar a sobra que veio de antes. Mas quem está no primeiro mês não tem sobra de antes para perder, e é quem mais lança coisa atrasada. Proposta: só nesse caso, o gasto iria para o mês da data. O texto do Rápido 1 já ajuda sem mexer na regra.

## Não estraguem
- "Lançar gasto" sempre à vista, com o cursor no valor e a descrição opcional.
- O aviso depois de lançar, com "Desfazer".
- As 4 perguntas de Categorias e "De onde vem o limite".
- O cadastro do cartão, com "Não sei", e "Vai para a fatura que vence em…".
- "Faltam R$ 4.300,00" com a barra, "Tudo lançado ✓" e "Salvar as alterações?".
- O tema escuro, o Histórico e a abertura de Bancos.

## Descartados
**Contra decisões suas**
- Categoria para mercado: as 4 são fixas.
- Um número único de "posso gastar".
- Mudar o Histórico.
- Encolher a faixa do XP.
- Trocar "fora das partes".

**Função nova, e você quer menos**
- Salário que se repete.
- Contas e faturas no Calendário.
- Quem deve e quando cobrar, no Reembolso.

**Enganos ou sem efeito**
- **"Outra sessão estava usando a conta":** não havia.
- **"Começar só fecha a janela":** no código ele leva a Lançamentos e acende o "+ Renda". Conferir na tela antes de mexer.
- **"A Reserva abre em outro mês":** o menu fica na Início, que volta para hoje. Pelo código, só acontece por link direto.
- **Centavo na divisão dos custos fixos:** existe, mas nenhuma tela mostra essa soma.
- **Vencimento no feriado:** limite conhecido, porque o app não tem calendário de feriados.

**Bons, para a próxima rodada**
- Lista de Lançamentos por dia, mostrando cartão e parcelas.
- Erro ao lado do campo.
- Botões flutuantes que encolhem ao rolar.
- "19 gastos" virar "19 lançamentos".

---

# PARTE 2. Respostas às quatro perguntas

**1. Gasto de outro mês: regra, com texto ruim.**
- A decisão de 03/11 manda o gasto para o mês da data só se esse mês já foi usado. Mês nunca usado, data futura e edição ficam no mês da tela.
- Novembro nunca tinha sido usado nessa conta. Por isso funcionou quando ele lançou a partir de novembro.
- A lacuna é o aviso, que não diz onde o gasto vai contar. A renda não tem aviso nenhum.

**2. R$ 400 contra R$ 589, e a sobra parada: regra, mas a tela não explica.**
- Os R$ 400 são previsão: (3.000 − 1.000) × 20%. Os R$ 589 contam só o que foi lançado: 600 − 20% de 55. Isso é decisão de 10/11, que também pede que a tela deixe claro.
- A frase "Os limites caem quando você lançar…" some assim que existe qualquer custo fixo. O mercado de R$ 55 a apagou.
- A pessoa precisa ver quanto resta depois das contas que já cadastrou (item 5).

**3. Dado velho: não é cache; é tela aberta que não se atualiza.**
- **Confirmado no código:**
  - O service worker não guarda `/api` nem páginas, e em desenvolvimento não guarda nada.
  - As chamadas usam `no-store` dos dois lados, e a página não traz valores.
  - Mês e carteira só são lidos ao montar a tela ou depois de salvar nela. Ao voltar para o app, só as Missões se atualizam.
  - "Lançar" pela notificação grava sem avisar a tela aberta.
- **Hipótese:** o Design pegou uma aba que já estava aberta desde o Novato (R$ 355 é o total que ele deixou).
- **Para confirmar:** abrir a Início em duas abas, lançar em uma e olhar a outra.

**4. "Uma parcela já caiu": é defeito, e maior do que parecia.**
- Sem cartão, a primeira cobrança fica no dia da compra, e o formulário conta como vencida toda cobrança até hoje.
- Ao editar, trocar o cartão não refaz essa data.
- O formulário não diferencia cadastrar de editar. Qualquer compra com cobrança vencida e sem "parcelas pagas" cai em "Começar a contar de agora".

---

# PARTE 3. Para quem conserta

**Item 1** — `C:\Users\enzor\Desktop\Projetos Git\Capital\components\card\InstallmentFormSheet.tsx`
- Linhas 105-106 e 128-137: com `plan` sem `paidCount`, `paid` fica vazio, `paidCount` vira `alreadyFell` e `accounting` vira `installment`. O `build()` grava isso.
- Mostrar `PastChargesSection` só sem `plan`, ou com `plan.paidCount > 0`. Editando, manter `paidCount` e `accounting`.
- Linhas 117-121: `followCharge` sai cedo quando há `plan`. Refazer a data só se a primeira cobrança ainda for a automática do cartão e da data anteriores. Não tocar em plano com `billOffset`.
- A origem da data é `C:\Users\enzor\Desktop\Projetos Git\Capital\components\month\ExpenseFormSheet.tsx`, linha 194.
- Quem regrava os meses é `writePlan`, em `C:\Users\enzor\Desktop\Projetos Git\Capital\lib\server\walletRepository.ts` (715-783).
- Não achei teste desse formulário. Criar: editar o nome de um plano `upfront` com 2 cobranças vencidas não muda nenhum número.

**Item 2** — `C:\Users\enzor\Desktop\Projetos Git\Capital\components\ui\AmountInput.tsx`
- `toEnd` no foco e no clique (41-44, 58-59). No foco com valor, selecionar tudo; o clique que deu o foco não pode desfazer a seleção; o clique seguinte chama `toEnd`. O `useLayoutEffect` (34-39) já segura o cursor ao digitar.
- Precisa de uma versão compacta para dois campos de texto comuns: `C:\Users\enzor\Desktop\Projetos Git\Capital\components\card\CardFormSheet.tsx` (215-222) e `C:\Users\enzor\Desktop\Projetos Git\Capital\components\screens\CaixaScreen.tsx` (754-762).
- O limite "salvo" que não muda: "1000,003000" é lido como 1000,003.
- Campos `type="number"` ("Vence no dia", "Meses de reserva", "Parcelas já pagas"): selecionar no foco. O "10" está em `ExpenseFormSheet.tsx`:191 e `InstallmentFormSheet.tsx`:97.

**Item 3**
- `handleDelete` sem confirmação: `ExpenseFormSheet.tsx`:355, `InstallmentFormSheet.tsx`:202 e `C:\Users\enzor\Desktop\Projetos Git\Capital\components\month\IncomeFormSheet.tsx`:119.
- Usar `useConfirm`. Ele dá erro fora do `ConfirmProvider`, então os testes precisam do provedor.
- Preferi perguntar a "Desfazer": regravar o gasto pode perder ligações, como a do banco (não verifiquei essa).

**Item 4**
- Leitura só ao montar: `C:\Users\enzor\Desktop\Projetos Git\Capital\lib\hooks\useMonthData.ts` (60-80) e `C:\Users\enzor\Desktop\Projetos Git\Capital\components\wallet\WalletProvider.tsx` (49-64).
- Modelo a seguir: `visibilitychange` em `C:\Users\enzor\Desktop\Projetos Git\Capital\components\missions\MissionsProvider.tsx` (251-266). Incluir `pageshow`.
- A atualização não pode ligar `loading`, senão Categorias pisca "Carregando…".
- Virada do mês: a Início usa o mês do endereço, e `defaultDateForMonth` (`ExpenseFormSheet.tsx`:57-61) devolve o dia 1 de um mês que não é o atual. Trocar de mês só na Início, sem folha aberta e fora do modo de arrumar.
- Notificação: `runAction` em `C:\Users\enzor\Desktop\Projetos Git\Capital\public\sw.js` (153-166).

**Item 5**
- Rótulos: `leftoverLabel` em `C:\Users\enzor\Desktop\Projetos Git\Capital\components\month\TopicCard.tsx` (13-16), `C:\Users\enzor\Desktop\Projetos Git\Capital\components\screens\CategoryDetailScreen.tsx` (72) e o widget em `C:\Users\enzor\Desktop\Projetos Git\Capital\components\modules\home\MonthCards.tsx` (129-147). O "Sobra" único do widget vale até para Investimentos, contra a regra.
- "Depois das contas": função pura em `lib/budget`, com teste, sobre `recurringChecklist().pending`. Custo fixo e imprevisto × % da categoria; conta de uma categoria, inteira (ou a parcela, se conta uma por mês); Reembolso e Fora do orçamento, zero. Só no mês de hoje.
- As telas `/mes` não têm `WalletProvider`: buscar a carteira em Categorias.
- Frase do alto: `C:\Users\enzor\Desktop\Projetos Git\Capital\components\screens\CategoriasScreen.tsx` (185-196). Sem conta cadastrada: "Aluguel, luz? Cadastre em Contas do mês ›".
- "Adicionar custo fixo" abre um gasto único. Trocar por "Lançar custo fixo" em `C:\Users\enzor\Desktop\Projetos Git\Capital\components\month\FixedCostsCard.tsx` (111).

**Rápidos**
- **1:** `ExpenseFormSheet.tsx`:477-483, e há teste com o texto antigo. Compra parcelada em "contar tudo" vai para o mês da data (`writePlan`), então o texto dela é outro.
- **2:** `C:\Users\enzor\Desktop\Projetos Git\Capital\components\screens\ConfiguracoesScreen.tsx`:89 (`mx-4 w-auto` sobre `w-full`) e `C:\Users\enzor\Desktop\Projetos Git\Capital\components\layout\MoreMenu.tsx`:156.
- **3:**
  - Fatura: `C:\Users\enzor\Desktop\Projetos Git\Capital\components\screens\CartaoScreen.tsx`:494 e 845-893.
  - Calendário: `C:\Users\enzor\Desktop\Projetos Git\Capital\components\modules\home\CalendarHomeCard.tsx`:82. Ele só conta lembretes de uma vez; por isso "com data".
  - Boas-vindas: `C:\Users\enzor\Desktop\Projetos Git\Capital\components\missions\WelcomeCard.tsx`:26.
- **4:** `C:\Users\enzor\Desktop\Projetos Git\Capital\lib\budget\installments.ts`:76.
  - Todas as parcelas ficam arredondadas como hoje, e a última é o total menos as outras. A soma dá o total exato, então a preocupação do comentário (72-74) deixa de existir, e as parcelas já lançadas não mudam, fora a última.
  - Trocar em `plannedCharges`, `installmentDebt`, `installmentExpense` e `advanceTotal`. `wallet-fixtures.test.ts` espera o valor sem arredondar.
- **5:** `C:\Users\enzor\Desktop\Projetos Git\Capital\components\onboarding\OnboardingWizard.tsx`:79-90 só busca custos fixos. Não gravar o valor real por cima da estimativa (linha 132).
- **6:** `C:\Users\enzor\Desktop\Projetos Git\Capital\components\ui\CardPicker.tsx`:29 devolve nada sem cartões.
- **7:** `C:\Users\enzor\Desktop\Projetos Git\Capital\components\month\MonthShell.tsx`:240-247 não avisa. Na Reserva o aviso existe, mas fica atrás da folha (`Toast` z-45, folha z-50).
- **8:** `C:\Users\enzor\Desktop\Projetos Git\Capital\components\modules\home\WalletCards.tsx`:75 aponta sempre para `/cartao`, que só aceita a aba.

**Fora do app:** `C:\Users\enzor\Desktop\Projetos Git\Capital\.claude\skills\capital-cartao\SKILL.md` está sem o começo (nome, descrição, regras). Tem 24 linhas e começa no meio das decisões. Recuperar do histórico do git antes de mandar os itens 1 e 4 ao chat do Cartão.

**Ordem sugerida:** 4 (por causa do dia 1º), 1, 3, 2 e 5. Os itens 1, 2 e 3 mexem nos mesmos formulários: um chat por vez.

