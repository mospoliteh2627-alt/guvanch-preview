/* ============================================================
   hero-gl.js — 3D-орбита вокруг карточки героя.
   Каркасный икосаэдр на чистом WebGL, без библиотек.
   Запускается только без prefers-reduced-motion; без WebGL
   и при ошибке просто не включается — CSS-сцена остаётся.
   ============================================================ */
(function () {
  'use strict';

  var canvas = document.getElementById('hero-gl');
  if (!canvas) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var gl = null;
  try {
    gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
  } catch (e) {}
  if (!gl) return;

  /* ---------- геометрия: икосаэдр, одно подразделение → 42 вершины, 120 рёбер ---------- */

  var t = (1 + Math.sqrt(5)) / 2;
  var seed = [
    -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0,
    0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t,
    t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1
  ];
  var baseFaces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1
  ];

  var verts = [];
  var vertIndex = {};
  function addVert(x, y, z) {
    var len = Math.sqrt(x * x + y * y + z * z) || 1;
    x /= len;
    y /= len;
    z /= len;
    var key = x.toFixed(4) + ',' + y.toFixed(4) + ',' + z.toFixed(4);
    if (vertIndex[key] !== undefined) return vertIndex[key];
    var i = verts.length / 3;
    verts.push(x, y, z);
    vertIndex[key] = i;
    return i;
  }
  for (var s = 0; s < seed.length; s += 3) addVert(seed[s], seed[s + 1], seed[s + 2]);

  function midpoint(i, j) {
    return addVert(
      (verts[i * 3] + verts[j * 3]) / 2,
      (verts[i * 3 + 1] + verts[j * 3 + 1]) / 2,
      (verts[i * 3 + 2] + verts[j * 3 + 2]) / 2
    );
  }

  var tris = [];
  for (var f = 0; f < baseFaces.length; f += 3) {
    var a = baseFaces[f];
    var b = baseFaces[f + 1];
    var c = baseFaces[f + 2];
    var ab = midpoint(a, b);
    var bc = midpoint(b, c);
    var ca = midpoint(c, a);
    tris.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }

  var edgeSeen = {};
  var edges = [];
  for (var e = 0; e < tris.length; e += 3) {
    var tri = [tris[e], tris[e + 1], tris[e + 2]];
    for (var k = 0; k < 3; k++) {
      var v1 = tri[k];
      var v2 = tri[(k + 1) % 3];
      var key = v1 < v2 ? v1 + '-' + v2 : v2 + '-' + v1;
      if (edgeSeen[key]) continue;
      edgeSeen[key] = 1;
      edges.push(v1, v2);
    }
  }

  /* ---------- шейдеры ---------- */

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  var vertexSrc = [
    'attribute vec3 aPos;',
    'uniform float uTime;',
    'uniform float uAspect;',
    'uniform vec2 uTilt;',
    'uniform float uScale;',
    'varying float vFade;',
    'void main() {',
    '  vec3 p = aPos;',
    '  float ay = uTime * 0.13 + uTilt.x;',
    '  float ax = 0.38 + uTilt.y + sin(uTime * 0.11) * 0.12;',
    '  float cy = cos(ay), sy = sin(ay);',
    '  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z);',
    '  float cx = cos(ax), sx = sin(ax);',
    '  p = vec3(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);',
    '  float z = 3.15 - p.z;',
    '  float k = uScale * 2.6 / max(0.8, z);',
    '  gl_Position = vec4(p.x * k / uAspect, p.y * k, 0.0, 1.0);',
    '  gl_PointSize = 2.6;',
    '  vFade = smoothstep(-1.0, 1.0, p.z);',
    '}'
  ].join('\n');

  var fragmentSrc = [
    'precision mediump float;',
    'uniform vec3 uColor;',
    'uniform float uAlpha;',
    'varying float vFade;',
    'void main() {',
    '  gl_FragColor = vec4(uColor, uAlpha * (0.18 + 0.82 * vFade));',
    '}'
  ].join('\n');

  var vs = compile(gl.VERTEX_SHADER, vertexSrc);
  var fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
  if (!vs || !fs) return;

  var program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);

  var aPos = gl.getAttribLocation(program, 'aPos');
  var uTime = gl.getUniformLocation(program, 'uTime');
  var uAspect = gl.getUniformLocation(program, 'uAspect');
  var uTilt = gl.getUniformLocation(program, 'uTilt');
  var uScale = gl.getUniformLocation(program, 'uScale');
  var uColor = gl.getUniformLocation(program, 'uColor');
  var uAlpha = gl.getUniformLocation(program, 'uAlpha');

  var posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

  var idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(edges), gl.STATIC_DRAW);

  gl.enableVertexAttribArray(aPos);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  gl.uniform1f(uScale, 1.2);
  gl.uniform1f(uAlpha, 0.78);

  /* ---------- цвет из темы ---------- */

  function parseColor(value) {
    var c = (value || '').trim();
    if (c.charAt(0) === '#') {
      if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
      if (c.length >= 7) {
        return [
          parseInt(c.slice(1, 3), 16) / 255,
          parseInt(c.slice(3, 5), 16) / 255,
          parseInt(c.slice(5, 7), 16) / 255
        ];
      }
    }
    return [0.04, 0.49, 0.43];
  }

  function applyThemeColor() {
    var accent = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    var color = parseColor(accent);
    gl.uniform3f(uColor, color[0], color[1], color[2]);
  }
  applyThemeColor();
  if ('MutationObserver' in window) {
    new MutationObserver(applyThemeColor).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });
  }

  /* ---------- размер, видимость, указатель ---------- */

  var aspect = 1;
  var dpr = 1;
  var tiltX = 0;
  var tiltY = 0;
  var pointerX = 0;
  var pointerY = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.round(canvas.clientWidth * dpr);
    var h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    aspect = w / h;
    gl.uniform1f(uAspect, aspect);
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(canvas);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();

  var host = document.getElementById('hero-scene');
  if (host) {
    host.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    }, { passive: true });
    host.addEventListener('pointerleave', function () {
      pointerX = 0;
      pointerY = 0;
    });
    host.addEventListener('pointercancel', function () {
      pointerX = 0;
      pointerY = 0;
    });
  }

  var inView = true;
  var raf = 0;

  function draw(now) {
    raf = 0;
    if (!inView || document.hidden) return;

    var w = canvas.width;
    if (!w) {
      raf = requestAnimationFrame(draw);
      return;
    }

    tiltX += (pointerX * 0.5 - tiltX) * 0.055;
    tiltY += (pointerY * 0.28 - tiltY) * 0.055;

    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(uTime, now / 1000);
    gl.uniform2f(uTilt, tiltX, tiltY);
    gl.drawElements(gl.LINES, edges.length, gl.UNSIGNED_SHORT, 0);
    gl.drawArrays(gl.POINTS, 0, verts.length / 3);

    raf = requestAnimationFrame(draw);
  }

  function start() {
    if (!raf && inView && !document.hidden) {
      raf = requestAnimationFrame(draw);
    }
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      inView = entries[entries.length - 1].isIntersecting;
      if (inView) start(); else stop();
    }, { threshold: 0.05 }).observe(canvas);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else start();
  });
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    stop();
  });

  start();
})();
