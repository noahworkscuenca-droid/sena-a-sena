// Motor de reconocimiento.
// 1) MediaPipe detecta 21 puntos por mano + hombros/nariz en cada fotograma.
// 2) Un intento se guarda como una secuencia de esos puntos (nunca el video).
// 3) Para puntuar, se compara el intento con la seña de referencia usando
//    Dynamic Time Warping (DTW), que tolera que una persona firme más rápido o lento.

const MP_VERSION = "0.10.14";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const HAND_MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const POSE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const r4 = (v) => Math.round(v * 10000) / 10000;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

// ---------- Formato de fotograma ----------
// { t, h: { R: [63 números] | undefined, L: [...] }, b: [lx, ly, rx, ry, nx, ny] | null }
// "R" es siempre la mano dominante. Para personas zurdas se refleja la imagen,
// así una referencia grabada por una persona diestra sirve para todos.

function flatHand(lm, mirror) {
  const a = new Array(63);
  for (let i = 0; i < 21; i++) {
    const p = lm[i];
    a[i * 3] = r4(mirror ? 1 - p.x : p.x);
    a[i * 3 + 1] = r4(p.y);
    a[i * 3 + 2] = r4(p.z);
  }
  return a;
}

export function toFrame(handResult, poseResult, lefty = false) {
  const h = {};
  const lms = handResult?.landmarks || [];
  const hd = handResult?.handedness || handResult?.handednesses || [];
  lms.forEach((lm, i) => {
    // MediaPipe asume imagen espejada: en la cámara frontal sin espejar,
    // la mano derecha real aparece etiquetada como "Left".
    let side = hd[i]?.[0]?.categoryName === "Left" ? "R" : "L";
    if (lefty) side = side === "R" ? "L" : "R";
    if (h[side]) side = side === "R" ? "L" : "R";
    if (h[side]) return;
    h[side] = flatHand(lm, lefty);
  });

  let b = null;
  const pl = poseResult?.landmarks?.[0];
  if (pl && pl[0] && pl[11] && pl[12]) {
    const mx = (x) => (lefty ? 1 - x : x);
    let A = [mx(pl[11].x), pl[11].y];
    let B = [mx(pl[12].x), pl[12].y];
    if (lefty) [A, B] = [B, A];
    b = [r4(A[0]), r4(A[1]), r4(B[0]), r4(B[1]), r4(mx(pl[0].x)), r4(pl[0].y)];
  }
  return { t: now(), h, b };
}

// ---------- Dibujo ----------
export function drawFrame(ctx, f, W, H, { mirror = false, colors } = {}) {
  ctx.clearRect(0, 0, W, H);
  if (!f) return;
  const X = (x) => (mirror ? 1 - x : x) * W;
  const Y = (y) => y * H;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (f.b) {
    const [lx, ly, rx, ry, nx, ny] = f.b;
    const sw = Math.hypot((lx - rx) * W, (ly - ry) * H);
    ctx.strokeStyle = colors.body;
    ctx.lineWidth = Math.max(3, sw * 0.05);
    ctx.beginPath();
    ctx.moveTo(X(lx), Y(ly));
    ctx.lineTo(X(rx), Y(ry));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(X(nx), Y(ny), Math.max(10, sw * 0.3), 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const s of ["L", "R"]) {
    const a = f.h?.[s];
    if (!a) continue;
    const col = s === "R" ? colors.dom : colors.other;
    const size = Math.hypot((a[27] - a[0]) * W, (a[28] - a[1]) * H);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2.5, size * 0.1);
    ctx.beginPath();
    for (const [p, q] of HAND_CONNECTIONS) {
      ctx.moveTo(X(a[p * 3]), Y(a[p * 3 + 1]));
      ctx.lineTo(X(a[q * 3]), Y(a[q * 3 + 1]));
    }
    ctx.stroke();
    ctx.fillStyle = col;
    for (let i = 0; i < 21; i++) {
      const tip = i > 0 && i % 4 === 0;
      ctx.beginPath();
      ctx.arc(X(a[i * 3]), Y(a[i * 3 + 1]), Math.max(2.5, size * (tip ? 0.11 : 0.07)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------- Cámara + detección en vivo ----------
export class Tracker {
  constructor() {
    this.hand = null;
    this.pose = null;
    this.running = false;
    this.lastTime = -1;
    this.recording = null;
    this.lefty = false;
    this.colors = { dom: "#2F5BFF", other: "#A23FB8", body: "#888" };
    this.onHands = null;
    this._seen = null;
    this._loop = this._loop.bind(this);
  }

  async init(onStatus) {
    onStatus?.("Descargando el reconocimiento de manos…");
    const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import(
      `${MP_BASE}/vision_bundle.mjs`
    );
    const fileset = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const create = async (Cls, url, opts) => {
      const base = (delegate) => ({
        baseOptions: { modelAssetPath: url, delegate },
        runningMode: "VIDEO",
        ...opts,
      });
      try {
        return await Cls.createFromOptions(fileset, base("GPU"));
      } catch {
        return await Cls.createFromOptions(fileset, base("CPU"));
      }
    };
    this.hand = await create(HandLandmarker, HAND_MODEL, {
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    onStatus?.("Preparando la detección de hombros…");
    try {
      this.pose = await create(PoseLandmarker, POSE_MODEL, { numPoses: 1 });
    } catch (e) {
      console.warn("Detección de cuerpo no disponible; se usará el encuadre.", e);
      this.pose = null;
    }
  }

  async start(video, canvas) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    this.stream = stream;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.running = true;
    this._seen = null;
    this.raf = requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.recording = null;
  }

  _loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastTime) {
      this.lastTime = v.currentTime;
      const ts = now();
      let hr = null;
      let pr = null;
      try {
        hr = this.hand.detectForVideo(v, ts);
      } catch (e) {
        console.warn(e);
      }
      if (this.pose) {
        try {
          pr = this.pose.detectForVideo(v, ts);
        } catch {
          /* se ignora un fotograma fallido */
        }
      }
      const f = toFrame(hr, pr, this.lefty);
      if (this.recording) this.recording.frames.push(f);
      this.onFrame?.(f);

      const W = v.videoWidth || 640;
      const H = v.videoHeight || 480;
      if (this.canvas.width !== W) this.canvas.width = W;
      if (this.canvas.height !== H) this.canvas.height = H;
      drawFrame(this.ctx, f, W, H, { mirror: this.lefty, colors: this.colors });

      const seen = !!(f.h.R || f.h.L);
      if (seen !== this._seen) {
        this._seen = seen;
        this.onHands?.(seen);
      }
    }
    this.raf = requestAnimationFrame(this._loop);
  }

  record(ms, onProgress) {
    return new Promise((resolve) => {
      const rec = { frames: [], start: now() };
      this.recording = rec;
      const tick = () => {
        const el = now() - rec.start;
        onProgress?.(Math.min(1, el / ms));
        if (el >= ms || !this.running) {
          this.recording = null;
          const v = this.video;
          resolve({ aspect: v && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3, frames: rec.frames });
        } else {
          requestAnimationFrame(tick);
        }
      };
      tick();
    });
  }
}

// ---------- Preparar una secuencia para guardar ----------
// Recorta los fotogramas sin manos al inicio y al final y la remuestrea a N fotogramas.
export function prepareSequence(raw, n = 32) {
  const frames = raw?.frames || [];
  const has = (f) => f.h && (f.h.R || f.h.L);
  let i = 0;
  let j = frames.length - 1;
  while (i <= j && !has(frames[i])) i++;
  while (j >= i && !has(frames[j])) j--;
  if (i > j) return null;
  const fr = frames.slice(i, j + 1);
  if (fr.filter(has).length < 3) return null;
  const t0 = fr[0].t;
  const dur = Math.max(1, fr[fr.length - 1].t - t0);
  const out = [];
  let k = 0;
  for (let s = 0; s < n; s++) {
    const tt = t0 + (dur * s) / (n - 1);
    while (k < fr.length - 1 && Math.abs(fr[k + 1].t - tt) <= Math.abs(fr[k].t - tt)) k++;
    out.push({ h: { R: fr[k].h.R || null, L: fr[k].h.L || null }, b: fr[k].b || null });
  }
  return { v: 1, aspect: r4(raw.aspect || 4 / 3), dur: Math.round(dur), frames: out };
}

// ---------- Características y comparación ----------
function bodyRef(b, aspect) {
  if (!b) return null;
  const [lx, ly, rx, ry] = b;
  const sw = Math.hypot((lx - rx) * aspect, ly - ry);
  if (sw < 0.04) return null;
  return { cx: ((lx + rx) / 2) * aspect, cy: (ly + ry) / 2, sw };
}

function handFeat(a, aspect, body) {
  const wx = a[0] * aspect;
  const wy = a[1];
  const size = Math.hypot(a[27] * aspect - wx, a[28] - wy) || 1e-3;
  // Forma: posición de cada punto respecto a la muñeca, escalada por el tamaño de la mano.
  const shape = new Float32Array(40);
  for (let i = 1; i < 21; i++) {
    shape[(i - 1) * 2] = (a[i * 3] * aspect - wx) / size;
    shape[(i - 1) * 2 + 1] = (a[i * 3 + 1] - wy) / size;
  }
  // Ubicación: muñeca respecto al centro de los hombros, en anchos de hombro.
  const loc = body
    ? [(wx - body.cx) / body.sw, (wy - body.cy) / body.sw]
    : [(wx - aspect / 2) / 0.4, (wy - 0.5) / 0.4];
  return { shape, loc };
}

// Una mano abajo del todo (en reposo o saliendo del cuadro) no forma parte de la seña.
// En los videos oficiales la mano que no se usa queda visible abajo; en la cámara de
// la persona casi nunca. Si se contara, ninguna seña de una mano llegaría al verde.
const REST_LOC_Y = 1.15; // muñeca más de 1,15 anchos de hombro por debajo de los hombros
const REST_IMG_Y = 0.9; // o pegada al borde de abajo de la imagen
function activeHand(a, feat, useLoc = true) {
  return a && feat && a[1] < REST_IMG_Y && (!useLoc || feat.loc[1] < REST_LOC_Y) ? feat : null;
}

// restLoc: usar también la altura respecto a los hombros (solo para la seña oficial,
// donde el encuadre es conocido; en la cámara de cada persona varía demasiado).
export function sequenceFeatures(seq, { ignoreRest = true, restLoc = true } = {}) {
  const pick = ignoreRest ? (a, feat) => activeHand(a, feat, restLoc) : (a, feat) => feat;
  const bodies = seq.frames.map((f) => bodyRef(f.b, seq.aspect));
  let last = bodies.find(Boolean) || null;
  return seq.frames.map((f, i) => {
    if (bodies[i]) last = bodies[i];
    const body = bodies[i] || last;
    return {
      R: f.h.R ? pick(f.h.R, handFeat(f.h.R, seq.aspect, body)) : null,
      L: f.h.L ? pick(f.h.L, handFeat(f.h.L, seq.aspect, body)) : null,
    };
  });
}

const W_SHAPE = 1.0;
const W_LOC = 0.6;
const W_PRES = 1.0;
const W_MOVE = 0.6;

function handDiff(x, y) {
  let ss = 0;
  for (let i = 0; i < 40; i++) {
    const d = x.shape[i] - y.shape[i];
    ss += d * d;
  }
  return { shape: Math.sqrt(ss / 40), loc: Math.hypot(x.loc[0] - y.loc[0], x.loc[1] - y.loc[1]) };
}
const onlyHand = (f) => (f.R && !f.L ? f.R : f.L && !f.R ? f.L : null);

const W_EXTRA = 0.5; // una mano de más (la otra en reposo a la vista) casi no resta

// a: fotograma de la seña oficial. b: fotograma del intento.
function pairCost(a, b) {
  // Una sola mano en la seña oficial: se compara con la mano del intento que más se
  // parezca, aunque MediaPipe la haya etiquetado distinto o se vea también la otra.
  const ha = onlyHand(a);
  if (ha && (b.R || b.L)) {
    let best = null;
    for (const s of ["R", "L"]) {
      if (!b[s]) continue;
      const c = handDiff(ha, b[s]);
      const sameSlot = a[s] === ha;
      const d = c.shape * W_SHAPE + c.loc * W_LOC + (sameSlot ? 0 : 0.1);
      if (!best || d < best.d) best = { ...c, d };
    }
    const extra = b.R && b.L ? W_EXTRA : 0;
    return { shape: best.shape, loc: best.loc, pres: extra ? 0.25 : 0, d: best.d + extra };
  }
  let shape = 0;
  let loc = 0;
  let pres = 0;
  for (const s of ["R", "L"]) {
    const x = a[s];
    const y = b[s];
    if (!x && !y) continue;
    if (!x) {
      pres += W_EXTRA; // el intento tiene una mano que la seña oficial no usa en ese momento
      continue;
    }
    if (!y) {
      pres += 1; // falta una mano que la seña necesita
      continue;
    }
    const c = handDiff(x, y);
    shape += c.shape;
    loc += c.loc;
  }
  return { shape, loc, pres, d: shape * W_SHAPE + loc * W_LOC + pres * W_PRES };
}

function dtw(A, B) {
  const n = A.length;
  const m = B.length;
  const idx = (i, j) => i * (m + 1) + j;
  const acc = new Float64Array((n + 1) * (m + 1)).fill(Infinity);
  const C = [];
  acc[0] = 0;
  for (let i = 1; i <= n; i++) {
    C[i - 1] = [];
    for (let j = 1; j <= m; j++) {
      const c = pairCost(A[i - 1], B[j - 1]);
      C[i - 1][j - 1] = c;
      acc[idx(i, j)] = c.d + Math.min(acc[idx(i - 1, j)], acc[idx(i, j - 1)], acc[idx(i - 1, j - 1)]);
    }
  }
  let i = n;
  let j = m;
  let len = 0;
  const s = { shape: 0, loc: 0, pres: 0, d: 0 };
  while (i > 0 && j > 0) {
    const c = C[i - 1][j - 1];
    s.shape += c.shape;
    s.loc += c.loc;
    s.pres += c.pres;
    s.d += c.d;
    len++;
    if (i === 1 && j === 1) break;
    const diag = acc[idx(i - 1, j - 1)];
    const up = acc[idx(i - 1, j)];
    const left = acc[idx(i, j - 1)];
    if (diag <= up && diag <= left) {
      i--;
      j--;
    } else if (up < left) i--;
    else j--;
  }
  return { d: s.d / len, shape: s.shape / len, loc: s.loc / len, pres: s.pres / len };
}

// Recorrido de la muñeca (suavizado para que el temblor de la detección no cuente como movimiento).
function travel(F, slot) {
  if (!slot) return Math.max(travel(F, "R"), travel(F, "L"));
  const pts = F.map((f) => f[slot]?.loc).filter(Boolean);
  const smooth = pts.map((_, i) => {
    const w = pts.slice(Math.max(0, i - 2), i + 3);
    return [w.reduce((a, p) => a + p[0], 0) / w.length, w.reduce((a, p) => a + p[1], 0) / w.length];
  });
  let d = 0;
  for (let i = 1; i < smooth.length; i++)
    d += Math.hypot(smooth[i][0] - smooth[i - 1][0], smooth[i][1] - smooth[i - 1][1]);
  return d;
}

const handsRatio = (F) => F.filter((f) => f.R || f.L).length / Math.max(1, F.length);
// Rasgos de la seña oficial: sin la mano en reposo, salvo que la seña se haga abajo
// (en ese caso el filtro la borraría casi entera).
// Devuelve los rasgos de la seña oficial y del intento con el mismo criterio.
function pairFeatures(ref, attempt) {
  const A = sequenceFeatures(ref);
  const ignoreRest = handsRatio(A) >= 0.4;
  return {
    A: ignoreRest ? A : sequenceFeatures(ref, { ignoreRest }),
    B: sequenceFeatures(attempt, { ignoreRest, restLoc: false }),
  };
}
const twoHands = (F) => F.filter((f) => f.R && f.L).length / Math.max(1, F.length);

export function compareSequences(ref, attempt, { scale = 0.55, pass = 70 } = {}) {
  const { A, B } = pairFeatures(ref, attempt);
  const parts = dtw(A, B);
  const noHands = handsRatio(B) < 0.5;
  // DTW alinea bien la forma y el lugar, pero puede "perdonar" una seña quieta
  // cuando la referencia se mueve. Por eso se suma la diferencia de recorrido.
  const tr = travel(A);
  const ta = travel(B);
  parts.move = Math.abs(ta - tr) / Math.max(0.5, tr, ta);
  parts.total = parts.d + W_MOVE * parts.move;
  const score = noHands ? 0 : Math.max(0, Math.min(100, Math.round(100 * Math.exp(-parts.total / scale))));

  let hint;
  const refTwo = twoHands(A) > 0.5;
  const attTwo = twoHands(B) > 0.5;
  if (parts.pres > 0.35 && refTwo && !attTwo) {
    hint = "Esta seña se hace con las dos manos.";
  } else if (parts.pres > 0.6 && !refTwo && attTwo) {
    hint = "Esta seña se hace con una sola mano.";
  } else if (parts.pres > 0.35) {
    hint = "Asegurate de que tus manos se vean completas durante toda la seña.";
  } else if (tr > 0.4 && ta < tr * 0.5) {
    hint = "Hacé el movimiento más amplio, como en la referencia.";
  } else if (tr < 0.3 && ta > 0.8) {
    hint = "Esta seña casi no lleva movimiento: mantené la mano más quieta.";
  } else if (parts.shape / 0.35 >= parts.loc / 0.5) {
    hint = "Fijate en la forma de la mano: la posición de los dedos.";
  } else {
    hint = "Fijate en dónde colocás la mano respecto a tu cuerpo.";
  }
  if (score >= pass && score >= 90) hint = "La forma, el lugar y el movimiento coinciden muy bien.";
  return { score, hint, parts };
}

// ---------- Reproducir una secuencia como esqueleto animado ----------
function lerpArr(a, b, k) {
  if (!a) return k < 0.5 ? null : b || null;
  if (!b) return k < 0.5 ? a : null;
  return a.map((v, i) => v + (b[i] - v) * k);
}
const lerpFrame = (a, b, k) => ({
  h: { R: lerpArr(a.h.R, b.h.R, k), L: lerpArr(a.h.L, b.h.L, k) },
  b: lerpArr(a.b, b.b, k),
});

export class Player {
  constructor(canvas, colorsFn) {
    this.c = canvas;
    this.ctx = canvas.getContext("2d");
    this.colorsFn = colorsFn;
    this.raf = 0;
  }
  play(seq, { mirror = false, pause = 700 } = {}) {
    this.stop();
    if (!seq?.frames?.length) return;
    const W = 480;
    const H = Math.round(480 / (seq.aspect || 4 / 3));
    this.c.width = W;
    this.c.height = H;
    const colors = this.colorsFn();
    const n = seq.frames.length;
    const dur = Math.max(600, seq.dur || 2000);
    const t0 = now();
    const step = (t) => {
      const el = Math.max(0, t - t0) % (dur + pause);
      const p = Math.min(1, el / dur);
      const fi = p * (n - 1);
      const i = Math.floor(fi);
      const f = lerpFrame(seq.frames[i], seq.frames[Math.min(n - 1, i + 1)], fi - i);
      drawFrame(this.ctx, f, W, H, { mirror, colors });
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

// ---------- Calidad de la toma (sin referencia) ----------
// Mientras no haya grabaciones de referencia, la app no puede decir si una seña
// está bien hecha. Sí puede revisar si la toma fue clara, para que la persona
// se compare con el video oficial en buenas condiciones.
export function attemptQuality(raw, seq) {
  const frames = raw?.frames || [];
  const n = Math.max(1, frames.length);
  const withHands = frames.filter((f) => f.h.R || f.h.L);
  const handsRatio = withHands.length / n;
  const bodyRatio = frames.filter((f) => f.b).length / n;
  const edge = (a) => a && (a[0] < 0.03 || a[0] > 0.97 || a[1] > 0.97 || a[1] < 0.03);
  const edgeRatio = withHands.filter((f) => edge(f.h.R) || edge(f.h.L)).length / Math.max(1, withHands.length);
  const twoHands = seq ? seq.frames.filter((f) => f.h.R && f.h.L).length / seq.frames.length > 0.5 : false;
  const move = seq ? travel(sequenceFeatures(seq)) : 0;

  const tips = [];
  if (handsRatio < 0.6) tips.push("Por momentos perdí tus manos. Buscá más luz y mantenelas dentro del cuadro.");
  if (edgeRatio > 0.2) tips.push("Tus manos llegaron al borde de la cámara. Alejate un poco.");
  if (bodyRatio < 0.5) tips.push("Alejate un poco para que se vean tus hombros: el lugar de la seña también cuenta.");
  const clear = tips.length === 0;

  const facts = [twoHands ? "Usaste las dos manos." : "Usaste una mano.", move > 0.5 ? "La seña tuvo movimiento." : "La mano se mantuvo casi quieta."];
  return { clear, tips, facts, handsRatio, bodyRatio, edgeRatio, twoHands, move };
}


// DTW de subsecuencia: la seña oficial (A) tiene que aparecer completa, pero el
// intento (B) puede empezar y terminar en cualquier momento de la ventana.
function dtwSub(A, B) {
  const n = A.length;
  const m = B.length;
  const idx = (i, j) => i * (m + 1) + j;
  const acc = new Float64Array((n + 1) * (m + 1)).fill(Infinity);
  const len = new Float64Array((n + 1) * (m + 1));
  const C = [];
  for (let j = 0; j <= m; j++) acc[idx(0, j)] = 0;
  for (let i = 1; i <= n; i++) {
    C[i - 1] = [];
    for (let j = 1; j <= m; j++) {
      const c = pairCost(A[i - 1], B[j - 1]);
      C[i - 1][j - 1] = c;
      const opts = [
        [acc[idx(i - 1, j - 1)], len[idx(i - 1, j - 1)]],
        [acc[idx(i - 1, j)], len[idx(i - 1, j)]],
        [acc[idx(i, j - 1)], len[idx(i, j - 1)]],
      ];
      let best = opts[0];
      for (const o of opts) if ((o[0] + c.d) / (o[1] + 1) < (best[0] + c.d) / (best[1] + 1)) best = o;
      acc[idx(i, j)] = best[0] + c.d;
      len[idx(i, j)] = best[1] + 1;
    }
  }
  let bj = 1;
  for (let j = 1; j <= m; j++) if (acc[idx(n, j)] / len[idx(n, j)] < acc[idx(n, bj)] / len[idx(n, bj)]) bj = j;
  // reconstruir el camino para separar forma, lugar y presencia
  let i = n;
  let j = bj;
  let steps = 0;
  const sum = { shape: 0, loc: 0, pres: 0, d: 0 };
  let jStart = j;
  while (i > 0 && j > 0) {
    const c = C[i - 1][j - 1];
    sum.shape += c.shape;
    sum.loc += c.loc;
    sum.pres += c.pres;
    sum.d += c.d;
    steps++;
    jStart = j;
    if (i === 1) break;
    const diag = acc[idx(i - 1, j - 1)];
    const up = acc[idx(i - 1, j)];
    const left = j > 1 ? acc[idx(i, j - 1)] : Infinity;
    if (diag <= up && diag <= left) {
      i--;
      j--;
    } else if (up <= left) i--;
    else j--;
  }
  return { d: sum.d / steps, shape: sum.shape / steps, loc: sum.loc / steps, pres: sum.pres / steps, from: jStart - 1, to: bj - 1 };
}

// Rasgos de cada seña oficial, calculados una sola vez.
const REF_CACHE = new WeakMap();
function refFeat(ref) {
  let c = REF_CACHE.get(ref);
  if (!c) {
    const A0 = sequenceFeatures(ref);
    const ignoreRest = handsRatio(A0) >= 0.4;
    const A = ignoreRest ? A0 : sequenceFeatures(ref, { ignoreRest });
    c = { A, ignoreRest, tr: travel(A) };
    REF_CACHE.set(ref, c);
  }
  return c;
}

function scoreFeat(rc, B, scale) {
  const parts = dtwSub(rc.A, B);
  const seg = B.slice(parts.from, parts.to + 1);
  const ta = travel(seg);
  parts.move = Math.abs(ta - rc.tr) / Math.max(0.5, rc.tr, ta);
  parts.total = parts.d + W_MOVE * parts.move;
  let score = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-parts.total / scale))));
  // Comparar "nada" con "nada" daría parecido alto: si no hay manos haciendo la seña, no cuenta.
  if (handsRatio(seg) < 0.5) score = 0;
  return { score, parts, ta };
}

export function compareLive(ref, attempt, { scale = 0.55 } = {}) {
  const rc = refFeat(ref);
  const B = sequenceFeatures(attempt, { ignoreRest: rc.ignoreRest, restLoc: false });
  const { score, parts, ta } = scoreFeat(rc, B, scale);
  const A = rc.A;
  const tr = rc.tr;
  let hint;
  if (parts.pres > 0.35 && twoHands(A) > 0.5 && twoHands(B) <= 0.5) hint = "Esta seña se hace con las dos manos.";
  else if (parts.pres > 0.6 && twoHands(A) <= 0.5 && twoHands(B) > 0.5) hint = "Esta seña se hace con una sola mano.";
  else if (tr > 0.4 && ta < tr * 0.5) hint = "Hacé el movimiento más amplio.";
  else if (tr < 0.3 && ta > 0.8) hint = "Mantené la mano más quieta.";
  else if (parts.shape / 0.35 >= parts.loc / 0.5) hint = "Fijate en la forma de la mano.";
  else hint = "Fijate en dónde colocás la mano.";
  return { score, hint, parts };
}

// Toma n fotogramas repartidos de forma pareja (para comparar rápido contra muchas señas).
export function downsample(seq, n) {
  const F = seq.frames;
  if (F.length <= n) return seq;
  const frames = [];
  for (let i = 0; i < n; i++) frames.push(F[Math.round((i * (F.length - 1)) / (n - 1))]);
  return { ...seq, frames };
}

// ¿Contra cuántas señas de la app gana la que se está practicando?
// Con otra persona y otra cámara el parecido baja para todas las señas por igual,
// así que el puesto en el ranking es más confiable que un porcentaje fijo.
export function rankAgainst(targetVariants, othersVariants, seq, { scale = 0.55 } = {}) {
  const small = downsample(seq, 30);
  const B = { true: null, false: null };
  const feat = (ig) => (B[ig] ??= sequenceFeatures(small, { ignoreRest: ig, restLoc: false }));
  const score = (variants) => Math.max(...variants.map((v) => { const rc = refFeat(v); return scoreFeat(rc, feat(rc.ignoreRest), scale).score; }));
  const target = score(targetVariants);
  let beaten = 0;
  let runnerUp = 0;
  for (const vs of othersVariants) {
    const s = score(vs);
    runnerUp = Math.max(runnerUp, s);
    if (s >= target) beaten++;
  }
  return { target, runnerUp, rank: beaten + 1 };
}

// ---------- Corrección en vivo ----------
// Refleja una secuencia (para personas que firman con la otra mano).
export function mirrorSequence(seq) {
  const mx = (a) => a && a.map((v, i) => (i % 3 === 0 ? r4(1 - v) : v));
  return {
    ...seq,
    frames: seq.frames.map((f) => ({
      h: { R: mx(f.h.L), L: mx(f.h.R) },
      b: f.b && [r4(1 - f.b[2]), f.b[3], r4(1 - f.b[0]), f.b[1], r4(1 - f.b[4]), f.b[5]],
    })),
  };
}

// Mira continuamente los últimos segundos de cámara y los compara con la seña oficial.
// Estados: "idle" (no ve manos), "warming" (empezando), "wrong" (así no), "right" (correcta).
export class LiveMatcher {
  constructor(ref, { threshold = 70, scale = 0.55, aspect = 4 / 3, need = 1, floor = 25, margin = 1 } = {}) {
    this.need = need;
    this.floor = floor;
    this.margin = margin;
    this.refs = [ref, mirrorSequence(ref)];
    this.refsSmall = this.refs.map((r) => downsample(r, 20));
    this.others = [];
    this.rankHits = 0;
    this.lastRankAt = -1e9;
    this.threshold = threshold;
    this.scale = scale;
    this.aspect = aspect;
    this.refDur = ref.dur || 2000;
    this.refN = ref.frames.length;
    this.window = Math.min(5000, Math.max(1200, this.refDur * 1.6));
    this.buffer = [];
    this.handsSince = null;
    this.hits = 0;
  }
  // Las demás señas de la app, para comparar el puesto en el ranking.
  setOthers(list) {
    this.others = list.map((o) => [downsample(o, 20), downsample(mirrorSequence(o), 20)]);
  }
  push(f) {
    this.buffer.push(f);
    const cut = f.t - this.window * 1.6;
    while (this.buffer.length && this.buffer[0].t < cut) this.buffer.shift();
    const has = f.h.R || f.h.L;
    if (has && this.handsSince == null) this.handsSince = f.t;
    if (!has && this.buffer.slice(-8).every((x) => !(x.h.R || x.h.L))) this.handsSince = null;
  }
  evaluate() {
    const last = this.buffer[this.buffer.length - 1];
    if (!last) return { state: "idle" };
    const frames = this.buffer.filter((f) => f.t >= last.t - this.window);
    // Tiempo con manos dentro de la ventana. Se sigue evaluando aunque la persona ya
    // haya bajado las manos: la seña que acaba de hacer todavía está en la ventana.
    let handMs = 0;
    for (let i = 1; i < frames.length; i++) if (frames[i].h.R || frames[i].h.L) handMs += frames[i].t - frames[i - 1].t;
    if (handMs < this.refDur * 0.6) {
      this.hits = 0;
      return { state: this.handsSince != null ? "warming" : "idle" };
    }
    const n = Math.max(this.refN, Math.round((this.refN * (last.t - frames[0].t)) / this.refDur));
    const seq = prepareSequence({ aspect: this.aspect, frames }, Math.min(80, n));
    if (!seq) return { state: "idle" };
    let best = null;
    for (const ref of this.refs) {
      const r = compareLive(ref, seq, { scale: this.scale });
      if (!best || r.score > best.score) best = r;
    }
    this.hits = best.score >= this.threshold ? this.hits + 1 : 0;
    let rank = null;
    if (this.hits < this.need && this.others.length && best.score >= this.floor && last.t - this.lastRankAt >= 400) {
      this.lastRankAt = last.t;
      rank = rankAgainst(this.refsSmall, this.others, seq, { scale: this.scale });
      const lead = rank.target - rank.runnerUp;
      rank.lead = lead;
      const wins = rank.rank === 1 && lead >= this.margin && rank.target >= this.floor;
      // Ventaja clara sobre la segunda seña: alcanza con una vez. Ventaja chica: dos veces
      // en los últimos intentos (un intento fallido en medio no borra lo ganado).
      this.rankHits = wins ? this.rankHits + (lead >= 4 ? 2 : 1) : Math.max(0, this.rankHits - 1);
    }
    const right = this.hits >= this.need || this.rankHits >= 2;
    return { state: right ? "right" : "wrong", score: best.score, hint: best.hint, seq, rank };
  }
}
