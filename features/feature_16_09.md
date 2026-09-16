Quero que você atue como um desenvolvedor sênior especializado em plugins do Figma, TypeScript/JavaScript, arquitetura de plugins Figma e processamento de imagens/pixels.

Analise profundamente o projeto atual, utilizando o `CLAUDE.md`, todos os arquivos existentes e a implementação atual como fonte principal. Seu objetivo não é apenas corrigir bugs pontuais, mas revisar a arquitetura, as funcionalidades existentes e identificar o que falta para transformar o plugin em uma ferramenta funcional, simples e confiável para leitura de mapas de calor.

## Objetivo principal do plugin

O plugin deve permitir que o usuário:

1. Crie, visualize, edite e persista uma tabela de cores personalizada.
2. Selecione um frame no Figma contendo uma imagem de mapa de calor e pontos de medição.
3. Clique em um botão para processar automaticamente esse frame.
4. O plugin encontre recursivamente:

   * Pelo menos uma imagem dentro do frame, que será utilizada como mapa de calor;
   * Todos os nós visíveis (ignorar nós ocultos) cujo nome seja `dot` (ou uma configuração equivalente), que representam os pontos a serem calculados.
5. Para cada `dot`, faça a amostragem da região em um raio de aproximadamente 5px ao redor do centro do ponto.
6. Determine a cor predominante/amostrada da imagem naquela posição.
7. Compare a cor encontrada com a tabela de cores cadastrada pelo usuário.
8. Calcule o valor correspondente com base nessa tabela.
9. Adicione ou atualize um texto dentro do próprio nó `dot` com o resultado calculado (Inter Semi Bold 30pt).

O resultado deve ser simples para o usuário, com foco principalmente visual e pouca configuração manual.

---

## 1. Faça primeiro uma auditoria completa do projeto

Antes de modificar o código:

* Leia todos os arquivos relevantes.
* Entenda o fluxo atual entre `code.ts` e `ui.html`.
* Identifique funcionalidades já implementadas.
* Identifique funcionalidades parcialmente implementadas.
* Identifique código morto, duplicado, experimental ou desnecessário.
* Verifique se existem inconsistências entre o `CLAUDE.md` e a implementação real.
* Verifique problemas de arquitetura, comunicação entre sandbox/UI, persistência, tratamento de erros e compatibilidade com a API do Figma.
* Não reescreva tudo sem necessidade.
* Preserve o que já funciona e evolua a implementação de forma organizada.

Apresente inicialmente uma análise objetiva contendo:

* O que já existe;
* O que está incompleto;
* O que precisa ser refatorado;
* O que falta implementar;
* Riscos técnicos;
* Plano de implementação recomendado.

Depois disso, execute as melhorias diretamente no projeto.

---

## 2. Tabela de cores — prioridade máxima na experiência visual

A tabela de cores é o principal input do usuário.

A experiência atual de inserir dados manualmente deve ser revisada e, se necessário, substituída ou complementada por uma interface visual muito mais simples.

Quero uma forma visual de:

* Visualizar todas as cores cadastradas;
* Visualizar o valor associado a cada cor;
* Adicionar uma nova cor;
* Editar uma cor existente;
* Editar o valor associado;
* Remover uma entrada;
* Reordenar as entradas, se isso fizer sentido;
* Visualizar a cor através de um color picker ou representação visual real;
* Importar/colar dados existentes, caso seja útil manter compatibilidade com o formato atual;
* Limpar/resetar a tabela;
* Salvar automaticamente as alterações.

A tabela deve ser persistida entre sessões do plugin.

Avalie a melhor estratégia de persistência considerando plugins Figma, por exemplo:

* `figma.clientStorage`;
* Estado local da UI;
* Sincronização entre UI e sandbox;
* Compatibilidade com a estrutura atual.

A tabela deve ser tratada como uma estrutura de dados consistente, por exemplo:

```ts
{
  color: "#008000",
  value: 45
}
```

Ou outra estrutura melhor, caso você identifique uma alternativa mais adequada.

Requisitos importantes:

* A interface deve ser visual e intuitiva;
* O usuário não deve precisar lidar com valores hexadecimais ou formatos técnicos sempre que possível;
* Deve haver validação de cores inválidas;
* Deve haver validação de valores inválidos;
* Deve ser possível editar facilmente uma entrada;
* A tabela deve ser enviada corretamente ao sandbox quando necessário;
* A persistência deve ocorrer automaticamente ou através de uma ação clara;
* Evite uma UI excessivamente complexa.

Se possível, apresente a tabela em formato semelhante a:

[cor visual] [valor] [editar] [remover]

---

## 3. Leitura do mapa de calor

O fluxo esperado deve ser:

1. Usuário seleciona um frame no Figma.
2. Usuário clica em um botão como "Calcular mapa de calor".
3. O plugin busca recursivamente dentro desse frame.
4. Encontra a imagem que será analisada.
5. Encontra todos os nós chamados `dot`.
6. Processa cada ponto.
7. Atualiza os textos dos pontos.

Não quero depender de o usuário selecionar manualmente a imagem e todos os dots individualmente.

### Busca recursiva

Implemente uma busca recursiva robusta dentro do frame selecionado.

A busca deve:

* Percorrer grupos, frames, componentes, instâncias e outros nós relevantes;
* Encontrar imagens recursivamente;
* Encontrar nós pelo nome `dot`;
* Permitir futuramente configurar o nome dos pontos;
* Lidar adequadamente com ausência de imagem;
* Lidar adequadamente com ausência de dots;
* Informar claramente o problema ao usuário.

Avalie como identificar a imagem principal quando houver mais de uma imagem:

* Usar a primeira imagem encontrada;
* Priorizar um tipo específico de nó;
* Permitir configurar o nome da imagem;
* Ou outra estratégia simples e confiável.

Escolha uma solução prática, mas deixe a arquitetura preparada para evolução.

---

## 4. Amostragem dos pixels

Implemente completamente a etapa de processamento de imagem.

O cálculo precisa considerar corretamente:

* Posição absoluta do `dot` no canvas;
* Posição e dimensões da imagem;
* Escala entre a imagem renderizada no Figma e a resolução original do bitmap;
* Conversão de coordenadas globais para coordenadas locais da imagem;
* Possíveis diferenças de escala;
* Limites da imagem;
* Pontos próximos às bordas;
* Região de amostragem de aproximadamente 5px ao redor do centro do dot.

Não assuma que 1px visual no Figma corresponde a 1 pixel real da imagem.

Use corretamente a conversão descrita no `CLAUDE.md`:

* Coordenadas do ponto em relação ao canvas;
* Subtração dos limites da imagem;
* Escalonamento para a resolução real do bitmap.

Avalie a melhor estratégia de amostragem:

* Pixel central;
* Média dos pixels;
* Cor predominante;
* Média ponderada;
* Amostragem circular em raio de 5px;
* Exclusão de pixels transparentes ou inválidos;
* Tratamento de ruído.

O objetivo é obter um resultado estável e coerente com a tabela de cores.

Explique no código, em inglês, a lógica matemática relevante.

---

## 5. Correspondência da cor com a tabela

Depois de obter a cor da região do mapa de calor:

* Compare a cor encontrada com a tabela do usuário;
* Determine o valor correspondente;
* Considere que a cor amostrada pode não ser exatamente igual à cor cadastrada;
* Implemente uma estratégia de correspondência por distância de cor, se necessário;
* Avalie RGB, distância euclidiana ou outro método apropriado;
* Evite falhas causadas por pequenas diferenças de compressão, interpolação ou antialiasing.

A solução deve permitir que uma cor próxima de uma cor cadastrada seja associada ao valor correto.

Se fizer sentido, permita configurar uma tolerância máxima.

A lógica deve ser previsível e fácil de entender.

---

## 6. Atualização dos nós `dot`

Após calcular o valor de cada ponto:

* Localize o nó `dot`;
* Procure um texto existente dentro dele;
* Se existir, atualize seu conteúdo;
* Se não existir, crie um novo nó de texto;
* Posicione o texto de maneira adequada;
* Evite criar textos duplicados a cada execução;
* Identifique o texto gerado pelo plugin de forma confiável;
* Preserve outros elementos visuais existentes dentro do dot;
* Não destrua filhos ou propriedades não relacionadas.

Avalie uma estratégia como:

* Nome específico para o texto gerado;
* Plugin data;
* Busca por um filho de texto;
* Ou combinação dessas abordagens.

O comportamento esperado é idempotente:

Executar o cálculo várias vezes deve atualizar os resultados, não criar novos textos duplicados.

Exemplo:

```text
dot
 ├── círculo
 └── HeatmapValue
```

O texto poderia exibir:

```text
52
```

Ou outro formato simples e configurável, desde que seja visualmente útil.

---

## 7. Comunicação entre UI e sandbox

Revise toda a comunicação de mensagens entre `ui.html` e `code.ts`.

Garanta que:

* Os tipos de mensagem sejam consistentes;
* Não existam mensagens sem tratamento;
* O fluxo de processamento seja claro;
* Erros sejam retornados corretamente à UI;
* A UI tenha feedback visual durante o processamento;
* O usuário saiba quando o cálculo iniciou;
* O usuário saiba quando terminou;
* O usuário saiba quantos pontos foram processados;
* Falhas individuais não necessariamente interrompam todo o processamento;
* O sandbox não tente acessar APIs DOM;
* A UI seja responsável pelo processamento de pixels;
* O sandbox seja responsável pela API do Figma.

Mantenha a separação arquitetural existente sempre que ela fizer sentido.

---

## 8. UX esperada

A interface deve ser simples.

Idealmente, o plugin deve ter duas áreas principais:

### Tabela de cores

* Lista visual de cores e valores;
* Adicionar;
* Editar;
* Remover;
* Persistência automática.

### Processamento

* Instrução curta: "Selecione um frame contendo o mapa de calor";
* Botão: "Calcular mapa de calor";
* Status do processamento;
* Resultado resumido;
* Mensagens de erro claras.

Evite exigir configurações técnicas do usuário.

Se for necessário algum parâmetro, mantenha-o opcional e escondido em uma área avançada.

---

## 9. Tratamento de erros

Implemente mensagens claras para situações como:

* Nenhum frame selecionado;
* Seleção não é um frame válido;
* Nenhuma imagem encontrada;
* Mais de uma imagem encontrada;
* Nenhum `dot` encontrado;
* Tabela de cores vazia;
* Tabela inválida;
* Imagem não pode ser lida;
* Ponto fora dos limites da imagem;
* Nenhum pixel válido encontrado;
* Cor sem correspondência dentro da tolerância;
* Falha ao criar ou atualizar texto;
* Falha na comunicação UI/sandbox.

As mensagens visíveis devem estar em pt-BR.

---

## 10. Qualidade do código

Revise o projeto buscando:

* Tipagem adequada no TypeScript;
* Funções pequenas e com responsabilidades claras;
* Separação entre lógica de negócio e comunicação;
* Evitar duplicação;
* Nomes claros em inglês no código;
* Comentários apenas quando agregarem valor;
* Compatibilidade com `strict`;
* Compatibilidade com as limitações do ambiente Figma;
* Não adicionar dependências desnecessárias;
* Não introduzir DOM em `code.ts`;
* Não introduzir APIs do Figma diretamente na UI;
* Manter o projeto fácil de manter e expandir.

Se necessário, crie módulos auxiliares, desde que isso simplifique o projeto.

---

## 11. Persistência e estado

Defina claramente onde cada informação deve viver:

* Tabela de cores persistida;
* Estado temporário do processamento;
* Configurações do plugin;
* Resultados calculados;
* Comunicação entre UI e sandbox.

Evite depender apenas de variáveis em memória que são perdidas ao fechar o plugin.

---

## 12. Critérios de aceite

Considere o trabalho concluído somente quando:

### Tabela

* [ ] Usuário consegue visualizar a tabela de cores;
* [ ] Usuário consegue adicionar cores;
* [ ] Usuário consegue editar cores;
* [ ] Usuário consegue editar valores;
* [ ] Usuário consegue remover entradas;
* [ ] Tabela é persistida entre sessões;
* [ ] Tabela é validada;
* [ ] Tabela é sincronizada corretamente com o processamento.

### Processamento

* [ ] Usuário seleciona apenas um frame;
* [ ] Plugin busca a imagem recursivamente;
* [ ] Plugin busca os nós `dot` recursivamente;
* [ ] Plugin processa todos os dots encontrados;
* [ ] Coordenadas são convertidas corretamente;
* [ ] Região de aproximadamente 5px é amostrada;
* [ ] Cor é identificada de forma tolerante;
* [ ] Valor é obtido através da tabela;
* [ ] Texto é criado ou atualizado dentro do dot;
* [ ] Execuções repetidas não duplicam textos;
* [ ] Usuário recebe feedback do resultado.

### Qualidade

* [ ] `npm run build` funciona;
* [ ] `npm run lint` funciona ou problemas existentes são identificados e corrigidos;
* [ ] Não há erros óbvios de TypeScript;
* [ ] Fluxo UI/sandbox está consistente;
* [ ] Código está organizado;
* [ ] O projeto permanece simples de usar.

---

## Forma de trabalho

Não fique apenas descrevendo o que deveria ser feito.

Quero que você:

1. Analise o código existente;
2. Identifique os problemas;
3. Apresente um plano curto;
4. Implemente as melhorias;
5. Execute build e lint;
6. Corrija os erros encontrados;
7. Faça uma revisão final;
8. Explique resumidamente o que foi alterado e como utilizar o plugin.

Priorize uma solução funcional, simples, visual e confiável em vez de uma arquitetura excessivamente complexa.

Não adicione funcionalidades irrelevantes ao objetivo principal.
