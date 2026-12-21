# Juegos Educativos

Colección de simuladores económicos y de gestión en Python con interfaz gráfica (Tkinter) orientados a entornos educativos.

Actualmente, el proyecto incluye dos simuladores independientes organizados en paquetes modulares dentro de `src/`, separando **configuración**, **motor de simulación**, **interfaz de usuario (IU)** y **ejecución principal**.

---

## Estructura del proyecto

```text
Juegos-educativos/
├── LICENSE
├── README.md
└── src/
    ├── Simulador_inmobiliario/
    │   ├── __init__.py
    │   ├── config.py       # Parámetros macroeconómicos, demográficos y de interfaz
    │   ├── simulador.py    # Motor, empresas y persistencia de partidas
    │   ├── graficas.py     # Gráficas finales de capital y demografía
    │   ├── ui.py           # Interfaz Tkinter, gráficas en Canvas y temporizador
    │   └── main.py         # Punto de entrada principal
    └── juego_pesca/
        ├── __init__.py
        ├── config.py       # Parámetros del ecosistema, economía, calendario e IU
        ├── simulador.py    # Alumno y SimuladorPesca
        ├── ui.py           # Interfaz Tkinter (AplicacionGUI) con Matplotlib/Seaborn
        └── main.py         # Punto de entrada principal
```

---

## Simuladores incluidos

### 1. Simulador de Mercado Inmobiliario (`src/Simulador_inmobiliario`)
Simulación por turnos quinquenales (hasta 20 turnos / 100 años desde 2025) donde distintos equipos gestionan empresas constructoras.

- **Modelo demográfico y de mercado**: Calcula la demanda neta de vivienda a partir de cohortes de edad, natalidad, defunciones y demanda insatisfecha acumulada.
- **Variables macroeconómicas**: Evolución dinámica del IPC, poder adquisitivo, costes por calidad (`Baja`, `Media`, `Alta`) y eventos aleatorios de mercado (incluyendo un impuesto de lujo en la mitad de la partida).
- **Gestión financiera**: Control de stock remanente con costes de IBI y mantenimiento, financiación automática mediante préstamos bancarios ante falta de liquidez y declaración de quiebra tras 2 turnos consecutivos con capital negativo.
- **Interfaz y utilidades**:
  - Ventanas independientes para el IPC, la rentabilidad y la pirámide demográfica, además de un temporizador configurable para el aula.
  - Guardado y carga de partidas en formato JSON (`GestorPartidas`).
  - Pantalla de ranking final, gráficos de capital y demografía exportados a PNG y exportación de informe académico en texto plano (`.txt`).

### 2. Simulador de Pesca Escolar (`src/juego_pesca`)
Simulación mensual a lo largo de un año escolar (septiembre a agosto) centrada en la sostenibilidad de un ecosistema marino y la competencia económica entre flotas.

- **Modelo biológico**: Evolución de la población de peces mediante crecimiento logístico con capacidad de carga máxima (`K = 250.000`), tasas de reproducción estacionales y ajuste automático por sobrepesca extrema.
- **Mercado dinámico**: Cálculo del precio de alquiler de barcos según demanda previa y precio de venta del pescado según estacionalidad y escasez.
- **Interfaz y utilidades**:
  - Gráfica integrada en tiempo real con Matplotlib y Seaborn mostrando la población frente a los umbrales de capacidad máxima y peligro.
  - Consola de resultados mensuales y ranking actualizado de capital por equipo.

---

## Requisitos

- **Python 3** con soporte para **Tkinter** (incluido habitualmente en la instalación estándar de Python en Windows).
- Para el **Simulador de Mercado Inmobiliario**: requiere además `matplotlib` para generar los gráficos finales.
- Para el **Simulador de Pesca Escolar**: requiere además `matplotlib` y `seaborn`:

```bash
pip install matplotlib seaborn
```

---

## Ejecución

Desde la raíz del repositorio:

### Simulador de Mercado Inmobiliario
```bash
python src/Simulador_inmobiliario/main.py
```
o bien como módulo:
```bash
python -m src.Simulador_inmobiliario.main
```

### Simulador de Pesca Escolar
```bash
python src/juego_pesca/main.py
```
o bien como módulo:
```bash
python -m src.juego_pesca.main
```

---

## Licencia

Este proyecto se distribuye bajo la licencia **GNU Affero General Public License v3.0 (AGPL-3.0)**. Consulta el archivo `LICENSE` para más detalles.

## Releases

[Descargar las releases en GitHub](https://github.com/sergiocasadolopez/Juegos-educativos/releases)