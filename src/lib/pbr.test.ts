import { describe, expect, it } from 'vitest'
import {
  buildTextureArrayMetadata,
  detectMapTypeFromFilename,
  extractMapsFromFalResponse,
  getMaterialLayer,
  getMipLevelSizes,
} from './pbr'

describe('extractMapsFromFalResponse', () => {
  it('returns typed map urls when every required map exists', () => {
    const result = extractMapsFromFalResponse({
      images: [
        { url: 'https://example.com/preview.png' },
        { map_type: 'basecolor', url: 'https://example.com/basecolor.png' },
        { map_type: 'height', url: 'https://example.com/height.png' },
        { map_type: 'normal', url: 'https://example.com/normal.png' },
        { map_type: 'roughness', url: 'https://example.com/roughness.png' },
        { map_type: 'metalness', url: 'https://example.com/metalness.png' },
      ],
    })

    expect(result).toEqual({
      basecolor: 'https://example.com/basecolor.png',
      height: 'https://example.com/height.png',
      normal: 'https://example.com/normal.png',
      roughness: 'https://example.com/roughness.png',
      metalness: 'https://example.com/metalness.png',
    })
  })

  it('returns null when a required map is missing', () => {
    const result = extractMapsFromFalResponse({
      images: [
        { map_type: 'basecolor', url: 'https://example.com/basecolor.png' },
        { map_type: 'normal', url: 'https://example.com/normal.png' },
      ],
    })

    expect(result).toBeNull()
  })
})

describe('detectMapTypeFromFilename', () => {
  it('matches the expected map type keywords', () => {
    expect(detectMapTypeFromFilename('stone_basecolor.png')).toBe('basecolor')
    expect(detectMapTypeFromFilename('stone_NormalGL.PNG')).toBe('normal')
    expect(detectMapTypeFromFilename('stone_roughness.jpg')).toBe('roughness')
    expect(detectMapTypeFromFilename('stone-metallic.png')).toBe('metalness')
    expect(detectMapTypeFromFilename('stone_height_map.png')).toBe('height')
  })

  it('returns null for ambiguous or unsupported names', () => {
    expect(detectMapTypeFromFilename('stone_color_normal.png')).toBeNull()
    expect(detectMapTypeFromFilename('stone_preview.png')).toBeNull()
  })
})

describe('texture array helpers', () => {
  it('maps material order to a layer index', () => {
    expect(getMaterialLayer(0)).toEqual({ layer: 0 })
    expect(getMaterialLayer(17)).toEqual({ layer: 17 })
  })

  it('builds mip sizes down to one pixel', () => {
    expect(getMipLevelSizes(1024, 1024)).toHaveLength(11)
    expect(getMipLevelSizes(1024, 1024)[0]).toEqual({
      width: 1024,
      height: 1024,
    })
    expect(getMipLevelSizes(1024, 1024).at(-1)).toEqual({
      width: 1,
      height: 1,
    })
    expect(getMipLevelSizes(8, 2)).toEqual([
      { width: 8, height: 2 },
      { width: 4, height: 1 },
      { width: 2, height: 1 },
      { width: 1, height: 1 },
    ])
  })

  it('creates the expected texture array metadata shape', () => {
    const metadata = buildTextureArrayMetadata({
      materialNames: ['stone', 'dirt', 'grass'],
      settings: {
        cellSize: 1024,
        generateMipmaps: true,
      },
    })

    expect(metadata).toEqual({
      version: 2,
      format: 'ktx2_array',
      cellSize: 1024,
      layerCount: 3,
      mipmaps: true,
      materials: {
        stone: { layer: 0 },
        dirt: { layer: 1 },
        grass: { layer: 2 },
      },
    })
  })
})
