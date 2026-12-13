// Poll for completion on supporting GPUs instead of blocking the main thread
// on a synchronous shader status read. Static artwork stays visible meanwhile.
export async function linkProgram(gl: WebGLRenderingContext, program: WebGLProgram) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  gl.linkProgram(program);
  while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    if (gl.isContextLost()) return false;
    await new Promise(requestAnimationFrame);
  }
  return !!gl.getProgramParameter(program, gl.LINK_STATUS);
}
