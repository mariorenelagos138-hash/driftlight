# Driftlight — pasos para ti (en español)

Socio, el juego ya está programado y probado. Esto es lo que **solo tú** puedes hacer,
porque necesita tus cuentas, tu cámara y tu cara. Te lo dejo en orden.

> **Fecha límite del concurso:** 27 de diciembre de 2026, 11:59 pm PST
> (= 28 de diciembre, 1:59 am en Honduras). No lo dejes para el último día:
> `npm install` baja cientos de MB y la primera vez tarda.

---

## 1. Crea las cuentas (gratis)

- **GitHub** (para subir el código): https://github.com
- **DEV.to** (para publicar la entrada del concurso): https://dev.to
- **Presage** (para la clave de la API): https://physiology.presagetech.com/

> Las contraseñas y los códigos de verificación los pones tú. Yo no manejo tus cuentas.

## 2. Consigue tu clave de Presage

1. Entra a https://physiology.presagetech.com/ con tu cuenta.
2. Genera una **API key** gratis.
3. En la carpeta del proyecto crea un archivo llamado **`apikey.txt`** y pega ahí la clave,
   nada más. Ese archivo NO se sube a GitHub (ya está en `.gitignore`).

> No me pegues la clave en el chat. Va en el archivo `apikey.txt` y listo.

## 3. Instala y prueba en tu PC (Windows)

Abre una terminal en la carpeta `presage-driftlight` y corre:

```powershell
npm install
```

```powershell
npm start
```

- Dale permiso a la cámara cuando lo pida.
- Siéntate con la cara y el pecho dentro de la cámara, con buena luz.
- Espera a que la señal se "enganche" y presiona **Espacio** para jugar.
  Inhala para subir la linterna, exhala para bajarla.

¿Quieres solo ver cómo se juega, sin clave ni cámara? Corre:

```powershell
npm run start:sim
```

(mueve el mouse sobre la ventana para mover la linterna; esto es solo para probar,
no sirve para el video del concurso).

## 4. Sube el código a GitHub

1. Crea un repositorio **público** nuevo en GitHub (por ejemplo `driftlight`).
2. Súbelo. El `README.md` ya explica la instalación y tiene la sección de
   **Consent & Data Handling** que el concurso exige.

> Antes de subir, confirma que `apikey.txt` NO aparezca en la lista de archivos
> (debe estar ignorado). Si lo ves, no lo subas.

## 5. Graba el video demo (1–2 minutos, en inglés)

- Sigue el guion en [`docs/VIDEO_SCRIPT.md`](docs/VIDEO_SCRIPT.md).
- Tiene que verse: tu cámara, la onda de respiración moviéndose con tu pecho,
  y la linterna subiendo/bajando con tu respiración. Eso prueba que el SDK está vivo.
- Sube el video a YouTube (puede ser "no listado") o donde prefieras, y copia el enlace.
- Toma también una captura o un GIF del juego y guárdalo (sirve de portada).

## 6. Publica la entrada en DEV.to

- Abre [`docs/SUBMISSION.md`](docs/SUBMISSION.md): es el texto listo para pegar.
- Reemplaza los enlaces entre corchetes (video y repositorio).
- Agrega la etiqueta **#presagechallenge**.
- Elige **una** categoría (te recomiendo *Best Game or Interactive Experience*; también
  califica para accesibilidad — está explicado en el archivo).
- Publica.

---

## Si ganas

El concurso paga 300 USD a cada uno de los 10 ganadores. Si quedas, DEV te pide firmar
un documento y datos de impuestos (formulario W-9 / número fiscal) en pocos días, y te
contactan por correo. Los ganadores se anuncian alrededor del **14 de enero de 2027**.

## Qué es honesto esperar

Esto es un concurso: **no hay dinero garantizado**. Hice el juego lo más sólido y
original que pude para darte buenas posibilidades, pero la decisión es de los jueces.
Pase lo que pase, te queda una app terminada, con tu nombre, lista para enseñar.

¿Dudas con algún paso? Me decís y lo vemos juntos.
