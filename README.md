# Juegos Educativos

Colección de simuladores económicos, de sostenibilidad, aventuras de rol, dinámicas multiasignatura y escape rooms orientados a entornos educativos (especialmente diseñados para el aula en Secundaria / 4.º de ESO y Bachillerato).

El proyecto está implementado como una **aplicación web full-stack** con **React + TypeScript + Vite + Tailwind CSS** y un servidor **Express + WebSocket (`ws`)**. Esto permite usar las actividades tanto en **una sola pantalla (modo local / demo)** como en **red local en tiempo real**, usando el ordenador del profesor como servidor para toda la clase.

---

## Aplicaciones incluidas

| Aplicación | Modos disponibles | Red en aula (WebSocket) | Exportación / guardado |
| :--- | :--- | :--- | :--- |
| **Mercado Inmobiliario** | Profesor (Servidor), Alumno (Cliente), Local (1 pantalla) | `/ws` | Informe `.txt` (con bloques CSV) y partida `.json` |
| **Ecosistema Pesquero** | Profesor (Servidor), Alumno (Cliente), Local (1 pantalla) | `/ws-pesca` | Resultados `.csv`, informe `.txt` y guardado/carga `.json` |
| **Aventura de Rol** | Profesor (Servidor), Alumno (Cliente), Creador (`.json`), Demo | `/ws-rpg` | Puntuaciones `.csv` (Excel), informe `.txt` e historias `.json` |
| **Línea de Orden y Conexiones** | Profesor (Servidor), Alumno (Cliente), Creador (`.json`/`.csv`), Local | `/ws-orden` | Resultados `.csv` (Excel), informe `.txt` y paquetes `.json`/`.csv` |
| **Sala de Escape (Escape Room)** | Profesor (Servidor), Alumno (Cliente), Creador (`.json`), Practicar | `/ws-escape` | Resultados `.csv` (Excel), informe `.txt` y paquetes `.json` |
| **Subasta del Conocimiento** | Profesor (Servidor), Alumno (Cliente), Creador (`.json`/`.csv`), Practicar | `/ws-subasta` | Resultados `.csv` (Excel), informe `.txt` y paquetes `.json`/`.csv` |

---

## Detalle de cada aplicación

### 1. Mercado Inmobiliario
Simulación económica y demográfica de 20 turnos (100 años) centrada en oferta, demanda, gamas de vivienda y ciclos macroeconómicos.

- **Profesor (Servidor)**:
  - Crea una sala con código de 4 caracteres y **código QR** con detección automática de la IP local (`/api/network-info`).
  - Gestiona empresas conectadas en vivo, retira equipos si es necesario y bloquea la admisión al comenzar.
  - Temporizador sincronizado con bloqueo automático al agotarse el tiempo, opción de **resolución automática cuando envían todas las empresas** y avisos sonoros en los últimos 10 segundos.
  - Gráficas interactivas (IPC, rentabilidad neta, capital y pirámide de población), guardado `.json` e **informe final `.txt`** con clasificación, indicadores (HHI, gamas, hitos) y bloques CSV (`CSV_MERCADO_TURNOS` y `CSV_EMPRESAS_TURNOS`).
- **Alumno (Cliente)**:
  - Interfaz pensada para móvil y portátil; acceso por QR, enlace directo o código de sala.
  - Resumen compartido del mercado, envío privado de decisiones (`Baja`, `Media`, `Alta`) y una línea de retroalimentación al cierre de cada turno.
  - Recuperación automática de su empresa si recarga la pestaña (cookies `HttpOnly`).
- **Modo Local (1 pantalla)**: toda la partida desde un único ordenador.
- **Motor económico y demográfico**: cohortes simétricas (factor `0.8`), competencia y sustitución parcial entre gamas, prioridad comercial de la obra nueva, IPC dinámico, préstamos y techo realista de precios ante escasez.

### 2. Ecosistema Pesquero
Simulación biológica y económica de 12 meses (Septiembre–Agosto) basada en crecimiento logístico, efecto Allee y captura exponencial de Baranov.

- **Escenarios**: *Fácil (Mar Abundante)*, *Equilibrado (Estándar)* y *Difícil (Mar Frágil)*.
- **Profesor (Servidor)**:
  - Sala con código de 4 caracteres, **código QR**, selección de escenario, temporizador sincronizado, avisos sonoros y resolución automática al confirmar todas las flotas.
  - **Pausa pedagógica entre meses** (activable/desactivable) para comentar los resultados en directo antes de abrir el siguiente mes.
  - **Modo proyector de alto contraste** (recordado en el navegador) para facilitar la lectura desde el fondo del aula.
  - Gráficas en vivo: **captura total frente a regeneración natural**, **beneficio acumulado frente a sostenibilidad** (con cuadrantes), **población confirmada** y **capital por flota**.
  - Índice de sostenibilidad (0–100) con perfil de estrategia (*Conservadora*, *Equilibrada*, *Extractiva*) y **preguntas guía para el debate final**.
  - Exportación en **`.csv`** (compatible con Excel), informe completo en **`.txt`** y **guardado/carga de partidas en `.json`** (permite retomar una clase guardada).
- **Alumno (Cliente)**:
  - Diseño optimizado para móvil: **botones rápidos de barcos** (`0`, `1`, `2`, `3`, `Máx`) y **barra inferior fija** para confirmar la decisión.
  - Vista de espera durante la pausa pedagógica con el resumen de su mes, puntuación de sostenibilidad e **historial personal mes a mes**.
  - Recuperación automática de la flota al recargar la pestaña y reconexión a asientos libres si se pierde la conexión.
- **Modo Local (1 pantalla)**: gestión completa desde un único equipo con gráficas y controles clásicos.

### 3. Aventura de Rol
Dinámica cooperativa por equipos sobre historias ramificadas en formato `.json` (compatible con *Adventure Builder v1*).

- **Profesor (Servidor)**:
  - Carga una historia `.json` (con escenas, bifurcaciones, imágenes, retos/acertijos, finales y notas del profesor).
  - Crea la sala con código de 4 caracteres y **código QR**; gestiona alumnos conectados, formación de equipos, modo de votación, temporizador y avisos sonoros.
  - **Seguimiento en tiempo real sobre mapa interactivo**: ve en qué sala está cada equipo, su vida (PV), historial y progreso.
  - Controles en vivo: pausa, añadir tiempo, mover equipos manualmente, ajustar PV y lanzar **penalizaciones por silencio** (5 minijuegos rápidos: *Caza de puntos*, *Orden rápido*, *Ojo al color*, *Encuentra el intruso* y *Pulso veloz*).
  - Calcula puntuaciones automáticamente, guarda un **historial local en el navegador** y permite descargar resultados en **`.csv` (Excel)** e informe **`.txt`**.
- **Alumno (Cliente)**:
  - Elige sus preferencias de rol entre las clases públicas (**Caballero**, **Mago** y **Sanador**); el sistema también contempla el rol oculto **Pícaro**. Cada clase aporta bonificaciones y poderes propios (*Escudo de Hierro*, *Visión Rúnica*, *Plegaria Curativa*, *Sombra Sigilosa*, *Ganzúa Maestra*).
  - Interfaz con **minimapa**, **chat interno de equipo**, votación de caminos, retos de aptitud y resolución de minijuegos de silencio si el profesor los activa.
  - Recuperación automática de sesión si recarga el navegador.
- **Creador de historias (`.json`)**: editor visual para crear, validar, reorganizar en cuadrícula o lienzo, importar y descargar aventuras `.json` con imágenes, trampas, retos y finales.
- **Probar app (Demo)**: entorno de pruebas local con dos equipos simulados sobre una historia de ejemplo para experimentar la mecánica y la exportación de puntuaciones sin necesitar alumnos conectados.

### 4. Línea de Orden y Conexiones
Dinámica multiasignatura en tiempo real para **Lengua, Matemáticas, Inglés, Geografía, Historia, Física, Química y Filosofía** con cuatro mecánicas reutilizables: **Línea temporal real**, **Ordenar secuencia**, **Clasificar en categorías** y **Conectar pares (causa–efecto)**.

- **Paquetes incluidos**: *Demo multiasignatura (4 mecánicas)*, *Historia y Geografía: Causas y Territorio*, *Física, Química y Matemáticas* y *Lengua, Inglés y Filosofía*.
- **Línea temporal real**: elige un periodo (admite años `a. C.`) y lo divide en tramos iguales de como máximo 50 años, con opción de mostrar u ocultar fechas en directo. El alumnado coloca eventos tocando la línea, arrastrando o ajustando con `-5 / -1 / +1 / +5` antes de enviar; puntuación continua por cercanía con margen configurable (salvo cuando el evento coincide con una marca visible exacta).
- **Profesor (Servidor)**:
  - Sala con código de 4 caracteres, **código QR**, selección de paquete incluido o importación `.json`/`.csv`, temporizador sincronizado y cierre automático al responder todos los equipos.
  - **Pausa pedagógica entre retos** y **modo proyector de alto contraste**.
  - **Superposición de respuestas de la clase en vivo** (eje temporal con puntos y media, matriz de posiciones, matriz de categorías o barras de emparejamiento), detección automática del error más frecuente, pregunta guía para debatir y explicación final.
  - Descarga de resultados en **`.csv` (Excel)**, informe **`.txt`** y paquete **`.json`**.
- **Alumno (Cliente)**:
  - Interfaz táctil para móvil y portátil (arrastrar o usar botones rápidos, desplegables y barra inferior fija para enviar).
  - Comparación personal frente a la solución tras cada reto y clasificación final.
- **Creador (`.json` / `.csv`) y modo local**: editor visual con validación en vivo, borrador automático en el navegador e importación/exportación para hojas de cálculo (Excel/Sheets), además de un modo de práctica en una sola pantalla.

### 5. Sala de Escape (Escape Room Modular)
Cadena de **2 a 20 candados** adaptables a cualquier asignatura con **8 tipos de prueba**: **código numérico o alfanumérico**, **palabra clave**, **cálculo numérico** (acepta coma/punto decimal y margen de tolerancia), **opción múltiple**, **selección múltiple**, **completar huecos** (con sinónimos), **secuencia en orden** y **conexiones/parejas**, donde cada equipo avanza a su propio ritmo con **temporizador en cuenta atrás**.

- **Paquetes incluidos**: *Laboratorio de Ciencias (Demo · 8 candados con las 8 mecánicas)*, *Archivo de Historia y Geografía (6 candados)* y *Cámara de Lengua, Inglés y Filosofía (6 candados)*.
- **Profesor (Servidor)**:
  - Sala con código de 4 caracteres, **código QR** con selector de IP local, **modo proyector de alto contraste** y temporizador en cuenta atrás sincronizado con pausa y ajuste (`+1 min`, `+5 min`).
  - **Mapa de progreso en directo**: muestra para cada equipo el estado de cada candado, fallos, pistas usadas, tiempo **descontado** (`-Xs`) y **tiempo restante individual** en vivo.
  - Controles en vivo: **avisos instantáneos al aula**, envío de pista gratuita o desbloqueo manual del candado actual para equipos atascados, y panel desplegable de soluciones.
  - Exportación al finalizar en **`.csv` (Excel)**, **informe `.txt`** y **paquete `.json`**.
- **Alumno (Cliente)**:
  - Diseño móvil con barra inferior fija para abrir el candado, teclado numérico integrado en candados de código, indicador de progreso por candado y confirmación antes de pedir una pista penalizada.
  - **Penalizaciones inmediatas en cuenta atrás**: cada intento fallido o pista solicitada resta sus segundos de forma instantánea al temporizador del equipo (con aviso visual `-Xs`), sin afectar al reloj de los demás equipos; si el reloj llega a `00:00`, el equipo pasa a la pantalla de «Tiempo agotado».
  - Las soluciones y pistas no reveladas nunca se envían al navegador antes de tiempo; recuperación automática de sesión (`HttpOnly`).
- **Creador (`.json`) y Practicar (1 pantalla)**: editor visual con validación en vivo, pistas con penalización configurable, imágenes opcionales, borrador automático en el navegador y modo local con cuenta atrás, penalización inmediata y cierre al agotarse el tiempo.

### 6. Subasta del Conocimiento
Dinámica competitiva de estrategia y presupuesto en la que **todos los lotes de una ronda salen a la vez en puja a ciegas**: cada equipo decide si invertir en datos directos caros o en pistas indirectas baratas, resuelve el reto únicamente con la información ganada y compite en **4 clasificaciones simultáneas**.

- **Paquetes incluidos**: *Reto Multiasignatura (Demo · 4 rondas)*, *Matemáticas, Física y Química (3 rondas)* y *Historia, Lengua y Filosofía (3 rondas)*, cubriendo los 8 tipos de reto (incluyendo defensa manual).
- **Modos de puja a ciegas**: *ocultar identidad* (`hide_identity`) u *ocultar precio e identidad* (`hide_price_and_identity`), con **reserva y liberación automática de presupuesto** cuando una puja es superada.
- **Profesor (Servidor)**:
  - Sala con código de 4 caracteres, **código QR**, selección de paquete incluido o importación `.json`/`.csv`, configuración de presupuesto inicial, incremento de puja y recompensas.
  - Control de fases en directo (puja, resolución y evaluación de retos manuales), **modificación retroactiva de resultados** con recálculo automático de caja, rondas posteriores y rentabilidad.
  - **4 clasificaciones en vivo**: dinero acumulado, aciertos, rentabilidad media y ranking global (suma de puestos con desempate).
  - Exportación en **`.csv` (Excel)** e **informe `.txt`**.
- **Alumno (Cliente)**:
  - Interfaz pensada para móvil y portátil para pujar sobre varios lotes simultáneamente, consultar las pistas ganadas y enviar respuestas en los 7 tipos autocorregibles (opción múltiple, selección múltiple, número, palabra, huecos, secuencia y conexiones) o preparar la defensa oral en los retos manuales.
  - Las soluciones de los retos autocorregibles nunca se envían al cliente antes de la resolución; recuperación automática de sesión.
- **Creador (`.json` / `.csv`) y Practicar (1 pantalla)**: editor visual con validación en vivo, importación/exportación en `.json` y `.csv` y modo local para probar sin red.

---

## Estructura del proyecto

```text
Juegos-educativos-por-gemini/
├── index.html                          # Punto de entrada HTML y tipografías
├── metadata.json                       # Nombre y descripción de la aplicación
├── package.json                        # Dependencias y scripts npm
├── server.ts                           # Servidor Express + WebSockets (puerto 3000)
├── tsconfig.json                       # Configuración de TypeScript
├── vite.config.ts                      # Configuración de Vite y Tailwind CSS
├── CHANGELOG.md                        # Historial de versiones
├── IDEAS.md                            # Banco de ideas y seguimiento de apps implementadas
├── LICENSE                             # Licencia AGPL-3.0
├── README.md                           # Esta guía
└── src/
    ├── App.tsx                         # Menú principal y rutas por parámetro ?modo=
    ├── index.css                       # Estilos globales (Tailwind v4)
    ├── main.tsx                        # Arranque de React
    ├── vite-env.d.ts                   # Tipos de entorno de Vite
    ├── assets/images/                  # Ilustraciones de portada y clases de Rol
    ├── components/
    │   ├── RealEstateServer.tsx        # Inmobiliario · Vista Profesor
    │   ├── RealEstateClient.tsx        # Inmobiliario · Vista Alumno
    │   ├── RealEstateSimulator.tsx     # Inmobiliario · Modo Local (1 pantalla)
    │   ├── RealEstateCharts.tsx        # Inmobiliario · Gráficas
    │   ├── FishingSimulator.tsx        # Pesca · Modo Local (1 pantalla)
    │   ├── pesca/
    │   │   ├── FishingServer.tsx       # Pesca · Vista Profesor (proyector + pausa)
    │   │   ├── FishingClient.tsx       # Pesca · Vista Alumno (móvil)
    │   │   └── FishingCharts.tsx       # Pesca · Gráficas y modo proyector
    │   ├── rol/
    │   │   ├── RpgServer.tsx           # Rol · Vista Profesor
    │   │   ├── RpgClient.tsx           # Rol · Vista Alumno
    │   │   ├── RpgStoryEditor.tsx      # Rol · Creador de historias (.json)
    │   │   ├── RpgTestSandbox.tsx      # Rol · Modo Demo (prueba local)
    │   │   ├── StoryGridMap.tsx        # Mapa en cuadrícula
    │   │   ├── StoryMapCanvas.tsx      # Lienzo interactivo de escenas
    │   │   ├── StudentMiniMap.tsx      # Minimapa para alumnos
    │   │   ├── TeamChatPanel.tsx       # Chat interno del equipo
    │   │   ├── SilencePenaltyGame.tsx  # Minijuegos de penalización por silencio
    │   │   ├── SessionTimerBadge.tsx   # Indicador de temporizador
    │   │   └── SoundToggleButton.tsx   # Botón de sonido
    │   ├── orden/
    │   │   ├── OrdenServer.tsx         # Orden · Vista Profesor (proyector + superposición)
    │   │   ├── OrdenClient.tsx         # Orden · Vista Alumno (móvil)
    │   │   ├── OrdenEditor.tsx         # Orden · Creador (.json / .csv)
    │   │   ├── OrdenLocal.tsx          # Orden · Práctica en 1 pantalla
    │   │   ├── OrdenMechanics.tsx      # Tableros interactivos (ordenar, clasificar, conectar)
    │   │   ├── OrdenTimelineBoard.tsx  # Línea temporal real interactiva, vista previa y overlay
    │   │   └── OrdenOverlayView.tsx    # Superposición de la clase por mecánica
    │   ├── escape/
    │   │   ├── EscapeServer.tsx        # Escape · Vista Profesor (QR, proyector, matriz y avisos)
    │   │   ├── EscapeClient.tsx        # Escape · Vista Alumno (móvil, cuenta atrás y candados)
    │   │   ├── EscapeLockBoard.tsx     # Tablero interactivo de candados (8 tipos de prueba)
    │   │   ├── EscapeEditor.tsx        # Escape · Creador visual (.json)
    │   │   └── EscapeLocal.tsx         # Escape · Práctica en 1 pantalla (cuenta atrás local)
    │   └── subasta/
    │       ├── SubastaServer.tsx       # Subasta · Vista Profesor (fases, pujas y corrección)
    │       ├── SubastaClient.tsx       # Subasta · Vista Alumno (pujas ciegas y respuestas)
    │       ├── SubastaAnswerBoard.tsx  # Tablero interactivo de respuestas (7 autocorregibles + manual)
    │       ├── SubastaLeaderboards.tsx # 4 clasificaciones simultáneas
    │       ├── SubastaEditor.tsx       # Subasta · Creador visual (.json / .csv)
    │       └── SubastaLocal.tsx        # Subasta · Práctica en 1 pantalla
    ├── inmobiliario/                   # Lógica, protocolo, socket y tests de Inmobiliario
    │   ├── audioChime.ts
    │   ├── config.ts
    │   ├── protocol.ts
    │   ├── simulador.ts
    │   ├── useClassroomSocket.ts
    │   └── inmobiliario.test.ts
    ├── pesca/                          # Lógica, servidor, socket y tests de Pesca
    │   ├── config.ts
    │   ├── pescaLogic.ts
    │   ├── pescaSocket.ts
    │   ├── protocol.ts
    │   ├── serverPesca.ts
    │   ├── simulador.ts
    │   └── pesca.test.ts
    ├── rol/                            # Lógica, servidor, editor, scoring y tests de Rol
    │   ├── challengeTemplates.ts
    │   ├── classes.ts
    │   ├── demoTestStory.ts
    │   ├── gameEngine.ts
    │   ├── protocol.ts
    │   ├── rpgSocket.ts
    │   ├── scoring.ts
    │   ├── serverRpg.ts
    │   ├── sessionExtras.ts
    │   ├── silenceGames.ts
    │   ├── soundEngine.ts
    │   ├── storyFormat.ts
    │   ├── teamBuilder.ts
    │   └── rol.test.ts
    ├── orden/                          # Lógica, paquetes, servidor y tests de Línea de Orden
    │   ├── defaultPacks.ts
    │   ├── ordenLogic.ts
    │   ├── ordenSocket.ts
    │   ├── packFormat.ts
    │   ├── protocol.ts
    │   ├── serverOrden.ts
    │   └── orden.test.ts
    ├── escape/                         # Lógica, paquetes, servidor y tests de Sala de Escape
    │   ├── defaultPacks.ts
    │   ├── escapeLogic.ts
    │   ├── escapeSocket.ts
    │   ├── packFormat.ts
    │   ├── protocol.ts
    │   ├── serverEscape.ts
    │   └── escape.test.ts
    └── subasta/                        # Lógica, paquetes, servidor y tests de Subasta
        ├── defaultPacks.ts
        ├── packFormat.ts
        ├── protocol.ts
        ├── serverSubasta.ts
        ├── subastaLogic.ts
        ├── subastaSocket.ts
        └── subasta.test.ts
```

---

## Requisitos previos

- **Node.js 20 o superior** (recomendado **Node.js 22 LTS**).
- **npm** (viene instalado junto con Node.js).
- Navegador web actualizado (Chrome, Edge, Firefox o Safari).

Verifica tu instalación ejecutando en una terminal:

```bash
node -v
npm -v
```

---

## Instalación paso a paso

1. **Descarga o clona el repositorio:**

   ```bash
   git clone https://github.com/sergiocasadolopez/Juegos-educativos-por-gemini.git
   ```

2. **Entra en la carpeta del proyecto:**

   ```bash
   cd Juegos-educativos-por-gemini
   ```

3. **Instala las dependencias (solo hace falta la primera vez o tras actualizar el proyecto):**

   ```bash
   npm install
   ```

---

## Cómo ejecutar el proyecto

### Opción 1 — Modo desarrollo (más rápido para probar)

Un solo comando levanta el servidor web y los WebSockets de las seis aplicaciones:

```bash
npm run dev
```

Cuando veas el mensaje `Server listening on http://0.0.0.0:3000`, abre tu navegador en:

```text
http://localhost:3000
```

---

### Opción 2 — Modo producción (recomendado para dar clase)

Es más ligero y estable para conectar muchos dispositivos a la vez.

**Paso 1: compila la interfaz** (hazlo la primera vez y siempre que actualices el código):

```bash
npm run build
```

**Paso 2: arranca el servidor** según tu sistema operativo:

- **Linux / macOS:**

  ```bash
  NODE_ENV=production npm start
  ```

- **Windows (PowerShell):**

  ```powershell
  $env:NODE_ENV="production"; npm start
  ```

- **Windows (CMD / Símbolo del sistema):**

  ```cmd
  set "NODE_ENV=production" && npm start
  ```

> **Para detener el servidor:** pulsa `Ctrl + C` en la terminal donde se esté ejecutando.

### Comprobación rápida de que el servidor está activo

Con el servidor encendido, estas direcciones te permiten verificar el estado:

- Menú principal: `http://localhost:3000`
- Estado del servidor: `http://localhost:3000/api/health`
- IPs de red local detectadas: `http://localhost:3000/api/network-info`

> **Nota sobre `npm run preview`:** ese comando solo sirve la interfaz estática sin el servidor Express ni los WebSockets. Para usar los modos Profesor/Alumno en red usa siempre **Opción 1 (`npm run dev`)** u **Opción 2 (`npm run build` + `npm start`)**.

---

## Cómo usar el ordenador del profesor como servidor en el aula

Todos los dispositivos (ordenador del profesor y portátiles, Chromebooks, tablets o móviles de los alumnos) deben estar conectados a la **misma red local (Wi-Fi o cable del centro)**.

### 1. Arranca el servidor y deja la terminal abierta
Usa `npm run build` + `npm start` en producción (recomendado) o `npm run dev`.

### 2. Permite el puerto `3000/TCP` en el firewall (si hace falta)
Si los alumnos no pueden entrar desde sus dispositivos, autoriza el tráfico entrante en el puerto `3000/TCP` (solo en red privada/aula):

- **Windows (PowerShell como administrador):**
  ```powershell
  New-NetFirewallRule -DisplayName "Juegos Educativos (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
  ```
- **Linux (Ubuntu/Debian con UFW):**
  ```bash
  sudo ufw allow 3000/tcp
  ```
- **macOS:** pulsa **Permitir** si aparece el aviso de conexiones entrantes al iniciar Node.js.

### 3. Crea la sala desde el navegador del profesor
Abre `http://localhost:3000` (proyéctalo en la pizarra) y entra en **«Profesor (Servidor)»** de la actividad que quieras lanzar. Se generará un **código de 4 caracteres** y un **código QR** apuntando a la IP local detectada.

### 4. Acceso directo por URL (opcional)

También puedes abrir cualquier modo directamente usando el parámetro `?modo=` en la dirección:

| Actividad | Vista Profesor | Vista Alumno (enlace con sala) | Otros modos |
| :--- | :--- | :--- | :--- |
| **Mercado Inmobiliario** | `/?modo=servidor` | `/?modo=cliente&sala=ABCD` | Modo local desde el menú |
| **Ecosistema Pesquero** | `/?modo=pesca-servidor` | `/?modo=pesca-cliente&sala=ABCD` | Modo local desde el menú |
| **Aventura de Rol** | `/?modo=rol-servidor` | `/?modo=rol-cliente&sala=ABCD` | `/?modo=rol-editor` · `/?modo=rol-test` |
| **Línea de Orden y Conexiones** | `/?modo=orden-servidor` | `/?modo=orden-cliente&sala=ABCD` | `/?modo=orden-editor` · `/?modo=orden-local` |
| **Sala de Escape (Escape Room)** | `/?modo=escape-servidor` | `/?modo=escape-cliente&sala=ABCD` | `/?modo=escape-editor` · `/?modo=escape-local` |
| **Subasta del Conocimiento** | `/?modo=subasta-servidor` | `/?modo=subasta-cliente&sala=ABCD` | `/?modo=subasta-editor` · `/?modo=subasta-local` |

Sustituye `localhost` por la **IP del ordenador del profesor** (por ejemplo `http://192.168.1.25:3000/?modo=pesca-cliente&sala=ABCD`) y `ABCD` por el código de la sala.

---

## Solución de problemas

- **Los alumnos no cargan la página:**
  - Comprueba que todos están en la misma red Wi-Fi/LAN.
  - Asegúrate de usar `http://` (no `https://`).
  - Revisa que el puerto `3000/TCP` esté permitido en el firewall del profesor.
  - Comprueba que la Wi-Fi del centro no tenga activo el *aislamiento de clientes* (AP isolation).
- **El código QR apunta a una IP equivocada (VPN, VirtualBox, Docker, etc.):**
  - Elige la IP correcta de la red del aula en el selector disponible debajo del botón de copiar enlace en la sala de espera; el QR se actualiza automáticamente.
- **Un alumno recarga la pestaña o pierde el Wi-Fi:**
  - Las seis aplicaciones gestionan cookies de sesión `HttpOnly` y reconexión automática para recuperar su sala y equipo.
  - En **Ecosistema Pesquero**, **Línea de Orden y Conexiones**, **Sala de Escape** y **Subasta del Conocimiento**, un equipo desconectado también puede retomarse escribiendo el mismo nombre exacto.
- **Las salas se guardan en memoria:**
  - Si apagas o reinicias el servidor, las salas activas se cierran. Utiliza los botones **Guardar (`.json`)** en Mercado Inmobiliario o Ecosistema Pesquero, descarga los **paquetes `.json`/`.csv`** en Línea de Orden, Sala de Escape y Subasta del Conocimiento, y exporta **CSV / TXT** al finalizar en las seis actividades para conservar los datos.
- **El puerto `3000` ya está en uso:**
  - Cierra la otra terminal o proceso de Node.js que esté usando el puerto `3000` y vuelve a arrancar el servidor.
- **Error `Cannot GET /` al abrir `http://localhost:3000`:**
  - Ocurre cuando el servidor arranca con `NODE_ENV=production` sin haberse generado antes `dist/index.html` (por ejemplo, si faltó ejecutar `npm run build`). Ejecuta primero `npm run build` y después arranca con `npm start` (o usa `npm run dev`). El servidor ahora muestra un aviso claro y arranca con Vite como respaldo si falta la compilación.

---

## Scripts y comprobaciones disponibles

| Comando | Para qué sirve |
| :--- | :--- |
| `npm run dev` | Inicia el servidor completo (Express + WebSockets + Vite) en modo desarrollo en el puerto `3000`. |
| `npm run build` | Compila el frontend listo para producción en la carpeta `dist/`. |
| `npm start` | Arranca el servidor Node.js con `tsx` (en producción, usar junto con `NODE_ENV=production`). |
| `npm run lint` | Comprueba errores de tipos de TypeScript (`tsc --noEmit`). |
| `npm run preview` | Sirve solo el frontend compilado (sin WebSockets ni backend). |
| `npm test` | Ejecuta las **54 pruebas unitarias** de la lógica de las seis aplicaciones (`node:test` vía `tsx`). |
| `npm run test:coverage` | Ejecuta las pruebas unitarias mostrando el informe de cobertura de código. |

---

## Pruebas unitarias y cobertura

Las seis aplicaciones cuentan con pruebas unitarias en `node:test` ejecutadas mediante `tsx` (sin dependencias extra):

- **`src/inmobiliario/inmobiliario.test.ts`** (7 tests): configuración, reparto entero, préstamos, eventos macroeconómicos, impuesto de lujo, IPC, demografía, quiebra, informes, serialización `.json` y avisos sonoros.
- **`src/pesca/pesca.test.ts`** (12 tests): formateadores, validación de flotas, modo rescate, recargos/intereses, simulación mensual, efecto Allee, sostenibilidad, CSV, informe TXT, preguntas de debate y guardado/carga `.json`.
- **`src/rol/rol.test.ts`** (13 tests): catálogo de clases, formación equilibrada de equipos, validación y normalización de historias `.json`, motor de juego (poderes, trampas, votos, retos, minijuegos de silencio), chat, sonido, niebla de guerra, temporizador y exportación/historial de puntuaciones.
- **`src/orden/orden.test.ts`** (9 tests): paquetes incluidos multiasignatura, validación y conversión `.json`/`.csv` (incluyendo CSV previo retrocompatible), mezcla determinista, línea temporal real (tramos ≤ 50 años, regla de marca exacta, puntuación continua), superposición de respuestas, detección de errores comunes y exportación CSV/TXT.
- **`src/escape/escape.test.ts`** (6 tests): paquetes incluidos con las 8 mecánicas, formateo y normalización (decimales, plantillas con huecos y etiquetas de penalización `-Xs`), cuenta atrás individual con resta inmediata y tope en `00:00`, validación de los 8 tipos de candado, ocultación de soluciones y pistas no reveladas al alumno, límite de 2–20 candados, validación/serialización `.json`, puntuación, ranking, estadísticas por candado y exportación CSV/TXT.
- **`src/subasta/subasta.test.ts`** (7 tests): 3 paquetes incluidos con los 8 tipos (incluyendo `manual`), validación y conversión `.json`/`.csv` ida y vuelta, ocultación de soluciones en la proyección pública, puja ciega (reserva y liberación de presupuesto, modo totalmente ciego), autocorrección de los 7 tipos y flujo manual, rentabilidad, 4 clasificaciones con desempate, exportación CSV/TXT y recálculo retroactivo de resultados.

Resultado verificado (**54/54 tests superados**, `90.32%` de líneas y `96.21%` de funciones cubiertas en los módulos probados, `npm run lint` sin errores).

> **Alcance:** estas pruebas cubren la lógica pura, los motores de simulación, las validaciones, las exportaciones y los módulos auxiliares. Los componentes visuales de React (`src/components/**`), el servidor Express (`server.ts`) y la comunicación WebSocket en vivo no están incluidos en la cobertura de `node:test`.

---

## Licencia

Este proyecto se distribuye bajo la licencia **GNU Affero General Public License v3.0 (AGPL-3.0)**. Consulta el archivo [LICENSE](LICENSE) para más detalles.

## Releases

Cuando se publiquen versiones del proyecto, aparecerán en la pestaña **Releases** del repositorio en GitHub.