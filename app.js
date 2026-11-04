import { CONFIG } from "./config.js?v=2026.11.03-d";
import { PHRASES, SOURCE, TRACKS, DAILY_GOALS, phraseById, dailyPhrase, officialUrl, videoUrl, videoClip, buildPath } from "./content.js?v=2026.11.03-d";
import { createStore, todayKey, dayOffset, displayStreak, REACTIONS, XP } from "./store.js?v=2026.11.03-d";
import { Tracker, Player, LiveMatcher, prepareSequence, attemptQuality, compareSequences } from "./vision.js?v=2026.11.03-d";
import { speak, voiceSupported } from "./voice.js?v=2026.11.03-d";

// ================================================================ utilidades
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeParse = (s) => {
  try {
    return JSON.parse(s) || {};
  } catch {
    return {};
  }
};
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

const PREFS_KEY = "senaasena:prefs";
const prefs = { lefty: false, voice: true, goal: 20, track: "gente", ...safeParse(localStorage.getItem(PREFS_KEY)) };
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

const colors = () => {
  const cs = getComputedStyle(document.documentElement);
  return {
    dom: cs.getPropertyValue("--hand-dom").trim() || "#2F5BFF",
    other: cs.getPropertyValue("--hand-other").trim() || "#A23FB8",
    body: cs.getPropertyValue("--hand-body").trim() || "#8A8FB0",
  };
};
const say = (text) => prefs.voice && speak(text, { lang: CONFIG.VOICE_LANG });

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}
function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "hace un momento";
  const m = s / 60;
  if (m < 60) return `hace ${Math.round(m)} min`;
  const h = m / 60;
  if (h < 24) return `hace ${Math.round(h)} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

const ICON = {
  speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3.2-1.6 4.9-3 6.8C7.6 11.1 7 12.6 7 14.3A5 5 0 0 0 17 14.4c0-2.3-1-3.7-1.9-4.9-.3 1.3-1 2.2-2 2.6.4-3.4-.2-6.6-1.1-9.6z" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z" fill="currentColor"/></svg>',
  hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3.6 16a1.6 1.6 0 0 1 2.4-2.1L8 15.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// ================================================================ estado
const TABS = ["camino", "hoy", "amigos", "perfil"];
const state = {
  store: null,
  me: null,
  tab: "camino",
  learned: new Set(),
  activeDays: new Set(),
  today: { done: 0, lessons: 0, challengeDone: false, xpToday: 0, sent: 0 },
  unseen: 0,
  inbox: [],
  friends: [],
  anims: {}, // seña -> esqueleto extraído del video oficial
  animIds: new Set(),
  animNote: "",
};
let tracker = null;
let trackerReady = null;
let L = null; // lección abierta
const players = new Set();
const stopPlayers = () => {
  players.forEach((p) => p.stop());
  players.clear();
};

// ================================================================ señas animadas
async function loadAnimIndex() {
  try {
    const r = await fetch("signs/index.json", { cache: "no-cache" });
    if (r.ok) state.animIds = new Set(await r.json());
  } catch {
    /* sin animaciones todavía */
  }
}
async function getAnim(id) {
  if (!state.animIds.has(id)) return null;
  if (state.anims[id]) return state.anims[id];
  try {
    const r = await fetch(`signs/${id}.json`);
    if (r.ok) state.anims[id] = await r.json();
  } catch {
    /* sigue con el video */
  }
  return state.anims[id] || null;
}

// Todas las señas, para que la corrección compare contra las demás (ranking).
let allAnimsPromise = null;
function loadAllAnims() {
  if (!state.animIds.size) return Promise.resolve(state.anims);
  allAnimsPromise ??= Promise.all([...state.animIds].map((id) => getAnim(id))).then(() => state.anims);
  return allAnimsPromise;
}

// Visor de la seña dentro de la app: animación si existe, si no el video oficial.
function viewerHTML(p, key) {
  const vurl = videoUrl(p);
  if (vurl) {
    const anim = state.animIds.has(p.id);
    return `<div class="viewer vid" id="vbox-${key}">
      <video id="vv-${key}" src="${vurl}" muted playsinline autoplay preload="auto" aria-label="Video de la seña ${esc(p.text)}"></video>
      <canvas id="vw-${key}" hidden aria-label="Esqueleto de la seña ${esc(p.text)}"></canvas>
      <div class="viewer-tools">
        <button class="small" data-action="v-slow" data-key="${key}" aria-pressed="false">Más lento</button>
        ${anim ? `<button class="small" data-action="v-skel" data-key="${key}" data-phrase="${p.id}" aria-pressed="false">Ver como esqueleto</button>` : ""}
      </div>
      <p class="viewer-src">Video del <a href="${officialUrl(p)}" target="_blank" rel="noopener">${esc(SOURCE.name)}</a></p></div>`;
  }
  if (state.animIds.has(p.id)) {
    return `<div class="viewer anim"><canvas id="vw-${key}" aria-label="Animación de la seña ${esc(p.text)}"></canvas>
      <p class="viewer-src">${esc(state.animNote || `Movimiento tomado del ${SOURCE.name}`)}</p></div>`;
  }
  return `<div class="viewer video"><iframe src="${officialUrl(p)}" title="Video de la seña ${esc(p.text)}" loading="lazy" referrerpolicy="no-referrer"></iframe>
    <p class="viewer-src">Video del <a href="${officialUrl(p)}" target="_blank" rel="noopener">${esc(SOURCE.name)}</a></p></div>`;
}
async function mountViewer(p, key) {
  const v = document.getElementById(`vv-${key}`);
  if (v) return mountVideo(p, key, v);
  const c = document.getElementById(`vw-${key}`);
  if (!c) return;
  const anim = await getAnim(p.id);
  if (!anim) return;
  const pl = new Player(c, colors);
  players.add(pl);
  pl.play(anim, { mirror: prefs.lefty });
}

// Reproduce en bucle solo el tramo del video donde se hace la seña.
function mountVideo(p, key, v) {
  const clip = videoClip(p);
  const from = clip ? clip[0] : 0;
  const to = clip ? clip[1] : null;
  const restart = () => {
    try {
      v.currentTime = from;
    } catch {
      /* todavía sin datos */
    }
    v.play().catch(() => {});
  };
  v.addEventListener("loadedmetadata", restart, { once: true });
  v.addEventListener("timeupdate", () => {
    if (to != null && v.currentTime >= to) restart();
  });
  v.addEventListener("ended", restart);
  v.addEventListener(
    "error",
    () => {
      // Sin conexión con el CENAREC: se muestra el esqueleto si existe.
      if (state.animIds.has(p.id)) toggleSkeleton(key, p, true);
    },
    { once: true }
  );
  if (v.readyState >= 1) restart();
  players.add({ stop: () => v.pause() });
}

async function toggleSkeleton(key, p, force) {
  const v = document.getElementById(`vv-${key}`);
  const c = document.getElementById(`vw-${key}`);
  const btn = document.querySelector(`[data-action="v-skel"][data-key="${key}"]`);
  if (!c) return;
  const show = force ?? c.hidden;
  c.hidden = !show;
  if (v) {
    v.hidden = show;
    if (show) v.pause();
    else v.play().catch(() => {});
  }
  if (btn) {
    btn.setAttribute("aria-pressed", String(show));
    btn.textContent = show ? "Ver el video" : "Ver como esqueleto";
  }
  if (show && !c._pl) {
    const anim = await getAnim(p.id);
    if (!anim) return;
    c._pl = new Player(c, colors);
    players.add(c._pl);
    c._pl.play(anim, { mirror: prefs.lefty });
  }
}

// ================================================================ arranque
// Si hay una versión publicada más nueva que la que está corriendo (caché del
// navegador o de la app instalada), recarga una vez para tomarla.
async function checkUpdate() {
  try {
    const t = await (await fetch(`config.js?check=${Date.now()}`, { cache: "no-store" })).text();
    const live = t.match(/APP_VERSION: "([^"]*)"/)?.[1];
    if (live && CONFIG.APP_VERSION && live !== CONFIG.APP_VERSION) {
      const key = "senaasena:reloadedFor";
      if (sessionStorage.getItem(key) !== live) {
        sessionStorage.setItem(key, live);
        location.reload();
      }
    }
  } catch {
    /* sin conexión: se sigue con la versión actual */
  }
}

async function boot() {
  checkUpdate();
  document.title = CONFIG.APP_NAME;
  $("#brand").textContent = CONFIG.APP_NAME;
  loadAnimIndex();
  try {
    state.store = await createStore(CONFIG);
  } catch (e) {
    console.error(e);
    state.store = await createStore({ ...CONFIG, SUPABASE_URL: "" });
    toast("No pude conectar con el servidor. Estás en modo local.");
  }
  state.me = state.store.me();
  if (!state.me) return renderOnboarding(1);
  await refresh();
  go(location.hash.slice(1) || "camino");
}

async function refresh() {
  try {
    const [learned, today, unseen, activeDays] = await Promise.all([
      state.store.learned(),
      state.store.todayStats(),
      state.store.unseenCount(),
      state.store.activeDays(),
    ]);
    Object.assign(state, { learned, today, unseen, activeDays });
  } catch (e) {
    console.error(e);
    toast("No pude actualizar los datos. Revisá tu conexión.");
  }
  state.me = state.store.me();
  renderChrome();
}

function renderChrome() {
  const me = state.me;
  const streak = me ? displayStreak(me) : 0;
  const sc = $("#streakChip");
  sc.innerHTML = me ? `${ICON.flame}<span>${streak}</span>` : "";
  sc.classList.toggle("on", !!me && state.activeDays.has(todayKey()));
  sc.setAttribute("aria-label", `Racha de ${streak} días`);
  $("#xpChip").textContent = me ? `${me.xp} XP` : "";
  $(".chips").hidden = !me;
  $(".tabs").hidden = !me;
  document.querySelectorAll(".tabs [data-tab]").forEach((b) => {
    if (b.dataset.tab === state.tab) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  const dot = $("#inboxDot");
  dot.hidden = !state.unseen;
  dot.textContent = state.unseen;
}

async function go(tab) {
  if (!TABS.includes(tab)) tab = "camino";
  state.tab = tab;
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
  renderChrome();
  const v = $("#view");
  try {
    v.innerHTML = await VIEWS[tab]();
  } catch (e) {
    console.error(e);
    v.innerHTML = `<section><p class="note">No pude cargar esta sección: ${esc(e.message)}</p></section>`;
  }
  v.focus({ preventScroll: true });
  if (tab === "camino") {
    const cur = $(".node.current");
    if (cur) cur.scrollIntoView({ block: "center" });
    else window.scrollTo(0, 0);
  } else window.scrollTo(0, 0);
}

// ================================================================ camino
function nodeDone(n) {
  return n.type === "review" ? state.learned.has(`_repaso:${n.cat}`) : n.signs.every((id) => state.learned.has(id));
}
function pathWithStatus() {
  const units = buildPath(prefs.track);
  let foundCurrent = false;
  for (const u of units) {
    for (const n of u.nodes) {
      if (nodeDone(n)) n.status = "done";
      else if (!foundCurrent) {
        n.status = "current";
        foundCurrent = true;
      } else n.status = "locked";
    }
    u.done = u.nodes.every((n) => n.status === "done");
    u.open = u.nodes.some((n) => n.status !== "locked");
  }
  return units;
}
const OFFSETS = [0, 44, 66, 44, 0, -44, -66, -44];

const VIEWS = {
  async camino() {
    const track = TRACKS.find((t) => t.id === prefs.track) || TRACKS[0];
    const units = pathWithStatus();
    let k = 0;
    return `
<section class="camino">
  <button class="track-pick" data-action="pick-track">
    <span><span class="muted">Tu camino</span><strong>${esc(track.name)}</strong></span>${ICON.chevron}
  </button>
  ${units
    .map(
      (u) => `
  <div class="unit${u.open ? "" : " locked"}${u.done ? " done" : ""}">
    <header class="unit-banner">
      <p class="unit-num">Unidad ${u.index}</p>
      <h2>${esc(u.name)}</h2>
    </header>
    <ol class="path">
      ${u.nodes
        .map((n) => {
          const x = OFFSETS[k++ % OFFSETS.length];
          const icon = n.status === "done" ? ICON.check : n.type === "review" ? ICON.star : n.status === "locked" ? ICON.lock : ICON.hand;
          const label = `${n.type === "review" ? "Repaso" : "Lección"}: ${n.title}${n.status === "done" ? ", completada" : n.status === "locked" ? ", bloqueada" : ""}`;
          return `<li style="--x:${x}px">
            ${n.status === "current" ? `<span class="start-bubble">Empezar</span>` : ""}
            <button class="node ${n.status} t-${n.type}" data-action="open-node" data-node="${n.id}" aria-label="${esc(label)}" ${n.status === "locked" ? "aria-disabled=\"true\"" : ""}>${icon}</button>
          </li>`;
        })
        .join("")}
    </ol>
  </div>`
    )
    .join("")}
  <p class="source">Señas del <a href="${SOURCE.home}" target="_blank" rel="noopener">${esc(SOURCE.name)}</a>.</p>
</section>`;
  },

  async hoy() {
    const t = state.today;
    const me = state.me;
    const streak = displayStreak(me);
    const ch = dailyPhrase(todayKey());
    const goal = prefs.goal;
    const pct = Math.min(1, t.xpToday / goal);
    const names = ["D", "L", "K", "M", "J", "V", "S"];
    const week = [];
    for (let i = -6; i <= 0; i++) {
      const key = dayOffset(todayKey(), i);
      const [y, m, d] = key.split("-").map(Number);
      week.push({ key, label: names[new Date(y, m - 1, d).getDay()], on: state.activeDays.has(key), today: i === 0 });
    }
    const missions = [
      { label: "Hacé la seña del día", n: t.challengeDone ? 1 : 0, of: 1 },
      { label: "Completá una lección", n: Math.min(1, t.lessons), of: 1 },
      { label: "Mandá 5 saludos a tus amigos", n: Math.min(5, t.sent), of: 5 },
    ];
    const R = 34;
    const C = 2 * Math.PI * R;
    return `
<section class="hoy">
  <div class="streak-card${state.activeDays.has(todayKey()) ? " on" : ""}">
    <div class="streak-head">${ICON.flame}<p><strong>${streak}</strong><span>${streak === 1 ? "día de racha" : "días de racha"}</span></p></div>
    <ol class="week">${week.map((w) => `<li class="${w.on ? "on" : ""}${w.today ? " today" : ""}"><span>${w.label}</span><i>${w.on ? ICON.check : ""}</i></li>`).join("")}</ol>
    <p class="muted">${state.activeDays.has(todayKey()) ? "Ya practicaste hoy. Volvé mañana para seguir la racha." : "Lográ una seña hoy para mantener tu racha."}</p>
  </div>

  <div class="goal-card">
    <svg viewBox="0 0 80 80" class="ring" aria-hidden="true"><circle cx="40" cy="40" r="${R}" class="ring-bg"/><circle cx="40" cy="40" r="${R}" class="ring-fg" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - pct)}"/></svg>
    <div><p class="muted">Meta diaria</p><p class="goal-num"><strong>${t.xpToday}</strong> de ${goal} XP</p>
    <button class="link-btn" data-action="pick-goal">Cambiar meta</button></div>
  </div>

  <article class="challenge${t.challengeDone ? " done" : ""}">
    <p class="kicker">${t.challengeDone ? "Seña del día lograda" : "Seña del día"}</p>
    <h1 class="big-phrase">${esc(ch.text)}</h1>
    <button class="primary wide-btn" data-action="lesson-one" data-phrase="${ch.id}" data-mode="challenge">${t.challengeDone ? "Practicarla otra vez" : `Hacerla (+${XP.challenge} XP)`}</button>
  </article>

  ${state.unseen ? `<button class="inbox-banner" data-tab="amigos">Tenés ${state.unseen} ${state.unseen === 1 ? "saludo nuevo" : "saludos nuevos"}. Ver</button>` : ""}

  <h2>Misiones de hoy</h2>
  <ul class="missions">
    ${missions.map((m) => `<li class="${m.n >= m.of ? "complete" : ""}"><span class="m-label">${esc(m.label)}</span><span class="m-count">${m.n}/${m.of}</span><span class="m-bar" style="--p:${m.n / m.of}"></span></li>`).join("")}
  </ul>
</section>`;
  },

  async amigos() {
    const [friends, inbox, sent] = await Promise.all([state.store.friends(), state.store.inbox(), state.store.sent()]);
    state.friends = friends;
    state.inbox = inbox;
    const me = state.me;
    const board = [me, ...friends].sort((a, b) => b.xp - a.xp);
    const local = state.store.mode === "local";
    const sentStatus = (g) => (g.reaction ? REACTIONS[g.reaction] : g.seen ? "Lo vio" : "Sin ver");
    return `
<section>
  <h1>Amigos</h1>
  ${local ? `<p class="note">Modo local: tus amigos son otros perfiles en este mismo dispositivo. Para conectar teléfonos distintos hay que configurar el servidor (ver README).</p>` : ""}
  <div class="code-card">
    <div><p class="muted">Tu código de amistad</p><p class="code">${esc(me.code)}</p></div>
    <div class="row">
      <button class="ghost" data-action="copy-code">Copiar</button>
      ${navigator.share ? `<button class="ghost" data-action="share-code">Invitar</button>` : ""}
    </div>
  </div>
  <form id="addFriendForm">
    <label for="friendCode">Agregar a alguien con su código</label>
    <div class="row"><input id="friendCode" autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="K7M2QX" required>
    <button class="primary" type="submit">Agregar</button></div>
  </form>

  <h2>Saludos recibidos</h2>
  ${inbox.length
    ? `<ul class="inbox">${inbox.map((g) => `<li><button class="${g.seen ? "" : "unseen"}" data-action="view-greeting" data-id="${esc(g.id)}">
        <span class="who">${esc(g.fromName)}</span><span class="what">te mandó «${esc(phraseById(g.phraseId)?.text || g.phraseId)}»</span>
        <span class="when">${timeAgo(g.at)}</span></button></li>`).join("")}</ul>`
    : `<p class="empty">Todavía no te han mandado saludos. Mandá uno vos primero.</p>`}

  ${sent.length ? `<h2>Saludos enviados</h2><ul class="sent">${sent.map((g) => `<li><span class="who">A ${esc(g.toName)}: «${esc(phraseById(g.phraseId)?.text || g.phraseId)}»</span>
      <span class="status ${g.reaction || (g.seen ? "seen" : "")}">${sentStatus(g)}</span></li>`).join("")}</ul>` : ""}

  <h2>Tu grupo</h2>
  ${friends.length
    ? `<ol class="board">${board.map((p, i) => `<li class="${p.id === me.id ? "me" : ""}">
        <span class="pos">${i + 1}</span><span class="name">${esc(p.name)}${p.id === me.id ? " (vos)" : ""}</span>
        <span class="stats"><span>${p.xp} XP</span><span>Racha ${displayStreak(p)}</span></span>
        ${p.id === me.id ? "<span></span>" : `<button class="small" data-action="greet-friend" data-to="${esc(p.id)}">Saludar</button>`}
      </li>`).join("")}</ol>`
    : `<p class="empty">Agregá a tus amigos con su código para ver su avance y mandarles saludos en LESCO.</p>`}
  ${local ? `<button class="ghost wide" data-action="new-local-profile">Crear otro perfil en este dispositivo</button>` : ""}
</section>`;
  },

  async perfil() {
    const me = state.me;
    const local = state.store.mode === "local";
    const profiles = local ? state.store.localProfiles() : [];
    const track = TRACKS.find((t) => t.id === prefs.track) || TRACKS[0];
    const goal = DAILY_GOALS.find((g) => g.xp === prefs.goal) || DAILY_GOALS[1];
    const learnedSigns = PHRASES.filter((p) => state.learned.has(p.id)).length;
    return `
<section class="perfil">
  <h1>${esc(me.name)}</h1>
  <div class="stat-grid">
    <div><strong>${displayStreak(me)}</strong><span>días de racha</span></div>
    <div><strong>${me.xp}</strong><span>XP en total</span></div>
    <div><strong>${learnedSigns}</strong><span>de ${PHRASES.length} señas</span></div>
  </div>
  <form id="nameForm">
    <label for="nameInput">Tu nombre</label>
    <div class="row"><input id="nameInput" maxlength="30" value="${esc(me.name)}" required><button class="ghost" type="submit">Guardar</button></div>
  </form>
  <div class="setting-row"><span><span class="muted">Camino</span><strong>${esc(track.name)}</strong></span><button class="small" data-action="pick-track">Cambiar</button></div>
  <div class="setting-row"><span><span class="muted">Meta diaria</span><strong>${esc(goal.name)}, ${goal.xp} XP</strong></span><button class="small" data-action="pick-goal">Cambiar</button></div>
  <fieldset class="seg">
    <legend>Mano dominante</legend>
    <label><input type="radio" name="hand" value="right" ${prefs.lefty ? "" : "checked"}><span>Derecha</span></label>
    <label><input type="radio" name="hand" value="left" ${prefs.lefty ? "checked" : ""}><span>Izquierda</span></label>
  </fieldset>
  <label class="switch"><input type="checkbox" id="voiceToggle" ${prefs.voice ? "checked" : ""} ${voiceSupported ? "" : "disabled"}><span>Decir las señas en voz alta</span></label>
  ${local && profiles.length > 1 ? `<h2>Perfiles en este dispositivo</h2><ul class="profiles">${profiles.map((p) => `<li><span>${esc(p.name)}</span>${p.id === me.id ? '<span class="muted">En uso</span>' : `<button class="small" data-action="switch-profile" data-id="${esc(p.id)}">Usar</button>`}</li>`).join("")}</ul>` : ""}
  <h2>De dónde vienen las señas</h2>
  <p>Todas las señas vienen del <a href="${SOURCE.home}" target="_blank" rel="noopener">${esc(SOURCE.name)}</a>, elaborado con personas sordas usuarias de LESCO a partir del Corpus LESCO. Los videos se reproducen desde el sitio del CENAREC y le pertenecen. Esta app es gratuita, sin fines de lucro y no está afiliada al CENAREC.</p>
  <p class="muted">Versión ${esc(CONFIG.APP_VERSION || "sin número")}</p>
  <h2>Privacidad</h2>
  <p>El video de tu cámara nunca sale de tu dispositivo. Solo se guardan los puntos de las manos y los hombros, que se ven como un esqueleto animado.</p>
</section>`;
  },
};

// ================================================================ bienvenida
let draftName = "";
function renderOnboarding(step, { extra = false } = {}) {
  if (!extra) {
    state.me = null;
    renderChrome();
  }
  const v = $("#view");
  if (step === 1) {
    v.innerHTML = `
<section class="onboard">
  <p class="step-dots" aria-label="Paso 1 de 3"><i class="on"></i><i></i><i></i></p>
  <h1 class="big-phrase">Aprendé LESCO con tus amigos</h1>
  <p class="lede">Lecciones cortas, una racha diaria y saludos en señas para mandar a tu gente.</p>
  <form id="onboardForm">
    <label for="obName">${extra ? "Nombre del nuevo perfil" : "¿Cómo te llaman tus amigos?"}</label>
    <input id="obName" maxlength="30" required autocomplete="nickname" value="${esc(draftName)}">
    <div class="row wrap"><button class="primary" type="submit">Seguir</button>
    ${extra ? `<button class="ghost" type="button" data-tab="amigos">Cancelar</button>` : ""}</div>
  </form>
</section>`;
    $("#obName").focus();
    v.dataset.extra = extra ? "1" : "";
  } else if (step === 2) {
    v.innerHTML = `
<section class="onboard">
  <p class="step-dots" aria-label="Paso 2 de 3"><i class="on"></i><i class="on"></i><i></i></p>
  <h1>¿Para qué querés aprender LESCO?</h1>
  <p class="lede">Elegí tu camino. Podés cambiarlo cuando quieras sin perder lo aprendido.</p>
  <div class="choice-list">${TRACKS.map((t) => `<button class="choice" data-action="ob-track" data-track="${t.id}"><strong>${esc(t.name)}</strong><span>${esc(t.desc)}</span></button>`).join("")}</div>
</section>`;
  } else {
    v.innerHTML = `
<section class="onboard">
  <p class="step-dots" aria-label="Paso 3 de 3"><i class="on"></i><i class="on"></i><i class="on"></i></p>
  <h1>Elegí tu meta diaria</h1>
  <p class="lede">Cada seña que lográs suma XP. Cumplir la meta todos los días mantiene tu racha encendida.</p>
  <div class="choice-list">${DAILY_GOALS.map((g) => `<button class="choice row-choice" data-action="ob-goal" data-goal="${g.xp}"><strong>${esc(g.name)}</strong><span>${esc(g.desc)}</span><em>${g.xp} XP</em></button>`).join("")}</div>
</section>`;
  }
}

// ================================================================ hoja inferior
let sheetPlayers = [];
function openSheet(html) {
  const s = $("#sheet");
  s.innerHTML = `<div class="sheet-backdrop" data-action="close-sheet"></div><div class="sheet-panel" role="dialog" aria-modal="true">${html}</div>`;
  s.hidden = false;
  s.querySelector(".sheet-panel button, .sheet-panel input")?.focus();
}
function closeSheet() {
  sheetPlayers.forEach((p) => p.stop());
  sheetPlayers = [];
  const s = $("#sheet");
  s.hidden = true;
  s.innerHTML = "";
}

function pickTrack() {
  openSheet(`<h2>Elegí tu camino</h2><p class="muted">Lo que ya aprendiste se mantiene: solo cambia el orden de las unidades.</p>
    <div class="choice-list">${TRACKS.map((t) => `<button class="choice${t.id === prefs.track ? " selected" : ""}" data-action="set-track" data-track="${t.id}"><strong>${esc(t.name)}</strong><span>${esc(t.desc)}</span></button>`).join("")}</div>`);
}
function pickGoal() {
  openSheet(`<h2>Meta diaria</h2>
    <div class="choice-list">${DAILY_GOALS.map((g) => `<button class="choice row-choice${g.xp === prefs.goal ? " selected" : ""}" data-action="set-goal" data-goal="${g.xp}"><strong>${esc(g.name)}</strong><span>${esc(g.desc)}</span><em>${g.xp} XP</em></button>`).join("")}</div>`);
}

function openNodeSheet(nodeId) {
  const units = pathWithStatus();
  const node = units.flatMap((u) => u.nodes).find((n) => n.id === nodeId);
  if (!node) return;
  if (node.status === "locked") {
    toast("Completá las lecciones anteriores para desbloquear esta.");
    return;
  }
  const signs = node.signs.map(phraseById);
  const isReview = node.type === "review";
  openSheet(`<p class="muted">${isReview ? "Repaso" : "Lección"}</p>
    <h2>${isReview ? "Repasá toda la unidad" : esc(node.title)}</h2>
    <p>${isReview ? `Hacé las ${signs.length} señas de memoria. Si necesitás, podés ver una pista.` : `Vas a aprender ${signs.length} señas nuevas: mirarlas, escucharlas y hacerlas frente a la cámara.`}</p>
    <div class="row wrap"><button class="primary" data-action="start-node" data-node="${node.id}">${node.status === "done" ? "Practicar otra vez" : "Empezar"} (+${isReview ? XP.review : XP.lesson} XP extra)</button>
    <button class="ghost" data-action="close-sheet">Ahora no</button></div>`);
}

async function pickFriend() {
  const friends = await state.store.friends();
  state.friends = friends;
  if (!friends.length) {
    openSheet(`<h2>Todavía no tenés amigos agregados</h2><p>Agregalos con su código en la sección Amigos.</p>
      <div class="row"><button class="ghost" data-action="close-sheet">Entendido</button></div>`);
    return;
  }
  openSheet(`<h2>¿A quién se lo mandás?</h2>
    <ul class="pick-list">${friends.map((f) => `<li><button data-action="send-picked" data-to="${esc(f.id)}" data-name="${esc(f.name)}">${esc(f.name)}</button></li>`).join("")}</ul>
    <div class="row"><button class="ghost" data-action="close-sheet">Cancelar</button></div>`);
}

function pickPhraseFor(toId) {
  const name = state.friends.find((p) => p.id === toId)?.name || state.inbox.find((g) => g.fromId === toId)?.fromName || "tu amigo";
  const known = PHRASES.filter((p) => state.learned.has(p.id));
  const others = PHRASES.filter((p) => !state.learned.has(p.id));
  const tile = (p) => `<button class="phrase-tile" data-action="lesson-one" data-phrase="${p.id}" data-mode="greet" data-to="${esc(toId)}" data-to-name="${esc(name)}"><span class="pt-text">${esc(p.text)}</span></button>`;
  openSheet(`<h2>¿Qué le querés decir a ${esc(name)}?</h2>
    ${known.length ? `<p class="muted">Señas que ya sabés</p><div class="phrase-grid">${known.map(tile).join("")}</div>` : ""}
    <p class="muted">${known.length ? "Otras señas" : "Elegí una seña"}</p><div class="phrase-grid">${others.map(tile).join("")}</div>
    <div class="row"><button class="ghost" data-action="close-sheet">Cancelar</button></div>`);
}

async function viewGreeting(id) {
  const g = state.inbox.find((x) => x.id === id);
  if (!g) return;
  const p = phraseById(g.phraseId);
  const text = p?.text || "";
  const reacted = g.reaction
    ? `<p class="reacted">Le respondiste: ${esc(REACTIONS[g.reaction])}</p>`
    : `<div class="row wrap reactions">
        <button class="small" data-action="react" data-id="${esc(g.id)}" data-reaction="entendido">${REACTIONS.entendido}</button>
        <button class="small" data-action="react" data-id="${esc(g.id)}" data-reaction="no-entendido">${REACTIONS["no-entendido"]}</button></div>`;
  openSheet(`<p class="muted">${esc(g.fromName)} te mandó una seña</p>
    <div class="sheet-stage"><canvas id="gCanvas" aria-label="Animación de la seña que te mandaron"></canvas></div>
    <p class="res-q">¿Qué dice?</p>
    <details class="reveal"><summary>Ver la respuesta</summary><p class="big-phrase small">${esc(text)}</p>
      ${p ? `<button class="ghost" data-action="speak" data-text="${esc(text)}">${ICON.speaker}<span>Escuchar</span></button>` : ""}
      ${p ? viewerHTML(p, "greet") : ""}
    </details>
    <p class="res-q">¿Le entendiste?</p>
    ${reacted}
    <div class="row wrap"><button class="primary" data-action="greet-friend" data-to="${esc(g.fromId)}">Responder con una seña</button>
    <button class="ghost" data-action="close-sheet">Cerrar</button></div>`);
  const pl = new Player($("#gCanvas"), colors);
  pl.play(g.seq, { mirror: prefs.lefty });
  sheetPlayers.push(pl);
  if (p) mountViewer(p, "greet");
  if (!g.seen) {
    try {
      await state.store.markSeen(id);
      g.seen = true;
      state.unseen = Math.max(0, state.unseen - 1);
      renderChrome();
    } catch (e) {
      console.warn(e);
    }
  }
}

// ================================================================ lección
// Una lección es una lista de pasos: "ver" (seña nueva) y "hacer" (cámara).
function openLesson({ node = null, signs, mode, to = null, toName = "" }) {
  closeSheet();
  const steps = [];
  if (node?.type === "review") shuffle(signs).forEach((id) => steps.push({ type: "do", id, review: true }));
  else signs.forEach((id) => steps.push({ type: "watch", id }, { type: "do", id }));
  L = { node, mode, to, toName, steps, i: 0, xp: 0, last: null, raw: null, busy: false, marked: false };
  const root = $("#lesson");
  root.innerHTML = `
<div class="l-top">
  <button class="icon-btn" data-action="close-lesson" aria-label="Salir de la lección">${ICON.close}</button>
  <div class="l-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}"><span id="lBarFill"></span></div>
</div>
<div class="l-body" id="lBody"></div>
<div class="stage" id="lStage" hidden>
  <video id="cam" playsinline muted></video>
  <canvas id="camCanvas" aria-hidden="true"></canvas>
  <figure class="ref" id="attemptBox" hidden><canvas id="attemptCanvas" aria-label="Animación de tu intento"></canvas><figcaption>Tu intento</figcaption></figure>
  <p class="cam-status" id="camStatus">Preparando cámara…</p>
  <p class="count" id="count" hidden></p>
  <span class="rec-prog" id="recProg" hidden></span>
</div>
<div class="result" id="lResult" hidden aria-live="polite"></div>
<div class="l-foot" id="lFoot"></div>`;
  root.hidden = false;
  document.body.classList.add("locked");
  renderStep();
}

function setBar() {
  const fill = $("#lBarFill");
  if (fill) fill.style.width = `${(L.i / L.steps.length) * 100}%`;
  $(".l-bar")?.setAttribute("aria-valuenow", L.i);
}

async function renderStep() {
  stopLive();
  stopPlayers();
  setBar();
  const step = L.steps[L.i];
  const p = phraseById(step.id);
  L.last = null;
  L.raw = null;
  L.marked = false;
  $("#lResult").hidden = true;
  $("#attemptBox").hidden = true;
  const body = $("#lBody");
  const foot = $("#lFoot");
  if (step.type === "watch") {
    $("#lStage").hidden = true;
    body.innerHTML = `
      <p class="l-kind">Seña nueva</p>
      <div class="l-word"><h1 class="big-phrase">${esc(p.text)}</h1>
      <button class="icon-btn big" data-action="speak" data-text="${esc(p.text)}" aria-label="Escuchar">${ICON.speaker}</button></div>
      ${viewerHTML(p, "watch")}`;
    foot.innerHTML = `<button class="primary big" data-action="next-step">Ya la vi, quiero hacerla</button>`;
    mountViewer(p, "watch");
    say(p.text);
  } else {
    $("#lStage").hidden = false;
    const greet = L.mode === "greet";
    const ref = await getAnim(step.id);
    if (!L) return;
    if (ref) return renderLiveStep(step, p, ref);
    body.innerHTML = `
      <p class="l-kind">${greet ? `Saludo para ${esc(L.toName)}` : step.review ? "De memoria" : "Hacelo vos"}</p>
      <div class="l-word"><h1 class="big-phrase">${esc(p.text)}</h1>
      <button class="icon-btn big" data-action="speak" data-text="${esc(p.text)}" aria-label="Escuchar">${ICON.speaker}</button></div>
      <details class="hint"${step.review ? "" : ""}><summary>${step.review ? "Ver una pista" : "Ver la seña otra vez"}</summary>${viewerHTML(p, "hint")}</details>`;
    foot.innerHTML = `<button class="primary big" id="recBtn" data-action="record" ${tracker?.running ? "" : "disabled"}>${greet ? "Grabar saludo" : "Grabar"}</button>`;
    $("#lStage").classList.remove("live");
    $(".hint").addEventListener("toggle", (e) => e.target.open && mountViewer(p, "hint"), { once: true });
    say(p.text);
    ensureCamera();
  }
}

// ---------------------------------------------------------------- corrección en vivo
const LIVE_TEXT = {
  idle: "Mostrá tus manos y hombros",
  warming: "Te estoy mirando…",
  wrong: "Así no",
  right: "¡Así es!",
};
function renderLiveStep(step, p, ref) {
  const greet = L.mode === "greet";
  $("#lBody").innerHTML = `
    <p class="l-kind">${greet ? `Saludo para ${esc(L.toName)}` : step.review ? "De memoria" : "Hacelo vos"}</p>
    <div class="l-word"><h1 class="big-phrase">${esc(p.text)}</h1>
    <button class="icon-btn big" data-action="speak" data-text="${esc(p.text)}" aria-label="Escuchar">${ICON.speaker}</button></div>
    <details class="hint"><summary>${step.review ? "Ver una pista" : "Ver la seña otra vez"}</summary>${viewerHTML(p, "hint")}</details>
    <p class="live-help">Hacé la seña frente a la cámara y bajá las manos. Se pone verde cuando la reconoce.</p>`;
  $(".hint").addEventListener("toggle", (e) => e.target.open && mountViewer(p, "hint"), { once: true });
  $("#lFoot").innerHTML = `<div class="live-bar"><span class="live-meter"><i id="liveFill"></i></span><span id="liveScore" class="live-score"></span></div>
    <p class="diag-line" id="diagLine" aria-live="off"></p>
    <div id="selfCheck" hidden></div>
    <div class="row wrap"><button class="ghost wide-skip" data-action="skip-step">Saltar por ahora</button>
    <button class="link-btn" data-action="diag">Guardar diagnóstico</button></div>`;
  $("#lStage").classList.add("live");
  setLiveState("idle");
  say(p.text);
  L.liveRef = ref;
  ensureCamera().then(startLive);
}

function startLive() {
  if (!L || !L.liveRef || !tracker?.running || L.liveTimer) return;
  const v = tracker.video || {};
  L.matcher = new LiveMatcher(L.liveRef, {
    threshold: CONFIG.MATCH_SCORE,
    scale: CONFIG.SCORE_SCALE,
    aspect: v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3,
  });
  // Diagnóstico: guarda solo los puntos de manos y hombros (nunca la imagen) para
  // poder reproducir el intento y ajustar la corrección.
  L.diag = { v: 1, sign: L.steps[L.i].id, aspect: Number((v.videoWidth / v.videoHeight || 4 / 3).toFixed(4)), cfg: { MATCH_SCORE: CONFIG.MATCH_SCORE, SCORE_SCALE: CONFIG.SCORE_SCALE }, ua: navigator.userAgent, frames: [], ticks: [] };
  L.best = 0;
  const targetId = L.steps[L.i].id;
  const matcher = L.matcher;
  loadAllAnims().then((anims) => {
    if (L?.matcher === matcher) matcher.setOthers(Object.entries(anims).filter(([id, s]) => id !== targetId && s).map(([, s]) => s));
  });
  tracker.onFrame = (f) => {
    if (!L?.matcher) return;
    L.matcher.push(f);
    const d = L.diag.frames;
    d.push(f);
    if (d.length > 1200) d.shift(); // últimos ~40 s
  };
  L.lastHintAt = 0;
  L.tryingMs = 0;
  L.lastSeq = null;
  L.liveTimer = setInterval(liveTick, 250);
}

function stopLive() {
  if (L?.liveTimer) clearInterval(L.liveTimer);
  if (L) {
    L.liveTimer = null;
    L.matcher = null;
    L.liveRef = null;
  }
  if (tracker) {
    tracker.onFrame = null;
    tracker.colors = colors();
  }
  $("#lStage")?.classList.remove("live", "idle", "warming", "wrong", "right");
}

function setLiveState(st, r = {}) {
  const stage = $("#lStage");
  if (!stage) return;
  stage.classList.remove("idle", "warming", "wrong", "right");
  stage.classList.add(st);
  const status = $("#camStatus");
  status.classList.toggle("seen", st === "right");
  status.textContent = st === "wrong" && r.hint ? `Así no. ${r.hint}` : LIVE_TEXT[st];
  const fill = $("#liveFill");
  const score = $("#liveScore");
  if (fill) fill.style.width = `${r.score ?? 0}%`;
  if (score) score.textContent = r.score != null ? `Parecido ${r.score}%` : "";
  if (tracker) {
    const cs = getComputedStyle(document.documentElement);
    const col = st === "right" ? cs.getPropertyValue("--leaf") : st === "wrong" ? cs.getPropertyValue("--wrong") : null;
    tracker.colors = col ? { dom: col.trim(), other: col.trim(), body: colors().body } : colors();
  }
}

// La corrección automática es aproximada. Si después de un rato intentándolo no se
// pone verde, la persona puede compararse con el video y decidir ella misma.
const SELF_CHECK_AFTER_MS = 12000;
function liveTick() {
  if (!L?.matcher) return;
  const r = L.matcher.evaluate();
  setLiveState(r.state, r);
  if (r.seq) L.lastSeq = r.seq;
  if (r.score != null) L.best = Math.max(L.best || 0, r.score);
  if (r.rank) L.bestRank = Math.min(L.bestRank || 99, r.rank.rank);
  if (r.rank?.rank === 1) L.bestLead = Math.max(L.bestLead ?? -99, r.rank.lead);
  const dl = $("#diagLine");
  if (dl) {
    const fr = L.diag?.frames.slice(-90) || [];
    const pct = (fn) => (fr.length ? Math.round((100 * fr.filter(fn).length) / fr.length) : 0);
    dl.textContent = `v${CONFIG.APP_VERSION || "?"} · manos ${pct((f) => f.h.R || f.h.L)}% · hombros ${pct((f) => f.b)}% · mejor ${L.best || 0}% · puesto ${L.bestRank || "-"}${L.bestLead != null ? ` (ventaja ${L.bestLead})` : ""} · comparando con ${L.matcher?.others.length || 0}`;
  }
  L.diag?.ticks.push([Math.round(performance.now()), r.state, r.score ?? null, r.rank ? [r.rank.rank, r.rank.target, r.rank.runnerUp] : null]);
  const sc = $("#liveScore");
  if (sc && r.score != null) sc.textContent = `Parecido ${r.score}% · tu mejor ${L.best}%`;
  // Sin hombros el lugar de la mano no se puede medir y el parecido baja mucho.
  const recent = L.diag?.frames.slice(-30) || [];
  if (r.state === "wrong" && recent.length >= 20 && recent.filter((f) => f.b).length < recent.length * 0.4) {
    $("#camStatus").textContent = "Alejate un poco: necesito ver tus hombros";
  }
  if (r.state === "wrong" || r.state === "warming") L.tryingMs += 250;
  const box = $("#selfCheck");
  if (box && box.hidden && L.tryingMs >= SELF_CHECK_AFTER_MS) {
    const greet = L.mode === "greet";
    box.innerHTML = `<p class="muted">¿No se pone verde? Compará con el video: si te sale igual, seguí.</p>
      <button class="ghost wide" data-action="${greet ? "send-live-anyway" : "mark-done"}">${greet ? "Enviar igual" : "Me salió igual que en el video"}</button>`;
    box.hidden = false;
  }
  if (r.state === "right") liveSuccess(r);
}

function matchText(r) {
  return r.score >= CONFIG.MATCH_SCORE
    ? `${r.score}% de parecido con la seña oficial.`
    : "De todas las señas de la app, la tuya se parece más a esta.";
}

async function liveSuccess(r) {
  clearInterval(L.liveTimer);
  L.liveTimer = null;
  L.last = r.seq;
  navigator.vibrate?.(90);
  say("¡Así es!");
  const greet = L.mode === "greet";
  const el = $("#lResult");
  el.hidden = false;
  if (greet) {
    el.innerHTML = `<p class="res-title ok-text">¡Así es!</p><p>${esc(matchText(r))}</p>
      <div class="row wrap"><button class="primary" data-action="send-to">Enviar a ${esc(L.toName)}</button></div>`;
    $("#lFoot").innerHTML = "";
    return;
  }
  const step = L.steps[L.i];
  const challenge = L.mode === "challenge";
  const xp = XP.sign + (challenge && !state.today.challengeDone ? XP.challenge : 0);
  try {
    await state.store.logEvent({ id: step.id, ok: true, challenge, xp });
    L.xp += xp;
    state.learned.add(step.id);
    state.activeDays.add(todayKey());
    state.me = state.store.me();
    renderChrome();
  } catch (e) {
    toast(e.message);
  }
  el.innerHTML = `<p class="res-title ok-text">¡Así es! +${xp} XP</p><p>${esc(matchText(r))}</p>
    <button class="ghost" data-action="send-attempt">Mandársela a un amigo</button>`;
  $("#lFoot").innerHTML = `<button class="primary big ok-btn" data-action="next-step">Continuar</button>`;
  el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// La caja de la cámara toma la forma real de la imagen (vertical en el teléfono),
// así no se recortan las manos.
function fitStage() {
  const v = tracker?.video;
  const st = $("#lStage");
  if (!v?.videoWidth || !st) return;
  const ar = v.videoWidth / v.videoHeight;
  st.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`;
  st.style.width = `min(100%, calc(52vh * ${ar.toFixed(3)}))`;
}

async function ensureCamera() {
  const status = () => $("#camStatus");
  if (tracker?.running) {
    $("#recBtn") && ($("#recBtn").disabled = false);
    fitStage();
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    if (!tracker || !tracker.demo) {
      status().textContent = "La cámara solo funciona si abrís la app con https o desde localhost.";
    }
  }
  try {
    if (!tracker) {
      tracker = new Tracker();
      trackerReady = tracker.init((m) => status() && (status().textContent = m));
    }
    await trackerReady;
  } catch (e) {
    console.error(e);
    tracker = null;
    trackerReady = null;
    if (status()) status().textContent = "No pude cargar el reconocimiento de manos. Revisá tu conexión.";
    return;
  }
  if (!L) return;
  tracker.lefty = prefs.lefty;
  tracker.colors = colors();
  tracker.onHands = (seen) => {
    const s = status();
    if (!s) return;
    s.textContent = seen ? "Te veo" : "Mostrá tus manos y hombros";
    s.classList.toggle("seen", seen);
  };
  try {
    status().textContent = "Pidiendo acceso a la cámara…";
    await tracker.start($("#cam"), $("#camCanvas"));
    fitStage();
    if (!L) return tracker.stop();
    const b = $("#recBtn");
    if (b) b.disabled = false;
  } catch (e) {
    console.error(e);
    if (status()) status().textContent = e.name === "NotAllowedError" ? "Permití el acceso a la cámara para practicar." : "No pude abrir la cámara.";
  }
}

async function recordAttempt() {
  if (!L || L.busy || !tracker?.running) return;
  L.busy = true;
  const btn = $("#recBtn");
  btn.disabled = true;
  $("#lResult").hidden = true;
  $("#attemptBox").hidden = true;
  const count = $("#count");
  count.hidden = false;
  for (const n of ["3", "2", "1"]) {
    count.textContent = n;
    await sleep(650);
    if (!L) return;
  }
  count.textContent = "Ya";
  const prog = $("#recProg");
  prog.hidden = false;
  const raw = await tracker.record(CONFIG.RECORD_SECONDS * 1000, (p) => prog.style.setProperty("--p", p));
  if (!L) return;
  count.hidden = true;
  prog.hidden = true;
  const seq = prepareSequence(raw);
  L.last = seq;
  L.busy = false;
  btn.disabled = false;
  btn.textContent = "Grabar otra vez";
  if (!seq) return showResult({ noHands: true });
  $("#attemptBox").hidden = false;
  const pl = new Player($("#attemptCanvas"), colors);
  players.add(pl);
  pl.play(seq, { mirror: prefs.lefty });
  const step = L.steps[L.i];
  const ref = await getAnim(step.id);
  showResult({ quality: attemptQuality(raw, seq), match: ref ? compareSequences(ref, seq, { scale: CONFIG.SCORE_SCALE, pass: CONFIG.MATCH_SCORE }) : null });
}

function showResult({ noHands, quality, match }) {
  const el = $("#lResult");
  el.hidden = false;
  if (noHands) {
    el.innerHTML = `<p class="res-title">No vi tus manos</p><p>Alejate un poco de la cámara, con buena luz, y que se vean tus manos y hombros.</p>`;
    return;
  }
  const p = phraseById(L.steps[L.i].id);
  let html = "";
  if (match) {
    html += `<div class="score${match.score >= CONFIG.MATCH_SCORE ? " ok" : ""}"><span class="num">${match.score}</span><span class="of">de parecido con la seña oficial</span></div><p>${esc(match.hint)}</p>`;
  } else {
    html += `<p class="res-title">${quality.clear ? "Toma clara" : "Revisá la toma"}</p>`;
  }
  if (quality.tips.length) html += `<ul class="tips">${quality.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  if (!match) html += `<p class="facts">${quality.facts.map(esc).join(" ")}</p>`;
  if (L.mode === "greet") {
    html += `<div class="row wrap"><button class="primary" data-action="send-to">Enviar a ${esc(L.toName)}</button></div>`;
  } else {
    html += `<div class="self-check"><p class="res-q">¿Te salió como en la seña oficial?</p>
      <div class="row wrap"><button class="primary" data-action="mark-done">Sí, me salió</button>
      <button class="ghost" data-action="send-attempt">Mandársela a un amigo</button></div></div>`;
  }
  el.innerHTML = html;
  el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  void p;
}

async function markDone() {
  if (!L || L.marked) return;
  L.marked = true;
  const step = L.steps[L.i];
  const challenge = L.mode === "challenge";
  const already = state.today.challengeDone;
  const xp = XP.sign + (challenge && !already ? XP.challenge : 0);
  try {
    await state.store.logEvent({ id: step.id, ok: true, challenge, xp });
    L.xp += xp;
    state.learned.add(step.id);
    state.activeDays.add(todayKey());
    state.me = state.store.me();
    renderChrome();
    say("¡Bien!");
    await nextStep();
  } catch (e) {
    L.marked = false;
    toast(e.message);
  }
}

async function nextStep() {
  L.i += 1;
  if (L.i < L.steps.length) return renderStep();
  // fin de la lección
  if (L.node) {
    const id = L.node.type === "review" ? `_repaso:${L.node.cat}` : "_leccion";
    const bonus = L.node.type === "review" ? XP.review : XP.lesson;
    try {
      await state.store.logEvent({ id, ok: L.node.type === "review", xp: bonus });
      L.xp += bonus;
    } catch (e) {
      toast(e.message);
    }
  }
  await refresh();
  renderLessonEnd();
}

function renderLessonEnd() {
  stopLive();
  stopPlayers();
  setBar();
  $("#lBarFill").style.width = "100%";
  $("#lStage").hidden = true;
  $("#lResult").hidden = true;
  if (tracker?.running) tracker.stop();
  const streak = displayStreak(state.me);
  const goal = prefs.goal;
  const pct = Math.min(1, state.today.xpToday / goal);
  $("#lBody").innerHTML = `
    <div class="l-end">
      <div class="end-flame">${ICON.flame}<strong>${streak}</strong></div>
      <h1 class="big-phrase">${L.node?.type === "review" ? "¡Unidad repasada!" : L.mode === "challenge" ? "¡Seña del día lograda!" : "¡Lección completa!"}</h1>
      <p class="lede">${streak === 1 ? "Empezaste tu racha." : `Llevás ${streak} días de racha.`}</p>
      <div class="end-stats">
        <div><span class="muted">XP ganado</span><strong>+${L.xp}</strong></div>
        <div><span class="muted">Meta diaria</span><strong>${state.today.xpToday}/${goal}</strong><span class="m-bar" style="--p:${pct}"></span></div>
      </div>
    </div>`;
  $("#lFoot").innerHTML = `<button class="primary big" data-action="close-lesson">Continuar</button>`;
  say(pct >= 1 ? "¡Cumpliste tu meta de hoy!" : "¡Muy bien!");
}

async function closeLesson() {
  if (!L) return;
  stopLive();
  tracker?.stop();
  stopPlayers();
  L = null;
  const root = $("#lesson");
  root.hidden = true;
  root.innerHTML = "";
  document.body.classList.remove("locked");
  window.speechSynthesis?.cancel();
  await refresh();
  go(state.tab);
}

async function sendLastTo(to, name) {
  if (!L?.last) return;
  try {
    await state.store.sendGreeting(to, L.steps[L.i].id, L.last);
    state.me = state.store.me();
    state.today.sent += 1;
    renderChrome();
    toast(`Seña enviada a ${name}`);
    closeSheet();
    if (L.mode === "greet") closeLesson();
  } catch (e) {
    toast(e.message);
  }
}

// ================================================================ eventos
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-action], [data-tab]");
  if (!t) return;
  if (t.dataset.tab && !t.dataset.action) {
    e.preventDefault();
    closeSheet();
    if (!state.me) state.me = state.store.me();
    if (!state.me) return;
    go(t.dataset.tab);
    return;
  }
  const d = t.dataset;
  try {
    switch (d.action) {
      case "speak":
        speak(d.text, { lang: CONFIG.VOICE_LANG });
        break;
      case "ob-track":
        prefs.track = d.track;
        savePrefs();
        renderOnboarding(3);
        break;
      case "ob-goal":
        prefs.goal = Number(d.goal);
        savePrefs();
        await state.store.createProfile(draftName);
        draftName = "";
        await refresh();
        go("camino");
        break;
      case "pick-track":
        pickTrack();
        break;
      case "set-track":
        prefs.track = d.track;
        savePrefs();
        closeSheet();
        go(state.tab);
        toast(`Camino: ${TRACKS.find((x) => x.id === d.track).name}`);
        break;
      case "pick-goal":
        pickGoal();
        break;
      case "set-goal":
        prefs.goal = Number(d.goal);
        savePrefs();
        closeSheet();
        go(state.tab);
        break;
      case "open-node":
        openNodeSheet(d.node);
        break;
      case "start-node": {
        const node = buildPath(prefs.track).flatMap((u) => u.nodes).find((n) => n.id === d.node);
        if (node) openLesson({ node, signs: node.signs, mode: "lesson" });
        break;
      }
      case "lesson-one":
        openLesson({ signs: [d.phrase], mode: d.mode, to: d.to || null, toName: d.toName || "" });
        break;
      case "v-slow": {
        const v = document.getElementById(`vv-${d.key}`);
        if (v) {
          const slow = v.playbackRate === 1;
          v.playbackRate = slow ? 0.5 : 1;
          t.setAttribute("aria-pressed", String(slow));
          t.textContent = slow ? "Velocidad normal" : "Más lento";
        }
        break;
      }
      case "v-skel": {
        const p = phraseById(d.phrase);
        if (p) toggleSkeleton(d.key, p);
        break;
      }
      case "next-step":
        await nextStep();
        break;
      case "skip-step":
        await nextStep();
        break;
      case "record":
        recordAttempt();
        break;
      case "mark-done":
        await markDone();
        break;
      case "close-lesson":
        closeLesson();
        break;
      case "send-attempt":
        await pickFriend();
        break;
      case "send-picked":
        await sendLastTo(d.to, d.name);
        break;
      case "send-to":
        await sendLastTo(L.to, L.toName);
        break;
      case "diag": {
        if (!L?.diag?.frames.length) {
          toast("Primero hacé la seña frente a la cámara.");
          break;
        }
        const blob = new Blob([JSON.stringify(L.diag)], { type: "application/json" });
        const name = `diagnostico-${L.diag.sign}.json`;
        const file = new File([blob], name, { type: "application/json" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: name }).catch(() => {});
        } else {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        }
        toast("Diagnóstico guardado");
        break;
      }
      case "send-live-anyway":
        if (L?.lastSeq) {
          L.last = L.lastSeq;
          stopLive();
          await sendLastTo(L.to, L.toName);
        } else toast("Hacé la seña frente a la cámara para poder mandarla.");
        break;
      case "greet-friend":
        pickPhraseFor(d.to);
        break;
      case "view-greeting":
        await viewGreeting(d.id);
        break;
      case "react": {
        await state.store.react(d.id, d.reaction);
        const g = state.inbox.find((x) => x.id === d.id);
        if (g) g.reaction = d.reaction;
        const box = t.closest(".reactions");
        if (box) box.outerHTML = `<p class="reacted">Le respondiste: ${esc(REACTIONS[d.reaction])}</p>`;
        break;
      }
      case "close-sheet":
        closeSheet();
        if (state.tab === "amigos" && !L) go("amigos");
        break;
      case "copy-code":
        await navigator.clipboard.writeText(state.me.code);
        toast("Código copiado");
        break;
      case "share-code":
        await navigator.share({ text: `Aprendamos LESCO juntos en ${CONFIG.APP_NAME}. Mi código de amistad es ${state.me.code}` }).catch(() => {});
        break;
      case "new-local-profile":
        renderOnboarding(1, { extra: true });
        break;
      case "switch-profile":
        await state.store.switchProfile(d.id);
        await refresh();
        go("camino");
        toast(`Ahora usás el perfil de ${state.me.name}`);
        break;
    }
  } catch (err) {
    console.error(err);
    toast(err.message || "Algo falló. Intentá de nuevo.");
  }
});

document.addEventListener("submit", async (e) => {
  const f = e.target;
  e.preventDefault();
  try {
    if (f.id === "onboardForm") {
      const name = $("#obName").value.trim();
      if (!name) return;
      draftName = name;
      renderOnboarding(2, { extra: !!$("#view").dataset.extra });
    } else if (f.id === "addFriendForm") {
      const name = await state.store.addFriend($("#friendCode").value);
      toast(`Ahora sos amigo de ${name}`);
      go("amigos");
    } else if (f.id === "nameForm") {
      const name = $("#nameInput").value.trim();
      if (!name) return;
      await state.store.updateProfile({ name });
      state.me = state.store.me();
      go("perfil");
      toast("Nombre guardado");
    }
  } catch (err) {
    toast(err.message || "Algo falló. Intentá de nuevo.");
  }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "hand") {
    prefs.lefty = t.value === "left";
    savePrefs();
    toast(prefs.lefty ? "Mano dominante: izquierda" : "Mano dominante: derecha");
  } else if (t.id === "voiceToggle") {
    prefs.voice = t.checked;
    savePrefs();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#sheet").hidden) closeSheet();
  else if (L) closeLesson();
});

window.addEventListener("hashchange", () => {
  const tab = location.hash.slice(1);
  if (state.me && tab !== state.tab && TABS.includes(tab)) go(tab);
});

boot();
