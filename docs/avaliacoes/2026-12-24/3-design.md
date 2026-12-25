# Avaliação de design: Capital + (375×812, claro e escuro, 24/12/2026)

**Condições**
- O app segue o tema do aparelho, e usei a emulação claro/escuro.
- Não salvei, criei nem apaguei nada. Toquei em "Salvar" uma vez, com o valor vazio, só para ver o erro.
- Os dados da conta mudaram durante a visita: o gasto de dezembro foi de R$ 355,00 para R$ 7.510,20. Outra sessão devia estar usando a conta. Os números abaixo são os do segundo momento.
- Só li código e skills depois de formar opinião, com três consultas pontuais: como o tema troca, se o "Salvar" vazio era seguro e qual mês a Reserva usa.

## Impressão geral
O app já tem cara de produto pronto: tipografia firme, cartões calmos, cores de ícone consistentes e um escuro tão bom quanto o claro. O que atrapalha é o significado. O mesmo dinheiro aparece com números, nomes e sinais diferentes de uma tela para outra, e a pessoa para de confiar no que lê. O segundo problema é espaço: na Início e nas listas, a faixa de XP e os botões flutuantes ficam na frente do dinheiro.

## Achados, em ordem de importância

**1. "Sobra −R$ 671,73": o rótulo diz o contrário do número**
- **Onde:** Início (widget Categorias), Categorias e detalhe da categoria; nos dois temas.
- **O que se vê:** Prazeres e Metas estouradas aparecem como "Sobra" com valor negativo. O Histórico, com o mesmo dado, diz "Passou R$ 671,73", que se entende na hora.
- **No widget é pior:** há um único "Sobra" (11 px) no alto da coluna para as quatro linhas. Ele vale até para Investimentos, onde a skill de Categorias manda dizer "Falta investir", nunca "Sobra". É regra do app quebrada.
- **A barra também confunde:** ela enche com o *gasto*, ao lado de um número que é a *sobra*. Barra cheia parece bom.
- **Conserto, sem total somado (respeita a decisão de 2026-10-18):** cada linha diz a própria situação.
  - Nome com a bolinha da cor à esquerda; à direita, rótulo + valor: `Sobra R$ 146,70` / `Passou R$ 671,73` (vermelho, sem sinal de menos) / `Falta investir R$ 729,66` (neutro).
  - Barra fina embaixo, na largura toda, e valor em 16 px. Hoje o valor é do tamanho da data dos lançamentos.
  - Usar os mesmos três rótulos em Categorias e no detalhe.
- Isso responde "quanto ainda posso gastar" categoria por categoria.

**2. Dezembro tem três totais de gasto**

| Tela | Rótulo | Valor |
|---|---|---|
| Início e Categorias | Total gasto | R$ 7.510,20 |
| Histórico | Você gastou até agora | R$ 7.710,20 |
| Lançamentos | 19 gastos | R$ 7.790,20 |

- **Causa (pela conta):** o Histórico soma R$ 200 de investimentos; Lançamentos soma isso e mais R$ 80 de reembolso.
- **Por que atrapalha:** quem compara acha que o app errou.
- **Conflito com o dono:** Investimentos fora do "Total gasto" (2026-11-16) e Histórico como está (2026-11-20) são decisões dele. Não mexer nas contas, só nos nomes.
- **Conserto:** Histórico: "Gasto e investido". Lançamentos: "19 lançamentos · R$ 7.790,20", com uma linha "inclui R$ 200 investidos e R$ 80 a receber". O texto do Histórico também precisa do OK dele.

**3. "Ajustar as %" mostra um limite diferente do da tela**
- **O que se vê:** a folha diz "Custos fixos e imprevistos − R$ 1.315,91" e limite de Prazeres R$ 426,97. A tela atrás diz "R$ 1.384,84 de custos fixos e imprevistos" e limite R$ 413,18.
- **Causa provável:** a diferença é exatamente o imprevisto de R$ 68,93. O rótulo promete imprevistos, mas a conta não os tem.
- **Conserto:** com o mês em andamento, usar os números reais; ou rotular "Custos fixos" e "Limite previsto".
- **Na mesma folha:** ela abre no último passo do assistente (4 de 4 barrinhas e um "Voltar"), como se fosse um cadastro no meio. Deveria ser uma folha comum.

**4. Lançar gasto: a escolha do cartão se perde e o erro fica longe do campo** (claro e escuro)
- "Cartão" é um quadradinho de 51×46 com texto de **10 px**, dentro do campo de valor. Ligado, muda só o contorno, e as perguntas do cartão nascem lá embaixo (y≈631), depois da data.
- Salvar sem valor mostra "O valor deve ser maior que zero." **no pé da folha**. O campo de valor está no topo, fora da tela, sem marca vermelha e sem `aria-invalid`.
- "Prazeres" já vem marcada: quem tem pressa lança tudo em Prazeres sem perceber.
- "Contar tudo neste mês" e "Contar uma parcela por mês" não dizem o efeito. O resumo que explica ("5× R$ 100,00 · Em Prazeres R$ 499,99 em dez/26") é ótimo, mas só o vi na edição, com valor preenchido.
- **Conserto:** logo abaixo do valor, dois botões iguais "Débito ou Pix | Cartão", com as perguntas do cartão ali mesmo. No erro, rolar até o campo, contornar em vermelho e pôr a mensagem embaixo dele. Começar sem categoria marcada, ou com a última usada.

**5. A lista de Lançamentos não conta o que importa**
- **O que se vê:** "Fone sem fio · 24/12 · Prazeres · R$ 499,99" é uma compra em 5× no Nubank, e nada mostra isso. "Prazeres / 24/12 · Prazeres" é um gasto sem descrição; no detalhe de Prazeres vira só "Prazeres / 24/12".
- **A data cansa:** "24/12" aparece em 12 linhas seguidas.
- **As cores enganam:** as tags têm bolinha e as categorias não. Mercado é azul como Prazeres, Estudo verde como Investimentos, Casa amarela como Metas.
- **Conserto:**
  - Agrupar por dia ("Hoje, 24/12") e tirar a data de cada linha.
  - Bolinha da cor da **categoria** em cada linha; tag sem cor.
  - Ícone de cartão + "Nubank · 5×" na linha de baixo.
  - Sem descrição: título "Sem descrição" em cinza. Hoje o nome da categoria é gravado por regra da skill de Lançamentos; mudar só a exibição e confirmar com o dono.

**6. Os botões flutuantes tapam os valores** (Início, Categorias, Lançamentos)
- **Medida:** "+ Renda" e "+ Lançar gasto" empilhados ocupam cerca de 170×104 px, no canto onde ficam os valores alinhados à direita. Em Lançamentos cobrem o preço de umas duas linhas ("Jantar no japonês" fica com o valor cortado). Na Início cobrem "1 fatura" e a seta do Reembolso.
- No fim da rolagem há folga; o problema é durante a leitura.
- **Conserto:** ao rolar para baixo, encolher para um "+" redondo que abre Gasto / Renda; ao parar ou subir, voltar ao tamanho normal.

**7. Um quarto da Início é faixa fixa**
- **Medida:** saudação + XP + "Sabia que…" ocupam **194 de 812 px (24%)** e não rolam. O mesmo cartão de XP e a mesma frase abrem o menu ☰ e empurram os atalhos: Reserva, Bancos, Lembretes e Configurações só aparecem rolando.
- **Conflito com o dono:** a faixa no topo (2026-10-26) e a frase nela (2026-10-30) são decisões dele. Proposta que respeita: abrir igual e, ao rolar, recolher para uma linha (ícone, barra, XP). No menu, só essa linha, no pé.

**8. Configurações rola para o lado (defeito)**
- **Medida:** "Instalar o app no celular" vai de x=16 a x=**391** numa tela de 375. A página fica com 391 px e o botão sai cortado, nos dois temas.
- **Causa:** o botão tem `w-full` e `w-auto mx-4` juntos. Pôr a margem no elemento de fora.
- **Na mesma tela:** "Excluir minha conta" fica 12 px abaixo de "Sair" (44 px cada), fácil de errar. "Salvar nome" é o botão mais forte mesmo sem nada mudado. Separar as ações perigosas no fim e só ativar "Salvar nome" quando o nome mudar.

**9. Conta vencida sem alarme**
- **O que se vê:** Início, Contas do mês: "1 conta vencida" em cinza, 12 px, igual a "1 conta lançada ✓". No Histórico, "223% da renda" também é cinza 12 px.
- **Conserto:** cor de aviso + ícone para vencida; vermelho para gasto acima da renda.

**10. O Calendário não mostra os vencimentos**
- **O que se vê:** o widget dizia "Nada marcado nos próximos 30 dias" com fatura vencendo em 11/01. Hoje só marca o lembrete de 08/01. O aluguel (dia 5), a fatura (11/01) e o lembrete mensal "Todo dia 31" não têm marca.
- **Por que atrapalha:** num app de dinheiro, calendário vazio é lido como "não devo nada".
- **Conserto:** marcar contas, faturas e mensais com as cores dos módulos. Se o dono quiser manter só lembretes, dizer "Nenhum lembrete nos próximos 30 dias".

**11. A folha perde o título e o X ao rolar**
- **Onde:** Configurar Categorias, Configurar Lançamentos, Lançar gasto, Novo cartão.
- **Conserto:** cabeçalho fixo na folha e "Salvar" fixo embaixo. Nas engrenagens há três molduras encaixadas (folha, quadro, cartão): tirar a do meio.

**12. "Configurações" cortado no menu ☰**
- **Medida:** precisa de 82 px e tem 76; vira "Configuraçõe". Independe do tema.
- **Conserto:** 12 px ou duas linhas, como "Contas do mês". A grade também deixa Histórico e Lembretes sozinhos na linha; o modo lista fica mais arrumado.

**13. Alvos de toque pequenos** (regra do app: 44 px)

| Elemento | Medida |
|---|---|
| Setinhas ▲▼ das % | **22×20**, coladas, símbolo de 9 px |
| Bolinhas das telas da Início (área de toque) | 24×24 |
| "−" e "Mover", no modo de arrumar | 28×28 e 76×28 |
| Dias do calendário | 32×32 |
| "Excluir" da parte da reserva | 38×36, 12 px, colado ao valor |
| "Lançar" (Contas do mês) | 71×36 |
| Voltar, "?", engrenagem, sino, lápis | 40×40 |

- Prioridade: as setinhas (trocar por − e + de 44 px) e o "Excluir" (levar para dentro da parte).

**14. Fatura: botão que parece estado**
- **O que se vê:** etiqueta "Aberta" e, logo abaixo, o botão verde "Fatura paga". Lê-se "aberta e paga". A folha repete: título "Fatura paga", botão "Fatura paga".
- **Conserto:** "Marcar como paga", mais discreto enquanto a fatura não fechou.

**15. A Reserva escreve no último mês visto**
- **O que se vê:** abri janeiro em Categorias e depois a Reserva: "Separar" avisou, em cinza, "Vira um gasto… em Janeiro 2027", sendo hoje dezembro. Contas do mês também abriu em janeiro.
- **Conserto:** começar sempre no mês de hoje; se for outro, mostrar o mês com destaque.

**16. Fechar o mês empurra a dívida**
- **O que se vê:** "Levar a sobra para dezembro?" com Prazeres em −R$ 176,45 e "Levar a sobra" em verde.
- **Conserto:** quando só há negativo, "Levar o que passou para dezembro?", com os dois botões no mesmo peso.
- **Conflito parcial:** os textos dos botões estão na skill de Categorias.
- "Fechar novembro" também compete com "Lançar gasto": dois verdes cheios na mesma tela.

**17. Modo de arrumar**
- As bolinhas das telas ficam por cima do conteúdo ("Cartão", "Segure e arraste…") e encostadas na gaveta Widgets. "Voltar ao padrão" aparece duas vezes.
- **Conserto:** faixa própria para as bolinhas e um só "Voltar ao padrão", na gaveta.

**18. Menores**
- **Campo de custos da Reserva:** sobram 70 px úteis. "1000,00" cabe (63 px), "10000,00" corta (74 px). Falta "R$" e ponto de milhar.
- **Lembretes:** a data do topo corta em "24 de de…" (usar "Qui, 24/12"). O estado vazio promete "aparece logo abaixo" e não há nada abaixo.
- **Contraste no claro:** "(opcional)" 3,49 e textos de exemplo 3,37 (mínimo 4,5). O resto do que medi passa.

## Inconsistências entre telas

| Elemento | Hoje | Sugestão |
|---|---|---|
| Abas | Bloco segmentado (Lançamentos, Lembretes); pílulas soltas (Cartão, Reserva); bloco branco (Histórico) | Bloco segmentado em todas. No Cartão, abas e escolha do cartão são pílulas idênticas em duas fileiras |
| Adicionar | Flutuante, "+" no topo, "+" ao lado do título, botão largo, link "+ Nova parte" | Flutuante para gasto/renda; "+" no topo para o resto |
| Categoria estourada | Barra vermelha + "Sobra −" (Categorias); barra na cor + "Passou" (Histórico) | Vermelha + "Passou" |
| Sinal de menos | Dinheiro que voltou (Lançamentos), estouro (Categorias), dívida e "Falta −R$ 7.431,69" (detalhes da Reserva) | Menos só para dinheiro que volta ou dívida; "Falta" sempre positivo |
| Reserva | Número grande R$ 3.692,57 com barra de 25% já sem dívidas (Início); R$ 2.468,31 (tela) | Mesmo número principal: o já sem dívidas |
| Média do Histórico | Widget: R$ 3.943,33, com o mês atual; tela: compara com média sem ele | Uma só |
| "Foi no cartão?" | Ícone no valor (gasto); caixinha (conta do mês); some na edição | O mesmo controle |
| Criar × editar compra | "Descrição" × "Nome da compra", e a ordem dos campos muda | Mesma ordem e nomes |
| Renda | "+ Renda", "Nova renda", "Registrar renda" | "Lançar renda" |
| Contas do mês | Menu: "falta pagar"; tela: "Falta lançar" | "Falta lançar" |
| % das categorias | Editáveis em dois lugares, com telas diferentes | Só em "Ajustar as %"; engrenagem só com as cores |

## Textos para cortar ou trocar
- **Boas-vindas** (li no código): "Usar o app vale XP e faz sua árvore crescer." → **"Saiba quanto ainda dá para gastar em cada categoria."**, e embaixo, pequeno: "Cada passo vale XP." Missões e "Começar" ficam (decisão de 2026-10-26).
- **Categorias:** mês no topo e de novo 50 px abaixo → tirar do topo. Idem em Lançamentos.
- **Fatura:** "vence seg, 11/01 · fecha 31/12" + "fecha em 31/12 · o dia 10/01 caiu num fim de semana" → só a primeira linha.
- **Item da fatura:** "Fone sem fio 1/5 · 24/12 · parcela 1/5 · ainda não lançada" → "Fone sem fio · 24/12 · parcela 1 de 5".
- **Cartões:** "Vence dia 10 · 1 dia antes" → "Vence dia 10 · avisa 1 dia antes".
- **Parcelados:** "Nubank · Prazeres · 3 de 3 a pagar · fim mar/27 · contou tudo em dez/26" → "Nubank · faltam 3 de 3 · até mar/27"; valor com "/mês".
- **Reserva:** a falta aparece até 3 vezes → manter só junto da barra; no plano, "Junte aos poucos, um pouco por mês".
- **Notificações (engrenagem):** "Quais avisos chegam no celular" duas vezes seguidas → uma.
- **Aviso "Nada foi fechado."** ao tocar no X → tirar.

"Fora das partes" (Reserva) também é difícil, mas é decisão do dono de 2026-11-20. Só sugiro perguntar se "livre" serviria.

## O que está bonito e deve ficar
- O número grande + barra + duas legendas dos cartões de Categorias e da Reserva.
- O escuro: camadas bem separadas, nenhum contraste abaixo de 4,5 na Início e no menu.
- "De onde vem o limite" no detalhe da categoria: a melhor explicação do app.
- Histórico: gráfico limpo e "Passou / Falta investir / Sobra" claros.
- "Tudo lançado ✓" em Contas do mês; a abertura de Bancos (três linhas que tiram o medo).
- A folha "Adicionar à reserva", com três caminhos explicados em uma linha.
- "Salvar as alterações?", com saída clara; ícones com cor própria por módulo; Missões.

## Notas

| Tela | Nota | Tela | Nota |
|---|---|---|---|
| Início | 6,5 | Contas do mês | 8 |
| Modo de arrumar | 6 | Reserva: Emergência | 8 |
| Menu ☰ | 7 | Reserva: Investida | 6 |
| Lançamentos | 6,5 | Lembretes | 7,5 |
| Formulário de gasto | 6,5 | Histórico | 8,5 |
| Formulário de renda | 8 | Missões | 8 |
| Categorias | 6,5 | Bancos (abertura) | 8,5 |
| Detalhe da categoria | 8 | Configurações | 5,5 |
| Cartão | 6,5 | Notificações (vazia) | 7,5 |

## Se for fazer só cinco
1. "Passou / Sobra / Falta investir" por linha (1).
2. Botão que vaza e "Configurações" cortado (8 e 12): rápidos.
3. Cartão/parcelas e agrupamento por dia na lista (5).
4. Controle de cartão visível e erro no campo (4).
5. Rótulos dos três totais e o limite da folha das % (2 e 3).

## O que não vi
- **Telas:** login, primeiras perguntas da conta nova, boas-vindas na tela (só o texto), Bancos conectado, Privacidade, Administração, sem internet, notificações com itens.
- **Folhas e estados:** Atalhos, Adiantar parcelas, editar cartão, "+ Investimento", mês fechado, nível novo, fatura do Itaú e fatura vazia.
- **Em um tema só:** Novo cartão, Lembretes Hoje/Todos e as folhas da Investida só no escuro; Nova conta, engrenagem de Contas do mês, engrenagem da Reserva e "Editar a compra" só no claro.
- **Parcial:** dos tours do "?" vi bem só um passo, o de arrumar a Início; não testei o arrastar com o dedo.
- **Contraste:** medido por varredura na Início (dois temas), no menu (escuro), em Categorias (claro) e no formulário de gasto (claro). Nas demais telas julguei a olho.
