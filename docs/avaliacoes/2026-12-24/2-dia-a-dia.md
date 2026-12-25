# Capital +: teste de uso real (24/12/2026, tela 375×812)

**Resumo:** as contas grandes batem em todas as telas. Os três problemas mais graves são:
- gasto com data de novembro entra em dezembro;
- corrigir um valor já preenchido emenda os números;
- "Excluir gasto" apaga na hora, sem pergunta e sem volta.

Também sobram 1 ou 2 centavos nas parcelas e no rateio dos custos fixos. A conta ficou com todos os dados. Só usei o app: não li o código, então as causas que cito são suposição.

## 1. Erros confirmados

### Gravidade alta

**1.1 Gasto com data de novembro conta em dezembro**
- Passos: no Início (dezembro), Lançar gasto, 112,27, data 20/11, Salvar.
- Apareceu: o total de dezembro subiu 112,27 e novembro ficou em 0. O aviso diz só "Essa data está fora de 2026-12. Tudo bem, é só um aviso."
- Devia: contar em novembro, ou perguntar "contar em novembro ou em dezembro?". E escrever "dezembro", não "2026-12".
- Na edição não achei como mudar o mês. Tive de apagar, ir até novembro e lançar de novo.
- Pode ser regra (vale o mês da tela), mas o aviso não explica. Fiz uma vez por esse caminho; lançando a partir de novembro, contou certo.

**1.2 Corrigir valor emenda os números em vez de trocar**
- Passos: abrir algo já salvo, tocar no valor e digitar o novo.

| Campo | Tinha | Digitei | Ficou |
|---|---|---|---|
| Editar gasto | 112,27 | 9040 | R$ 1.122.790,40 |
| Conta guardada (Reserva) | 1.000,37 | 90000 | R$ 100.037.900,00 |
| Limite do cartão | 1000,00 | 3000 | 1000,003000 |
| Custo na engrenagem da Reserva | 1000,00 | 1200 | 10012000,00 |

- Devia: selecionar o valor inteiro ao tocar, para o novo substituir o antigo. Hoje é preciso apagar tudo na tecla.

**1.3 Limite do cartão diz que salvou e não mudou**
- Passos: Cartão, Cartões, Itaú Visa, tocar no Limite (1000,00), digitar 3000, Enter.
- Apareceu: "Cartão salvo.", mas o limite continuou R$ 1.000,00. Repeti com 2500 e deu igual.
- Devia: salvar o novo limite ou recusar "1000,003000" com um erro. É consequência do 1.2, mas aqui o app confirma algo que não aconteceu.

**1.4 "Excluir gasto" apaga na hora, sem pergunta e sem "Desfazer"**
- Repeti 2 vezes e esperei 6 segundos. O botão fica colado no Salvar.
- Devia: perguntar antes ou mostrar "Desfazer" (que já existe logo após lançar). Excluir uma parte da Reserva já pergunta.

### Gravidade média

**1.5 Centavos sobrando nas parcelas.** A última parcela parece não ser ajustada.
- 5x de 499,99 vira 5 de 100,00 = 500,00.
- 3x de 269,72 vira 3 de 89,91 = 269,73.
- O erro se acumula na Reserva: dívida de 1.224,26, e a real é 1.224,24.
- Outras telas com a mesma diferença estão na seção 2.

**1.6 Centavo sobrando no rateio dos custos fixos**
- Conta de luz de 187,46: as quatro partes no formulário somam 187,47.
- Os limites das categorias somam 2.065,92; o certo é 2.065,91.

**1.7 "Em quantas vezes" vem com 10 e emenda**
- Digitar 5 vira 105x, e a prévia aceita.
- "Vence no dia" faz o mesmo: 25 vira 1025, mas ali o app bloqueia.
- Devia: vir vazio ou selecionado, e ter um máximo razoável.

**1.8 Compra parcelada salva sem aviso e sem "Desfazer"** (2 vezes)
- Com "uma parcela por mês", nada muda na tela de dezembro. Parece que não salvou, e dá vontade de lançar de novo.
- Também não vi aviso ao salvar renda nem ao editar gasto. "Conta lançada." não tem Desfazer.

**1.9 Totais com nome parecido e números diferentes, todos de dezembro**

| Tela | Texto | Valor |
|---|---|---|
| Início e Categorias | Total gasto | 7.510,20 |
| Histórico | Você gastou até agora | 7.710,20 (inclui 200 investidos) |
| Lançamentos | 19 gastos | 7.790,20 (inclui também 80 de reembolso) |

- Cada um fecha na sua regra, mas nenhum texto explica a diferença.
- A pizza continuou somada em Lançamentos mesmo depois de marcada como devolvida.

**1.10 Histórico não mostra Custos Fixos nem Imprevistos.** As linhas somam 6.325,36 e o total diz 7.710,20. Faltam 1.384,84 sem explicação.

**1.11 Duas médias diferentes**
- O Início diz "média de R$ 3.943,33" (com dezembro).
- O Histórico diz "R$ 7.533,75 a mais que a sua média", que usa 176,45 (só novembro).
- Pode ser regra (comparar com os outros meses), mas pela média do Início a diferença seria 3.766,87.

**1.12 Início mostra uma fatura e abre outra.** Mostrava "Itaú Visa, vence 25/12, 73,45". Ao tocar, abriu Nubank de janeiro. Precisei trocar de cartão e voltar um mês.

**1.13 Lembrete "Todo mês" não aparece no calendário**
- Criei "Separar dinheiro do aluguel", todo dia 31. Aparece em Todos, mas não no Calendário nem no Início ("1 compromisso nos próximos 30 dias"), nem depois de recarregar.
- As faturas a vencer também não aparecem.
- Pode ser regra (só compromissos de uma vez), mas a tela não avisa.

### Gravidade baixa
- **Engrenagem da Reserva:** salvar não fecha o painel nem confirma, embora salve certo.
- **Lembrete em horário passado:** aceita sem avisar (criei para as 09:00 de hoje, à tarde).
- **Vencimento no Natal (25/12):** não é adiado, mas fim de semana é (10/01 vira 11/01). Pode ser regra.
- **"20% da renda" em Prazeres:** o limite é 413,18, porque os custos fixos já saíram antes. 20% de 3.450,75 seria 690,15.
- **Lista de Lançamentos:** não mostra o que foi no cartão nem parcelado. Gasto sem descrição vira "Prazeres · Prazeres". Dinheiro separado de "Viagem de julho" aparece como "CDB liquidez diária".
- **Textos confusos:** "Vence dia 10 · 1 dia antes"; parcela "ainda não lançada" que já foi contada; botão "Fatura paga" parece estado, não ação.
- **Novo investimento:** vem com AUPO11 já escrito. Em "Digitar", o campo do valor da cota não tem nome visível.
- **Cartão no formulário de gasto:** não há atalho para cadastrar um cartão novo.
- **"Já devolveram":** só existe na lista de Reembolso, não dentro do gasto.

### Relato da engrenagem da Reserva: confirmado, com um ajuste
O campo é mesmo diferente dos outros: mostra "1000,00" sem R$ e sem ponto. O número novo entra no meio do antigo e fica cortado na caixinha. O ajuste: emendar em vez de trocar acontece também nos outros campos (1.2).

### Digitando "1000" em cada tela

| Vira | Onde |
|---|---|
| R$ 10,00 | Lançar e Editar gasto, custo fixo em Categorias, Nova renda, Lançar conta, Nova conta do mês, Nova compra parcelada, Conta guardada, Valor da cota, Separar e Retirar |
| R$ 1.000,00 | Limite do cartão, custos na engrenagem da Reserva |

"Montar um plano" já vem preenchido (7.431,69); não digitei nada ali.

## 2. Contas

### O que está na conta em dezembro

| Item | Valor | Categoria | Data | Forma |
|---|---|---|---|---|
| Mercado (já existia) | 55,00 | Custos Fixos | 24/12 | débito |
| Tênis (já existia) | 300,00 | Prazeres | 24/12 | 3x Nubank |
| Pizza (já existia) | 80,00 | Reembolso | 24/12 | pendente |
| Padaria da esquina | 37,89 | Prazeres | 24/12 | débito |
| Sem descrição | 42,50 | Prazeres | 24/12 | débito |
| Uber para o centro | 16,90 | Prazeres | 24/12 | cartão não informado |
| Jantar no japonês | 96,35 | Prazeres | 24/12 | Nubank à vista |
| Fone sem fio | 499,99 | Prazeres | 24/12 | 5x Nubank, tudo neste mês |
| Cinema com a família | 41,28 | Prazeres | 19/12 | Itaú, fatura de janeiro |
| Viagem de julho: separado e retirado | +100,00 e −50,00 | Prazeres | 24/12 | Reserva |
| Notebook (nome de 128 letras) | 4.850,00 | Metas | 24/12 | débito |
| Passagem para a praia (era 150,33) | 130,55 | Metas | 18/12 | débito |
| Livro de finanças | 59,90 | Conhecimentos | 15/12 | débito |
| Tesouro Selic | 200,00 | Investimentos | 06/12 | débito |
| Aluguel (conta do mês) | 1.000,00 | Custos Fixos | 24/12 | débito |
| Conta de luz | 187,46 | Custos Fixos | 10/12 | débito |
| Gasolina | 73,45 | Custos Fixos | 17/12 | Itaú, fatura de dezembro paga |
| Remédio na farmácia | 68,93 | Imprevistos | 12/12 | débito |
| Curso de inglês online | 269,72 | Conhecimentos | 24/12 | 3x Itaú, conta a partir de janeiro |

- **Renda:** salário 3.000,00 + freela 450,75.
- **Novembro:** Lanche 64,18 + Churrasco 112,27.
- **Reserva:** Poupança 2.000,00 (já existia), Caixinha 1.000,37 e CDB de 100 cotas a 12,37 = 1.237,00, dos quais 544,80 estão em "Viagem de julho".
- **Lembretes:** fatura do Nubank em 08/01/2027; aluguel todo dia 31.
- **Também criei:** cartão Itaú Visa e tags Estudo, Casa e Bico.
- **Mudei uma configuração:** incluí o custo "Mercado e luz" de 650 na Reserva, e a meta foi de 6.000 para 9.900.

### Totais conferidos

| Tela | Total | App | Minha conta | Bateu? |
|---|---|---|---|---|
| Início e Categorias | Renda | 3.450,75 | 3.450,75 | sim |
| Início e Categorias | Total gasto | 7.510,20 | 7.510,20 | sim |
| Lançamentos | 19 gastos | 7.790,20 | 7.790,20 | sim |
| Lançamentos e Histórico | Novembro | 176,45 | 176,45 | sim |
| Histórico | Dezembro (com investimento) | 7.710,20 | 7.710,20 | sim |
| Início | Média do Histórico | 3.943,33 | 3.943,33 | sim |
| Categorias | Prazeres, gastou | 1.084,91 | 1.084,91 | sim |
| Categorias | Metas, gastou | 4.980,55 | 4.980,55 | sim |
| Categorias | Conhecimentos, gastou | 59,90 | 59,90 | sim |
| Categorias | Custos Fixos | 1.315,91 | 1.315,91 | sim |
| Categorias | Imprevistos | 68,93 | 68,93 | sim |
| Categorias | Soma dos 4 limites | 2.065,92 | 2.065,91 | **não, 1 centavo** |
| Formulário | Partes da conta de luz | 187,47 | 187,46 | **não, 1 centavo** |
| Cartão | Nubank janeiro (parcelas da tela) | 296,35 | 296,35 | sim |
| Cartão | Itaú dezembro | 73,45 | 73,45 | sim |
| Cartão | Itaú janeiro (parcelas da tela) | 131,19 | 131,19 | sim |
| Cartão | Disponível do Itaú, antes do Curso | 958,72 | 958,72 | sim |
| Cartão | Disponível do Itaú, depois do Curso | 688,99 | 689,00 | **não, 1 centavo** |
| Cartão, Parcelados | Fevereiro e março, cada um | 289,90 | 289,91 pelas parcelas da tela | **não, 1 centavo** |
| Cartão, Parcelados | Soma da lista | 779,80 | 779,81 no total ao lado | **não, 1 centavo** |
| Reserva | Total guardado | 3.692,57 | 3.692,57 | sim |
| Reserva | Faturas | 444,45 | 444,44 | **não, 1 centavo** |
| Reserva e Início | Dívidas | 1.224,26 | 1.224,24 | **não, 2 centavos** |
| Reserva | Reserva já sem as dívidas | 2.468,31 | 2.468,33 | **não, 2 centavos** |
| Reserva | Quanto falta | 7.431,69 | 7.431,67 | **não, 2 centavos** |

- O aluguel tirou exatamente 200, 450, 250 e 100 das quatro categorias.
- Pagar a fatura do Itaú atualizou Cartão, Início e Reserva.

## 3. O que é repetitivo

| Ação | Toques hoje | Por que incomoda |
|---|---|---|
| Gasto comum | 2 + valor; 3 com descrição; +1 para outra categoria | Está ótimo |
| Compra no cartão à vista | 4 + rolar a tela | Quem usa cartão todo dia paga o dobro de toques |
| Compra em 5x | uns 6 + rolar + apagar o "10" | O 10 quase nunca serve e pode virar 105 |
| Pagar fatura que não é do cartão padrão | trocar cartão, voltar mês, Fatura paga, confirmar | O Início já mostrava essa fatura; devia abrir nela |
| Gasto de mês passado | entrar em Lançamentos, voltar o mês, lançar, trocar a data | Pelo Início cai no mês errado |
| Corrigir valor | abrir, apagar número por número, digitar, salvar | O natural é tocar e digitar por cima |

**O que eu faria primeiro:** selecionar o valor ao tocar, em todos os campos, resolve de uma vez 1.2, 1.3 e 1.7.

## 4. O que funciona bem e não deve mudar
- O valor já vem pronto para digitar, Enter salva e a descrição é opcional.
- Depois de lançar, o aviso diz se ainda dá ou se passou do limite, com "Desfazer" que funciona.
- "Vai para a fatura que vence em…" acertou: compras de 17 e 18/12 foram para 25/12, e a de 19/12 para 25/01.
- O cartão já vem escolhido, e "Não informar" tem fatura própria. O parcelado mostra um resumo antes de salvar.
- Sair no meio do formulário pergunta "Salvar as alterações?", inclusive no botão voltar.
- Os erros são claros, como "Viagem de julho só tem R$ 594,80 separados."
- Fatura paga pede confirmação e pode ser desmarcada.
- O aluguel já vem preenchido e a tela vira "Tudo lançado". A pizza devolvida pode ser desfeita.
- Investimento com dinheiro nas partes não pode ser excluído: o app explica e leva para "Retirar".
- Nos lembretes, tocar num dia do calendário já preenche a data, e o dia 31 avisa "(ou o último dia do mês)".

## 5. O que não deu para testar
- Comprar no cartão sem nenhum cartão cadastrado: a conta já tinha o Nubank.
- Seletor de data e teclado do celular de verdade: preenchi as datas pela ferramenta.
- Notificações: estavam bloqueadas neste navegador.
- Não abri nem salvei: "Ajustar as %", "Fechar novembro" e salvar um plano da Reserva.
- Por instrução, não testei bancos, backup nem "Apagar todos os dados".
