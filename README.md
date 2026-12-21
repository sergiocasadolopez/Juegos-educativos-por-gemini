# Juegos Educativos

Colección de simuladores económicos y de gestión orientados a entornos educativos (especialmente diseñados para dinámicas de aula en Secundaria / 4.º de ESO).

El proyecto está implementado como una **aplicación web full-stack** en **React + TypeScript + Vite + Tailwind CSS** con un servidor **Express + WebSocket (`ws`)** que permite jugar tanto en modo local (una sola pantalla) como en **red local en tiempo real**, usando el ordenador del profesor como servidor para toda la clase.

---

## Estado actual del proyecto

- ✅ **Simulador de Mercado Inmobiliario** migrado completamente a web y ampliado con:
  - **Modo Servidor (Profesor)** en tiempo real: creación de sala con código único, lista en vivo de empresas conectadas, bloqueo de admisión al iniciar la partida, temporizador gestionado por el servidor con bloqueo automático de respuestas y avance de turno, resumen general del mercado para proyector, gráficas y exportación de resultados.
  - **Modo Cliente (Alumno)** en tiempo real: unión mediante código de sala o enlace directo, elección de nombre único para la empresa, vista sincronizada del estado general del mercado y el temporizador, formulario exclusivo para su propia empresa y resumen del último turno resuelto.
  - **Modo Local (1 pantalla)**: funcionamiento clásico para dirigir toda la partida desde un único ordenador.
  - **Motor económico y demográfico refinado**:
    - Corrección de la asimetría demográfica entre emancipación y liberación de viviendas (factor simétrico `0.8`) y cobertura neutra (`1.0`) cuando la demanda neta es cero, evitando desplomes artificiales de población.
    - Competencia real por gamas (`Baja`, `Media`, `Alta`), sustitución parcial entre gamas adyacentes y techo realista de precios ante escasez extrema.
    - Ligera prioridad comercial de la obra nueva frente al stock antiguo sin vender (`1.0` frente a `0.8`).
    - IPC moderado y conectado a la actividad real del mercado (sobrecalentamiento de construcción, presión por escasez y enfriamiento por exceso de stock).
  - **Informe final `.txt` completo**: incluye metadatos y reglas del simulador, clasificación final, resumen macroeconómico y estadístico (HHI, gamas, hitos), comparativa demográfica inicial vs. final, desglose por empresa, cronología completa turno a turno y dos bloques **CSV** (`CSV_MERCADO_TURNOS` y `CSV_EMPRESAS_TURNOS`) listos para análisis externo.
  - Guardado y carga de partidas en formato JSON (compatible con partidas previas).
- ✅ **Simulador de Pesca Escolar** funcional en modo web (12 meses, crecimiento logístico, efecto Allee, captura exponencial de Baranov, tres escenarios de dificultad, precios dinámicos de flota y pescado, línea de crédito, modo rescate y gráfica en tiempo real).
- ℹ️ Nota: la antigua versión de escritorio en Python/Tkinter ha sido sustituida por la actual aplicación web.

---

## Estructura del proyecto

```text
Juegos-educativos-por-gemini/
├── index.html                        # Punto de entrada HTML
├── metadata.json                     # Metadatos de la aplicación
├── package.json                      # Dependencias y scripts npm
├── server.ts                         # Servidor Express + WebSocket (puerto 3000)
├── tsconfig.json                     # Configuración TypeScript (frontend)
├── vite.config.ts                    # Configuración de Vite y Tailwind CSS
├── LICENSE
├── README.md
└── src/
    ├── App.tsx                       # Menú principal y selección de modo
    ├── index.css                     # Estilos globales (Tailwind v4)
    ├── main.tsx                      # Arranque de React
    ├── components/
    │   ├── RealEstateServer.tsx      # Vista Servidor (Profesor / proyector)
    │   ├── RealEstateClient.tsx      # Vista Cliente (Alumno / móvil o portátil)
    │   ├── RealEstateSimulator.tsx   # Vista Local (1 pantalla)
    │   ├── RealEstateCharts.tsx      # Gráficas IPC, rentabilidad, capital y pirámide
    │   └── FishingSimulator.tsx      # Simulador de Pesca Escolar
    ├── inmobiliario/
    │   ├── config.ts                 # Parámetros macroeconómicos y demográficos
    │   ├── simulador.ts              # Motor económico, demografía, JSON e informe TXT
    │   ├── protocol.ts               # Tipos compartidos del protocolo WebSocket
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

---

## Cómo usar el ordenador del profesor como servidor en el aula

Para que los alumnos se conecten desde sus portátiles, Chromebooks, tablets o móviles y jueguen en tiempo real al **Simulador de Mercado Inmobiliario**, **todos los dispositivos deben estar conectados a la misma red local (Wi-Fi o cable del centro)**.

### 1. Arranca el servidor en el ordenador del profesor
Ejecuta el proyecto en modo producción (recomendado) o con `npm run dev`. Deja la ventana de la terminal abierta durante toda la sesión.

### 2. Obtén la dirección IP local del ordenador del profesor

- **Windows:**
  ```cmd
  ipconfig
  ```
  Busca la línea **Dirección IPv4** del adaptador activo (por ejemplo, `192.168.1.45` o `10.0.2.15`).
- **Linux:**
  ```bash
  hostname -I
  ```
- **macOS:**
  ```bash
  ipconfig getifaddr en0
  ```
  *(Si usas adaptador de red por cable en lugar de Wi-Fi, prueba con `en1` o consúltalo en Ajustes del Sistema → Red).*

### 3. Permite el puerto `3000` (TCP) en el firewall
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

### 4. Crea la sala desde el equipo del profesor
1. Abre `http://localhost:3000` en el navegador del profesor (y proyéctalo en la pizarra).
2. Pulsa **«🖥️ Modo Servidor (Profesor)»**.
3. Se creará automáticamente una sala con un **código de 4 caracteres** (por ejemplo, `K7MP`).
4. Configura si lo deseas la **duración por turno** (por defecto 3 minutos) y mantén activada la opción de **bloquear y pasar turno automáticamente** al agotarse el tiempo.

### 5. Conecta a los alumnos (Modo Cliente)
Los alumnos pueden entrar de dos formas usando la IP local del profesor:

1. **Manualmente:** abrir `http://<IP-DEL-PROFESOR>:3000` (ejemplo: `http://192.168.1.45:3000`), pulsar **«📱 Modo Cliente (Alumno)»**, introducir el **código de sala** y escribir el **nombre único** de su empresa.
2. **Con enlace directo:** compartir el enlace con el formato:
   ```text
   http://<IP-DEL-PROFESOR>:3000/?modo=cliente&sala=<CODIGO>
   ```
   *(Ejemplo: `http://192.168.1.45:3000/?modo=cliente&sala=K7MP`). Ten en cuenta que el botón «Copiar enlace directo» usa la dirección desde la que abrió la página el profesor: si entraste con `http://localhost:3000`, sustituye `localhost` por tu IP local antes de compartirlo, o abre el navegador del profesor directamente en `http://<IP-DEL-PROFESOR>:3000`.*

### 6. Desarrollo de la partida y cierre
1. Según se conectan los grupos, sus empresas aparecen en tiempo real en la pantalla del profesor (puedes retirar alguna si hace falta antes de empezar).
2. Cuando toda la clase esté lista, pulsa **«🔒 Bloquear sala y comenzar simulación»**. Desde ese momento no podrá unirse ninguna empresa nueva.
3. En cada turno, tanto el servidor como los clientes muestran el mismo resumen general del mercado y el temporizador sincronizado. Los alumnos solo ven y envían los datos (`Baja`, `Media`, `Alta`) de su propia empresa; sus decisiones permanecen ocultas para el resto hasta que se resuelve el turno.
4. Al agotarse el tiempo reglamentario, el servidor **bloquea la introducción de valores** inmediatamente y avanza automáticamente al siguiente turno (también puedes pausar, añadir/quitar 30 segundos o pulsar **«Resolver ahora»**).
5. Al terminar la simulación (20 turnos o quiebra de todas las empresas), descarga desde el modo Servidor el **Informe Final (`.txt`)** y/o el guardado (`.json`).

---

## Notas y solución de problemas

- **Los alumnos no cargan la página:** comprueba que están en la misma red Wi-Fi/LAN, que usas la IP correcta del profesor (`http://`, no `https://`), que el firewall permite el puerto `3000/TCP` y que el punto de acceso Wi-Fi no tiene activado el *aislamiento de clientes* (AP isolation).
- **Si usas un enlace de vista previa con `http://localhost:3000` en el proyector:** abre `http://<IP-DEL-PROFESOR>:3000` también en el navegador del profesor para que el botón de copiar enlace incluya automáticamente la IP accesible desde el aula.
- **Estado en memoria:** las salas en tiempo real viven en la memoria del servidor mientras esté encendido. Si cierras la terminal o reinicias el proceso, las salas activas se pierden; utiliza el botón **Guardar** en el modo Servidor si quieres conservar una copia `.json`.
- **No cierres la pestaña del profesor** durante la partida: la sesión de control del anfitrión se guarda únicamente en la memoria de esa pestaña.
- **Reconexión de alumnos:** si un alumno pierde momentáneamente el Wi-Fi, su cliente intenta reconectarse automáticamente y recuperar su empresa aunque la admisión ya esté cerrada (sin cerrar la pestaña).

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

[Descargar las releases en GitHub](https://github.com/sergiocasadolopez/Juegos-educativos/releases)