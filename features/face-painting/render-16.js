// WebGL drawing: the mirrored camera picture, then the paint wrapped over the face.
// The paint takes on the light and shade of the skin underneath, which is what makes it look real.
import { UV, TRIANGLES, VERTICES } from './mesh-16.js';

const BACK_VS = `
  attribute vec2 corner;
  varying vec2 screen;
  uniform vec2 view;
  void main() {
    screen = corner * view;
    gl_Position = vec4(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.999, 1.0);
  }`;

const FACE_VS = `
  attribute vec3 point;
  attribute vec2 uv;
  varying vec2 screen;
  varying vec2 paintAt;
  uniform vec2 view;
  uniform float depthScale;
  void main() {
    screen = point.xy;
    paintAt = vec2(uv.x, 1.0 - uv.y);
    gl_Position = vec4(point.x / view.x * 2.0 - 1.0, 1.0 - point.y / view.y * 2.0, clamp(point.z / depthScale, -0.99, 0.99), 1.0);
  }`;

// screen position → position in the (mirrored) camera picture
const SAMPLE = `
  precision mediump float;
  varying vec2 screen;
  uniform sampler2D camera;
  uniform vec2 view;
  uniform vec4 cover;
  vec3 cameraAt(vec2 s) { return texture2D(camera, vec2((view.x - s.x - cover.x) / cover.z, (s.y - cover.y) / cover.w)).rgb; }`;

const BACK_FS = `${SAMPLE}
  void main() { gl_FragColor = vec4(cameraAt(screen), 1.0); }`;

const FACE_FS = `${SAMPLE}
  varying vec2 paintAt;
  uniform sampler2D paint;
  uniform float skinLight;
  void main() {
    vec4 p = texture2D(paint, paintAt);   // colour already multiplied by its opacity
    if (p.a < 0.004) discard;
    vec3 skin = cameraAt(screen);
    float light = dot(skin, vec3(0.299, 0.587, 0.114));
    float shade = clamp(mix(1.0, light / max(skinLight, 0.08), 0.8), 0.25, 1.3);
    vec3 colour = p.rgb / p.a * shade + vec3(max(light - skinLight - 0.08, 0.0) * 0.55);
    gl_FragColor = vec4(mix(skin, colour, p.a * 0.92), 1.0);
  }`;

export class FaceRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl; this.canvas = canvas;
    this.back = this._program(BACK_VS, BACK_FS);
    this.face = this._program(FACE_VS, FACE_FS);
    this.quad = this._buffer(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.uvs = this._buffer(gl.ARRAY_BUFFER, new Float32Array(UV), gl.STATIC_DRAW);
    this.points = this._buffer(gl.ARRAY_BUFFER, new Float32Array(VERTICES * 3), gl.DYNAMIC_DRAW);
    this.indices = this._buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(TRIANGLES), gl.STATIC_DRAW);
    this.camera = this._texture();
    this.paint = this._texture();
  }

  _program(vs, fs) {
    const gl = this.gl, program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, 'precision mediump float;' + vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  }

  _buffer(target, data, usage) {
    const gl = this.gl, buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer); gl.bufferData(target, data, usage);
    return buffer;
  }

  _texture() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  _upload(texture, source, premultiply) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  setCamera(source) { this._upload(this.camera, source, false); }
  setPaint(source) { this._upload(this.paint, source, true); }

  _attribute(program, name, buffer, size) {
    const gl = this.gl, at = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
    return at;
  }

  _uniforms(program, view, cover) {
    const gl = this.gl, at = (n) => gl.getUniformLocation(program, n);
    gl.uniform2f(at('view'), view.w, view.h);
    gl.uniform4f(at('cover'), cover.x, cover.y, cover.w, cover.h);
    gl.uniform1i(at('camera'), 0);
    return at;
  }

  /** view: size in screen px; cover: where the camera picture sits; face: FaceShape or null. */
  draw(view, cover, face, skinLight) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.camera);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.paint);

    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.back);
    this._uniforms(this.back, view, cover);
    const corner = this._attribute(this.back, 'corner', this.quad, 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(corner);

    if (face) {
      gl.enable(gl.DEPTH_TEST); // nearer parts of the face (the nose) hide farther ones
      gl.useProgram(this.face);
      const at = this._uniforms(this.face, view, cover);
      gl.uniform1i(at('paint'), 1);
      gl.uniform1f(at('skinLight'), skinLight);
      gl.uniform1f(at('depthScale'), face.width * 2);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.points);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, face.p);
      const a = this._attribute(this.face, 'point', this.points, 3);
      const b = this._attribute(this.face, 'uv', this.uvs, 2);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
      gl.drawElements(gl.TRIANGLES, TRIANGLES.length, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(a); gl.disableVertexAttribArray(b);
    }
    gl.activeTexture(gl.TEXTURE0);
  }
}
