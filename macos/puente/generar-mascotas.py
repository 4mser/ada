#!/usr/bin/env python3
# Convierte las grabaciones de ADA (~/.ada/grabados: tiras PNG verticales a 30 cps) en WebP animados
# livianos para las tarjetas del celular: publico/mascotas/<tipo-color[-logo]>-<clip>.webp
# Uso: python3 generar-mascotas.py   (se salta lo que ya está al día)
import os, re, subprocess, tempfile, glob, shutil, math

GRAB = os.path.expanduser('~/.ada/grabados')
DEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'publico', 'mascotas')
CLIPS = ('esperando', 'trabajando', 'durmiendo')
os.makedirs(DEST, exist_ok=True)

for d in sorted(os.listdir(GRAB)):
    carpeta = os.path.join(GRAB, d)
    if d.startswith('.') or not os.path.isdir(carpeta):
        continue
    clave = d.rsplit('-', 1)[0]                     # nova-5AD8F2-1m96om6g5 → nova-5AD8F2
    for clip in CLIPS:
        tiras = glob.glob(os.path.join(carpeta, f'{clip}-*.png'))
        if not tiras:
            continue
        tira = tiras[0]
        n = int(re.search(r'-(\d+)\.png$', tira).group(1))
        salida = os.path.join(DEST, f'{clave}-{clip}.webp')
        if os.path.exists(salida) and os.path.getmtime(salida) >= os.path.getmtime(tira):
            continue
        paso = 2 if n <= 320 else 3                 # 15 cps; las muy largas a 10 cps
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tira, '-vf', f'untile=1x{n},select=not(mod(n\\,{paso}))',
                            '-fps_mode', 'passthrough', os.path.join(tmp, 'c%04d.png')], check=True)
            cuadros = sorted(glob.glob(os.path.join(tmp, 'c*.png')))
            demora = str(round(1000 * paso / 30))
            subprocess.run(['img2webp', '-loop', '0', '-mixed', '-q', '60', '-m', '6', '-d', demora, *cuadros, '-o', salida],
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f'{os.path.basename(salida)}  {len(cuadros)} cuadros  {os.path.getsize(salida) // 1024} KB')
