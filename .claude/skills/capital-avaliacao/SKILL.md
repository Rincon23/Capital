---
name: capital-avaliacao
description: Rodada de avaliação do Capital + por agentes que usam o app — Novato, Dia a dia, Design e Chefe de produto. Use quando o dono pedir uma avaliação, um feedback do app, para ver se o app está difícil ou bonito, ou para conferir se um conserto melhorou uma tarefa.
---

# Rodada de avaliação

Criada em 2026-12-24. O dono pediu agentes que usem o app e critiquem, separados de quem muda.
O objetivo é sempre **"deixar o app intuitivo e bonito"** (palavras dele).
**Nenhum agente muda o app sozinho**: o dono aprova a lista, e os chats de módulo consertam.

1. Suba o servidor local e entre com uma conta `.test`. Não precisa ler a senha do `.env.local`: um
   `TEST_ACCOUNT_EMAIL` e um `TEST_ACCOUNT_PASSWORD` só seus, no ambiente do servidor, valem no lugar. Só
   você entra: **cada login apaga os dados**. Nunca use a conta do dono nem a produção.
2. Um agente por vez, porque dividem a mesma conta e o mesmo navegador:
   `capital-novato` (conta vazia) → `capital-dia-a-dia` (enche a conta) → `capital-design` (com dados).
   Ao novato dê objetivos de vida real ("anote que gastou R$ 50 no mercado"), sem dizer onde fica nada
   nem usar os nomes dos módulos quando der para evitar.
3. Salve cada relatório, sem editar, em `docs/avaliacoes/<data>/`.
4. `capital-chefe-de-produto` lê a pasta e devolve os 5 mais importantes.
5. Confira você mesmo os erros antes de levar ao dono, e peça a aprovação dele.
6. Aprovado: mande ao chat do módulo. Depois, um **novato novo** refaz a mesma tarefa, e se
   compara conclusão e número de toques com a rodada anterior.

Agente não é gente: bom para achar palavra confusa, caminho longo e erro; fraco para gosto, preguiça e
confiança. Para isso, as mesmas tarefas com 2 ou 3 beta testers.
