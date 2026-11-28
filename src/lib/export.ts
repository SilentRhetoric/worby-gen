import { COLORS, type Design } from './types'
import {
  getComponentTexture,
  getTextureName,
  renderTextureDefinitions,
  textureFill,
} from './textures'

const palette = Object.fromEntries(COLORS.map((color) => [color.id, color.hex]))

/** A self-contained vector image; no fonts, external assets, or live editor state. */
export function renderDesignSvg(design: Design, showGrid: boolean): string {
  const margin = 0.3
  const viewWidth = design.width + margin * 2
  const viewHeight = design.height + margin * 2
  const scale = 2400 / Math.max(viewWidth, viewHeight)
  const width = Math.round(viewWidth * scale)
  const height = Math.round(viewHeight * scale)
  const texturePrefix = 'worby-texture'
  const textureDefinitions = renderTextureDefinitions(
    texturePrefix,
    design.components.map((component) =>
      getComponentTexture(design, component),
    ),
  )
  const panels = design.components
    .map((component, index) => {
      const x = component.x + 0.025
      const y = component.y + 0.025
      const texture = getComponentTexture(design, component)
      const colorName =
        COLORS.find(({ id }) => id === component.color)?.name.toLowerCase() ??
        'unknown'
      const rectangle = `x="${x}" y="${y}" width="${component.width - 0.05}" height="${component.height - 0.05}"`
      return `<g><title>Component ${index + 1}: ${colorName}, ${getTextureName(texture)} texture, ${component.width} by ${component.height} units</title><rect ${rectangle} fill="${palette[component.color]}"/>${texture === 'smooth' ? '' : `<rect ${rectangle} fill="${textureFill(texturePrefix, texture)}"/>`}</g>`
    })
    .join('')
  const verticalLines = Array.from(
    { length: design.width - 1 },
    (_, i) =>
      `<line x1="${i + 1}" y1="0" x2="${i + 1}" y2="${design.height}"/>`,
  ).join('')
  const horizontalLines = Array.from(
    { length: design.height - 1 },
    (_, i) => `<line x1="0" y1="${i + 1}" x2="${design.width}" y2="${i + 1}"/>`,
  ).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${viewWidth} ${viewHeight}"><title>WORBY wall design, ${design.width} by ${design.height} units</title>${textureDefinitions ? `<defs>${textureDefinitions}</defs>` : ''}<rect width="${viewWidth}" height="${viewHeight}" fill="#f7f6f2"/><g transform="translate(${margin} ${margin})"><rect width="${design.width}" height="${design.height}" fill="#000000"/>${panels}${showGrid ? `<g stroke="#181915" stroke-opacity="0.22" stroke-width="0.012" stroke-dasharray="0.035 0.05">${verticalLines}${horizontalLines}</g>` : ''}</g></svg>`
}

function download(blob: Blob, filename: string): void {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  } finally {
    link.remove()
  }
  // Leave the URL available while the browser begins reading the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function exportDesignSvg(design: Design, showGrid: boolean): void {
  download(
    new Blob([renderDesignSvg(design, showGrid)], {
      type: 'image/svg+xml;charset=utf-8',
    }),
    `worby-${design.width}x${design.height}.svg`,
  )
}

/** Render at 2400px on the longest edge, including narrow portrait designs. */
export async function exportDesignPng(
  design: Design,
  showGrid: boolean,
): Promise<void> {
  const svg = new Blob([renderDesignSvg(design, showGrid)], {
    type: 'image/svg+xml;charset=utf-8',
  })
  const url = URL.createObjectURL(svg)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () =>
        reject(
          new Error(
            'The design image could not be rendered. Try exporting as SVG.',
          ),
        )
      image.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context)
      throw new Error(
        'PNG export is unavailable in this browser. Try exporting as SVG.',
      )
    context.drawImage(image, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(
                new Error(
                  'The PNG could not be created. Try exporting as SVG.',
                ),
              ),
        'image/png',
      )
    })
    download(png, `worby-${design.width}x${design.height}.png`)
  } finally {
    URL.revokeObjectURL(url)
  }
}
