# Compatibilidad temporal del destino VENT-23

**Veredicto: BLOQUEADO.** Destino previsto para revisión autorizada: `ixniekgyypunwpsuotbl`. El contrato local es UTC guardado en columnas sin zona y presentación en Lima. Se conoce el tipo general informado del original. Faltan el cotejo por columna y la procedencia de las marcas históricas. Las comprobaciones de esta fase son locales.

## Campos y contratos locales

En el [DDL de Prisma](../hu-vent-02/pruebas/base-prisma.sql), todos los campos de la tabla siguiente son `timestamp(3) without time zone`. Verificar tipos, precisión, nulabilidad y defaults en el original.

| Campo | Default local | Uso y escritor local |
|---|---|---|
| `sales.createdAt` | `CURRENT_TIMESTAMP` | [Ventas](../hu-vent-02/instalacion-ventas.sql) escribe explícitamente UTC con precisión de milisegundos, sin usar el default. El recibo JSON agrega `Z`. [Historial](../hu-vent-09/instalacion-historial.sql) usa límites de Lima convertidos a UTC y compara con un intervalo semiabierto. [Dashboard](../hu-vent-10/instalacion-indicadores.sql) usa los mismos límites y agrupa convirtiendo UTC a Lima. |
| `cash_register_shifts.openedAt`, `closedAt` | `CURRENT_TIMESTAMP` para apertura; cierre nullable y sin default | [Caja](../hu-vent-05/instalacion-caja.sql) escribe UTC explícito en ambas operaciones y devuelve `Z`. La lectura de turno vuelve a etiquetar `openedAt` como UTC. El cierre comprueba que el nuevo timestamp no preceda a la apertura. Calcula el efectivo por ID de turno, sin filtro por día calendario. |
| `inventory_movements.createdAt` | `CURRENT_TIMESTAMP` | Ventas usa el mismo sello UTC explícito para la venta y el movimiento. [Entradas](../hu-inv-01/entradas.sql) escribe con `AT TIME ZONE 'UTC'`. |
| `products.createdAt`, `updatedAt` | `CURRENT_TIMESTAMP` para creación; sin default SQL para actualización | `@updatedAt` pertenece a Prisma. El registro SQL obtiene `statement_timestamp()` y fija la zona de sesión de la función en UTC. Edición y Estado comparan la versión anterior y avanzan con `greatest(updatedAt + 1 ms, UTC)`, al igual que las escrituras de stock. Una marca anterior adelantada puede seguir influyendo en nuevas versiones. |
| `profiles.createdAt`, `updatedAt` | `CURRENT_TIMESTAMP` para creación; sin default SQL para actualización | El [trigger local de Auth](../hu-prod-02/migracion.sql) muestra asignaciones con `now()`. Revisar su conversión y configuración efectiva si se usan estas fechas como evidencia histórica. Las RPC del POS autorizan por identidad y rol, sin comparar estas marcas. |

`sale_items` carece de campo de fecha. El contrato `sales_private.requests` conserva `receipt.createdAt` como parte del JSON del recibo y carece de una columna de fecha independiente. Los parámetros de fecha de Historial y Dashboard representan días de Lima. El frontend presenta las marcas de venta con la zona `America/Lima` y exige sufijo `Z` en los contratos de timestamps de Ventas y Caja.

## Evidencia de escritores históricos

- El [SQL legado HU-SALES-01](../hu-sales-01/01-sales-tables.sql) define `sales.createdAt` como `TIMESTAMPTZ DEFAULT now()`. Ese tipo representa un instante. Si el original pasó a una columna sin zona, falta verificar cómo se hizo la conversión y qué productores escribieron después. El repositorio no demuestra que se haya ejecutado el SQL legado en el original.
- Los defaults de Prisma pueden operar sobre una sesión no UTC. En PostgreSQL, `CURRENT_TIMESTAMP` y `now()` producen un `timestamptz`. Al asignarlo a `timestamp without time zone`, la hora de pared guardada depende del ajuste `TimeZone` de esa sesión. El default actual y la zona de la sesión de auditoría no acreditan su valor histórico.
- La [propuesta antigua de Caja](../hu-vent-04/propuesta-caja.sql) describe escribir UTC, pero carece de una implementación ejecutable. La búsqueda local de escritores de Ventas y Caja encontró los instaladores definitivos, además de productores DEMO con `toISOString()` sobre almacenamiento local. Los DEMO no aportan evidencia de la base original. No se identificó localmente un escritor histórico de producción que forzara Lima de manera explícita. Quedan pendientes versiones desplegadas, triggers efectivos, jobs, importaciones y clientes externos.

## Consultas preparadas

- [Catálogo](diagnostico-timestamps-catalogo.sql) devuelve tipo, precisión, default, configuración de zona actual, configuración por ámbito y huellas de los escritores candidatos. Las pistas de texto y los triggers asociados ayudan a seleccionar definiciones para revisión humana. La búsqueda puede omitir SQL dinámico y clientes externos. El catálogo carece de un historial de la configuración de cada sesión.
- [Agregados de medianoche](diagnostico-timestamps-agregados.sql) requiere autorización de datos. Elegir una fecha representativa con un evento de referencia verificable de forma independiente. Devuelve solo recuentos durante 15 minutos a cada lado de la medianoche y turnos cerrados con apertura anterior y cierre igual o posterior al corte, bajo dos hipótesis de almacenamiento. No devuelve IDs, cajeros, clientes, folios, importes ni filas. Ante tipos distintos, devuelve recuentos nulos. `row_security = off` hace abortar si RLS filtraría la consulta. Un timeout, un error de permisos o la ausencia de datos son resultados inconclusos.
- [Ensayo sintético](ensayo-timestamps-sintetico.sql) verifica los límites y el contrato con valores literales. Para la fecha de ejemplo, la medianoche de Lima es `05:00:00Z`; `04:59:59.999Z` aún pertenece al día anterior. El inicio se incluye y la medianoche siguiente se excluye. El turno sintético de 15 minutos cruza esa frontera.

La distribución de recuentos por sí sola no distingue las hipótesis. Para confirmarlas, cotejar con evidencia autorizada que tenga offset verificable, por ejemplo un recibo o registro de evento fechado por una fuente independiente. Hacer que el operador compare conteos de coincidencias, sin compartir el identificador. Cubrir más de un escritor y periodos antes y después de cambios o importaciones. Si solo hay marcas sin offset, mantener el bloqueo.

## Matriz de compatibilidad

| Escenario confirmado | Impacto | Decisión antes de activar |
|---|---|---|
| `timestamp(3)` sin zona, UTC uniforme | Compatible con los predicados, etiquetas `Z`, agrupación Lima y duración de turnos, si el resto del catálogo coincide. | Conservar marcas existentes y verificar que futuros escritores sean explícitos o tengan una zona controlada. |
| `timestamp` sin zona con horas de Lima | Historial y Dashboard ubicarían parte de las ventas en el día equivocado. Caja mostraría aperturas desplazadas y un turno histórico todavía abierto se compararía contra un cierre nuevo en otra base. La agregación del efectivo por ID no cambia por la medianoche. | Diseñar una adaptación de lectura para interpretar Lima en las cohortes verificadas y definir cómo coexistirá con futuras escrituras UTC y turnos abiertos. Tratarlo como cambio separado. |
| `timestamptz` para alguna columna operativa | El tipo conserva instantes, pero los preflight actuales de Ventas, Caja e Historial exigen columnas sin zona donde corresponde. Las comparaciones y la serialización deben usar instantes explícitos. | Revisar instaladores y contratos para usar límites `timestamptz` y emitir UTC explícito. No convertir columnas de forma automática. |
| Mezcla de UTC, Lima u otras zonas, o procedencia desconocida | Dos filas con el mismo valor sin zona pueden representar instantes distintos. Las etiquetas `Z` y los cierres entre escritores pueden producir errores silenciosos. | Mantener bloqueado. Inventariar productores y clasificar cohortes con una fuente verificable antes de diseñar una corrección autorizada. |
| Zona correcta, pero precisión/default distinto del contrato | Un preflight puede rechazar el tipo, o un default dependiente de sesión puede introducir nuevas marcas incompatibles. | Conciliar la definición y todas las vías que usan defaults antes de desplegar. No corregir filas históricas en esta fase. |
