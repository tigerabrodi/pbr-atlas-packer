import { describe, expect, it } from 'vitest'
import { buildUploadFileMap } from './materials'

function createFile(name: string): File {
  return new File(['texture'], name, { type: 'image/png' })
}

describe('buildUploadFileMap', () => {
  it('builds a complete map assignment record', () => {
    const fileMap = buildUploadFileMap([
      { file: createFile('stone_basecolor.png'), mapType: 'basecolor' },
      { file: createFile('stone_normal.png'), mapType: 'normal' },
      { file: createFile('stone_roughness.png'), mapType: 'roughness' },
      { file: createFile('stone_metalness.png'), mapType: 'metalness' },
      { file: createFile('stone_height.png'), mapType: 'height' },
    ])

    expect(Object.keys(fileMap)).toEqual([
      'basecolor',
      'normal',
      'roughness',
      'metalness',
      'height',
    ])
  })

  it('rejects duplicate assignments for the same map type', () => {
    expect(() =>
      buildUploadFileMap([
        { file: createFile('stone_basecolor.png'), mapType: 'basecolor' },
        { file: createFile('stone_albedo.png'), mapType: 'basecolor' },
        { file: createFile('stone_normal.png'), mapType: 'normal' },
        { file: createFile('stone_roughness.png'), mapType: 'roughness' },
        { file: createFile('stone_metalness.png'), mapType: 'metalness' },
        { file: createFile('stone_height.png'), mapType: 'height' },
      ])
    ).toThrow('More than one file is assigned to basecolor.')
  })
})
