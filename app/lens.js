export function createLens(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
  if (!gl) return null;

  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const shaders = [
    [gl.VERTEX_SHADER, 'attribute vec2 point; void main(){gl_Position=vec4(point,0.,1.);}'],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform vec2 size;
      uniform vec2 position;
      void main() {
        vec2 uv = gl_FragCoord.xy / size * 2.0 - 1.0;
        float r = length(uv);
        if (r > 1.0) discard;
        float z = sqrt(max(0.0, 1.0 - dot(uv, uv)));
        vec3 n = vec3(uv, z);
        vec3 ray = refract(vec3(0., 0., -1.), n, .68);
        vec2 bent = (uv + ray.xy * .95 + position * .26) * 8.0;
        vec2 g = abs(fract(bent) - .5);
        float wire = 1.0 - smoothstep(.025, .12, min(g.x, g.y));
        float rim = smoothstep(.78, 1., r);
        float light = pow(max(dot(reflect(vec3(.4, -.45, -.78), n), vec3(0.,0.,1.)), 0.), 11.);
        vec3 glass = mix(vec3(.11,.13,.33), vec3(.74,.94,.99), wire * .5);
        glass += vec3(.63,.92,.51) * rim * .50 + light * .32;
        gl_FragColor = vec4(glass, (.41 + wire*.18 + rim*.29) * (1.0 - smoothstep(.96, 1.0, r)));
      }
    `],
  ].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  });
  const dispose = () => {
    for (const shader of shaders) gl.deleteShader(shader);
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
  };
  if (shaders.some(shader => !gl.getShaderParameter(shader, gl.COMPILE_STATUS))) {
    dispose();
    return null;
  }
  for (const shader of shaders) gl.attachShader(program, shader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, 'point');
  const size = gl.getUniformLocation(program, 'size');
  const position = gl.getUniformLocation(program, 'position');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

  return {
    draw(x, y) {
      const pixels = Math.min(256, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5)));
      if (!pixels || gl.isContextLost()) return;
      if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
      gl.viewport(0, 0, pixels, pixels);
      gl.uniform2f(size, pixels, pixels);
      gl.uniform2f(position, x, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose,
  };
}
