// Lectura en voz alta con la voz del sistema (Web Speech API).
export const voiceSupported = typeof window !== "undefined" && "speechSynthesis" in window;

let voices = [];
function loadVoices() {
  voices = window.speechSynthesis.getVoices();
}
if (voiceSupported) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice(lang) {
  const norm = (l) => l.replace("_", "-").toLowerCase();
  const prefs = [lang, "es-CR", "es-MX", "es-US", "es-419", "es-CO", "es-ES"];
  for (const p of prefs) {
    const v = voices.find((v) => norm(v.lang) === p.toLowerCase());
    if (v) return v;
  }
  return voices.find((v) => norm(v.lang).startsWith("es")) || null;
}

export function speak(text, { lang = "es-CR", rate = 0.95 } = {}) {
  if (!voiceSupported || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice(lang);
  if (v) {
    u.voice = v;
    u.lang = v.lang;
  } else {
    u.lang = lang;
  }
  u.rate = rate;
  window.speechSynthesis.speak(u);
}
