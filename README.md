# Juegos Educativos

Colección de simuladores económicos y de gestión orientados a entornos educativos (especialmente diseñados para dinámicas de aula en Secundaria / 4.º de ESO).

El proyecto está implementado como una **aplicación web full-stack** en **React + TypeScript + Vite + Tailwind CSS** con un servidor **Express + WebSocket (`ws`)** que permite jugar tanto en modo local (una sola pantalla) como en **red local en tiempo real**, usando el ordenador del profesor como servidor para toda la clase.

---

## Estado actual del proyecto (v1.0.0)

- **Simulador de Mercado Inmobiliario**:
  - **Profesor (Servidor)** en tiempo real:
    - Creación de sala con código único de 4 caracteres y **código QR** con detección automática de la IP local (`/api/network-info`) para que los alumnos se unan en segundos.
    - Lista en vivo de empresas conectadas, retirada de equipos y bloqueo de admisión al comenzar la partida.
    - Temporizador sincronizado por el servidor con bloqueo automático al agotarse el tiempo y opción de **resolución automática en cuanto envíen todas las empresas activas**.
    - Aviso visual urgente y **avisos sonoros en los últimos 10 segundos** y cierres de turno (con botón para silenciar).
    - **Recuperación automática de sala tras recargar la pestaña** mediante cookies `HttpOnly` de sesión.
    - Gráficas interactivas (IPC, rentabilidad neta, capital y pirámide demográfica), guardado JSON e **informe final `.txt` completo**.
  - **Alumno (Cliente)** en tiempo real:
    - Vista minimalista pensada para 4.º de ESO y dispositivos móviles (botones y campos táctiles cómodos).
    - Unión mediante código QR, enlace directo o código de sala con elección de nombre único para la empresa.
    - Resumen compartido del mercado, temporizador con alerta visual en los últimos 10 segundos, formulario exclusivo de su empresa y **una línea de retroalimentación al final de cada turno**.
    - **Recuperación automática de su empresa** si recarga la pestaña por accidente.
  - **Modo Local (1 pantalla)**: funcionamiento clásico para dirigir toda la partida desde un único ordenador.
  - **Motor económico y demográfico refinado**:
    - Corrección de la asimetría demográfica entre emancipación y liberación de viviendas (factor simétrico `0.8`) y cobertura neutra (`1.0`) cuando la demanda neta es cero.
    - Competencia real por gamas (`Baja`, `Media`, `Alta`), sustitución parcial entre gamas adyacentes y techo realista de precios ante escasez extrema.
    - Ligera prioridad comercial de la obra nueva frente al stock antiguo sin vender (`1.0` frente a `0.8`).
    - IPC moderado y conectado a la actividad real del mercado.
  - **Informe final `.txt` completo**: metadatos y reglas del simulador, clasificación final, resumen macroeconómico y estadístico (HHI, gamas, hitos), comparativa demográfica inicial vs. final, desglose por empresa, cronología turno a turno y dos bloques **CSV** (`CSV_MERCADO_TURNOS` y `CSV_EMPRESAS_TURNOS`) listos para análisis externo.
  - Guardado y carga de partidas en formato JSON (compatible con partidas previas).
- **Simulador de Ecosistema Pesquero**: funcional en modo web (12 meses, crecimiento logístico, efecto Allee, captura exponencial de Baranov, tres escenarios de dificultad, precios dinámicos de flota y pescado, línea de crédito, modo rescate y gráfica en tiempo real).
- **Interfaz rediseñada**: estética moderna, clara y responsive en ambos simuladores y en el menú principal, manteniendo la vista del alumnado limpia y sin distracciones.

---

## Estructura del proyecto

```text
Juegos-educativos-por-gemini/
├── index.html                        # Punto de entrada HTML y tipografías
├── metadata.json                     # Metadatos de la aplicación
├── package.json                      # Dependencias y scripts npm (v1.0.0)
├── server.ts                         # Servidor Express + WebSocket (puerto 3000)
├── tsconfig.json                     # Configuración TypeScript (frontend)
├── vite.config.ts                    # Configuración de Vite y Tailwind CSS
├── CHANGELOG.md                      # Notas de la primera release (v1.0.0)
├── LICENSE
├── README.md
└── src/
    ├── App.tsx                       # Menú principal y selección de modo
    ├── index.css                     # Estilos globales (Tailwind v4)
    ├── main.tsx                      # Arranque de React
    ├── assets/images/                # Ilustraciones de portada de los simuladores
    ├── components/
    │   ├── RealEstateServer.tsx      # Vista Profesor (Servidor / proyector + QR)
    │   ├── RealEstateClient.tsx      # Vista Alumno (Cliente / móvil o portátil)
    │   ├── RealEstateSimulator.tsx   # Vista Local (1 pantalla)
    │   ├── RealEstateCharts.tsx      # Gráficas IPC, rentabilidad, capital y pirámide
    │   └── FishingSimulator.tsx      # Simulador de Ecosistema Pesquero
    ├── inmobiliario/
    │   ├── config.ts                 # Parámetros macroeconómicos y demográficos
    │   ├── simulador.ts              # Motor económico, demografía, JSON e informe TXT
    │   ├── protocol.ts               # Tipos compartidos del protocolo WebSocket
    │   ├── audioChime.ts             # Avisos sonoros con Web Audio API
    │   └── useClassroomSocket.ts     # Hook de conexión WebSocket con reconexión
    └── pesca/
        ├── config.ts                 # Parámetros biológicos y económicos
        └── simulador.ts              # Motor del Simulador de Pesca
```

---

## Requisitos

- **Node.js 20 o superior** (recomendado **Node.js 22 LTS**).
- **npm** (incluido con Node.js).
- Un navegador web actualizado (Chrome, Edge, Firefox o Safari) tanto en el ordenador del profesor como en los dispositivos de los alumnos.

Para comprobar que tienes Node.js y npm instalados:

```bash
node -v
npm -v
```

---

## Instalación y ejecución en un equipo

1. Clona o descarga el repositorio y entra en la carpeta del proyecto:

```bash
git clone https://github.com/sergiocasadolopez/Juegos-educativos-por-gemini.git
cd Juegos-educativos-por-gemini
```

2. Instala las dependencias:

```bash
npm install
```

3. Arranca la aplicación:

### Opción A — Modo desarrollo (rápido para probar)
```bash
npm run dev
```

### Opción B — Modo producción (recomendado para clase)
Primero compila el frontend:
```bash
npm run build
```

Después inicia el servidor:

- **Linux / macOS:**
  ```bash
  NODE_ENV=production npm start
  ```
- **Windows (PowerShell):**
  ```powershell
  $env:NODE_ENV="production"; npm start
  ```
- **Windows (CMD):**
  ```cmd
  set NODE_ENV=production&& npm start
  ```

El servidor quedará escuchando en todas las interfaces de red (`0.0.0.0`) en el **puerto `3000`**:

- En el propio equipo: `http://localhost:3000`
- Comprobación rápida de estado: `http://localhost:3000/api/health`
- Detección de IPs de red local: `http://localhost:3000/api/network-info`

---

## Cómo usar el ordenador del profesor como servidor en el aula

Para que los alumnos se conecten desde sus portátiles, Chromebooks, tablets o móviles y jueguen en tiempo real al **Simulador de Mercado Inmobiliario**, **todos los dispositivos deben estar conectados a la misma red local (Wi-Fi o cable del centro)**.

### 1. Arranca el servidor en el ordenador del profesor
Ejecuta el proyecto en modo producción (recomendado) o con `npm run dev`. Deja la ventana de la terminal abierta durante toda la sesión.

### 2. Permite el puerto `3000` (TCP) en el firewall
Si los alumnos no pueden abrir la página desde sus dispositivos, permite el tráfico entrante en el puerto **3000/TCP** (solo en redes privadas/del aula):

- **Windows (PowerShell como administrador):**
  ```powershell
  New-NetFirewallRule -DisplayName "Juegos Educativos (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
  ```
- **Linux (Ubuntu/Debian con UFW):**
  ```bash
  sudo ufw allow 3000/tcp
  ```
- **macOS:** si aparece el aviso al iniciar Node.js, pulsa **Permitir** conexiones entrantes.

### 3. Crea la sala desde el equipo del profesor
1. Abre `http://localhost:3000` en el navegador del profesor (y proyéctalo en la pizarra).
2. Pulsa **«Profesor (Servidor)»**.
3. Se creará automáticamente una sala con un **código de 4 caracteres** (por ejemplo, `K7MP`) y un **código QR** que ya apunta a la IP local detectada automáticamente (si el equipo tiene varias interfaces de red, puedes elegir la correcta en la propia pantalla).
4. Configura si lo deseas la **duración por turno** (por defecto 3 minutos), la opción de **bloquear y avanzar al agotarse el tiempo**, la **resolución automática cuando todas las empresas activas envíen** y el botón de **avisos sonoros**.

### 4. Conecta a los alumnos (Modo Alumno)
Los alumnos pueden entrar de tres formas:

1. **Escaneando el QR** proyectado en la pizarra.
2. **Con el enlace directo** copiado desde la pantalla del profesor:
   ```text
   http://<IP-DEL-PROFESOR>:3000/?modo=cliente&sala=<CODIGO>
   ```
3. **Manualmente:** abrir `http://<IP-DEL-PROFESOR>:3000`, pulsar **«Alumno (Cliente)»**, introducir el **código de sala** y elegir un **nombre único** para su empresa.

### 5. Desarrollo de la partida y cierre
1. Según se conectan los grupos, sus empresas aparecen en tiempo real en la pantalla del profesor (puedes retirar alguna si hace falta antes de empezar).
2. Cuando toda la clase esté lista, pulsa **«Bloquear sala y comenzar»**. Desde ese momento no podrá unirse ninguna empresa nueva.
3. En cada turno, tanto el servidor como los clientes muestran el mismo resumen general del mercado y el temporizador sincronizado. Los alumnos solo ven y envían los datos (`Baja`, `Media`, `Alta`) de su propia empresa; sus decisiones permanecen ocultas para el resto hasta que se resuelve el turno.
4. En los **últimos 10 segundos** aparece un aviso visual (y avisos sonoros en el proyector si el sonido está activado). El turno se resuelve automáticamente cuando se agota el tiempo o cuando todas las empresas activas han confirmado su decisión (según la configuración).
5. Tras cada turno resuelto, cada equipo ve una única línea de retroalimentación sobre su resultado.
6. Al terminar la simulación (20 turnos o quiebra de todas las empresas), descarga desde la pantalla del profesor el **Informe final (`.txt`)** y/o la **Partida (`.json`)**.

---

## Notas y solución de problemas

- **Los alumnos no cargan la página:** comprueba que están en la misma red Wi-Fi/LAN, que la URL usa `http://` (no `https://`), que el firewall permite el puerto `3000/TCP` y que el punto de acceso Wi-Fi no tiene activado el *aislamiento de clientes* (AP isolation).
- **Si el ordenador tiene varias IPs (VPN, adaptadores virtuales, etc.):** selecciona la IP correcta de la red del aula debajo del botón de copiar enlace en la sala de espera; el QR se actualiza al instante.
- **Recuperación si se recarga una pestaña:** tanto el profesor como los alumnos recuperan automáticamente su sala y su empresa gracias a cookies de sesión `HttpOnly` gestionadas por el servidor.
- **Estado en memoria:** las salas en tiempo real viven en la memoria del servidor mientras esté encendido. Si reinicias el proceso de Node.js, las salas activas se pierden; utiliza el botón **Guardar** en el modo Profesor si quieres conservar una copia `.json`.
- **Reconexión de alumnos:** si un alumno pierde momentáneamente el Wi-Fi, su navegador intenta reconectarse automáticamente y recuperar su empresa aunque la admisión ya esté cerrada.

---

## Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor Express + WebSocket + Vite en modo desarrollo (puerto `3000`). |
| `npm run build` | Compila el frontend en la carpeta `dist/`. |
| `npm start` | Arranca el servidor con `node --import tsx server.ts` (usar con `NODE_ENV=production` tras `npm run build`). |
| `npm run lint` | Comprueba los tipos de TypeScript (`tsc --noEmit`). |

---

## Licencia

Este proyecto se distribuye bajo la licencia **GNU Affero General Public License v3.0 (AGPL-3.0)**. Consulta el archivo `LICENSE` para más detalles.

## Releases

Todavía no hay releases publicadas en este repositorio. Cuando se publique la primera versión (`v1.0.0`), aparecerá en la pestaña **Releases** de este proyecto en GitHub.