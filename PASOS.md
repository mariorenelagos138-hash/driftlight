# Driftlight — pasos para ti (en español)

Socio, el juego ya está **programado, mejorado y probado**, el **repo ya está en GitHub**
y el **texto del post ya está listo**. Aquí queda lo que **solo tú** puedes hacer, porque
necesita tu cámara y tu cara. Te lo dejo en orden.

> **Fecha límite:** 27 de diciembre de 2026, 11:59 pm PST
> (= 28 de diciembre, 1:59 am en Honduras).

---

## Estado actual (ya hecho)

- ✅ Cuenta de GitHub y repositorio **público**: https://github.com/mariorenelagos138-hash/driftlight
- ✅ Clave de Presage guardada en `apikey.txt` (no se sube, está en `.gitignore`).
- ✅ Juego con **4 señales en vivo**: respiración (onda), ritmo respiratorio, pulso y HRV.
  (Además: sonido, la escena que amanece, compuertas que se mueven y rangos S/A/B.)
- ✅ Texto del post listo para pegar en [`docs/POST.md`](docs/POST.md).
- ✅ README actualizado con las 4 señales y la sección *Consent & Data Handling* que el
  concurso exige.

---

## 1. Prueba el juego con tu cámara (importante)

Abre una terminal en la carpeta **`C:\driftlight`** y corre:

```powershell
npm start
```

- Dale permiso a la cámara.
- Siéntate con la **cara centrada y los hombros/pecho** dentro de la cámara, con buena luz.
- Espera a que diga **"signal locked"** y presiona **Espacio**.
- Comprueba que respondan las 4 señales:
  - **Respiración:** la linterna sube al inhalar y baja al exhalar.
  - **Ritmo respiratorio / HRV:** alimentan el medidor de calma (arriba).
  - **Pulso:** la linterna "late" (brillo) con tu corazón, y aparece el número de HRV.
- Escuchá el **"plop"** al cruzar bien una compuerta (tecla **M** para silenciar) y mirá
  cómo la escena **amanece** a medida que avanzás.

> Con audífonos se disfruta más. Si algo se traba, el juego se recupera solo (dice
> "searching…" un momento y sigue).

¿Solo quieres ver cómo se juega sin cámara? `npm run start:sim` (mueve el mouse para mover la linterna).

## 2. Graba el video demo (1–2 min, en inglés)

- Sigue el guion en [`docs/VIDEO_SCRIPT.md`](docs/VIDEO_SCRIPT.md).
- Tiene que verse: tu cámara, la onda de respiración moviéndose, la linterna subiendo/bajando
  con tu respiración, y las lecturas de pulso/HRV en pantalla. Eso prueba que la señal del SDK está viva.
- Súbelo a YouTube (puede ser "no listado") y copia el enlace.
- Toma también una **captura o GIF** del juego (sirve de portada del post).

## 3. Publica la entrada en DEV.to

- Abre [`docs/POST.md`](docs/POST.md): es el texto final listo para pegar.
- Pega el **enlace del video** donde dice `[PEGA AQUI EL ENLACE DEL VIDEO]`.
- Sube la **captura/GIF** como imagen de portada.
- Etiqueta: **presagechallenge** (y `javascript`, `electron`, `game`).
- **Categorías:** ya va declarado para las **dos** (Best Game + Best Accessibility/Wellbeing),
  además del premio general. No tienes que elegir una sola.
- Publica.

---

## Si ganas

El concurso paga **300 USD** a cada uno de los **10 ganadores** (4 generales + 3 de juego
+ 3 de accesibilidad). Si quedas, DEV te pide firmar un documento y datos de impuestos
(W-9 / número fiscal) por correo. Los ganadores se anuncian el **14 de enero de 2027**.

## Qué es honesto esperar

Es un concurso: **no hay dinero garantizado**; la decisión es de los jueces. Hice el juego
lo más sólido, completo y original que pude para darte buenas posibilidades. Pase lo que
pase, te queda una app terminada, con tu nombre, lista para enseñar.

¿Dudas con algún paso? Me decís y lo vemos juntos.
