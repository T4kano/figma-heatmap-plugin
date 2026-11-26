// Sandbox context: owns the Figma document API only.
// No DOM here — pixel decoding/sampling lives in ui.html.

type HeatmapColor = {
  /** Value reported for this color, e.g. 45 */
  value: number
  /** Normalized "#RRGGBB" */
  hex: string
}

type Settings = {
  /** Name of the nodes treated as measurement points */
  dotName: string
  /** Sampling radius, in canvas pixels, around each dot center */
  sampleRadius: number
  /** Max RGB euclidean distance accepted between a pixel and the color ramp */
  tolerance: number
}

type MarkerPayload = {
  id: string
  x: number
  y: number
}

type MarkerResult = {
  id: string
  value: number | null
  error?: string
}

const STORAGE_KEY = 'heatmap.state.v1'
const VALUE_TEXT_NAME = 'HeatmapValue'
const VALUE_TEXT_TAG = 'heatmapValueText'
const FONT: FontName = { family: 'Inter', style: 'Bold' }
const FONT_SIZE = 28

const LEGEND_FRAME_NAME = 'legenda'
const LEGEND_TEXT_NAME = 'LegendValue'
const LEGEND_TAG = 'heatmapLegend'
const LEGEND_SWATCH_WIDTH = 90
const LEGEND_ROW_HEIGHT = 30
const LEGEND_STROKE_WEIGHT = 2
const LEGEND_GAP = 12
const LEGEND_PADDING = 16
const LEGEND_FONT_SIZE = 22

const DEFAULT_SETTINGS: Settings = {
  dotName: 'dot',
  sampleRadius: 5,
  tolerance: 40,
}

let colors: HeatmapColor[] = []
let settings: Settings = { ...DEFAULT_SETTINGS }

figma.showUI(__html__, { width: 420, height: 620 })

figma.ui.onmessage = (msg: { type: string; payload?: unknown }) => {
  switch (msg.type) {
    case 'UI_READY':
      void sendInitialState()
      break

    case 'SAVE_STATE':
      void handleSaveState(msg.payload)
      break

    case 'BUILD_LEGEND':
      void handleBuildLegend()
      break

    case 'CALC':
      void handleCalc()
      break

    case 'APPLY_RESULTS':
      void handleApplyResults(msg.payload as MarkerResult[])
      break

    default:
      console.warn('Mensagem desconhecida', msg.type)
  }
}

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

async function sendInitialState() {
  const stored = (await figma.clientStorage.getAsync(STORAGE_KEY)) as
    | { colors?: HeatmapColor[]; settings?: Partial<Settings> }
    | undefined

  colors = sanitizeColors(stored && stored.colors)
  settings = { ...DEFAULT_SETTINGS, ...(stored && stored.settings) }

  figma.ui.postMessage({ type: 'INIT', colors, settings })
}

async function handleSaveState(payload: unknown) {
  const data = (payload || {}) as { colors?: HeatmapColor[]; settings?: Partial<Settings> }

  colors = sanitizeColors(data.colors)
  settings = { ...DEFAULT_SETTINGS, ...data.settings }

  await figma.clientStorage.setAsync(STORAGE_KEY, { colors, settings })
}

function sanitizeColors(input: HeatmapColor[] | undefined): HeatmapColor[] {
  if (!Array.isArray(input)) return []

  return input
    .filter(entry => entry && typeof entry.hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(entry.hex))
    .map(entry => ({ hex: entry.hex.toUpperCase(), value: Number(entry.value) }))
    .filter(entry => Number.isFinite(entry.value))
}

/* -------------------------------------------------------------------------- */
/* Scene traversal                                                            */
/* -------------------------------------------------------------------------- */

function hasChildren(node: BaseNode): node is BaseNode & ChildrenMixin {
  return 'children' in node
}

/** Depth-first walk that skips hidden subtrees entirely. */
function walkVisible(root: SceneNode, visit: (node: SceneNode) => void) {
  if (root.visible === false) return

  visit(root)

  if (hasChildren(root)) {
    for (const child of root.children) walkVisible(child, visit)
  }
}

function imageFillOf(node: SceneNode): ImagePaint | null {
  if (!('fills' in node)) return null

  const fills = node.fills
  if (fills === figma.mixed) return null

  for (const fill of fills) {
    if (fill.type === 'IMAGE' && fill.visible !== false && fill.imageHash) return fill
  }

  return null
}

type ImageHit = { node: SceneNode; fill: ImagePaint }

function findImages(root: SceneNode): ImageHit[] {
  const hits: ImageHit[] = []

  walkVisible(root, node => {
    const fill = imageFillOf(node)
    if (fill) hits.push({ node, fill })
  })

  return hits
}

function findDots(root: SceneNode, name: string): SceneNode[] {
  const target = name.trim().toLowerCase()
  const dots: SceneNode[] = []

  walkVisible(root, node => {
    if (node.name.trim().toLowerCase() === target) dots.push(node)
  })

  return dots
}

/**
 * When several images exist, prefer one explicitly named "heatmap", otherwise
 * the largest one — the heatmap is normally the backdrop of the frame.
 */
function pickHeatmapImage(hits: ImageHit[]): ImageHit {
  const named = hits.find(hit => hit.node.name.trim().toLowerCase().indexOf('heatmap') >= 0)
  if (named) return named

  return hits.reduce((biggest, hit) => (area(hit.node) > area(biggest.node) ? hit : biggest), hits[0])
}

function area(node: SceneNode): number {
  const box = node.absoluteBoundingBox
  return box ? box.width * box.height : 0
}

/* -------------------------------------------------------------------------- */
/* Calculation                                                                */
/* -------------------------------------------------------------------------- */

async function handleCalc() {
  const selection = figma.currentPage.selection

  if (!colors.length) return fail('Tabela de cores vazia. Cadastre pelo menos uma cor.')
  if (selection.length !== 1) return fail('Selecione exatamente um frame contendo o mapa de calor.')

  const root = selection[0]
  const images = findImages(root)

  if (!images.length) return fail('Nenhuma imagem encontrada dentro da seleção.')

  const image = pickHeatmapImage(images)
  const bounds = image.node.absoluteBoundingBox

  if (!bounds) return fail('Não foi possível obter as dimensões da imagem.')

  const dots = findDots(root, settings.dotName)

  if (!dots.length) {
    return fail(`Nenhum nó visível chamado "${settings.dotName}" foi encontrado na seleção.`)
  }

  const markers: MarkerPayload[] = []

  for (const dot of dots) {
    const box = dot.absoluteBoundingBox
    if (!box) continue

    markers.push({ id: dot.id, x: box.x + box.width / 2, y: box.y + box.height / 2 })
  }

  if (!markers.length) return fail('Os pontos encontrados não possuem dimensões válidas.')

  let bytes: Uint8Array

  try {
    const figmaImage = figma.getImageByHash(image.fill.imageHash as string)
    if (!figmaImage) return fail('A imagem do mapa de calor não pôde ser lida.')

    bytes = await figmaImage.getBytesAsync()
  } catch (_error) {
    return fail('Falha ao ler os bytes da imagem.')
  }

  figma.ui.postMessage({
    type: 'PROCESS_IMAGE',
    image: bytes,
    imageBounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
    scaleMode: image.fill.scaleMode || 'FILL',
    markers,
    colors,
    settings,
    imageName: image.node.name,
  })
}

function fail(message: string) {
  figma.notify(message, { error: true })
  figma.ui.postMessage({ type: 'STATUS', kind: 'error', message })
}

/* -------------------------------------------------------------------------- */
/* Writing results back into the dots                                         */
/* -------------------------------------------------------------------------- */

async function handleApplyResults(results: MarkerResult[]) {
  if (!Array.isArray(results) || !results.length) {
    return fail('Nenhum resultado recebido da interface.')
  }

  try {
    await figma.loadFontAsync(FONT)
  } catch (_error) {
    return fail(`Não foi possível carregar a fonte ${FONT.family} ${FONT.style}.`)
  }

  let applied = 0
  const failures: string[] = []

  for (const result of results) {
    if (result.value === null || result.value === undefined) {
      failures.push(result.error || 'ponto sem correspondência')
      continue
    }

    const dot = await figma.getNodeByIdAsync(result.id)

    if (!dot || !isSceneNode(dot)) {
      failures.push('ponto não encontrado no documento')
      continue
    }

    try {
      upsertValueText(dot, formatValue(result.value))
      applied++
    } catch (_error) {
      failures.push(`falha ao escrever o texto em "${dot.name}"`)
    }
  }

  const message = failures.length
    ? `${applied} ponto(s) atualizado(s), ${failures.length} com problema.`
    : `${applied} ponto(s) atualizado(s).`

  figma.notify(message)
  figma.ui.postMessage({
    type: 'STATUS',
    kind: failures.length ? 'warn' : 'success',
    message,
    details: failures.slice(0, 5),
  })
}

function isSceneNode(node: BaseNode): node is SceneNode {
  return node.type !== 'DOCUMENT' && node.type !== 'PAGE'
}

function formatValue(value: number): string {
  return String(Math.round(value))
}

/**
 * Idempotent: the generated text is tagged with plugin data, so repeated runs
 * update the same node instead of stacking duplicates. The text is appended
 * inside the dot when the dot can hold children; otherwise it goes next to it.
 */
function upsertValueText(dot: SceneNode, content: string) {
  const container = containerFor(dot)
  const existing = findValueText(container, dot)
  const text = existing || createValueText(container, dot)

  text.characters = content

  const dotBox = dot.absoluteBoundingBox
  const textBox = text.absoluteBoundingBox

  if (dotBox && textBox) {
    // x/y live in the parent's coordinate space, which differs between frames
    // and groups. Translating by the delta between the current and the desired
    // absolute position is correct in either space.
    text.x += dotBox.x + (dotBox.width - textBox.width) / 2 - textBox.x
    text.y += dotBox.y + (dotBox.height - textBox.height) / 2 - textBox.y
  }
}

function containerFor(dot: SceneNode): SceneNode & ChildrenMixin {
  const canHoldChildren =
    hasChildren(dot) && dot.type !== 'INSTANCE' && dot.type !== 'BOOLEAN_OPERATION'

  if (canHoldChildren) return dot as SceneNode & ChildrenMixin

  const parent = dot.parent

  if (parent && parent.type !== 'DOCUMENT' && parent.type !== 'PAGE' && hasChildren(parent)) {
    return parent as SceneNode & ChildrenMixin
  }

  throw new Error('no container available')
}

/**
 * The tag stores the id of the dot the text belongs to, so that dots sharing a
 * container (the fallback when a dot cannot hold children) never collide.
 */
function findValueText(container: SceneNode & ChildrenMixin, dot: SceneNode): TextNode | null {
  for (const child of container.children) {
    if (child.type === 'TEXT' && child.getPluginData(VALUE_TEXT_TAG) === dot.id) return child
  }

  // Fallback for texts created before the tag existed; only safe when the text
  // lives inside the dot itself.
  if (container === dot) {
    for (const child of container.children) {
      if (child.type === 'TEXT' && child.name === VALUE_TEXT_NAME) {
        child.setPluginData(VALUE_TEXT_TAG, dot.id)
        return child
      }
    }
  }

  return null
}

function createValueText(container: SceneNode & ChildrenMixin, dot: SceneNode): TextNode {
  const text = figma.createText()

  text.name = VALUE_TEXT_NAME
  text.setPluginData(VALUE_TEXT_TAG, dot.id)
  text.fontName = FONT
  text.fontSize = FONT_SIZE
  text.textAlignHorizontal = 'CENTER'
  text.textAlignVertical = 'CENTER'

  container.appendChild(text)

  return text
}

/* -------------------------------------------------------------------------- */
/* Legend                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Rebuilds the "legenda" frame: one row per table entry, each a 200x50 swatch
 * with a 2px black border and the value as a text to its right. Only nodes
 * tagged by the plugin are removed, so anything else the user put in the frame
 * survives a rebuild.
 */
async function handleBuildLegend() {
  if (!colors.length) return fail('Tabela de cores vazia. Cadastre pelo menos uma cor.')

  try {
    await figma.loadFontAsync(FONT)
  } catch (_error) {
    return fail(`Não foi possível carregar a fonte ${FONT.family} ${FONT.style}.`)
  }

  const frame = findLegendFrame() || createLegendFrame()

  for (const child of frame.children.slice()) {
    if (child.getPluginData(LEGEND_TAG) === '1') child.remove()
  }

  let textWidth = 0

  colors.forEach((entry, index) => {
    const top = LEGEND_PADDING + index * LEGEND_ROW_HEIGHT

    const swatch = figma.createRectangle()
    swatch.name = `${entry.value}`
    swatch.setPluginData(LEGEND_TAG, '1')
    swatch.resize(LEGEND_SWATCH_WIDTH, LEGEND_ROW_HEIGHT)
    swatch.x = LEGEND_PADDING
    swatch.y = top
    swatch.fills = [{ type: 'SOLID', color: figma.util.rgb(entry.hex) }]
    swatch.strokes = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]
    swatch.strokeWeight = LEGEND_STROKE_WEIGHT
    swatch.strokeAlign = 'CENTER'
    frame.appendChild(swatch)

    const text = figma.createText()
    text.name = LEGEND_TEXT_NAME
    text.setPluginData(LEGEND_TAG, '1')
    text.fontName = { family: 'Inter', style: 'Medium' }
    text.fontSize = LEGEND_FONT_SIZE
    text.characters = formatValue(entry.value)
    frame.appendChild(text)

    text.x = LEGEND_PADDING + LEGEND_SWATCH_WIDTH + LEGEND_GAP
    // text.y = top + (LEGEND_ROW_HEIGHT - text.height) / 2
    text.y = top + (LEGEND_ROW_HEIGHT - text.height) - 18

    textWidth = Math.max(textWidth, text.width)
  })

  frame.resize(
    LEGEND_PADDING * 2 + LEGEND_SWATCH_WIDTH + LEGEND_GAP + textWidth,
    LEGEND_PADDING * 2 + colors.length * LEGEND_ROW_HEIGHT
  )

  figma.currentPage.selection = [frame]
  figma.viewport.scrollAndZoomIntoView([frame])

  const message = `Legenda gerada com ${colors.length} cor(es).`
  figma.notify(message)
  figma.ui.postMessage({ type: 'STATUS', kind: 'success', message })
}

function findLegendFrame(): FrameNode | null {
  for (const node of figma.currentPage.children) {
    if (node.type === 'FRAME' && node.name.trim().toLowerCase() === LEGEND_FRAME_NAME) return node
  }

  return null
}

function createLegendFrame(): FrameNode {
  const frame = figma.createFrame()

  frame.name = LEGEND_FRAME_NAME
  frame.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]
  frame.clipsContent = false
  frame.x = Math.round(figma.viewport.center.x)
  frame.y = Math.round(figma.viewport.center.y)

  figma.currentPage.appendChild(frame)

  return frame
}
