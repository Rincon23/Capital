---
name: capital-lembretes
description: Módulo Lembretes do Capital + — lembretes de uma vez, tarefas do dia, semanais e mensais, com notificação no celular (Web Push) e o botão "Realizado ✅", as abas Hoje / Todos / Calendário, os horários de lembrar de novo e os widgets "Lembretes de hoje" e Calendário da Início. Use para pedidos sobre lembretes, tarefas, compromissos ou o calendário.
---

# Lembretes

Leia antes a skill `capital-base`. Não depende de nenhum módulo. Grupo "Assistente".

## O que é para a pessoa

`/lembretes`, abas **Hoje** (atrasados, hoje, tarefas e amanhã; hero "Falta fazer hoje"),
**Todos** (por tipo, com histórico) e **Calendário** (`?aba=calendario`, `&dia=`). Tipos: uma vez
(data e hora, aviso antecipado opcional de 30 min, 1 h ou 1 dia), tarefa do dia (aparece todo dia e
avisa até ser concluída), toda semana (vários dias) e todo mês (29–31 caem no último dia dos meses
curtos). No calendário, dia com compromisso abre o que tem; dia livre (de hoje em diante) abre o
formulário já naquela data; dia passado não faz nada.

## Onde está no código

- Tela: `components/screens/LembretesScreen.tsx`; rota `app/(app)/lembretes/`.
- Peças: `components/reminders/*` (`ReminderFormSheet`, `ReminderRows`, `RemindersProvider`);
  engrenagem `components/settings/ReminderSettingsSection.tsx`.
- Widgets: `components/modules/home/CalendarHomeCard.tsx` (widget extra "Calendário", hoje + 30
  dias; `EXTRA_HOME_WIDGETS` em `lib/modules/nav.ts`) e `components/month/TodayRemindersCard.tsx`.
- Regras puras, no fuso de São Paulo: `lib/reminders/*` (`schedule.ts` — `isDueOn`, `reminderDay`,
  `notificationSlots`; `messages.ts` — `planNotifications`; `time.ts` — `APP_TIME_ZONE`; `format.ts`).
- Servidor: `remindersRepository.ts`, `reminderActionToken.ts` ("Realizado ✅" sem abrir o app,
  token assinado de 36 h), `scheduler.ts` (job por minuto), `push.ts`.
- API: `app/api/v1/reminders/**`.
- Tabelas: `reminders`, `reminder_completions`, `reminder_settings`, `reminder_deliveries` (chave
  única: nada sai duas vezes).
- Testes: `lib/reminders/__tests__/schedule.test.ts` (relógio falso em São Paulo),
  `lib/server/__tests__/(reminders|push)`. Teste do servidor: `remindersChecks` em `selfTest/checks/assistant.ts`.
- README: "Assistente › Lembretes" e "Agenda em segundo plano".

## Regras que não podem quebrar

- **Nada de horário fixo de ninguém**: cada lembrete tem o seu horário, e cada pessoa escolhe quando
  lembrar de novo o que não foi feito (padrão 08:00, 12:00, 15:00 e 18:00 — eram os horários do dono,
  por isso são só padrão; desligável em geral ou por lembrete). Atrasado continua avisando ("atrasado
  desde dd/MM").
- Tarefas do mesmo horário vão numa notificação só.
- A configuração fica na engrenagem da tela de Lembretes, não em Configurações.
- Textos que chamam a pessoa usam só o primeiro nome (`firstName(realName(name, email))`), nunca o e-mail.
- Depois de um deploy a agenda recupera o que ficou para trás (`job_runs`) sem mandar duas vezes.

## Decisões do dono

- 2026-09: os horários do bot do Telegram eram "muito pessoais" → tudo configurável por pessoa.
- 2026-10: o Calendário é um widget extra que pode ser tirado da Início sem desligar o módulo.
- 2026-10-19: hero "Falta fazer hoje".
