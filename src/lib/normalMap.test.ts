import { describe, expect, it } from 'vitest'
import { resampleNormalMapPixels } from './normalMap'

function encodeNormal(nx: number, ny: number, nz: number): Array<number> {
  return [
    Math.round((nx * 0.5 + 0.5) * 255),
    Math.round((ny * 0.5 + 0.5) * 255),
    Math.round((nz * 0.5 + 0.5) * 255),
    255,
  ]
}

describe('resampleNormalMapPixels', () => {
  it('renormalizes averaged normals after resizing', () => {
    const source = new Uint8ClampedArray([
      ...encodeNormal(1, 0, 0),
      ...encodeNormal(0, 0, 1),
    ])

    const result = resampleNormalMapPixels({
      source,
      sourceHeight: 1,
      sourceWidth: 2,
      targetHeight: 1,
      targetWidth: 1,
    })

    expect(Array.from(result)).toEqual([218, 128, 218, 255])
  })

  it('falls back to a flat normal when the averaged vector cancels out', () => {
    const source = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])

    const result = resampleNormalMapPixels({
      source,
      sourceHeight: 1,
      sourceWidth: 2,
      targetHeight: 1,
      targetWidth: 1,
    })

    expect(Array.from(result)).toEqual([128, 128, 255, 255])
  })
})
