import { COLORS, type Design } from './types'
import {
  getComponentTexture,
  getTextureName,
  renderTextureDefinitions,
  renderTextureOverlay,
} from './textures'
import { isValidGridDimension } from './gridLimits'
import { MAX_SEED_LENGTH } from './seeds'
import { COMPONENT_INSET, componentFaceExtent } from './textureMaps'

/** Keep custom and legacy seeds safe as portable, bounded download names. */
export function getExportFilename(seed: string, format: 'png' | 'svg'): string {
  const normalized = seed
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SEED_LENGTH)
    .replace(/-+$/g, '')
  const basename = normalized || 'worby-design'
  const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(basename)
  return `${reserved ? `worby-${basename}` : basename}.${format}`
}

/** A self-contained vector image; no fonts, external assets, or live editor state. */
export async function renderDesignSvg(
  design: Design,
  showGrid: boolean,
): Promise<string> {
  const { width: wallWidth, height: wallHeight, components } = design
  if (
    !isValidGridDimension(wallWidth) ||
    !isValidGridDimension(wallHeight) ||
    !Array.isArray(components) ||
    components.length > wallWidth * wallHeight
  )
    throw new Error('The wall has invalid export dimensions.')

  // Keep SVG interpolation limited to bounded numbers and known palette values.
  const panels = components.map((component) => {
    const { x, y, width, height, textureRotation, textureMirrored } = component
    const color = COLORS.find(({ id }) => id === component.color)
    if (
      !color ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      !isValidGridDimension(width) ||
      !isValidGridDimension(height) ||
      x + width > wallWidth ||
      y + height > wallHeight
    )
      throw new Error('A component has invalid export geometry or color.')
    return {
      x,
      y,
      width,
      height,
      color,
      texture: getComponentTexture(design, component),
      textureRotation,
      textureMirrored,
    }
  })

  const margin = 0.3
  const viewWidth = wallWidth + margin * 2
  const viewHeight = wallHeight + margin * 2
  const scale = 2400 / Math.max(viewWidth, viewHeight)
  const width = Math.round(viewWidth * scale)
  const height = Math.round(viewHeight * scale)
  const texturePrefix = 'worby-texture'
  const textureDefinitions = await renderTextureDefinitions(
    texturePrefix,
    panels,
  )
  const panelMarkup = panels
    .map((component, index) => {
      const x = component.x + COMPONENT_INSET
      const y = component.y + COMPONENT_INSET
      const { color, texture } = component
      const rectangle = `x="${x}" y="${y}" width="${componentFaceExtent(component.width)}" height="${componentFaceExtent(component.height)}"`
      return `<g><title>Component ${index + 1}: ${color.name.toLowerCase()}, ${getTextureName(texture)} texture, ${component.width} by ${component.height} units</title><rect ${rectangle} fill="${color.hex}"/>${renderTextureOverlay(texturePrefix, texture, component)}</g>`
    })
    .join('')
  let gridMarkup = ''
  if (showGrid) {
    const verticalLines = Array.from(
      { length: wallWidth - 1 },
      (_, i) => `<line x1="${i + 1}" y1="0" x2="${i + 1}" y2="${wallHeight}"/>`,
    ).join('')
    const horizontalLines = Array.from(
      { length: wallHeight - 1 },
      (_, i) => `<line x1="0" y1="${i + 1}" x2="${wallWidth}" y2="${i + 1}"/>`,
    ).join('')
    gridMarkup = `<g stroke="#181915" stroke-opacity="0.22" stroke-width="0.012" stroke-dasharray="0.035 0.05">${verticalLines}${horizontalLines}</g>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${viewWidth} ${viewHeight}"><title>WORBY wall design, ${wallWidth} by ${wallHeight} units</title>${textureDefinitions ? `<defs>${textureDefinitions}</defs>` : ''}<rect width="${viewWidth}" height="${viewHeight}" fill="#f7f6f2"/><g transform="translate(${margin} ${margin})"><rect width="${wallWidth}" height="${wallHeight}" fill="#000000"/>${panelMarkup}${gridMarkup}</g></svg>`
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

export async function exportDesignSvg(
  design: Design,
  showGrid: boolean,
): Promise<void> {
  const svg = await renderDesignSvg(design, showGrid)
  download(
    new Blob([svg], {
      type: 'image/svg+xml;charset=utf-8',
    }),
    getExportFilename(design.seed, 'svg'),
  )
}

/** Render at 2400px on the longest edge, including narrow portrait designs. */
export async function exportDesignPng(
  design: Design,
  showGrid: boolean,
): Promise<void> {
  const svg = new Blob([await renderDesignSvg(design, showGrid)], {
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
    download(png, getExportFilename(design.seed, 'png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}
