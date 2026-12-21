# Changelog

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
