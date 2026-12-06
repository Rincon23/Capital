---
name: capital-inicio
description: A Início do Capital + — a tela inicial no jeito de um celular (até 5 telas de widgets lado a lado), os widgets de cada módulo, o modo de edição (segurar e arrastar, "−", bandeja de widgets, "Voltar ao padrão"), o menu ☰ no canto superior direito (com todos os apps; antiga bandeja de apps / Mais), a saudação e a conta modelo que define a Início das contas novas. Use para pedidos sobre a Início, widgets, o menu ☰ ou a organização da tela inicial.
---

# Início (a tela de celular)

Leia antes a skill `capital-base`. Não é um módulo do catálogo, mas é a porta de tudo. O conteúdo
de cada widget é do chat do módulo dele; aqui fica a casca: telas, edição, bandejas, navegação.

## O que é para a pessoa

`/mes/[mês]` (e `/`) — a Início, **sem rodapé** e **sem seletor de mês** (sempre o mês de hoje).
Até 5 **telas** lado a lado (deslizar troca, com a física do celular; quadradinhos embaixo dizem em
qual tela você está). No canto superior direito, depois do sino, o **menu ☰** abre um painel pela
direita com a conta, todo módulo com tela agrupado, Privacidade, Configurações e, para o dono,
Administração; o ☰ leva um selo com a soma dos não lidos de dentro (Lembretes, Contas do mês,
Administração). Fecha com o voltar do celular, Esc, "×", tocando fora ou empurrando para a direita.
**Modo de edição** (lápis, ou segurar num espaço vazio): segurar um widget (240 ms) e arrastar,
levar à borda (600 ms) para outra tela ou criar uma, "Mover", **"−" vermelho** para tirar, bandeja
de widgets para trazer de volta, excluir tela, "Voltar ao padrão". No topo, a saudação (primeiro
nome) e a faixa das Missões.

## Onde está no código

- Tela: `components/modules/home/HomeScreen.tsx`, `HomeDesk.tsx` (as telas), `HomeCards.tsx`
  (qual widget de cada módulo), `EditableWidget.tsx`, `WidgetTray.tsx`, `homeLayout.ts`, `HomeCard.tsx`
  (a moldura; o botão de um widget vai na prop `action`, porque link não pode conter botão).
- Widgets dos módulos: `MonthCards.tsx`, `WalletCards.tsx`, `HistoryHomeCard.tsx`,
  `BanksHomeCard.tsx`, `CalendarHomeCard.tsx` (o conteúdo é de cada módulo).
- Menu ☰: botão `MenuButton` em `HomeScreen.tsx` (some no modo de edição), painel e contagem de não
  lidos em `components/layout/AppDrawer.tsx` (`useMenuUnread`; e `MoreMenu.tsx`); física em
  `components/layout/swipePhysics.ts` e `useDirectionalDrag.ts`; `/mais` abre a Início com o menu
  aberto, `/rodape` e `/modulos` levam à Início.
- Saudação: `components/month/GreetingHeader.tsx` e `lib/budget/greeting.ts`.
- Regras puras: `lib/modules/home.ts` (`resolveHomePages`, mover/pôr/tirar/criar/excluir tela),
  `nav.ts` (`EXTRA_HOME_WIDGETS`), `flags.ts`, `catalog.ts` (`homeCard`, grupos da bandeja).
- Conta modelo: `lib/server/homeTemplate.ts` (`HOME_TEMPLATE_EMAIL`), `lib/storage/homeTemplate.ts`,
  `lib/server/modulesAlwaysOnMigration.ts`; rota `app/api/v1/settings/home/route.ts`.
- Dados: `budget_settings.home_pages` (telas), `homeHidden` (widgets tirados), `dismissed_notices`
  (dica de gesto `hint:swipe-areas`).
- Testes: `lib/modules/__tests__/(home|nav|flags)`, `lib/server/__tests__/modulesAlwaysOn.test.ts`.
- README: "Navegação: a Início como a tela de um celular" e "Módulos: todo mundo tem todos".

## Regras que não podem quebrar

- **Gestos como a tela inicial de um Android**: a tela acompanha o dedo, cede e volta quando é
  pouco, passa quando é suficiente; widget só se solta depois de **segurar**; o modo de edição
  **nunca tira a rolagem** (nada de `touch-action: none` na alça; quem trava a rolagem é o sensor).
- **Widget só sai pelo "−" vermelho**, nunca por ser solto em algum lugar. Excluir uma tela leva os
  widgets para a tela do lado; telas vazias somem ao sair.
- Botão voltar do celular: fecha o menu ☰ ou a bandeja de widgets, depois sai do modo de edição.
- Widget ≠ módulo: tirar um widget não desliga nada; um módulo pode trazer widget extra (Calendário).
  Widget novo vai para o fim da última tela; widget extra logo depois do card do seu módulo.
- Cada widget carrega os próprios dados, mostra esqueleto e, se falhar, não derruba os outros.
- O menu ☰ lista **todo** módulo que a conta tem (restrito sem acesso fica de fora, junto
  com o grupo vazio), Privacidade acima de Configurações. Configurações não repete atalhos do menu.
- **Conta modelo**: como o dono arruma a Início dela é a Início de toda conta nova e o "Voltar ao
  padrão", **sempre com todos os widgets** (só o restrito sem acesso fica de fora). Ela vê todos os
  módulos, não ganha XP, não aparece na Administração.
- Dicas de gesto aparecem uma vez (`useOneTimeHint`), somem em 6 s ou com o gesto; nunca um tour.

## Decisões do dono

- 2026-10-06: Início como launcher Xiaomi; sem rodapé; bandeja de apps = antigo Mais.
- 2026-10-12: sem seletor de mês na Início (sempre hoje).
- 2026-10-26: Início padrão = conta modelo; todas as contas receberam a do modelo uma vez.
- 2026-12-06: a bandeja de apps sai de baixo e vira o **menu ☰ no canto superior direito**; a
  setinha "Apps", o arrastar para cima e a dica `hint:apps` saíram. Pendente, só com o OK dele: uma
  novidade no sino avisando do ☰ (a antiga ainda fala em "puxar a setinha"; é do chat de Conta).
