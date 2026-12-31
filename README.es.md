<p align="center">
  <a href="https://bnsolutions.cl/ada"><img src="docs/media/ada-portada.webp" alt="ADA. Todo tu trabajo, en tus manos." width="100%"></a>
</p>

<h3 align="center">Todas tus terminales con IA en una sola pantalla. Y cuando sales, en tu celular.</h3>

<p align="center">
  <a href="https://bnsolutions.cl/ada"><b>Sitio web</b></a> &nbsp;·&nbsp;
  <a href="#instalar"><b>Instalar</b></a> &nbsp;·&nbsp;
  <a href="docs/GUIDE.md"><b>Guía completa (en inglés)</b></a> &nbsp;·&nbsp;
  <a href="README.md"><b>English</b></a>
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS_26+-Swift-1557FF?style=flat-square&logo=apple&logoColor=white">
  <img alt="Celular" src="https://img.shields.io/badge/celular-PWA-7B4DFF?style=flat-square">
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/licencia-MIT-14B8FF?style=flat-square"></a>
  <a href="CONTRIBUTING.md"><img alt="PRs" src="https://img.shields.io/badge/PRs-bienvenidos-FF5FA2?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://bnsolutions.cl/ada#video"><img src="docs/media/ada-video.jpg" alt="Ver el video de ADA" width="100%"></a><br>
  <sub>Ver el video, 87 segundos</sub>
</p>

## La hice para mí

Trabajo todo el día con varias IA a la vez y era un desorden: mil terminales abiertas y nunca sabía cuál había terminado y cuál me
estaba esperando.

Ahora las veo todas. La uso todos los días, y por eso decidimos sacarla como producto. Es gratis y de código abierto.

**Nicolás Moreno**, cofundador de [B&N Solutions](https://bnsolutions.cl)

## Una tecla y todo se ordena

Cada terminal tiene su lugar en la pantalla, su color y una mascota que muestra cómo va: **trabajando**, **tu turno** o **dormida**.
Cuando una te necesita, ADA te avisa.

<p align="center"><img src="docs/media/mac-ordenar.gif" alt="Columnas, cuadrícula, foco y por proyecto, una tras otra, en la app real" width="100%"></p>

| Tecla | Qué hace |
|---|---|
| <kbd>⌘⇧C</kbd> | Columnas |
| <kbd>⌘⇧G</kbd> | Cuadrícula |
| <kbd>⌘⇧F</kbd> | Foco: una grande y el resto al lado |
| <kbd>⌘⇧Y</kbd> | Por proyecto |
| <kbd>⌘⇧D</kbd> | Foco profundo: una al centro y lo demás se difumina |
| <kbd>⌘⇧P</kbd> | Esconder el panel |
| <kbd>⌘⇧1 – 9</kbd> | Ir a esa sesión |
| <kbd>⌘⇧A</kbd> | Todos los atajos |

Con <kbd>⌘⌥</kbd> en vez de <kbd>⌘⇧</kbd>, las mismas teclas funcionan desde cualquier app.

## Cada terminal, a tu manera

Los proyectos viven en `~/.ada/proyectos.json`. A cada uno le pones nombre, color, y una mascota o tu logo:

```json
{
  "id": "web",
  "nombre": "Web",
  "color": "#5AD8F2",
  "carpeta": "~/web",
  "claves": ["web"],
  "emblema": "nova"
}
```

Para usar tu logo, deja la imagen en `macos/recursos/emblemas/` antes de instalar y pon `"emblema": "logo:tu-logo.png"`.

Agrega `"comando": "codex"`, o el comando que quieras, para abrir otra IA en ese proyecto. Los estados y avisos hoy funcionan con
Claude Code; las otras IA corren como terminales normales. [Pruébalo en el sitio](https://bnsolutions.cl/ada#tuya) y copia el resultado.

## Sales, y el trabajo sigue

Tus terminales siguen en tu Mac. Las ves y las manejas desde el celular.

<table>
<tr>
<td width="33%"><img src="docs/media/phone-mando.gif" alt="Apruebas con un toque" width="100%"></td>
<td width="33%"><img src="docs/media/phone-terminal.gif" alt="Le escribes a cualquiera" width="100%"></td>
<td width="33%"><img src="docs/media/phone-archivos.gif" alt="Te llegan los archivos" width="100%"></td>
</tr>
<tr>
<td align="center"><b>Apruebas con un toque</b></td>
<td align="center"><b>Le escribes a cualquiera</b></td>
<td align="center"><b>Te llegan los archivos</b></td>
</tr>
</table>

Cualquier sesión puede mandarte algo:

```bash
ada enviar informe.pdf "para que lo revises"
ada avisar "terminó la compilación"
```

## Instalar

Necesitas **macOS 26 o posterior**, las herramientas de Xcode (`xcode-select --install`) y
[Claude Code](https://docs.anthropic.com/en/docs/claude-code).

```bash
git clone https://github.com/4mser/ada && cd ada/macos
./construir.sh instalar
```

Para usar el comando `ada` y vincular tu celular, sigue la [guía](docs/GUIDE.md#install-on-macos). También hay una versión en
Electron para Windows, todavía en prueba: [cómo usarla](docs/GUIDE.md#ada-for-windows-electron).

## Tuya, en tu computador

- **Sin cuentas.** ADA usa la IA que ya tienes en tu computador, con tu sesión.
- **Sin telemetría ni servidores nuestros.** Tus ajustes y archivos se quedan en tu Mac.
- **Solo tus celulares.** Entras con tu huella, y cada teléfono lo autorizas tú en el Mac.
- **Conéctale una voz.** ADA trae un puente local para leer y mover tus sesiones. Nosotros lo usamos con NOVA, nuestro asistente, que
  no viene incluido.

[Cómo funciona por dentro](docs/GUIDE.md#how-it-connects) · [Privacidad y seguridad](docs/GUIDE.md#privacy-and-safety)

## Úsala, cámbiala, mejórala

Ideas, errores y pull requests son bienvenidos, en español o en inglés. Parte por [CONTRIBUTING.md](CONTRIBUTING.md).

Lo que viene: la app de Mac en inglés, versiones firmadas, Linux, y ver las sesiones de tu equipo en un espacio compartido.

[SwiftTerm](https://github.com/migueldeicaza/SwiftTerm), [SimpleWebAuthn](https://simplewebauthn.dev),
[web-push](https://github.com/web-push-libs/web-push), [ws](https://github.com/websockets/ws), [xterm.js](https://xtermjs.org),
[node-pty](https://github.com/microsoft/node-pty) y [Electron](https://www.electronjs.org) hacen posible ADA.

<br>

<p align="center">
  <a href="https://bnsolutions.cl"><img src="docs/media/bn-cierre.webp" alt="Un producto de B&N Solutions" width="100%"></a>
</p>

<p align="center"><sub><a href="LICENSE">Licencia MIT</a> · ADA no está afiliada a Anthropic, OpenAI ni Google.</sub></p>
