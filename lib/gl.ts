// WebGL plumbing shared by the ambient skies (CloudSky, SoftAurora, Watercolor). Every failure returns null after
// logging, so the caller bails out and the CSS gradient behind its canvas stays visible.

type GL = WebGLRenderingContext | WebGL2RenderingContext

/** Compiles and links a vertex + fragment shader pair; `label` names the component in the console. */
export function createProgram(gl: GL, vertex: string, fragment: string, label: string): WebGLProgram | null {
  const program = gl.createProgram()
  if (!program) return null
  const stages = [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const
  for (const [type, source] of stages) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    const compiled = Boolean(gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    if (compiled) gl.attachShader(program, shader)
    else console.error(`${label} shader:`, gl.getShaderInfoLog(shader))
    gl.deleteShader(shader) // an attached shader lives on until the program is deleted
    if (!compiled) {
      gl.deleteProgram(program)
      return null
    }
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(`${label} link:`, gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  return program
}

/** One triangle that covers the whole viewport, fed to the program's 2D position attribute. */
export function bindFullScreenTriangle(gl: GL, program: WebGLProgram, attribute: string) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const location = gl.getAttribLocation(program, attribute)
  gl.enableVertexAttribArray(location)
  gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0)
}
