type ResampleNormalMapPixelsInput = {
  source: Uint8ClampedArray
  sourceWidth: number
  sourceHeight: number
  targetWidth: number
  targetHeight: number
}

function decodeNormalChannel(channel: number): number {
  return channel / 127.5 - 1
}

function encodeNormalChannel(value: number): number {
  const clamped = Math.max(-1, Math.min(1, value))
  return Math.round((clamped * 0.5 + 0.5) * 255)
}

function getSourceBounds(
  sourceSize: number,
  targetSize: number,
  targetIndex: number
): [number, number] {
  const start = Math.floor((targetIndex * sourceSize) / targetSize)
  const end = Math.max(
    start + 1,
    Math.floor(((targetIndex + 1) * sourceSize) / targetSize)
  )
  return [start, Math.min(sourceSize, end)]
}

export function resampleNormalMapPixels({
  source,
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
}: ResampleNormalMapPixelsInput): Uint8ClampedArray {
  if (
    sourceWidth < 1 ||
    sourceHeight < 1 ||
    targetWidth < 1 ||
    targetHeight < 1
  ) {
    throw new Error('Normal map dimensions must be at least one pixel.')
  }

  if (source.length !== sourceWidth * sourceHeight * 4) {
    throw new Error('Normal map source data does not match the image size.')
  }

  const target = new Uint8ClampedArray(targetWidth * targetHeight * 4)

  for (let targetY = 0; targetY < targetHeight; targetY += 1) {
    const [sourceYStart, sourceYEnd] = getSourceBounds(
      sourceHeight,
      targetHeight,
      targetY
    )

    for (let targetX = 0; targetX < targetWidth; targetX += 1) {
      const [sourceXStart, sourceXEnd] = getSourceBounds(
        sourceWidth,
        targetWidth,
        targetX
      )

      let sumX = 0
      let sumY = 0
      let sumZ = 0
      let sumAlpha = 0
      let sampleCount = 0

      for (let sourceY = sourceYStart; sourceY < sourceYEnd; sourceY += 1) {
        for (let sourceX = sourceXStart; sourceX < sourceXEnd; sourceX += 1) {
          const sourceIndex = (sourceY * sourceWidth + sourceX) * 4
          sumX += decodeNormalChannel(source[sourceIndex])
          sumY += decodeNormalChannel(source[sourceIndex + 1])
          sumZ += decodeNormalChannel(source[sourceIndex + 2])
          sumAlpha += source[sourceIndex + 3]
          sampleCount += 1
        }
      }

      let normalX = sumX / sampleCount
      let normalY = sumY / sampleCount
      let normalZ = sumZ / sampleCount

      const normalLength = Math.hypot(normalX, normalY, normalZ)
      if (normalLength <= 1e-6) {
        normalX = 0
        normalY = 0
        normalZ = 1
      } else {
        normalX /= normalLength
        normalY /= normalLength
        normalZ /= normalLength
      }

      const targetIndex = (targetY * targetWidth + targetX) * 4
      target[targetIndex] = encodeNormalChannel(normalX)
      target[targetIndex + 1] = encodeNormalChannel(normalY)
      target[targetIndex + 2] = encodeNormalChannel(normalZ)
      target[targetIndex + 3] = Math.round(sumAlpha / sampleCount)
    }
  }

  return target
}
