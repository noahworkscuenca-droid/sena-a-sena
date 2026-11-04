import { VIDEOS } from "./videos.js?v=2026.11.03-d";
// Señas de la app. Cada una apunta a su video oficial en el
// Diccionario de LESCO del CENAREC (Centro Nacional de Recursos para la
// Educación Inclusiva, Ministerio de Educación Pública de Costa Rica),
// elaborado a partir del Corpus LESCO con personas sordas usuarias de LESCO.
// La app enlaza los videos; no los copia.

export const SOURCE = {
  name: "Diccionario de LESCO del CENAREC",
  home: "https://lesco.cenarec.go.cr/DiccLESCO.php",
};
export const officialUrl = (p) => `https://lesco.cenarec.go.cr/DiccLESCO.php?idw=${p.idw}`;
// Video oficial (se reproduce desde el sitio del CENAREC, no se copia) y el tramo
// [inicio, fin] en segundos donde se hace la seña (los videos la repiten).
export const videoUrl = (p) => (VIDEOS[p.id] ? `https://lesco.cenarec.go.cr${VIDEOS[p.id][0]}` : null);
export const videoClip = (p) => VIDEOS[p.id]?.[1] || null;

export const CATEGORIES = [
  { id: "saludos", name: "Saludos y cortesía" },
  { id: "respuestas", name: "Respuestas rápidas" },
  { id: "personas", name: "Personas" },
  { id: "preguntas", name: "Preguntas" },
  { id: "tiempo", name: "El tiempo" },
  { id: "emociones", name: "Emociones" },
  { id: "comida", name: "Comida y bebida" },
  { id: "acciones", name: "Cosas que hacemos" },
  { id: "lugares", name: "Lugares y celebraciones" },
];

// text: lo que ve y escucha la persona. gloss: glosa del diccionario. idw: id de la entrada.
export const PHRASES = [
  { id: "hola", text: "Hola", gloss: "HOLA", idw: 1479, cat: "saludos" },
  { id: "adios", text: "Adiós", gloss: "ADIÓS/SALUDAR", idw: 644, cat: "saludos" },
  { id: "bienvenido", text: "Bienvenido", gloss: "BIENVENIDO", idw: 110, cat: "saludos" },
  { id: "gracias", text: "Gracias", gloss: "GRACIAS", idw: 1475, cat: "saludos" },
  { id: "por-favor", text: "Por favor", gloss: "POR-FAVOR", idw: 1482, cat: "saludos" },
  { id: "con-gusto", text: "Con gusto", gloss: "CON-GUSTO", idw: 1469, cat: "saludos" },

  { id: "si", text: "Sí", gloss: "SÍ", idw: 1483, cat: "respuestas" },
  { id: "no", text: "No", gloss: "NO", idw: 1208, cat: "respuestas" },
  { id: "bueno", text: "Bueno", gloss: "BUENO", idw: 1621, cat: "respuestas" },
  { id: "ok", text: "Ok", gloss: "OK", idw: 1681, cat: "respuestas" },
  { id: "estar-bien", text: "Estar bien", gloss: "ESTAR-BIEN", idw: 1268, cat: "respuestas" },
  { id: "mal", text: "Mal", gloss: "MAL", idw: 428, cat: "respuestas" },
  { id: "no-se", text: "No sé", gloss: "NO-SÉ/NO-SABER", idw: 1615, cat: "respuestas" },
  { id: "tal-vez", text: "Tal vez", gloss: "TAL-VEZ", idw: 1414, cat: "respuestas" },
  { id: "ya", text: "Ya", gloss: "YA", idw: 1484, cat: "respuestas" },

  { id: "companero", text: "Compañero", gloss: "COMPAÑERO", idw: 145, cat: "personas" },
  { id: "familia", text: "Familia", gloss: "FAMILIA", idw: 329, cat: "personas" },
  { id: "mama", text: "Mamá", gloss: "MAMÁ", idw: 870, cat: "personas" },
  { id: "papa", text: "Papá", gloss: "PAPÁ", idw: 502, cat: "personas" },
  { id: "hermano", text: "Hermano", gloss: "HERMANO", idw: 1097, cat: "personas" },
  { id: "sordo", text: "Sordo", gloss: "SORDO", idw: 21, cat: "personas" },
  { id: "oyente", text: "Oyente", gloss: "OYENTE", idw: 842, cat: "personas" },
  { id: "nombre", text: "Nombre", gloss: "NOMBRE", idw: 1547, cat: "personas" },

  { id: "como", text: "¿Cómo?", gloss: "CÓMO", idw: 1509, cat: "preguntas" },
  { id: "quien", text: "¿Quién?", gloss: "QUIÉN", idw: 1166, cat: "preguntas" },
  { id: "donde", text: "¿Dónde?", gloss: "DÓNDE", idw: 23, cat: "preguntas" },
  { id: "cuando", text: "¿Cuándo?", gloss: "CUANDO", idw: 914, cat: "preguntas" },
  { id: "cuanto", text: "¿Cuánto?", gloss: "CUÁNTO", idw: 54, cat: "preguntas" },
  { id: "porque", text: "Porque", gloss: "PORQUE", idw: 1169, cat: "preguntas" },

  { id: "hoy", text: "Hoy", gloss: "HOY", idw: 277, cat: "tiempo" },
  { id: "manana", text: "Mañana", gloss: "MAÑANA", idw: 32, cat: "tiempo" },
  { id: "ayer", text: "Ayer", gloss: "AYER", idw: 75, cat: "tiempo" },
  { id: "dia", text: "Día", gloss: "DÍA", idw: 1499, cat: "tiempo" },
  { id: "noche", text: "Noche", gloss: "NOCHE", idw: 1512, cat: "tiempo" },
  { id: "semana", text: "Semana", gloss: "SEMANA", idw: 548, cat: "tiempo" },

  { id: "feliz", text: "Feliz", gloss: "FELIZ/CONTENTO/ALEGRE", idw: 733, cat: "emociones" },
  { id: "abrazar", text: "Abrazar", gloss: "ABRAZAR", idw: 61, cat: "emociones" },
  { id: "querer", text: "Querer", gloss: "QUERER", idw: 1628, cat: "emociones" },
  { id: "gustar", text: "Gustar", gloss: "GUSTAR", idw: 1209, cat: "emociones" },
  { id: "miedo", text: "Miedo", gloss: "MIEDO", idw: 15, cat: "emociones" },
  { id: "cansado", text: "Cansado", gloss: "CANSAR", idw: 127, cat: "emociones" },

  { id: "leche", text: "Leche", gloss: "LECHE", idw: 1649, cat: "comida" },
  { id: "cafe", text: "Café", gloss: "CAFÉ (BEBIDA)", idw: 117, cat: "comida" },
  { id: "comer", text: "Comer", gloss: "COMER", idw: 829, cat: "comida" },
  { id: "pan", text: "Pan", gloss: "PAN", idw: 468, cat: "comida" },
  { id: "fruta", text: "Fruta", gloss: "FRUTA", idw: 332, cat: "comida" },
  { id: "tamal", text: "Tamal", gloss: "TAMAL", idw: 1252, cat: "comida" },

  { id: "ayudar", text: "Ayudar", gloss: "AYUDAR", idw: 93, cat: "acciones" },
  { id: "aprender", text: "Aprender", gloss: "APRENDER", idw: 647, cat: "acciones" },
  { id: "entender", text: "Entender", gloss: "ENTENDER", idw: 1265, cat: "acciones" },
  { id: "esperar", text: "Esperar", gloss: "ESPERAR", idw: 666, cat: "acciones" },
  { id: "trabajar", text: "Trabajar", gloss: "TRABAJAR", idw: 1536, cat: "acciones" },
  { id: "estudiar", text: "Estudiar", gloss: "ESTUDIAR", idw: 34, cat: "acciones" },
  { id: "jugar", text: "Jugar", gloss: "JUGAR", idw: 222, cat: "acciones" },

  { id: "casa", text: "Casa", gloss: "CASA", idw: 654, cat: "lugares" },
  { id: "escuela", text: "Escuela", gloss: "ESCUELA", idw: 293, cat: "lugares" },
  { id: "costa-rica", text: "Costa Rica", gloss: "COSTA-RICA", idw: 658, cat: "lugares" },
  { id: "lesco", text: "LESCO", gloss: "LESCO", idw: 27, cat: "lugares" },
  { id: "cumpleanos", text: "Cumpleaños", gloss: "CUMPLEAÑOS", idw: 422, cat: "lugares" },
  { id: "fiesta", text: "Fiesta", gloss: "FIESTA", idw: 327, cat: "lugares" },
];

export const phraseById = (id) => PHRASES.find((p) => p.id === id);

export function dailyPhrase(dayKey) {
  let h = 0;
  for (const c of dayKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PHRASES[h % PHRASES.length];
}

// Caminos: el mismo contenido en distinto orden, según para qué quiere aprender cada persona.
export const TRACKS = [
  {
    id: "gente",
    name: "Conocer gente",
    desc: "Saludar, presentarte y conversar con personas sordas.",
    units: ["saludos", "respuestas", "personas", "preguntas", "emociones", "tiempo", "acciones", "comida", "lugares"],
  },
  {
    id: "familia",
    name: "Familia y casa",
    desc: "Comunicarte con alguien sordo de tu familia, en el día a día de la casa.",
    units: ["personas", "saludos", "emociones", "comida", "lugares", "respuestas", "tiempo", "acciones", "preguntas"],
  },
  {
    id: "diario",
    name: "Día a día",
    desc: "Lo básico para la calle, el trabajo y el estudio.",
    units: ["respuestas", "tiempo", "comida", "acciones", "lugares", "saludos", "preguntas", "personas", "emociones"],
  },
];

export const DAILY_GOALS = [
  { xp: 10, name: "Relajada", desc: "5 minutos al día" },
  { xp: 20, name: "Normal", desc: "10 minutos al día" },
  { xp: 30, name: "Seria", desc: "15 minutos al día" },
  { xp: 50, name: "Intensa", desc: "20 minutos al día" },
];

// Arma el camino: cada unidad es una categoría, con lecciones de 3 señas y un repaso al final.
export function buildPath(trackId) {
  const track = TRACKS.find((t) => t.id === trackId) || TRACKS[0];
  return track.units.map((cat, ui) => {
    const signs = PHRASES.filter((p) => p.cat === cat);
    const nodes = [];
    for (let i = 0; i < signs.length; i += 3) {
      const group = signs.slice(i, i + 3);
      nodes.push({ id: `${cat}-${i / 3}`, type: "lesson", cat, signs: group.map((p) => p.id), title: group.map((p) => p.text).join(", ") });
    }
    nodes.push({ id: `${cat}-repaso`, type: "review", cat, signs: signs.map((p) => p.id), title: "Repaso de la unidad" });
    return { cat, index: ui + 1, name: CATEGORIES.find((c) => c.id === cat).name, nodes };
  });
}
