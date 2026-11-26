# CLAUDE.md

Este arquivo fornece orientações ao Claude Code (claude.ai/code) ao trabalhar com o código deste repositório.

## Idioma

- **Respostas ao usuário sempre em português do Brasil (pt-BR)** — explicações, resumos, perguntas e qualquer comunicação em prosa.
- **Código permanece em inglês** — nomes de arquivos, funções, variáveis, tipos, tipos de mensagem, comentários de código e demais identificadores.
- Strings visíveis na interface do plugin e notificações (`figma.notify`) são em pt-BR, por convenção do projeto.

## Projeto

Plugin do Figma ("heatmap") que amostra cores de pixels de uma imagem no canvas do Figma nas posições de marcadores, usando uma tabela de consulta cor→valor mantida pelo usuário, e escreve o valor calculado dentro de cada ponto. As strings de interface e notificações estão em português (pt-BR).

## Comandos

- `npm run build` — compila `code.ts` → `code.js` via `tsc -p tsconfig.json`
- `npm run watch` — o mesmo em modo watch (VS Code: "Terminal > Run Build Task…" → `npm: watch`)
- `npm run lint` / `npm run lint:fix` — ESLint (flat config, typescript-eslint + `@figma/eslint-plugin-figma-plugins`)

Não há configuração de testes.

Para carregar o plugin: Figma desktop → Plugins → Development → Import plugin from manifest → `manifest.json`. O `code.js` precisa ser compilado antes; ele está no gitignore, então um clone novo exige `npm run build` antes de o plugin funcionar.

## Arquitetura

O plugin segue a divisão padrão do Figma em dois contextos, e essa divisão importa porque cada metade consegue fazer algo que a outra não consegue:

- **`code.ts` (sandbox)** — o único contexto com acesso à API de documento do Figma (seleção, travessia da árvore, criação de nós, `figma.notify`, `figma.clientStorage`). Ele *não* tem DOM, portanto não consegue decodificar imagens.
- **`ui.html` (iframe)** — HTML puro + JS inline, sem etapa de build (não é TypeScript e não é compilado). Tem DOM, portanto é dele a interface da tabela de cores e a leitura de pixels via `<canvas>`/`createImageBitmap`.

Não há bundler: o `tsc` compila `code.ts` em um `code.js` único, então o sandbox deve permanecer em **um único arquivo** (não há `import` entre módulos locais).

A comunicação acontece apenas por troca de mensagens: UI → sandbox com `parent.postMessage({ pluginMessage: {...} }, '*')`, sandbox → UI com `figma.ui.postMessage(...)`. O sandbox despacha conforme `msg.type` em um switch dentro de `figma.ui.onmessage`; novos tipos de mensagem devem ser adicionados lá e também no `window.onmessage` da UI.

### Fluxo de mensagens

1. `UI_READY` (UI → sandbox): enviado ao carregar. O sandbox lê `figma.clientStorage` (chave `heatmap.state.v1`) e responde com `INIT`.
2. `INIT` (sandbox → UI): `{ colors, settings }`. A UI renderiza a tabela e preenche as opções avançadas.
3. `SAVE_STATE` (UI → sandbox): disparado a cada alteração da tabela ou das opções; o sandbox atualiza o estado em memória e persiste em `figma.clientStorage`.
4. `BUILD_LEGEND` (UI → sandbox): reconstrói na página atual um frame de topo chamado `legenda` (criado se não existir), com uma linha por cor — retângulo de 200×50 com borda preta de 2px e, à direita, um texto com o valor. Os nós gerados são marcados com `setPluginData('heatmapLegend', '1')`, e apenas eles são removidos na regeneração, preservando o que o usuário tenha adicionado ao frame.
5. `CALC` (UI → sandbox): o sandbox exige exatamente um nó selecionado, percorre recursivamente sua árvore ignorando nós invisíveis, escolhe a imagem (preferindo um nó cujo nome contenha "heatmap", senão a de maior área) e coleta todos os nós cujo nome seja igual a `settings.dotName` (padrão `dot`). Extrai os bytes via `figma.getImageByHash(...).getBytesAsync()` e envia `PROCESS_IMAGE`.
6. `PROCESS_IMAGE` (sandbox → UI): `{ image, imageBounds, scaleMode, markers, colors, settings }`. O `imageBounds` e os centros dos marcadores vêm de `absoluteBoundingBox` (coordenadas absolutas do canvas). A UI decodifica os bytes, constrói a projeção canvas → bitmap considerando o `scaleMode` do fill (`FILL`/`FIT` usam escala uniforme com centralização; os demais esticam por eixo), amostra um disco ao redor de cada ponto e interpola o valor: a tabela, ordenada por valor, forma uma rampa de segmentos em RGB; cada pixel é projetado no segmento mais próximo e descartado se estiver além da tolerância (distância euclidiana até a rampa); o resultado é a média dos valores interpolados, aceito apenas se ao menos metade dos pixels do disco estiver na rampa.
7. `APPLY_RESULTS` (UI → sandbox): `[{ id, value, error? }]`. O sandbox carrega a fonte definida em `FONT` e cria ou atualiza, dentro de cada `dot`, um `TEXT` (tamanho `FONT_SIZE`) chamado `HeatmapValue` e marcado com `setPluginData('heatmapValueText', '1')` — é essa marca que torna a execução idempotente. Se o `dot` não aceita filhos (por exemplo uma `INSTANCE`), o texto vai para o pai, posicionado sobre o ponto.
8. `STATUS` (sandbox → UI): `{ kind, message, details? }` para erros e para o resumo final; a UI reabilita o botão e mostra a mensagem.

### Convenções

- `tsconfig.json` é `strict` com `lib: ["es2020"]` apenas — sem a lib `dom`, portanto APIs de DOM são indisponíveis em `code.ts` por design.
- `manifest.json` define `documentAccess: "dynamic-page"`, então qualquer acesso a nós além da página atual exige as APIs assíncronas `getNodeByIdAsync`/`loadAllPagesAsync`; as regras de ESLint do figma-plugins garantem isso.
- Falhas individuais de um ponto não interrompem o lote: elas viram `value: null` com um `error`, e o resumo informa quantos pontos falharam.
