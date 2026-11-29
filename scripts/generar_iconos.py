"""Genera los íconos de la aplicación instalable (carpeta icons/).

Uso: python3 scripts/generar_iconos.py
Dibuja una pelota de tenis sobre fondo de arcilla con una línea de cancha. Se dibuja a 4x y se
reduce para suavizar los bordes. Requiere Pillow.
"""
from pathlib import Path
from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "icons"
ARCILLA = (200, 86, 43)
ARCILLA_OSCURA = (163, 66, 30)
LINEA = (250, 250, 247)
PELOTA = (224, 223, 85)
COSTURA = (250, 250, 247)


def dibujar(lado: int, margen: float) -> Image.Image:
    """margen: fracción del lado que se deja libre alrededor de la pelota."""
    n = lado * 4
    img = Image.new("RGB", (n, n), ARCILLA)
    d = ImageDraw.Draw(img)
    # Franja inferior más oscura y línea de cancha.
    d.rectangle([0, int(n * 0.72), n, n], fill=ARCILLA_OSCURA)
    grosor = max(4, int(n * 0.022))
    d.rectangle([0, int(n * 0.72) - grosor // 2, n, int(n * 0.72) + grosor // 2], fill=LINEA)
    # Pelota.
    r = n * (0.5 - margen)
    cx = cy = n / 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=PELOTA)
    # Costuras: dos arcos simétricos.
    g = max(6, int(r * 0.09))
    d.arc([cx - r * 1.75, cy - r * 0.95, cx - r * 0.25, cy + r * 0.95], -62, 62, fill=COSTURA, width=g)
    d.arc([cx + r * 0.25, cy - r * 0.95, cx + r * 1.75, cy + r * 0.95], 118, 242, fill=COSTURA, width=g)
    return img.resize((lado, lado), Image.LANCZOS)


def main() -> None:
    SALIDA.mkdir(exist_ok=True)
    salidas = {
        "icono-192.png": (192, 0.20),
        "icono-512.png": (512, 0.20),
        "icono-maskable-512.png": (512, 0.28),  # zona segura para íconos recortados en círculo
        "apple-touch-icon.png": (180, 0.20),
    }
    for nombre, (lado, margen) in salidas.items():
        dibujar(lado, margen).save(SALIDA / nombre, optimize=True)
        print(f"{nombre}: {lado} px")


if __name__ == "__main__":
    main()
