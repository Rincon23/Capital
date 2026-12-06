---
name: capital-conta-e-configuracoes
description: Conta, login e Configurações do Capital + — criar conta (nome e sobrenome), entrar, confirmar e-mail, redefinir senha, a tela Configurações (tema, backup exportar/importar, conta, excluir conta, dados locais), a central de notificações (o sino), ativar notificações no celular (Web Push, aparelhos, preferências por categoria), as novidades do app no sino e a página de Privacidade. Use para pedidos sobre login, conta, Configurações, backup, notificações em geral ou privacidade.
---

# Conta, login, Configurações e notificações

Leia antes a skill `capital-base`. Não é um módulo: é o que é geral e não pertence a nenhum.
**Configurações fica só com o que é geral** (conta, tema, backup, dados locais, apagar tudo); a
configuração de cada módulo fica na engrenagem da tela dele.

## Onde está no código

- Login e conta: `components/screens/LoginScreen.tsx`, `ResetPasswordScreen.tsx`; rotas `app/login`,
  `app/redefinir-senha`, `app/auth/*`; Server Actions `lib/auth/actions.ts` (com limite de
  tentativas); nomes `lib/auth/names.ts` (`hasRealName`, `realName`, `firstName`); servidor
  `lib/server/auth.ts` (Better Auth, sessões no Postgres), `mailer.ts` (SMTP), `pwnedPasswords.ts`,
  `rateLimit.ts`, `testAccount.ts` (conta `.test` que zera a cada login); `proxy.ts` (sem cookie →
  `/login` ou 401).
- Configurações: `components/screens/ConfiguracoesScreen.tsx` (Tema, Backup, Conta, Excluir minha
  conta, Dados locais deste dispositivo); backup `app/api/v1/backup`, `lib/storage/exportImport.ts`
  (versão do backup; os antigos são convertidos); apagar tudo `app/api/v1/data`,
  `lib/server/accountData.ts`; importação única da versão local v1 `lib/storage/localMigration.ts`,
  `components/storage/LocalDataImportBanner.tsx`; preferências leves `lib/storage/preferences.ts`
  (só tema e último mês, nunca dado financeiro).
- Notificações: tela `components/screens/NotificationsScreen.tsx` (o sino, arrastar para apagar),
  `components/notifications/*`; seções `components/settings/(NotificationsSection|NotificationPreferencesSection).tsx`
  (reusadas nas engrenagens de Lembretes, Cartão e Contas do mês); push no navegador
  `lib/notifications/*`, `components/pwa/PushSubscriptionSync.tsx`; servidor `push.ts` (VAPID,
  404/410 apaga o aparelho), `notify.ts`, `notificationsRepository.ts`; novidades no sino
  `lib/notifications/announcements.ts` + `lib/server/announcements.ts` (de hora em hora, `source_key`).
  API `app/api/v1/(notifications|push)/**`, `settings/**`.
- Privacidade: `app/privacidade/page.tsx` (lê quem está vendo; restrito sem acesso não aparece).
- Tabelas: `users`, `session`, `account`, `verification`, `budget_settings`, `push_subscriptions`,
  `notifications`.
- Testes: `lib/auth/__tests__`, `lib/notifications/__tests__`, `lib/server/__tests__/(push|announcements|testAccount|rateLimit|settingsSchema)`,
  `lib/storage/__tests__`, `components/providers/__tests__`, `components/pwa/__tests__`.
- README: "Autenticação", "PWA e offline", "Preferências leves", "Agenda em segundo plano" (lápide das notificações).

## Regras que não podem quebrar

- Criar conta pede **nome e sobrenome**; o app chama a pessoa **só pelo primeiro nome**, e nunca
  pelo prefixo do e-mail (contas antigas têm o e-mail como nome: `realName` trata como "sem nome").
- Cada conta só enxerga os próprios dados: toda rota usa o id do usuário logado.
- Notificação apagada que tem `source_key` vira **lápide** (`dismissed_at`), não é apagada — senão o
  aviso volta na hora seguinte.
- A permissão de notificação só é pedida num toque. iPhone: só com o app instalado na tela de início.
- Chave e conexões do Open Finance ficam **fora do backup**; "Apagar todos os dados" leva o Open
  Finance junto (e os itens na Pluggy), zera o XP e apaga o que sobrou das tabelas `gmail_*`.
- Módulos retirados (Monitor de Gmail, lançar por voz/texto): nunca voltam; chaves antigas caem em
  `RETIRED_MODULES` (`lib/modules/migration.ts`).
- Senha da conta do dono: nunca tente entrar com ela; peça para ele entrar.

## Decisões do dono

- 2026-09: Configurações sem atalhos que o menu ☰ (antiga bandeja de apps) já tem; Privacidade no menu, acima de
  Configurações.
- 2026-10: nome e sobrenome no cadastro, primeiro nome em tudo; aviso no sino para quem está sem nome.
- 2026-10-28: Gmail e voz retirados de vez.
