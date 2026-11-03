"""
Extrae el movimiento de las señas desde los videos oficiales del
Diccionario de LESCO del CENAREC y lo guarda como esqueletos animados
para que la app los muestre sin salir de ella.

Cómo usarlo (en tu computadora, con Python 3.10 o más nuevo):

    pip install mediapipe opencv-python requests
    python tools/extraer_senas.py

Crea signs/<id>.json por cada seña y signs/index.json con la lista.
Volvé a publicar la carpeta y la app usará las animaciones.

Los videos son del CENAREC. Su sitio no publica una licencia; ver la sección
"Derechos de autor" del README antes de usar este material fuera de la app.
"""

import json
import re
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urljoin

import cv2
import mediapipe as mp
import requests
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "signs"
MODELS = ROOT / "tools" / "modelos"
BASE = "https://lesco.cenarec.go.cr/DiccLESCO.php?idw="
HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
FRAMES = 40  # fotogramas por seña (la app interpola entre ellos)
HEADERS = {"User-Agent": "Mozilla/5.0 (proyecto educativo LESCO)"}


def r4(v):
    return round(float(v), 4)


def descargar(url, destino):
    if destino.exists():
        return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    r = requests.get(url, headers=HEADERS, timeout=60)
    r.raise_for_status()
    destino.write_bytes(r.content)
    return destino


def leer_senas():
    """Lee id e idw de content.js."""
    texto = (ROOT / "content.js").read_text(encoding="utf-8")
    return re.findall(r'id: "([^"]+)", text: "[^"]*", gloss: "[^"]*", idw: (\d+)', texto)


def leer_videos():
    """Lee videos.js (video oficial y tramo de cada seña) para agregarle las nuevas."""
    f = ROOT / "videos.js"
    if not f.exists():
        return {}
    texto = f.read_text(encoding="utf-8")
    return json.loads(texto[texto.index("{") : texto.rindex("}") + 1])


def escribir_videos(videos):
    cuerpo = json.dumps(videos, ensure_ascii=False, indent=1)
    (ROOT / "videos.js").write_text(
        "// Generado por tools/extraer_senas.py: video oficial del CENAREC y tramo [inicio, fin] de cada seña.\n"
        f"export const VIDEOS = {cuerpo};\n",
        encoding="utf-8",
    )


def buscar_video(idw):
    """Busca la URL del video dentro de la página de la seña."""
    url = BASE + idw
    for intento in range(4):
        time.sleep(1.5 * (intento + 1))  # el sitio bloquea si se le pide muy rápido
        r = requests.get(url, headers=HEADERS, timeout=30)
        if r.status_code != 403:
            break
    html = r.text
    candidatos = re.findall(r'(?:src|href)\s*=\s*["\']([^"\']+\.(?:mp4|webm|ogv|mov|m4v))["\']', html, re.I)
    if not candidatos:
        return None
    return urljoin(url, candidatos[0])


def crear_detectores():
    mano = descargar(HAND_MODEL, MODELS / "hand_landmarker.task")
    cuerpo = descargar(POSE_MODEL, MODELS / "pose_landmarker_lite.task")
    hand = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=mpp.BaseOptions(model_asset_path=str(mano)),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
        )
    )
    pose = vision.PoseLandmarker.create_from_options(
        vision.PoseLandmarkerOptions(
            base_options=mpp.BaseOptions(model_asset_path=str(cuerpo)),
            running_mode=vision.RunningMode.VIDEO,
        )
    )
    return hand, pose


def a_fotograma(hr, pr, t):
    """Mismo formato que toFrame() en vision.js ("R" = mano dominante)."""
    h = {}
    for i, lm in enumerate(hr.hand_landmarks or []):
        etiqueta = hr.handedness[i][0].category_name if hr.handedness else "Left"
        lado = "R" if etiqueta == "Left" else "L"
        if lado in h:
            lado = "L" if lado == "R" else "R"
        if lado in h:
            continue
        h[lado] = [r4(c) for p in lm for c in (p.x, p.y, p.z)]
    b = None
    if pr.pose_landmarks:
        pl = pr.pose_landmarks[0]
        b = [r4(pl[11].x), r4(pl[11].y), r4(pl[12].x), r4(pl[12].y), r4(pl[0].x), r4(pl[0].y)]
    return {"t": t, "h": h, "b": b}


def procesar_video(ruta, hand, pose, ts_base):
    cap = cv2.VideoCapture(str(ruta))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    w = cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 4
    hgt = cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 3
    frames, i = [], 0
    while True:
        ok, img = cap.read()
        if not ok:
            break
        t = i * 1000.0 / fps
        imagen = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        ts = ts_base + int(t)
        frames.append(a_fotograma(hand.detect_for_video(imagen, ts), pose.detect_for_video(imagen, ts), t))
        i += 1
    cap.release()
    return w / hgt, frames, ts_base + int(i * 1000.0 / fps) + 1000


def activo(f):
    """La mano está arriba de la posición de reposo (en los videos descansa abajo)."""
    return any(f["h"].get(s) and f["h"][s][1] < 0.86 for s in ("R", "L"))


def tramo(frames):
    """Primera ejecución de la seña: los videos la repiten y dejan la mano en reposo entre medio."""
    runs, a, last = [], -1, -1
    for i, f in enumerate(frames):
        if activo(f):
            if a < 0:
                a = i
            last = i
        elif a >= 0 and f["t"] - frames[last]["t"] > 400:
            runs.append((a, last))
            a = -1
    if a >= 0:
        runs.append((a, last))
    run = next((r for r in runs if frames[r[1]]["t"] - frames[r[0]]["t"] >= 400), runs[0] if runs else None)
    if run is None:
        con = [k for k, f in enumerate(frames) if f["h"]]
        if len(con) < 3:
            return None
        run = (con[0], con[-1])
    i, j = run
    if frames[j]["t"] - frames[i]["t"] > 3000:  # tramo largo: 2,2 s con más movimiento
        def muñecas(f):
            return [(f["h"][s][0], f["h"][s][1]) if f["h"].get(s) else None for s in ("R", "L")]
        vel = [0.0]
        for k in range(1, len(frames)):
            A, B = muñecas(frames[k - 1]), muñecas(frames[k])
            vel.append(sum(((A[q][0] - B[q][0]) ** 2 + (A[q][1] - B[q][1]) ** 2) ** 0.5 for q in range(2) if A[q] and B[q]))
        best, bi, bj = -1, i, j
        for x in range(i, j + 1):
            y, sm = x, 0.0
            while y <= j and frames[y]["t"] - frames[x]["t"] <= 2200:
                sm += vel[y]
                y += 1
            if sm > best:
                best, bi, bj = sm, x, y - 1
        i, j = bi, bj
    return max(0, i - 1), min(len(frames) - 1, j + 1)


def preparar(aspect, frames, n=FRAMES):
    """Igual que prepareSequence() en vision.js, pero solo con el tramo de la seña."""
    t = tramo(frames)
    if not t:
        return None, None
    fr = frames[t[0] : t[1] + 1]
    t0, dur = fr[0]["t"], max(1, fr[-1]["t"] - fr[0]["t"])
    out, k = [], 0
    for s in range(n):
        tt = t0 + dur * s / (n - 1)
        while k < len(fr) - 1 and abs(fr[k + 1]["t"] - tt) <= abs(fr[k]["t"] - tt):
            k += 1
        f = fr[k]
        out.append({"h": {"R": f["h"].get("R"), "L": f["h"].get("L")}, "b": f["b"]})
    clip = [r4(fr[0]["t"] / 1000), r4(fr[-1]["t"] / 1000)]
    return {"v": 1, "aspect": r4(aspect), "dur": round(dur), "frames": out, "fuente": "CENAREC"}, clip


def main():
    OUT.mkdir(exist_ok=True)
    senas = leer_senas()
    if not senas:
        sys.exit("No encontré señas en content.js")
    hand, pose = crear_detectores()
    listas, ts = [], 0
    videos = leer_videos()
    with tempfile.TemporaryDirectory() as tmp:
        for sid, idw in senas:
            destino = OUT / f"{sid}.json"
            if destino.exists():
                listas.append(sid)
                print(f"= {sid} (ya estaba)")
                continue
            try:
                url = buscar_video(idw)
                if not url:
                    print(f"! {sid}: no encontré el video en la página {BASE}{idw}")
                    continue
                ruta = descargar(url, Path(tmp) / f"{sid}{Path(url).suffix}")
                aspect, frames, ts = procesar_video(ruta, hand, pose, ts)
                seq, clip = preparar(aspect, frames)
                if not seq:
                    print(f"! {sid}: no se detectaron manos en el video")
                    continue
                destino.write_text(json.dumps(seq, separators=(",", ":")), encoding="utf-8")
                listas.append(sid)
                videos[sid] = [url.replace("https://lesco.cenarec.go.cr", ""), clip]
                print(f"+ {sid}")
            except Exception as e:  # sigue con las demás
                print(f"! {sid}: {e}")
    (OUT / "index.json").write_text(json.dumps(sorted(listas)), encoding="utf-8")
    escribir_videos(videos)
    print(f"\nListo: {len(listas)} de {len(senas)} señas en {OUT}")


if __name__ == "__main__":
    main()
