---
name: capital-interface
description: A interface do Capital + como um todo (não é um módulo, mas é uma parte própria) — o visual, as cores e o tema claro/escuro, os componentes compartilhados (BottomSheet, Toast, ConfirmSheet, Switch, Chip, ProgressBar, AmountInput…), cabeçalho e voltar, gestos e animações, o motor dos tours e o botão "?", ícones dos módulos, textos da interface, acessibilidade, o PWA (service worker, manifest, ícones, instalar). Use para pedidos sobre o jeito do app, consistência visual, um componente usado em várias telas, tema, gestos ou o PWA.
---

# Interface (o visual e as peças de todas as telas)

Leia antes a skill `capital-base`. Esta parte cuida do que é **comum** a todas as telas. O conteúdo
de uma tela é do chat do módulo dela; quando a mudança aqui muda várias telas, confira cada uma.

## Onde está no código

- Tema e cores: `app/globals.css` (Tailwind 4, variáveis em `:root` e `.dark`: `--background`,
  `--card`, `--primary` verde, `--danger`/`--warning`/`--success` e os `-fill`/`-bg`, `--series-1…8`
  para gráficos), `components/providers/ThemeProvider.tsx` (claro/escuro/sistema, em `localStorage`),
  fonte Geist em `app/layout.tsx`. Cor das categorias: `lib/budget/colors.ts`.
- Componentes: `components/ui/*` — `BottomSheet` (+ `sheetHistory.ts`: voltar do celular fecha a
  folha; `unsavedChanges.ts`: "Salvar as alterações?"), `ConfirmSheet` (`useConfirm`), `Toast`
  (`queued: true` para o que é bônus e espera a confirmação do que foi salvo),
  `Fab`, `Switch`, `Chip`, `ProgressBar`, `IconTile`, `InfoTip` (o ⓘ), `AmountInput`, `PercentInput`,
  `CategoryPicker`, `CardPicker`, `useOneTimeHint`.
- Layout e gestos: `components/layout/PageHeader.tsx` (seta de voltar à Início),
  `swipePhysics.ts`, `useDirectionalDrag.ts`; troca de mês `components/month/MonthSwipe.tsx`,
  `MonthSwipeHint.tsx`, `MonthSwitcher.tsx`. Drag com `@dnd-kit`.
- Tours: motor `components/modules/tour/TourProvider.tsx` (driver.js, `tourSheets.ts`, `homeReveal.ts`),
  estilo `components/onboarding/tour.css`, botão `components/modules/ModuleHelpButton.tsx`,
  primeira visita `useModuleIntro.ts`; os passos de cada módulo em `lib/modules/tours.ts`.
- Ícones: `lucide-react`; ícone e tom de cada módulo em `components/modules/visuals.ts`.
- PWA: `public/manifest.json`, `public/sw.js` (cache, push, botões das notificações; suba
  `CACHE_VERSION` quando os assets mudarem), `public/offline.html`, `components/pwa/*` (registrar o
  service worker, instalar o app, dica das notificações), ícones gerados por `scripts/generate-icons.mjs`.
- Provedores: `components/providers/*` (`AppProviders`, `AuthProvider`, `SettingsProvider` — junta e
  enfileira os avisos vistos, que só crescem).
- Testes: `components/ui/__tests__`, `components/pwa/__tests__`, `lib/modules/__tests__/tours.test.ts`
  (todo módulo tem tour e botão "?", toda âncora existe, ≤ 4 passos de uma linha).

## Regras que não podem quebrar

- **Mobile first**: pensado para 375×812; alvos de toque ≥ 44 px; valor com teclado numérico;
  rótulo em todo campo; contraste AA nas cores de estado. Confira sempre claro **e** escuro.
- **Gestos como a tela inicial de um Android** (segue o dedo, cede e volta, segurar antes de
  arrastar, edição nunca tira a rolagem) — ver `capital-inicio`.
- **Edição em `BottomSheet` com `<form>`** (ou `data-edit-scope` + `data-edit-save`): o voltar do
  celular fecha a folha de cima e só pergunta "Salvar as alterações?" se algo mudou. Folha cuja ação
  não é edição passa `confirmDiscard={false}`. Folha aberta de dentro de algo com `transform` vai por
  portal para o `document.body`.
- **Voltar ao app relê os dados** em silêncio (`lib/hooks/useAppReturn.ts`: visível de novo, bfcache ou
  aviso do service worker). Tela nova que guarda dados do servidor usa o mesmo hook.
- **Campo de valor**: tocar num valor já preenchido seleciona tudo; o segundo toque põe o cursor no fim
  (`AmountInput`/`AmountField`; `selectOnFocus` nos numéricos). Apagar sempre pergunta (`useConfirm`).
- **Pouco texto**: no máximo uma linha curta de ajuda visível por tela; o resto num ⓘ ou fora. Erro
  curto ("Não foi possível salvar. Tente de novo."). Confirmação: título e uma frase.
- Palavras do dia a dia (tabela "Palavras da interface" do README): "na fatura de", "Falta para a
  reserva", "Meta da reserva", "Guardar / Retirar", "devolução", "telas", "dividido entre as
  categorias"; nunca "competência", "envelopes", "baldes", "rateio" na tela.
- Nome do app: **"Capital + "** com U+00A0 antes do "+" em HTML; ícone: C branco com contorno
  preto, "+" amarelo no alto à direita, fundo verde em degradê.
- Tour: nunca começa sozinho, só pelo "?"; termina no próprio "?"; aponta só para a tela do módulo
  ou o widget dele. Dicas de gesto: uma vez, somem em 6 s ou com o gesto.
- Nada de tela extra ou espera ao abrir o app.

## Decisões do dono

- 2026-09-18: tour automático da primeira visita desligado (só pelo "?").
- 2026-09/10: gestos de celular, segurar para arrastar, edição sem perder a rolagem.
- 2026-10: "Salvar as alterações?" só quando algo mudou; voltar do celular fecha a folha.
- 2026-10-23: nome "Capital + " e novo ícone C+.
- 2026-10-26 e 2026-11-10: menos texto, mais bonito e intuitivo.
