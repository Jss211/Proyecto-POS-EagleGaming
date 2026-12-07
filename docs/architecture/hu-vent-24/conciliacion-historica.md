# VENT-24 · Conciliación histórica de fechas

**Conciliación histórica resuelta para la captura auditada.** En `ixniekgyypunwpsuotbl`, el propietario ejecutó manualmente el diagnóstico VENT-24 bajo READ ONLY. Informó `hay_ventas = false`, `hay_turnos = false`, `hay_turnos_abiertos = false` y `hay_turnos_con_cierre = false`. Por tanto, `sales` y `cash_register_shifts` estaban vacías en esa captura. No hay filas que conciliar mientras se mantenga acreditado ese estado.

Se confirmaron `timestamp(3) without time zone` para `sales.createdAt`, `cash_register_shifts.openedAt` y `closedAt`, y UTC para la sesión auditada. Se conserva el contrato de UTC explícito para futuras escrituras. Los ceros de la ventana del 17/11/2026 siguen siendo un antecedente acotado. Ninguno de estos resultados acredita la zona de un escritor histórico ni el estado de otras tablas.

## Inventario y matriz de escritores

El alcance es la procedencia de las fechas que usa el POS. Se revisaron las vías de escritura y lectura locales, el DDL de Prisma, los SQL de instalación y de prueba, los productores DEMO, los scripts de paquetes y el historial Git local de adaptadores y backend. Se excluyeron credenciales, respaldos y entornos desplegados. El inventario previo detalla además la nulabilidad y los tipos locales por columna. [Inventario de tipos y contratos](../hu-vent-23/compatibilidad-timestamps.md)

| Escritor o vía | Base de tiempo demostrable en local | Qué acredita sobre el original |
|---|---|---|
| HU-SALES-01, definición antigua de Ventas | `sales.createdAt TIMESTAMPTZ DEFAULT now()` captura un instante cuando se omite la fecha. La presentación de ese instante depende de la sesión. | No se acreditó que se instalara allí ni cómo se transformaron posibles instantes antiguos a `timestamp(3)`. [SQL legado](../hu-sales-01/01-sales-tables.sql) |
| Prisma, defaults de Ventas, apertura de Caja, Kardex, productos y perfiles | `CURRENT_TIMESTAMP` produce un instante. Su asignación a `timestamp` sin zona guarda la hora de pared de la sesión. Con UTC almacena UTC; con Lima almacena hora de Lima. Un valor explícito puede saltarse el default. `@updatedAt` es del cliente Prisma. | El esquema permite esta vía, pero no prueba qué cliente o zona creó cada fila. El punto de entrada Express sólo usa la conexión general para salud. Billing lee las ventas para su flujo separado. [DDL sintético generado por Prisma](../hu-vent-02/pruebas/base-prisma.sql) |
| Venta REAL, `confirm_sale` | UTC explícito mediante `clock_timestamp() AT TIME ZONE 'UTC'`. La venta y su salida de Kardex comparten marca; el recibo JSON emite `Z`. | Contrato futuro preparado. El adaptador envía IDs, cantidades e importes, sin fecha del navegador. No hay evidencia de esta vía como escritora del histórico del original. [Ventas](../hu-vent-02/instalacion-ventas.sql) |
| Caja REAL, `open_cash_shift` y `close_cash_shift` | UTC explícito en el servidor, y `Z` para la respuesta. El adaptador envía el monto e ID de turno según corresponda, sin fecha del navegador. VENT-04 es una propuesta que documenta UTC. | La propuesta no acredita una apertura histórica. El instalador vigente mantiene cerradas las escrituras de Caja. [Caja](../hu-vent-05/instalacion-caja.sql) · [Propuesta](../hu-vent-04/propuesta-caja.sql) |
| Inventario y Productos del SQL local | Las entradas y los cambios de estado/edición usan UTC explícito. El alta SQL fija `TimeZone = 'UTC'` al convertir el instante de `statement_timestamp()`. Las versiones de Productos preservan el avance monotónico con la versión anterior. | La semántica se desprende de las definiciones locales. Por sí mismas no acreditan el cuerpo desplegado ni clasifican timestamps de Ventas o Caja. [Entradas](../hu-inv-01/entradas.sql) · [Alta de Productos](../hu-prod-02/migracion.sql) · [Edición y estado](../hu-prod-02/edicion-productos.sql) |
| Auth local, marcas de `profiles` | El trigger usa `now()` para las asignaciones históricas de ejemplo; verificar el tipo y la configuración aplicables si se usan como referencia. | Las fechas de perfiles no identifican la zona de los escritores de Ventas o Caja. [Trigger de Auth](../hu-prod-02/migracion.sql) |
| Ventas, Caja y Facturación DEMO | `toISOString()` y persistencia en navegador. La numeración DEMO puede usar la fecha UTC del navegador. | Los datos DEMO no prueban la procedencia de filas del Supabase original. |
| Fixtures, importaciones, jobs y otros clientes | Fixtures locales con literales o defaults. No se encontró un importador operativo de Ventas/Caja que fije Lima en el código revisado. Los cambios locales del paquete preservan las fechas existentes. | La existencia, versiones, defaults, `TimeZone` de sesión y reglas de parseo de escritores externos o importaciones históricas siguen sin verificar. |

## Lecturas y riesgos confirmados

- Historial usa días de Lima y traduce sus límites a UTC. Incluye el inicio y excluye el límite siguiente. Dashboard filtra con el mismo contrato y agrupa convirtiendo la marca UTC a Lima. En el ejemplo, `2026-11-17 04:59:59.999Z` todavía pertenece al 16 en Lima y `05:00:00Z` ya pertenece al 17.
- Caja devuelve la apertura histórica con sufijo `Z` y compara contra un cierre UTC nuevo. Si la apertura se guardó en hora de Lima y se interpreta como UTC, la apertura aparenta haber ocurrido cinco horas antes y la duración calculada aumenta en esa diferencia. La conciliación de efectivo agrupa por ID de turno, por lo que la medianoche no corta sus ventas.
- Dos filas con la misma marca sin zona pueden representar instantes y días distintos. Los recuentos de una ventana, el tipo SQL y la sesión de auditoría son insuficientes para distinguir esos casos.

## Evidencia mínima pendiente y estrategia de conservación

1. Conservar la evidencia del [diagnóstico de presencia](diagnostico-presencia-historica.sql) reportado. Repetirlo solo con autorización de lectura en la ventana de instalación, tras contener escritores concurrentes. Devuelve cuatro booleanos y usa `row_security = off` para fallar antes de entregar falsos negativos por RLS. Un error, timeout o acceso parcial es inconcluso.
2. Si aparecen ventas o turnos, reabrir la conciliación. Identificar productores y periodos y contrastar las cohortes con evidencia independiente con offset. Priorizar ventas cercanas a medianoche y turnos todavía abiertos. Usar el [catálogo](../hu-vent-23/diagnostico-timestamps-catalogo.sql) y, solo si hace falta y está autorizado, el [agregado de medianoche](../hu-vent-23/diagnostico-timestamps-agregados.sql).
3. Mantener la verificación de UTC para futuras escrituras, incluidos cuerpos de RPC, defaults, triggers y otros clientes que puedan escribir. Verificar los límites de Lima en lectura. La sesión observada no sustituye la comprobación de la zona de cada productor.

| Evidencia | Estrategia sin modificar filas |
|---|---|
| UTC uniforme y verificado | Conservar las marcas y usar las lecturas actuales. |
| Lima uniforme en un conjunto verificable | Diseñar una adaptación de lectura con la zona demostrada. Antes de habilitar nuevas escrituras UTC, definir cómo distinguir ambos conjuntos y cómo tratar los turnos antiguos todavía abiertos. Requiere revisión independiente. |
| Mezcla con procedencia demostrable por cohorte | Interpretar cada cohorte al leer, mediante un discriminador fiable e independiente de la hora guardada. Comparar los filtros, índices y totales con casos de borde antes de aprobar el cambio. |
| Mezcla o procedencia sin demostrar | Mantener el bloqueo. La estrategia condicional carece de una base fiable para clasificar esas filas. |

VENT-24 conserva las fechas y los controles de escritura. No requiere una migración temporal mientras la ausencia de filas siga acreditada. La instalación completa permanece bloqueada por catálogo, consumidores y recuperación. [Estado final del paquete](../hu-vent-23/manifiesto-destino.md)

## Pruebas locales

El [ensayo sintético](ensayo-conciliacion-sintetica.sql) pasó las ocho comprobaciones en PostgreSQL 17.12, tanto con sesión UTC como con sesión `America/Lima`. Cubre bordes de Historial, agrupación Lima de Dashboard, un turno que cruza medianoche, la diferencia de cinco horas, una mezcla con marcas físicas iguales, las cohortes verificadas, una procedencia desconocida y un historial vacío. El diagnóstico de presencia se probó sustituyendo las tablas por CTE sintéticas en tres escenarios: base vacía, ventas y turnos presentes, y solo turnos cerrados. Se usaron consultas de solo lectura, sin migraciones.
