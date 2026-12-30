# Ideas de aplicaciones reutilizables

Lista de propuestas para ampliar **Juegos Educativos** con actividades adaptables a múltiples asignaturas (**Lengua, Matemáticas, Inglés, Geografía, Historia, Física, Química y Filosofía**).

Todas están pensadas para compartir la misma base del proyecto: **Profesor (Servidor)** en el proyector, **Alumno (Cliente)** desde móvil o portátil con código QR, **paquetes de contenido `.json` / `.csv` intercambiables** (para reutilizar la app en distintas materias) y exportación de resultados en **`.csv` / `.txt`**.

---

## Resumen rápido (lista de seguimiento)

- [x] **Mercado Inmobiliario** *(ya implementada)*
- [x] **Ecosistema Pesquero** *(ya implementada)*
- [x] **Aventura de Rol** *(ya implementada)*
- [ ] **1. Tribunal / Juicio de Ideas**
- [x] **2. Sala de Escape (Escape Room Modular)** *(ya implementada)*
- [x] **3. Subasta del Conocimiento** *(ya implementada)*
- [x] **4. Línea de Orden y Conexiones (Clasificador en Vivo)** *(ya implementada)*
- [ ] **5. Detective de Errores ("Encuentra el Fallo")**
- [ ] **6. Apuesta de Confianza (Sondeo Estratégico)**
- [ ] **7. Mapa / Lienzo Colaborativo de Pistas**

---

## Detalle de las ideas pendientes

### [ ] 1. Tribunal / Juicio de Ideas
- **Estado:** Pendiente
- **Mecánica:** Los equipos se reparten roles (*Defensa*, *Acusación* y *Jurado*) y reciben evidencias, textos o datos en cada ronda. Votan veredictos, presentan argumentos cortos y el profesor pausa para debatir antes de dictar sentencia.
- **Reutilización por asignatura:**
  - **Filosofía / Historia:** juzgar un dilema ético, a un personaje histórico o una decisión política.
  - **Lengua / Inglés:** defender interpretaciones literarias o debatir un tema con vocabulario obligatorio.
  - **Física / Química / Matemáticas:** evaluar si una demostración, experimento o titular científico es correcto o esconde un error.
  - **Geografía:** decidir el modelo energético o urbano más sostenible para un territorio.
- **Paquete reutilizable:** archivo `.json` con caso, roles, pruebas por ronda y criterios de evaluación.

### [x] 2. Sala de Escape (Escape Room Modular)
- **Estado:** Implementada (`src/escape/`, `src/components/escape/`, WebSocket `/ws-escape`)
- **Mecánica:** Cadena de **2 a 20 candados** con **8 tipos de prueba** (código, palabra clave, cálculo numérico, opción múltiple, selección múltiple, completar huecos, secuencia y conexiones). Cada equipo avanza a su ritmo con **cuenta atrás individual** mientras el profesor sigue un mapa de progreso en vivo, envía avisos o desbloquea ayudas; los fallos y pistas **descuentan tiempo de inmediato** al temporizador.
- **Reutilización por asignatura:**
  - **Matemáticas / Física / Química:** cada candado se abre con un cálculo, un balanceo de ecuaciones o una ley aplicada.
  - **Historia / Geografía:** fechas clave, coordenadas, mapas o fuentes históricas.
  - **Lengua / Inglés:** gramática, sintaxis, figuras retóricas o comprensión lectora.
  - **Filosofía:** relacionar autores, conceptos y silogismos.
- **Paquete reutilizable:** editor visual + archivo `.json` con candados, soluciones, pistas opcionales e imágenes.

### [x] 3. Subasta del Conocimiento
- **Estado:** Implementada (`src/subasta/`, `src/components/subasta/`, WebSocket `/ws-subasta`)
- **Mecánica:** Cada equipo empieza con un presupuesto y puja en tiempo real por *pistas*, *conceptos*, *fórmulas* o *preguntas* antes de conocer su dificultad exacta. Después deben resolver lo que compraron (o asumir una penalización). Gana quien gestiona mejor sus recursos y acierta más.
- **Reutilización por asignatura:**
  - **Matemáticas / Física / Química:** pujar por datos o fórmulas para resolver un problema complejo con el menor gasto.
  - **Lengua / Inglés:** comprar palabras o conectores clave para construir la mejor frase, redacción o traducción.
  - **Historia / Geografía:** pujar por fuentes primarias o pistas cartográficas para identificar un proceso o lugar.
  - **Filosofía:** comprar argumentos para desmontar una falacia o sostener una tesis.
- **Paquete reutilizable:** archivo `.json` / `.csv` con lotes subastables, pistas, retos y puntuaciones.

### [x] 4. Línea de Orden y Conexiones (Clasificador en Vivo)
- **Estado:** Implementada (`src/orden/`, `src/components/orden/`, WebSocket `/ws-orden`)
- **Mecánica:** El proyector muestra un reto y cada equipo arrastra tarjetas desde su móvil para **ordenar una secuencia**, **clasificar en categorías** o **conectar causa–efecto**. Al cerrar la ronda, el profesor superpone las respuestas de toda la clase para detectar errores comunes al instante.
- **Reutilización por asignatura:**
  - **Historia:** ordenar acontecimientos y causas/consecuencias.
  - **Geografía:** clasificar climas, relieves, sectores económicos o países.
  - **Lengua / Inglés:** ordenar párrafos, tiempos verbales, análisis morfológico o estructuras argumentativas.
  - **Química / Física / Matemáticas:** ordenar pasos de un problema, propiedades periódicas, estados de la materia o jerarquía de operaciones.
  - **Filosofía:** situar corrientes, etapas y relaciones entre autores.
- **Paquete reutilizable:** archivo `.json` / `.csv` con tarjetas, categorías y orden o pares correctos.

### [ ] 5. Detective de Errores ("Encuentra el Fallo")
- **Estado:** Pendiente
- **Mecánica:** Los alumnos reciben un documento corto (una solución, una traducción, un párrafo histórico, una noticia o un silogismo) que esconde **3 errores sutiles**. Tienen que marcar exactamente dónde están y elegir por qué fallan antes de que se acabe el tiempo.
- **Reutilización por asignatura:**
  - **Matemáticas / Física / Química:** detectar el paso exacto con un error de signo, unidad o estequiometría.
  - **Lengua / Inglés:** localizar faltas, incoherencias, *false friends* o errores gramaticales.
  - **Historia / Geografía:** detectar anacronismos, datos manipulados o conclusiones erróneas en un mapa o gráfico.
  - **Filosofía:** cazar falacias lógicas y contradicciones en un discurso.
- **Paquete reutilizable:** archivo `.json` con fragmentos de texto/pasos, ubicación de errores, tipo de fallo y explicación.

### [ ] 6. Apuesta de Confianza (Sondeo Estratégico)
- **Estado:** Pendiente
- **Mecánica:** Cuestionario rápido en el que el alumno **reparte puntos según lo seguro que está** (ej. 100 % a una opción o repartir entre dos si duda). Si duda con criterio pierde menos; si falla estando muy seguro, pierde más. Incluye gráfica de calibración (*acierto vs. seguridad*) en el proyector para detectar ideas previas y errores seguros.
- **Reutilización por asignatura:** sirve de forma idéntica para las **8 asignaturas** mediante bancos de preguntas con explicación breve.
- **Paquete reutilizable:** archivo `.json` / `.csv` con preguntas, opciones, respuesta correcta y explicación para el debate.

### [ ] 7. Mapa / Lienzo Colaborativo de Pistas
- **Estado:** Pendiente
- **Mecánica:** Una imagen o diagrama de fondo (un mapa mudo, un plano cartesiano, una tabla periódica, un circuito, una línea del tiempo o un esquema filosófico) donde todos los equipos colocan **marcadores con respuesta** desde el móvil. El profesor desvela la zona correcta y muestra en el proyector un *mapa de calor* de los aciertos de la clase.
- **Reutilización por asignatura:**
  - **Geografía / Historia:** ubicar ríos, capitales, batallas o rutas comerciales.
  - **Física / Química:** señalar fuerzas en un diagrama, partes de un aparato o grupos en la tabla periódica.
  - **Matemáticas:** marcar puntos, raíces, pendientes o regiones en una gráfica.
  - **Lengua / Inglés / Filosofía:** ubicar conceptos en ejes (ej. *racionalismo vs. empirismo*, registros lingüísticos o categorías en un texto).
- **Paquete reutilizable:** archivo `.json` + imagen de fondo con coordenadas objetivo y tolerancia de acierto.

---

## Ideas futuras (plantilla para añadir más)

```markdown
### [ ] Nombre de la idea
- **Estado:** Pendiente
- **Mecánica:** ...
- **Reutilización por asignatura:** ...
- **Paquete reutilizable:** ...
```

---

## Requisito transversal recomendado

Para que cualquiera de estas aplicaciones se reutilice de verdad entre departamentos, conviene incluir desde el principio:

- **Creador visual + importación/exportación `.json` (y `.csv` cuando aplique)**, similar al editor de historias de *Aventura de Rol*.
- **Modo proyector de alto contraste** y **pausa pedagógica** entre rondas, como en *Ecosistema Pesquero*.
- **Exportación de resultados `.csv` y `.txt`** al finalizar la sesión.
