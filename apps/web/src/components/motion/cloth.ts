/*
 * The stage curtain as living cloth. Every pixel of satin is worked out on the graphics card: how far
 * the cloth reaches at this height, which fold the pixel lies in, how that fold is tilted towards the
 * light. The curtain is closed when the page appears, is drawn back to its cords, and then hangs in a
 * light draught: scrolling stirs it, and the pointer or a finger brushes it.
 *
 * The graphics driver needs a moment to prepare the program. The page does not wait for it: the still
 * curtain of the stylesheet stays closed meanwhile (`data-wait`), and opens by itself if it takes long.
 *
 * `startCurtain` is also written into the page itself (see Curtain.tsx), so the opening does not wait
 * for the page's scripts. For that reason it must stand alone: nothing from outside the function.
 */

export interface CurtainCanvas extends HTMLCanvasElement {
  /** Stops drawing and lets go of the graphics card. */
  stopCurtain?: () => void;
  /** The curtain has been drawn back once; starting again must not close it. */
  curtainOpened?: boolean;
}

export function startCurtain(canvas: CurtainCanvas): void {
  if (canvas.stopCurtain || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const VERTEX = `#version 300 es
in vec2 a;
uniform vec2 span;   // the part of the width one side covers, 0 to 1
uniform float side;
out vec2 uv;
void main() {
  uv = vec2(a.x * span.y, a.y);
  float x = side < 0.0 ? uv.x : 1.0 - uv.x;
  gl_Position = vec4(x * 2.0 - 1.0, 1.0 - a.y * 2.0, 0.0, 1.0);
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec2 size;       // of the canvas, in px
uniform float side;      // -1 left, 1 right
uniform float tied;      // width of the curtain when tied back, in px
uniform float open;      // 0 closed, 1 tied back
uniform float speed;     // how fast it is being drawn
uniform float time;
uniform float wind;      // from scrolling
uniform vec4 hand;       // pointer or finger: x from this wall, y, strength, direction
uniform vec3 cloth[5];
uniform vec3 rope[2];
uniform vec3 shade;
const float TIE = 0.6;

float bell(float x, float w) { x /= w; return exp(-x * x); }

/* How far the cloth reaches from the wall at height v. */
float reach(float v) {
  float t = v / TIE;
  float w = v < TIE
    ? mix(0.97, 0.27, pow(t, 2.1) * 0.35 + smoothstep(0.05, 1.0, t) * 0.65)
    : mix(0.27, 0.47, 1.0 - pow(1.0 - (v - TIE) / (1.0 - TIE), 2.2));
  float back = w * tied;
  float shut = size.x * 0.515;
  // Drawn by its cord: the middle goes first, the top and the hem follow.
  float far = sqrt((v - TIE) * (v - TIE) + 0.006) - 0.077;
  float k = clamp(open * 1.42 - far * 0.62 - 0.02, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  float e = mix(shut, back, k);
  // Cloth that is being pulled swings after the hand; at rest it breathes.
  float loose = smoothstep(0.0, 0.25, abs(v - TIE)) * smoothstep(0.0, 0.14, v);
  e += speed * size.x * 0.035 * sin(v * 7.0 - time * 5.0) * loose;
  e += tied * (0.011 * sin(time * 0.8 + v * 5.2 + side) + wind * 0.07 * sin(v * 6.0 - time * 3.0)) * loose;
  return e;
}

/* Height of the cloth towards the viewer, in px. */
float fold(vec2 p, out float phase) {
  float v = p.y / size.y;
  float e = reach(v);
  float u = p.x / e;
  float free = smoothstep(TIE, 1.0, v) + 0.55 * bell(v - 0.28, 0.24);
  float w = u + 0.044 * sin(u * 9.1 + 1.0 + side) + 0.011 * sin(u * 23.0 + v * 2.0) + 0.014 * sin(v * 6.5 + u * 3.0);
  w += free * (0.016 * sin(time * 0.62 + u * 4.0 + v * 5.0) + 0.009 * sin(time * 1.1 - u * 7.0 + v * 9.0));
  w += (wind * 0.075 + speed * 0.06) * sin(v * 7.5 - time * 3.4 + u * 3.0) * (0.25 + free);
  // The pointer presses a hollow into the cloth, which slides off to the side it moves to.
  float press = hand.z * bell(p.x - hand.x, 95.0) * bell(p.y - hand.y, 130.0);
  w += press * 0.1 * hand.w;
  float f = 7.7 * 6.28318 * w;
  phase = f;
  float s = sin(f);
  float crest = sign(s) * pow(abs(s), 0.74);
  float deep = min(e, size.x * 0.3) / 7.7 * 0.2;
  float pinch = bell(v - TIE, 0.06) * open;
  return (crest * (1.0 - 0.35 * pinch) + 0.12 * sin(f * 2.03 + v * 5.0)) * deep - press * 16.0;
}

vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(min(3.0, floor(t)));
  return mix(cloth[i], cloth[i + 1], t - float(i));
}

void main() {
  vec2 p = vec2(uv.x * size.x, uv.y * size.y);
  float v = uv.y;
  float e = reach(v);
  float past = p.x - e;
  if (past > 46.0) discard;
  // Its shadow on the stage behind.
  float sh = 0.42 * exp(-max(0.0, past) / 13.0) * smoothstep(0.0, 0.1, v);
  if (past > 0.75) { o = vec4(shade * sh, sh); return; }

  float phase, skip;
  float z = fold(p, phase);
  vec2 d = vec2(fold(p + vec2(1.2, 0.0), skip) - z, fold(p + vec2(0.0, 1.2), skip) - z) / 1.2;
  vec3 n = normalize(vec3(-d, 1.0));
  // The lamp over the stage wanders a little, and the sheen with it.
  vec3 l = normalize(vec3(0.55 + 0.14 * sin(time * 0.23 + side), -0.35, 0.8));
  float diffuse = max(0.0, dot(n, l));
  float sheen = pow(max(0.0, dot(n, normalize(l + vec3(0.0, 0.0, 1.0)))), 16.0);
  float u = clamp(p.x / e, 0.0, 1.0);
  float t = (0.1 + 0.56 * pow(diffuse, 1.25) + 0.36 * sheen) * 1.08;
  t *= mix(0.6, 1.1, smoothstep(0.0, 0.95, u)) * mix(0.72, 1.0, smoothstep(0.0, 0.2, v)) * mix(1.0, 0.8, smoothstep(0.8, 1.0, v));
  t *= 1.0 - 0.3 * open * bell(v - TIE - 0.035, 0.02);
  // Threads, seen only where the light lies flat on the cloth.
  t += 0.012 * sin(p.y * 2.1) * sin(p.x * 2.3 + p.y) * sheen;
  vec3 c = ramp(t);

  // The cord comes round the cloth once it has been drawn back.
  float tight = smoothstep(0.82, 0.97, open);
  if (tight > 0.0) {
    float line = (v - TIE - 0.012 * sin(u * 3.1)) * size.y;
    float thick = clamp(size.y * 0.0105, 5.0, 11.0) * tight;
    if (abs(line) < thick) {
      float h = sqrt(1.0 - (line / thick) * (line / thick));
      float twist = 0.5 + 0.5 * sin((p.x + line * 1.6) * 0.75);
      c = mix(rope[0], rope[1], clamp(0.2 + 0.55 * h + 0.35 * twist * h, 0.0, 1.0) * mix(0.75, 1.0, u));
    }
  }
  float a = clamp(0.75 - past, 0.0, 1.0);
  o = vec4(mix(shade * sh, c, a), mix(sh, 1.0, a));
}`;

  let gone = false;
  let released = 0;
  /** The still curtain takes over: it opens now. */
  const release = () => {
    if (!released) released = performance.now();
    canvas.removeAttribute("data-wait");
  };
  const patience = setTimeout(release, 1400);
  const giveUp = () => {
    gone = true;
    clearTimeout(patience);
    canvas.removeAttribute("data-wait");
    delete canvas.stopCurtain;
  };
  canvas.stopCurtain = giveUp;
  if (!canvas.curtainOpened) canvas.setAttribute("data-wait", "");

  // Once the browser has drawn the page and the graphics card keeps up again: a question to the driver
  // that needs an answer makes the page wait for everything the card still has to do.
  const calm = (then: () => void) => {
    let [last, good] = [0, 0];
    const since = performance.now();
    const look = (now: number) => {
      good = last && now - last < 26 ? good + 1 : 0;
      last = now;
      if (gone) return;
      if (good >= 2 || now - since > 1200) then();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  };
  calm(prepare);

  function prepare() {
    if (gone) return;
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return giveUp();
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    // Asking for the result makes the page wait for it; this extension tells when it is there.
    const aside = gl.getExtension("KHR_parallel_shader_compile");
    const look = () => {
      if (gone) return;
      if (aside && !gl.isContextLost() && !gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR)) return void setTimeout(() => calm(look), 24);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn("curtain:", gl.getProgramInfoLog(program) || "", gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join(" "));
        return giveUp();
      }
      // Too late to open it: it changes places with the still one once that is drawn back.
      if (released) canvas.curtainOpened = true;
      setTimeout(() => !gone && hang(gl, program), released ? Math.max(0, released + 2400 - performance.now()) : 0);
    };
    look();
  }

  function hang(gl: WebGL2RenderingContext, program: WebGLProgram) {
    gl.useProgram(program);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const where = { span: at("span"), side: at("side"), size: at("size"), tied: at("tied"), open: at("open"), speed: at("speed"), time: at("time"), wind: at("wind"), hand: at("hand"), cloth: at("cloth"), rope: at("rope"), shade: at("shade") };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 0);

    /* The theme's cloth, from the stylesheet. */
    const dye = () => {
      const css = getComputedStyle(canvas);
      const rgb = (name: string) => {
        const n = parseInt(css.getPropertyValue(name).trim().slice(1), 16) || 0;
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
      };
      gl.uniform3fv(where.cloth, [0, 1, 2, 3, 4].flatMap((i) => rgb(`--cloth-${i}`)));
      gl.uniform3fv(where.rope, [...rgb("--cord-0"), ...rgb("--cord-1")]);
      gl.uniform3fv(where.shade, rgb("--cloth-shade"));
    };

    let box = { width: 1, height: 1, top: 0, left: 0 };
    let scale = 1;
    /** Cloth is soft: a device that falls behind draws it smaller, and nobody can tell. */
    let thrift = 1;
    let beats = 0;
    let late = 0;
    let least = 1;
    let tied = 1;
    const measure = () => {
      const r = canvas.getBoundingClientRect();
      box = { width: Math.max(1, r.width), height: Math.max(1, r.height), top: r.top + scrollY, left: r.left };
      scale = Math.min(devicePixelRatio || 1, innerWidth < 1024 ? 1.25 : 1.4) * thrift;
      // The same widths as the still drapes in theatre.css.
      tied = innerWidth < 1024 ? Math.min(152, Math.max(62, innerWidth * 0.175)) : Math.min(400, Math.max(104, innerWidth * 0.25));
      const [w, h] = [Math.round(box.width * scale), Math.round(box.height * scale)];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    const born = performance.now();
    const already = Boolean(canvas.curtainOpened);
    let last = born;
    let frame = 0;
    let seen = true;
    let wind = 0;
    let scrolled = scrollY;
    const hand = { x: -999, y: 0, force: 0, dir: 0 };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const age = (now - born) / 1000;
      const opening = !already && age < 3;
      // At every beat of the screen while something moves it; at rest less will do, on phones for the battery's sake.
      const stirred = scrollY !== scrolled || hand.force > 0.06 || Math.abs(wind) > 0.04;
      if (!opening && !stirred && now - last < (innerWidth < 1024 ? 30 : 15)) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (opening || stirred) {
        if (dt > 0.004) least = Math.min(least, dt);
        if (dt > least * 1.6) late++;
        if (++beats === 24) {
          if (late > 3 && thrift > 0.5) {
            thrift -= 0.2;
            measure();
          }
          beats = late = 0;
        }
      }
      const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3 * (1 + 0.9 * x));
      const LONG = 2.5;
      const WAIT = 0.22;
      const open = already ? 1 : ease((age - WAIT) / LONG);
      const speed = already ? 0 : Math.max(0, open - ease((age - WAIT - 0.016) / LONG)) * 22;
      if (open >= 1) canvas.curtainOpened = true;
      // Scrolling stirs the air; leaving the stage draws the cloth further back.
      wind += ((scrollY - scrolled) / 260 - wind * 1.9) * Math.min(1, dt * 5);
      scrolled = scrollY;
      hand.force *= Math.exp(-dt * 1.7);
      const leave = Math.min(1, Math.max(0, scrollY / box.height));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(where.size, box.width, box.height);
      gl.uniform1f(where.tied, tied * (innerWidth < 1024 ? 1 : 1 - 0.45 * leave));
      gl.uniform1f(where.open, open);
      gl.uniform1f(where.speed, speed);
      gl.uniform1f(where.time, age + 20);
      gl.uniform1f(where.wind, Math.max(-1, Math.min(1, wind)));
      const widest = open < 1 ? 0.56 : Math.min(0.56, (tied * 1.12 + 50) / box.width);
      for (const side of [-1, 1]) {
        gl.uniform1f(where.side, side);
        gl.uniform2f(where.span, 0, widest);
        gl.uniform4f(where.hand, side < 0 ? hand.x : box.width - hand.x, hand.y, hand.force, side < 0 ? hand.dir : -hand.dir);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    const run = () => {
      const on = seen && document.visibilityState === "visible";
      if (on && !frame) {
        last = performance.now() - 40;
        frame = requestAnimationFrame(draw);
      } else if (!on && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const stop = new AbortController();
    const listen = { signal: stop.signal, passive: true } as const;
    addEventListener("resize", measure, listen);
    document.addEventListener("visibilitychange", run, listen);
    // Light and dark: the dye changes with the theme (see theme-mode.ts).
    addEventListener("vl:mode", () => dye(), listen);
    const brush = (x: number, y: number, dx: number, dy: number) => {
      hand.x = x - box.left;
      hand.y = y + scrollY - box.top;
      hand.dir = Math.max(-1, Math.min(1, hand.dir * 0.8 + dx * 0.03));
      hand.force = Math.min(1, hand.force + Math.hypot(dx, dy) * 0.012);
    };
    addEventListener("pointermove", (e) => e.pointerType === "mouse" && brush(e.clientX, e.clientY, e.movementX, e.movementY), listen);
    // A finger takes the page along with it, so its path is measured on the screen.
    let thumb: Touch | undefined;
    addEventListener("touchstart", (e) => void (thumb = e.touches[0]), listen);
    addEventListener(
      "touchmove",
      (e) => {
        const t = e.touches[0];
        if (t && thumb) {
          const [dx, dy] = [t.clientX - thumb.clientX, t.clientY - thumb.clientY];
          brush(t.clientX, t.clientY, dx + dy * 0.4, dy);
        }
        thumb = t;
      },
      listen,
    );
    const io = new IntersectionObserver((reports) => {
      // Several reports can arrive at once while the page is laid out: the last one is how it is now.
      seen = Boolean(reports[reports.length - 1]?.isIntersecting);
      run();
    });
    io.observe(canvas);
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    canvas.addEventListener("webglcontextlost", () => canvas.stopCurtain?.(), listen);

    canvas.stopCurtain = () => {
      gone = true;
      cancelAnimationFrame(frame);
      stop.abort();
      io.disconnect();
      ro.disconnect();
      delete canvas.stopCurtain;
      // The still drapes of the stylesheet take over again.
      canvas.removeAttribute("data-on");
    };
    measure();
    dye();
    clearTimeout(patience);
    canvas.setAttribute("data-on", "");
    canvas.removeAttribute("data-wait");
    run();
  }
}
