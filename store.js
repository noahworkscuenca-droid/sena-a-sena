// Capa de datos. Dos implementaciones con la misma interfaz:
// - LocalStore: todo en este navegador (para probar sin servidor).
// - CloudStore: Supabase, para que amigos en distintos teléfonos se conecten.
//
// Todo lo que da XP queda en un registro (log): señas logradas, lecciones,
// repasos y saludos. De ahí salen la racha, la meta diaria y las misiones.

export const XP = { practice: 2, sign: 10, lesson: 15, review: 20, challenge: 30, greeting: 5 };

export function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}
export function dayOffset(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return todayKey(new Date(y, m - 1, d + n));
}
export function displayStreak(p) {
  const t = todayKey();
  return p && (p.lastActiveDay === t || p.lastActiveDay === dayOffset(t, -1)) ? p.streak : 0;
}
function nextStreak(p, today) {
  if (p.lastActiveDay === today) return p.streak;
  return p.lastActiveDay === dayOffset(today, -1) ? p.streak + 1 : 1;
}
function friendCode() {
  const al = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(r, (b) => al[b % al.length]).join("");
}
const localMidnightISO = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};
export const REACTIONS = { entendido: "Te entendí", "no-entendido": "No te entendí" };

// Resume las filas del registro de hoy.
function summarize(rows, today) {
  const t = rows.filter((r) => r.day === today);
  return {
    done: new Set(t.filter((r) => r.ok && !r.id.startsWith("_")).map((r) => r.id)).size,
    lessons: t.filter((r) => r.id === "_leccion" || r.id.startsWith("_repaso:")).length,
    challengeDone: t.some((r) => r.ok && r.challenge),
    xpToday: t.reduce((a, r) => a + (r.xp || 0), 0),
  };
}

// ---------------------------------------------------------------- Local
const LKEY = "senaasena:db:v3";
const emptyDb = () => ({ profiles: {}, current: null, friends: [], greetings: [], log: [] });

class LocalStore {
  constructor(cfg) {
    this.mode = "local";
    this.cfg = cfg;
    this.db = this._load();
  }
  _load() {
    try {
      return { ...emptyDb(), ...JSON.parse(localStorage.getItem(LKEY) || "{}") };
    } catch {
      return emptyDb();
    }
  }
  _save() {
    try {
      localStorage.setItem(LKEY, JSON.stringify(this.db));
    } catch {
      this.db.greetings = this.db.greetings.slice(-30);
      this.db.log = this.db.log.slice(-800);
      localStorage.setItem(LKEY, JSON.stringify(this.db));
    }
  }
  async init() {
    return this;
  }
  me() {
    return this.db.current ? this.db.profiles[this.db.current] || null : null;
  }
  async createProfile(name) {
    const id = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.db.profiles[id] = { id, name, code: friendCode(), xp: 0, streak: 0, lastActiveDay: null };
    this.db.current = id;
    this._save();
    return this.me();
  }
  async updateProfile(patch) {
    Object.assign(this.db.profiles[this.db.current], patch);
    this._save();
  }
  localProfiles() {
    return Object.values(this.db.profiles);
  }
  async switchProfile(id) {
    if (this.db.profiles[id]) this.db.current = id;
    this._save();
  }
  _mine() {
    const me = this.me();
    return this.db.log.filter((l) => l.u === me.id).map((l) => ({ id: l.p, ok: l.ok, challenge: l.c, xp: l.xp, day: l.d }));
  }
  // id: seña, "_leccion", "_repaso:<unidad>" o "_saludo". ok: se logró.
  async logEvent({ id, ok = false, challenge = false, xp = 0 }) {
    const me = this.me();
    const today = todayKey();
    this.db.log.push({ u: me.id, p: id, ok: !!ok, c: !!challenge, xp, d: today });
    if (this.db.log.length > 4000) this.db.log = this.db.log.slice(-4000);
    me.xp += xp;
    if (ok) {
      me.streak = nextStreak(me, today);
      me.lastActiveDay = today;
    }
    this._save();
  }
  async todayStats() {
    const me = this.me();
    const t = todayKey();
    const s = summarize(this._mine(), t);
    s.sent = this.db.greetings.filter((g) => g.from === me.id && g.day === t).length;
    return s;
  }
  async learned() {
    return new Set(this._mine().filter((r) => r.ok).map((r) => r.id));
  }
  async activeDays() {
    return new Set(this._mine().filter((r) => r.ok).map((r) => r.day));
  }
  async friends() {
    const me = this.me();
    const ids = this.db.friends.filter(([a, b]) => a === me.id || b === me.id).map(([a, b]) => (a === me.id ? b : a));
    return [...new Set(ids)].map((id) => this.db.profiles[id]).filter(Boolean);
  }
  async addFriend(code) {
    const me = this.me();
    const c = code.trim().toUpperCase();
    const f = Object.values(this.db.profiles).find((p) => p.code === c);
    if (!f) throw new Error("No encontré a nadie con ese código.");
    if (f.id === me.id) throw new Error("Ese es tu propio código.");
    const exists = this.db.friends.some(([a, b]) => (a === me.id && b === f.id) || (a === f.id && b === me.id));
    if (!exists) this.db.friends.push([me.id, f.id]);
    this._save();
    return f.name;
  }
  async sendGreeting(to, phraseId, seq) {
    const me = this.me();
    this.db.greetings.push({
      id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      from: me.id, to, pid: phraseId, seq, seen: false, reaction: null, at: Date.now(), day: todayKey(),
    });
    if (this.db.greetings.length > 100) this.db.greetings = this.db.greetings.slice(-100);
    this._save();
    await this.logEvent({ id: "_saludo", xp: XP.greeting });
  }
  _view(g) {
    return {
      id: g.id, fromId: g.from, fromName: this.db.profiles[g.from]?.name || "Alguien",
      toId: g.to, toName: this.db.profiles[g.to]?.name || "Alguien",
      phraseId: g.pid, seq: g.seq, seen: g.seen, reaction: g.reaction || null, at: g.at,
    };
  }
  async inbox() {
    const me = this.me();
    return this.db.greetings.filter((g) => g.to === me.id).sort((a, b) => b.at - a.at).map((g) => this._view(g));
  }
  async sent() {
    const me = this.me();
    return this.db.greetings.filter((g) => g.from === me.id).sort((a, b) => b.at - a.at).slice(0, 20).map((g) => this._view(g));
  }
  async unseenCount() {
    const me = this.me();
    if (!me) return 0;
    return this.db.greetings.filter((g) => g.to === me.id && !g.seen).length;
  }
  async markSeen(id) {
    const g = this.db.greetings.find((x) => x.id === id);
    if (g) {
      g.seen = true;
      this._save();
    }
  }
  async react(id, reaction) {
    const g = this.db.greetings.find((x) => x.id === id);
    if (g) {
      g.reaction = reaction;
      g.seen = true;
      this._save();
    }
  }
}

// ---------------------------------------------------------------- Supabase
const SB_SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
const mapProfile = (r) =>
  r && { id: r.id, name: r.name, code: r.friend_code, xp: r.xp ?? 0, streak: r.streak ?? 0, lastActiveDay: r.last_active_day };
const check = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const mapLog = (r) => ({ id: r.item_id, ok: r.passed, challenge: r.is_challenge, xp: r.xp, day: r.day });

class CloudStore {
  constructor(cfg) {
    this.mode = "cloud";
    this.cfg = cfg;
    this.profile = null;
  }
  async init() {
    const { createClient } = await import(SB_SDK);
    this.sb = createClient(this.cfg.SUPABASE_URL, this.cfg.SUPABASE_ANON_KEY);
    const { data } = await this.sb.auth.getSession();
    if (!data.session) {
      const { error } = await this.sb.auth.signInAnonymously();
      if (error) throw new Error(error.message);
    }
    const { data: u } = await this.sb.auth.getUser();
    this.uid = u.user.id;
    await this._reloadProfile();
    return this;
  }
  async _reloadProfile() {
    const row = check(await this.sb.from("profiles").select("*").eq("id", this.uid).maybeSingle());
    this.profile = mapProfile(row);
  }
  me() {
    return this.profile;
  }
  async createProfile(name) {
    for (let i = 0; i < 5; i++) {
      const { error } = await this.sb.from("profiles").insert({ id: this.uid, name, friend_code: friendCode() });
      if (!error) break;
      if (!String(error.message).includes("friend_code")) throw new Error(error.message);
    }
    await this._reloadProfile();
    return this.profile;
  }
  async updateProfile(patch) {
    const row = {};
    if ("name" in patch) row.name = patch.name;
    if ("xp" in patch) row.xp = patch.xp;
    if ("streak" in patch) row.streak = patch.streak;
    if ("lastActiveDay" in patch) row.last_active_day = patch.lastActiveDay;
    check(await this.sb.from("profiles").update(row).eq("id", this.uid));
    Object.assign(this.profile, patch);
  }
  async logEvent({ id, ok = false, challenge = false, xp = 0 }) {
    const me = this.profile;
    const today = todayKey();
    check(await this.sb.from("practice_log").insert({ user_id: this.uid, item_id: id, passed: !!ok, is_challenge: !!challenge, xp, day: today }));
    const patch = { xp: me.xp + xp };
    if (ok) {
      patch.streak = nextStreak(me, today);
      patch.lastActiveDay = today;
    }
    await this.updateProfile(patch);
  }
  async _rows(sinceDay) {
    let q = this.sb.from("practice_log").select("item_id, passed, is_challenge, xp, day").eq("user_id", this.uid);
    if (sinceDay) q = q.gte("day", sinceDay);
    return check(await q.limit(5000)).map(mapLog);
  }
  async todayStats() {
    const t = todayKey();
    const s = summarize(await this._rows(t), t);
    const { count, error } = await this.sb
      .from("greetings").select("id", { count: "exact", head: true })
      .eq("sender_id", this.uid).gte("created_at", localMidnightISO());
    if (error) throw new Error(error.message);
    s.sent = count || 0;
    return s;
  }
  async learned() {
    return new Set((await this._rows()).filter((r) => r.ok).map((r) => r.id));
  }
  async activeDays() {
    return new Set((await this._rows(dayOffset(todayKey(), -30))).filter((r) => r.ok).map((r) => r.day));
  }
  async friends() {
    const links = check(await this.sb.from("friendships").select("friend_id").eq("user_id", this.uid));
    if (!links.length) return [];
    const rows = check(await this.sb.from("profiles").select("*").in("id", links.map((l) => l.friend_id)));
    return rows.map(mapProfile);
  }
  async addFriend(code) {
    const { data, error } = await this.sb.rpc("add_friend", { code: code.trim().toUpperCase() });
    if (error) throw new Error(error.message);
    return data;
  }
  async sendGreeting(to, phraseId, seq) {
    check(await this.sb.from("greetings").insert({ sender_id: this.uid, recipient_id: to, phrase_id: phraseId, sequence: seq }));
    await this.logEvent({ id: "_saludo", xp: XP.greeting });
  }
  async _names(ids) {
    const uniq = [...new Set(ids)];
    if (!uniq.length) return {};
    const ps = check(await this.sb.from("profiles").select("id, name").in("id", uniq));
    return Object.fromEntries(ps.map((p) => [p.id, p.name]));
  }
  _view(r, names) {
    return {
      id: r.id, fromId: r.sender_id, fromName: names[r.sender_id] || "Alguien",
      toId: r.recipient_id, toName: names[r.recipient_id] || "Alguien",
      phraseId: r.phrase_id, seq: r.sequence, seen: r.seen, reaction: r.reaction || null, at: Date.parse(r.created_at),
    };
  }
  async inbox() {
    const rows = check(await this.sb.from("greetings").select("*").eq("recipient_id", this.uid).order("created_at", { ascending: false }).limit(30));
    const names = await this._names(rows.map((r) => r.sender_id));
    return rows.map((r) => this._view(r, names));
  }
  async sent() {
    const rows = check(
      await this.sb.from("greetings").select("id, sender_id, recipient_id, phrase_id, seen, reaction, created_at")
        .eq("sender_id", this.uid).order("created_at", { ascending: false }).limit(20)
    );
    const names = await this._names(rows.map((r) => r.recipient_id));
    return rows.map((r) => this._view(r, names));
  }
  async unseenCount() {
    if (!this.profile) return 0;
    const { count, error } = await this.sb.from("greetings").select("id", { count: "exact", head: true })
      .eq("recipient_id", this.uid).eq("seen", false);
    if (error) throw new Error(error.message);
    return count || 0;
  }
  async markSeen(id) {
    check(await this.sb.from("greetings").update({ seen: true }).eq("id", id));
  }
  async react(id, reaction) {
    check(await this.sb.from("greetings").update({ seen: true, reaction }).eq("id", id));
  }
}

export async function createStore(cfg) {
  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) return new CloudStore(cfg).init();
  return new LocalStore(cfg).init();
}
