# Seña a Seña (nombre provisional)

## Probarla ya

**En el teléfono:** abrí el link de GitHub Pages (https) en Chrome o Safari, permití la cámara y, desde el menú del navegador, elegí **Agregar a pantalla de inicio** para tenerla como app.

**En la computadora (Windows):** doble clic en **PROBAR-EN-WINDOWS.bat**. No necesita Python: abre un servidorcito local con PowerShell y la app en `http://localhost:8000`. En Mac, **PROBAR-EN-MAC.command**.

Las 60 señas ya vienen preparadas en `signs/` (esqueleto extraído del video oficial) y `videos.js` (qué video del CENAREC mostrar y en qué segundos se hace la seña, porque los videos la repiten).

En la lección, mirás el video oficial (con botón para verlo más lento o como esqueleto) y después hacés la seña frente a la cámara: el borde se pone **rojo** con una pista mientras no coincide y **verde** cuando coincide.

### Ajustar qué tan estricta es

La corrección se pone en verde de dos formas:

1. **Parecido alto:** el parecido con la seña oficial supera `MATCH_SCORE` (50) en `config.js`.
2. **Ranking:** de las 60 señas de la app, tu movimiento se parece más a la que estás practicando, con ventaja sobre la segunda. Con otra persona y otra cámara el parecido baja para todas las señas por igual, así que esto funciona aunque el porcentaje sea bajo.

`SCORE_SCALE` (más alto, más permisiva) ajusta los porcentajes. En la práctica con cámara, "Guardar diagnóstico" descarga los puntos de manos y hombros del intento (nunca imagen) para revisar por qué no se puso verde.

### Cambios respecto al diccionario

Tres entradas del diccionario no tienen video (AMIGO, AMAR/AMOR y AGUA) y el de PERMISO da error en el sitio, así que se reemplazaron por señas que sí lo tienen (ver `content.js`).

Web app para aprender LESCO jugando y con amigos. La idea no es traducir: es que aprender y usar LESCO se vuelva algo cotidiano.

## Cómo funciona

- **Bienvenida:** nombre, camino ("Conocer gente", "Familia y casa" o "Día a día") y meta diaria (10, 20, 30 o 50 XP).
- **Camino:** unidades por tema, con lecciones de 3 señas y un repaso al final de cada unidad. Se desbloquean en orden. Cambiar de camino reordena las unidades sin perder lo aprendido.
- **Lección:** para cada seña, primero la ves y la escuchás dentro de la app; después la hacés frente a la cámara, ves tu intento como esqueleto y marcás "Sí, me salió". En los repasos las hacés de memoria, con pista opcional.
- **Hoy:** racha con la semana, meta diaria, seña del día y misiones.
- **Amigos:** código de amistad, saludos en señas, reacciones ("Te entendí") y tabla del grupo.

## De dónde salen las señas

Las 60 señas de `content.js` vienen del **Diccionario de LESCO del CENAREC** (Centro Nacional de Recursos para la Educación Inclusiva, Ministerio de Educación Pública), elaborado a partir del Corpus LESCO con personas sordas usuarias de LESCO: https://lesco.cenarec.go.cr/DiccLESCO.php

### Derechos de autor (estado al 3 de noviembre de 2026)

- **Las señas en sí** (la lengua LESCO) no tienen dueño: cualquiera puede enseñarlas.
- **Los videos** son del CENAREC y de la persona sorda que aparece en ellos. La app no los copia: los reproduce desde el servidor del CENAREC, con crédito y enlace.
- **`signs/`** guarda puntos de manos y hombros extraídos de esos videos (no imágenes). Es material derivado de los videos.
- **Licencia:** el sitio del CENAREC no publica ninguna licencia ni condiciones de uso. Solo el catálogo de recursos de lenguas de señas de la Universidad de Hamburgo lo registra como Creative Commons BY-NC-SA. Hasta tener confirmación por escrito del CENAREC, no hay que suponer que esa licencia aplica.
- **Pendiente:** pedir permiso por escrito al CENAREC (formulario en https://lesco.cenarec.go.cr/index.php/contactenos o al 2528-1900). Mientras tanto la app es gratuita, sin anuncios y con fines educativos. No cobrar ni publicar en tiendas de apps sin ese permiso.
- **Alternativa sin depender del CENAREC:** grabar videos de referencia propios con una persona sorda usuaria de LESCO, con su consentimiento por escrito.

Para agregar señas: buscá la palabra en el diccionario, copiá el número `idw=` de la dirección y agregá una línea en `content.js`.

## Ver las señas sin salir de la app

La app muestra cada seña de dos formas:

1. **Seña animada:** el script `tools/extraer_senas.py` descarga los videos oficiales del CENAREC, extrae el movimiento con MediaPipe y lo guarda en `signs/`. La app lo reproduce como esqueleto animado y, además, **compara tu intento con la seña oficial** y te da un porcentaje de parecido.

   ```bash
   pip install mediapipe opencv-python requests
   python tools/extraer_senas.py
   ```

   Después volvé a publicar la carpeta. Si alguna seña falla (por ejemplo, si el sitio cambia), el script lo indica y la app usa el video para esa seña.

2. **Video oficial dentro de la app:** se reproduce directo desde el sitio del CENAREC (no se copia), solo el tramo donde se hace la seña. Si no hay conexión con el CENAREC, se muestra el esqueleto.

Para agregar señas nuevas: agregá la línea en `content.js` y corré `python tools/extraer_senas.py`; solo procesa las que faltan y actualiza `signs/` y `videos.js`.

## Publicar una versión nueva

Antes de subir cambios, corré `python tools/version.py`. Le pone un número de versión a todos los archivos para que los teléfonos no sigan usando copias viejas. La versión se ve en Perfil y en la línea de datos de la práctica con cámara.

## Ponerla en línea (5 minutos, gratis)

La cámara del teléfono exige **https**:

1. Entrá a [Netlify Drop](https://app.netlify.com/drop) y arrastrá la carpeta `lesco-app`.
2. Te da un link `https://...netlify.app`. Abrilo en el teléfono.
3. En el menú del navegador elegí **Agregar a pantalla de inicio** para tenerla como app.

También sirven Vercel, Cloudflare Pages o GitHub Pages.

Para probar en la computadora sin publicar:

```bash
cd lesco-app
python3 -m http.server 8000
```

y abrí `http://localhost:8000` en Chrome o Edge. La primera práctica descarga unos 10 MB de modelos de reconocimiento.

## Conectar teléfonos distintos (Supabase, gratis)

Sin servidor, la app funciona en **modo local**: los "amigos" son otros perfiles del mismo dispositivo (Amigos > Crear otro perfil). Para que tus amigos se conecten desde sus teléfonos:

1. Creá un proyecto en [supabase.com](https://supabase.com).
2. En **Authentication > Sign In / Providers**, activá **Allow anonymous sign-ins**.
3. En **SQL Editor**, pegá y ejecutá `supabase/schema.sql`.
4. En **Project Settings > API**, copiá la *Project URL* y la *anon public key* a `config.js`.
5. Publicá de nuevo la carpeta en Netlify.

## Estructura

```
index.html            página principal
styles.css            diseño
app.js                interfaz y flujo
content.js            las 60 señas y su enlace al diccionario oficial
videos.js             video oficial y tramo de cada seña (generado)
signs/                esqueleto de cada seña (generado)
tools/servidor.ps1    servidor local para Windows
vision.js             cámara, MediaPipe, revisión de la toma y animación
store.js              datos: modo local o Supabase
voice.js              lectura en voz alta
config.js             nombre de la app y servidor
manifest.webmanifest  instalación como app
icon.svg              ícono
supabase/schema.sql   base de datos para la parte social
```

## Limitaciones conocidas

- **La corrección es aproximada:** compara puntos de manos y hombros contra una sola persona de referencia; no reemplaza que una persona sorda te corrija.
- **Los videos dependen del sitio del CENAREC:** si cambia las direcciones, hay que volver a correr el script.
- **Expresiones faciales:** LESCO también usa la cara y la postura; la app mira manos y hombros.
- **Cuentas anónimas:** en modo servidor, si alguien borra los datos del navegador pierde su cuenta. Para producción conviene agregar inicio de sesión con correo.
- **XP calculado en el teléfono:** alguien con conocimientos técnicos podría hacer trampa. Para producción se mueve ese cálculo al servidor.
- **Voz:** depende de las voces instaladas; algunos teléfonos no tienen español de Costa Rica y usan otra variante.
