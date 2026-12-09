import { Mesh, Program, Renderer, Texture, Triangle } from "ogl";

// KAMPAGNE: CLAYFACE – den smeltende titel som WebGL-shader (OGL).
// Filen hentes først med import() fra MeltCanvas, så OGL og shaderen kun indlæses på Clayface.
//
// Titlen tegnes som hvid tekst på et 2D-canvas og lægges ind som tekstur.
// Shaderen flytter, smører og fader hver pixel ud fra, hvor langt nede i bogstavet den er,
// og "melt" (0 → 1), som stiger, når musen er over titlen.

const MAX_LINES = 4;

const vertex = /* glsl */ `
  attribute vec2 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;

  uniform sampler2D tMap;
  uniform vec2 uSize;          // canvassets størrelse i CSS-px
  uniform float uMelt;         // 0 = skarp, 1 = smeltet
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec2 uLines[${MAX_LINES}]; // top og bund af bogstaverne pr. linje (px)
  uniform float uLineCount;
  uniform float uDpr;
  varying vec2 vUv;

  const int TAPS = 32;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(float x) {
    float i = floor(x);
    float f = fract(x);
    return mix(hash(vec2(i, 1.0)), hash(vec2(i + 1.0, 1.0)), f * f * (3.0 - 2.0 * f));
  }

  // blur > 0 læser fra en mindre (slørret) mipmap – en blød sløring uden støj
  float letter(vec2 p, float blur) {
    return texture2D(tMap, p / uSize, blur).a;
  }

  void main() {
    vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;

    // find linjen, pixlen hører til
    vec2 line = uLines[0];
    for (int i = 1; i < ${MAX_LINES}; i++) {
      if (float(i) < uLineCount && p.y > uLines[i].x) line = uLines[i];
    }
    float h = line.y - line.x;
    float depth = (p.y - line.x) / h; // 0 = toppen af bogstavet, 1 = bunden

    // 0 i den øverste halvdel → toppen forbliver skarp. Kraftigere længere nede
    float zone = smoothstep(0.45, 1.0, depth);
    float s = zone * uMelt;

    // dråbernes længde skifter hen over bredden; de fleste er korte, nogle meget lange
    float n = noise(p.x / h * 5.0) * 0.6 + noise(p.x / h * 13.0 + 4.0) * 0.4;
    float drip = h * (0.15 + 1.1 * pow(n, 2.2)) * pow(uMelt, 1.4);
    float len = drip * zone;

    float a;
    // samme vej for alle pixels (uMelt er ens overalt) – ellers giver mipmaps streger i kanten
    if (uMelt < 0.001) {
      a = letter(p, 0.0);
    } else {
      // smør lodret: saml bogstavet ovenfra, med varmebølge og blød sløring.
      // sløringen følger afstanden mellem prøverne, så der ikke kommer striber
      float blur = log2(1.0 + len / float(TAPS) * uDpr) * 0.75;
      float sum = 0.0;
      float total = 0.0;
      for (int i = 0; i < TAPS; i++) {
        float t = (float(i) + 0.5) / float(TAPS);
        float y = p.y - len * t;
        float wave = sin(y / h * 9.0 - uTime * 2.2 + p.x / h * 1.7) * h * 0.035 * s;
        float w = 1.0 - t * 0.6;
        sum += letter(vec2(p.x + wave, y), blur) * w;
        total += w;
      }
      a = sum / total;
      // dråberne mere fyldte, med blød spids
      a = mix(a, smoothstep(0.08, 0.42, a), s);
    }

    // fader ud i det sorte under bogstaverne
    a *= 1.0 - smoothstep(1.0, 1.0 + drip / h * 1.2, depth) * 0.5 * uMelt;

    // let, stillestående grain
    float grain = hash(floor(gl_FragCoord.xy) + 11.0) - 0.5;
    vec3 color = uColor * (1.0 + grain * 0.04);
    a = clamp(a, 0.0, 1.0);

    gl_FragColor = vec4(color * a, a);
  }
`;

// Blød "fjeder" uden overshoot: tung start og blødt stop (Unity's SmoothDamp)
function smoothDamp(current, target, velocity, smoothTime, dt) {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  return [target + (change + temp) * exp, (velocity - omega * temp) * exp];
}

const MELT_IN = 0.9; // sek. – smelter langsomt
const MELT_OUT = 0.6; // sek. – trækker sig lidt hurtigere tilbage
const PULSE_MELT = 1; // pulsen smelter helt ned, ligesom hover
const PULSE_HOLD = 1300; // ms fra pulsen starter, til den vender (når ca. 90 % ned)
const PULSE_COUNT = 4; // pulsen kører 4 gange og stopper så (hover virker stadig)
const PULSE_SPEED = 0.6; // sek. – pulsens tempo (hover er tungere)

// "4s, 1.3s" → [4, 1.3]
function toSeconds(list) {
  return list.split(",").map((v) => parseFloat(v) * (v.trim().endsWith("ms") ? 0.001 : 1));
}

/**
 * Starter den smeltende titel på canvas. title er <h1>, hvis ord-spans tegnes.
 * Smelter helt ved hover og pulserer lidt i et loop, så man kan se, at der er liv i den.
 * Sætter data-ready på canvas, når første billede er tegnet (så skjuler CSS'en HTML-teksten).
 * Returnerer destroy().
 */
export function createMelt(canvas, title) {
  // højst 1,5× – de slørede dråber ser ens ud, og GPU'en får ca. halvt så mange pixels på retina
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const renderer = new Renderer({ canvas, dpr, alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  const gl = renderer.gl;
  gl.clearColor(0, 0, 0, 0);

  const textCanvas = document.createElement("canvas");
  const texture = new Texture(gl, {
    image: textCanvas,
    generateMipmaps: true, // til den bløde sløring i dråberne
    flipY: false,
    minFilter: gl.LINEAR_MIPMAP_LINEAR,
    magFilter: gl.LINEAR,
  });

  const program = new Program(gl, {
    vertex,
    fragment,
    depthTest: false,
    uniforms: {
      tMap: { value: texture },
      uSize: { value: [1, 1] },
      uMelt: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: [1, 1, 1] },
      // almindeligt array – OGL kræver det til uniform-arrays
      uLines: { value: new Array(MAX_LINES * 2).fill(0) },
      uLineCount: { value: 1 },
      uDpr: { value: dpr },
    },
  });
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

  let melt = 0;
  let velocity = 0;
  let target = 0;
  let frame = 0;
  let last = 0;
  let destroyed = false;
  let hovering = false;
  let pulsing = false; // pulsen har sit eget, hurtigere tempo
  let visible = true;
  let holdTimer = 0;
  let loopTimer = 0;

  function render() {
    program.uniforms.uMelt.value = melt;
    renderer.render({ scene: mesh });
  }

  // Tegner ordene præcis, hvor HTML-teksten står, og måler bogstavernes top/bund pr. linje
  async function layout() {
    const style = getComputedStyle(title);
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    await document.fonts.load(font);
    if (destroyed) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;

    renderer.setSize(width, height);
    // OGL sætter inline-størrelse – CSS'en skal styre den
    canvas.style.width = "";
    canvas.style.height = "";

    textCanvas.width = Math.round(width * dpr);
    textCanvas.height = Math.round(height * dpr);
    const ctx = textCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = font;
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "alphabetic";

    const origin = canvas.getBoundingClientRect();
    const upper = style.textTransform === "uppercase";
    const lines = [];

    for (const word of title.querySelectorAll(":scope > span")) {
      const text = upper ? word.textContent.toLocaleUpperCase("da") : word.textContent;
      const rect = word.getBoundingClientRect();
      const m = ctx.measureText(text);
      // grundlinjen: indholdet er centreret i linjehøjden (spannets højde)
      const fontHeight = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
      const baseline = rect.top - origin.top + (rect.height - fontHeight) / 2 + m.fontBoundingBoxAscent;
      ctx.fillText(text, rect.left - origin.left, baseline);

      const top = baseline - m.actualBoundingBoxAscent;
      const bottom = baseline + m.actualBoundingBoxDescent;
      const line = lines.find((l) => Math.abs(l.baseline - baseline) < 1);
      if (line) {
        line.top = Math.min(line.top, top);
        line.bottom = Math.max(line.bottom, bottom);
      } else {
        lines.push({ baseline, top, bottom });
      }
    }

    lines.sort((a, b) => a.top - b.top);
    const values = program.uniforms.uLines.value;
    lines.slice(0, MAX_LINES).forEach((line, i) => {
      values[i * 2] = line.top;
      values[i * 2 + 1] = line.bottom;
    });
    program.uniforms.uLineCount.value = Math.max(1, Math.min(lines.length, MAX_LINES));
    program.uniforms.uSize.value = [width, height];
    program.uniforms.uColor.value = (style.color.match(/[\d.]+/g) || [255, 255, 255])
      .slice(0, 3)
      .map((c) => Number(c) / 255);
    texture.needsUpdate = true;

    render();
    canvas.dataset.ready = "";
  }

  // Kører kun, mens titlen smelter eller er smeltet – ellers står GPU'en stille
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    [melt, velocity] = smoothDamp(melt, target, velocity, pulsing ? PULSE_SPEED : target ? MELT_IN : MELT_OUT, dt);
    program.uniforms.uTime.value += dt;

    if (target === 0 && melt < 0.005 && Math.abs(velocity) < 0.005) {
      melt = 0;
      velocity = 0;
      frame = 0;
      render();
      return;
    }
    render();
    frame = requestAnimationFrame(tick);
  }

  function start(value) {
    target = value;
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const onEnter = () => {
    hovering = true;
    pulsing = false;
    clearTimeout(holdTimer);
    start(1);
  };
  const onLeave = () => {
    hovering = false;
    start(0);
  };

  // Pulsen viser, at titlen kan smelte – rytmen står i tokens (CSS'en)
  let pulses = 0;
  function pulse() {
    if (hovering || !visible) return;
    pulses += 1;
    pulsing = true;
    start(PULSE_MELT);
    holdTimer = setTimeout(() => !hovering && start(0), PULSE_HOLD);
  }
  // rytmen læses hver gang, så den følger skærmen (sjældnere på små skærme – se CSS'en)
  const rhythm = () => toSeconds(getComputedStyle(canvas).transitionDuration);
  function loop() {
    pulse();
    if (pulses >= PULSE_COUNT) return;
    loopTimer = setTimeout(loop, rhythm()[0] * 1000);
  }
  const firstTimer = setTimeout(loop, rhythm()[1] * 1000);
  // kun puls, når mindst halvdelen af titlen kan ses
  const inView = new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.5;
    },
    { threshold: [0, 0.5] }
  );
  inView.observe(title);
  // mister browseren WebGL, vises HTML-titlen igen
  const onLost = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    delete canvas.dataset.ready;
  };

  title.addEventListener("pointerenter", onEnter);
  title.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("webglcontextlost", onLost);
  const observer = new ResizeObserver(() => layout());
  observer.observe(canvas);

  return function destroy() {
    destroyed = true;
    cancelAnimationFrame(frame);
    clearTimeout(firstTimer);
    clearTimeout(holdTimer);
    clearTimeout(loopTimer);
    inView.disconnect();
    observer.disconnect();
    title.removeEventListener("pointerenter", onEnter);
    title.removeEventListener("pointerleave", onLeave);
    canvas.removeEventListener("webglcontextlost", onLost);
    delete canvas.dataset.ready;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
