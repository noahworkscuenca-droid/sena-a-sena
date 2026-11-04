// Configuración general de la app.
// Si dejás SUPABASE_URL vacío, la app funciona en "modo local":
// todo se guarda en este dispositivo y los amigos son perfiles del mismo navegador.
export const CONFIG = {
  APP_NAME: "Seña a Seña", // nombre provisional, cambialo cuando tengas la marca
  APP_VERSION: "2026.11.03-c", // la pone tools/version.py al publicar

  // Servidor para la parte social (ver README > Conectar teléfonos distintos)
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",

  RECORD_SECONDS: 3, // duración de cada intento (cuando la seña no tiene animación)

  // Corrección en vivo (necesita las señas animadas de signs/, ver README)
  MATCH_SCORE: 50, // parecido mínimo para ponerse en verde (probado con los videos oficiales: ~1,5% de verdes falsos)
  SCORE_SCALE: 0.75, // más alto = más permisiva
  VOICE_LANG: "es-CR",
};
