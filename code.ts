type HeatmapColor = {
  value: number
  hex: string
  rgb: RGB
}

let heatmapColors: HeatmapColor[] = []

figma.showUI(__html__);

figma.ui.resize(500, 300);

figma.ui.onmessage = msg => {
  switch (msg.type) {
    case 'INOISE':
      handleInoise(msg.payload)
      break

    case 'CALC':
      handleCalc()
      break

    default:
      console.warn('Mensagem desconhecida', msg.type)
  }
}

async function handleCalc() {
  const selection = figma.currentPage.selection;

  if (!heatmapColors.length) {
    figma.notify('Tabela de cores vazia.')
    return
  }

  const image = selection.find(node =>
    node.type === 'RECTANGLE' &&
    node.fills !== figma.mixed &&
    node.fills.some(fill => fill.type === 'IMAGE')
  )

  if (!image) {
    figma.notify('Selecione uma imagem.')
    return
  }

  const markers = selection.filter(node => node != image)

  if (!markers.length) {
    figma.notify('Selecione pelo menos um ponto.')
    return
  }

  const fill = image.fills.find(fill => fill.type === 'IMAGE')

  if (!fill) return

  const figmaImage = figma.getImageByHash(fill.imageHash)

  const bytes = await figmaImage.getBytesAsync()

  const payloadMarkers = markers.map(marker => ({
    id: marker.id,
    x: marker.x + marker.width / 2,
    y: marker.y + marker.height / 2
  }))

  const imageBounds = {
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height
  }

  figma.ui.postMessage({
    type: 'PROCESS_IMAGE',

    image: bytes,

    imageBounds,

    markers: payloadMarkers,

    colors: heatmapColors
  })
}

function handleInoise(colors) {
  heatmapColors = colors.map(color => ({
    ...color,
    rgb: figma.util.rgb(color.hex)
  }))

  if (!heatmapColors.length) return

  figma.notify('Tabela de cores carregada.')
  console.log(heatmapColors)

  const nodes: SceneNode[] = []

  heatmapColors.forEach((color, index) => {
    const rect = figma.createRectangle()

    rect.y = index * 50
    rect.resize(200, 50)

    rect.fills = [{ type: 'SOLID', color: color.rgb }]

    rect.strokeWeight = 2
    rect.strokeAlign = 'CENTER'
    rect.strokes = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]

    figma.currentPage.appendChild(rect)
    nodes.push(rect)
  });

  figma.currentPage.selection = nodes
  figma.viewport.scrollAndZoomIntoView(nodes)
}
