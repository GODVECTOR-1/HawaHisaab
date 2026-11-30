import { describe, expect, it, vi } from 'vitest'
import { bindFullScreenTriangle, createProgram } from '../lib/gl'

// A fake WebGL context: records calls, fails compile or link on demand.
function fakeGl({ compiles = true, links = true } = {}) {
  const calls: string[] = []
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    COMPILE_STATUS: 3,
    LINK_STATUS: 4,
    ARRAY_BUFFER: 5,
    STATIC_DRAW: 6,
    FLOAT: 7,
    createProgram: () => ({ program: true }),
    createShader: (type: number) => ({ type }),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => compiles,
    getShaderInfoLog: () => 'bad shader',
    getProgramParameter: () => links,
    getProgramInfoLog: () => 'bad link',
    attachShader: () => calls.push('attach'),
    deleteShader: () => calls.push('deleteShader'),
    deleteProgram: () => calls.push('deleteProgram'),
    linkProgram: () => calls.push('link'),
    bindBuffer: () => calls.push('bindBuffer'),
    createBuffer: () => ({}),
    bufferData: (_: number, data: Float32Array) => calls.push(`bufferData ${data.length}`),
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => calls.push('enable'),
    vertexAttribPointer: () => calls.push('pointer'),
  }
  return { gl: gl as unknown as WebGLRenderingContext, calls }
}

describe('createProgram', () => {
  it('links both stages and frees the shaders once attached', () => {
    const { gl, calls } = fakeGl()
    expect(createProgram(gl, 'v', 'f', 'Test')).toEqual({ program: true })
    expect(calls).toEqual(['attach', 'deleteShader', 'attach', 'deleteShader', 'link'])
  })

  it('a compile or link failure logs with the label, deletes the program and returns null', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bad = fakeGl({ compiles: false })
    expect(createProgram(bad.gl, 'v', 'f', 'Sky')).toBeNull()
    expect(bad.calls).toContain('deleteProgram')
    expect(error).toHaveBeenCalledWith('Sky shader:', 'bad shader')
    const unlinked = fakeGl({ links: false })
    expect(createProgram(unlinked.gl, 'v', 'f', 'Sky')).toBeNull()
    expect(error).toHaveBeenCalledWith('Sky link:', 'bad link')
    error.mockRestore()
  })
})

describe('bindFullScreenTriangle', () => {
  it('uploads one 3-vertex triangle and points the attribute at it', () => {
    const { gl, calls } = fakeGl()
    bindFullScreenTriangle(gl, {} as WebGLProgram, 'position')
    expect(calls).toEqual(['bindBuffer', 'bufferData 6', 'enable', 'pointer'])
  })
})
