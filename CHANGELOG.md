# Changelog

## v1.1.0

Actualización integral de la colección **Juegos Educativos** hasta las **6 aplicaciones** en red de aula y práctica local, lista para sincronización con GitHub.

### Novedades principales

- **Sala de Escape (Escape Room Modular)** (`/ws-escape`)
  - Cadenas de **2 a 20 candados** con **8 mecánicas**: código, palabra clave, cálculo numérico (con coma/punto decimal y tolerancia), opción múltiple, selección múltiple, completar huecos con sinónimos, secuencia y conexiones.
  - **Temporizador en cuenta atrás con penalizaciones inmediatas**: tanto en el modo de práctica local como por equipo en el modo multijugador, cada fallo o pista **resta tiempo al instante** al reloj con aviso visual (`-Xs`) y cierre automático en «Tiempo agotado» al llegar a `00:00`.
  - Panel de profesor con QR, modo proyector, mapa de progreso en directo (con tiempo restante y descuento acumulado por equipo), avisos instantáneos, pista gratuita, desbloqueo manual y exportación `.csv` / `.txt` / `.json`.

- **Subasta del Conocimiento** (`/ws-subasta`)
  - Puja a ciegas simultánea sobre todos los lotes de cada ronda (modos *ocultar identidad* y *ocultar precio e identidad*) con reserva y liberación automática de presupuesto.
  - 8 tipos de reto (7 autocorregibles + defensa/respuesta manual evaluada por el profesor), modificación retroactiva con recálculo de caja/rentabilidad y **4 clasificaciones** (dinero, aciertos, rentabilidad media y ranking global).
  - Editor visual e importación/exportación `.json`/`.csv`, 3 paquetes incluidos y exportación de resultados `.csv` y `.txt`.

- **Aventura de Rol** (`/ws-rpg`) y **Línea de Orden y Conexiones** (`/ws-orden`)
  - Aventura cooperativa por equipos sobre historias ramificadas `.json`, roles y poderes, mapa en vivo, chat de equipo, minijuegos de silencio, editor visual y modo demo.
  - Dinámica multiasignatura con 4 mecánicas (incluyendo línea temporal real con tramos ≤ 50 años), superposición en el proyector, editor `.json`/`.csv` y práctica local.

- **Documentación, metadatos y pruebas**
  - Scripts `npm test` y `npm run test:coverage` añadidos a `package.json`.
  - **54/54 pruebas unitarias** superadas entre los 6 módulos (`inmobiliario`, `pesca`, `rol`, `orden`, `escape` y `subasta`).
  - Sincronización de `README.md`, `IDEAS.md`, `metadata.json` e `index.html`.

---

## v1.0.0

Primera publicación estable de la aplicación web **Juegos Educativos** (React + TypeScript + Vite + Tailwind CSS + Express + WebSocket).

### Novedades principales

- **Simulador de Mercado Inmobiliario (Red de aula Profesor/Alumno)**
  - Separación completa en **Profesor (Servidor)**, **Alumno (Cliente)** y **Modo Local (1 pantalla)**.
  - **Código QR en la sala de espera** con detección automática de IPs LAN (`/api/network-info`) y selector de interfaz cuando hay varias redes.
  - **Resolución automática del turno** cuando todas las empresas activas han confirmado su decisión (configurable).
  - **Recuperación automática tras recargar la pestaña** para profesor y alumnos mediante cookies `HttpOnly` gestionadas por el servidor.
  - **Aviso visual y sonoro en los últimos 10 segundos** y al cerrar/resolver turno (con control para silenciar en el proyector).
  - **Retroalimentación de 1 línea** para el alumnado tras cada turno resuelto, manteniendo la vista minimalista para 4.º de ESO.
  - Bloqueo de admisión al iniciar la partida y bloqueo estricto de decisiones al finalizar el temporizador.

- **Mejoras del motor económico y demográfico**
  - Corrección del colapso demográfico artificial por asimetría emancipación/defunciones y trampa de `demanda_vivienda == 0`.
  - Competencia por gamas (`Baja`, `Media`, `Alta`), sustitución parcial entre gamas adyacentes, techo realista de precios y prioridad de obra nueva frente a stock antiguo.
  - IPC moderado conectado a la actividad real del mercado.
  - Exportación de informe `.txt` completo con resumen macroeconómico, estadístico (HHI, gamas, hitos), pirámide comparativa, cronología y dos bloques CSV (`CSV_MERCADO_TURNOS` y `CSV_EMPRESAS_TURNOS`).

- **Simulador de Ecosistema Pesquero**
  - Se mantienen intactas sus mecánicas biológicas y económicas (12 meses, crecimiento logístico, efecto Allee, captura de Baranov, 3 escenarios, crédito y rescate).

- **Rediseño visual completo**
  - Nueva interfaz moderna, clara y responsive en el menú principal, ambos simuladores y todas las gráficas.
