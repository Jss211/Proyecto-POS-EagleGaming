# VENT-17 a VENT-23 · Paquete local de instalación

Destino futuro, sujeto a autorización: `ixniekgyypunwpsuotbl`. La exportación y el verificador trabajan solo con archivos. El ensayo crea y detiene su propio PostgreSQL 17.12 en loopback, con roles y datos sintéticos. Requiere Node.js 20 o posterior y el directorio `bin` de PostgreSQL 17.12. El DDL sintético se generó desde Prisma y está incluido. No requiere npm, binarios del backend, credenciales, conexiones de Supabase ni archivos ignorados.

## Exportación y comprobación

Desde la raíz de este árbol local, exportar a un directorio nuevo cuyo directorio padre ya exista:

```powershell
node docs/architecture/hu-vent-23/paquete-local.mjs --export C:/ruta/paquete-vent23
Set-Location C:/ruta/paquete-vent23
node docs/architecture/hu-vent-23/paquete-local.mjs --verify
node docs/architecture/hu-vent-02/pruebas/confirmacion-transaccional.mjs "C:/Program Files/PostgreSQL/17/bin"
```

El [manifiesto de huellas](huellas-paquete.json) registra SHA-256 por archivo distribuido y sus dependencias. El exportador verifica la lista cerrada y normaliza los finales de línea a LF antes de comparar y copiar. El verificador comprueba los bytes de la copia. Si cambia una huella, detenerse y revisar el cambio antes de regenerar el manifiesto mediante `--lock` y repetir el ensayo. El manifiesto no se incluye en sus propias huellas. Las categorías separan instalaciones, la autorización de Caja, diagnósticos y fixtures de prueba. El SQL base de Productos, Inventario y Storage incluido para ensayo sirve para reconstruir las precondiciones sintéticas.

## Orden de instalación y condiciones de detención

| Orden | Archivo | Éxito y detención |
|---|---|---|
| 0 | [Diagnóstico y precondiciones del destino](manifiesto-destino.md) | Confirmar evidencia y autorizaciones, versiones, catálogos, ACL, consumidores y recuperación. A y B fueron cero, y VENT-24 confirmó Ventas y Caja vacías en la captura reportada. Confirmar continuidad de ese estado y UTC explícito para nuevas escrituras. |
| 1 | [Contención de servicio](contencion-servicio.sql) | Cerrar grants de `service_role` y PUBLIC solo en Ventas, líneas y Caja. Abortar ante acceso residual, vista accesible o consumidor sin resolver. |
| 2 | [Instalación de Ventas](../hu-vent-02/instalacion-ventas.sql) | Cerrar ACL directas, crear el enlace nullable de Kardex y la idempotencia. `confirm_sale` queda cerrada a la API. Detener ante incompatibilidades de tipo, FK, rol o ACL. |
| 3 | [Instalación de Caja](../hu-vent-05/instalacion-caja.sql) | Crear el índice de turno y las cuatro RPC. `authenticated` solo obtiene las dos lecturas, `get_active_cash_shift` y `get_sale_request_result`. El instalador aborta si detecta duplicados o EXECUTE efectivo o alcanzable de apertura, cierre o confirmación de venta desde la API. |
| 4 | [Historial](../hu-vent-09/instalacion-historial.sql), [Dashboard](../hu-vent-10/instalacion-indicadores.sql), [Inventario–GTIN](../hu-vent-17/compatibilidad-kardex-gtin.sql), en ese orden | Verificar RLS y lectura acotada, semántica Lima y, si falta, el grant de GTIN de Inventario. Detener ante diferencia de permisos o procedencia temporal sin resolver. |
| 5 | [Protección de historial](../hu-vent-18/proteccion-historial.sql) | Conservar vínculos y registros. Exigir FK hacia Productos en RESTRICT y bloquear DELETE directo. |
| 6 | [Estado–GTIN](../hu-vent-19/permiso-gtin-estado.sql), [Edición–GTIN](../hu-vent-20/permiso-gtin-edicion.sql), [SELECT de Edición](permiso-select-editor.sql), en ese orden | Añadir solo los grants requeridos por el catálogo y validar la RPC extendida. Detener ante deriva de propietarios, huellas o ACL. |

Los instaladores delimitan sus propias transacciones. Mantener los transportes REAL cerrados. Si una etapa falla, revertir su transacción y reconciliar cualquier etapa ya confirmada. Conservar las FK RESTRICT, los recibos, el vínculo nullable de Kardex, el índice de turno y los datos históricos. El [manifiesto del destino](manifiesto-destino.md) describe las reversiones acotadas.

## Autorización de Caja fuera del paquete de instalación

[Activar escrituras de Caja](../hu-vent-05/activar-escrituras-caja.sql) es un paso independiente, solo con aprobación expresa. Autoriza `open_cash_shift(bigint)` y `close_cash_shift(text,bigint)` a `authenticated` bajo la autorización interna existente. Comprueba que `confirm_sale` siga cerrada y revierte toda la autorización si encuentra acceso adicional. Para desactivar Caja después de un COMMIT, el rol propietario puede revocar únicamente EXECUTE sobre esas dos firmas a `authenticated` con RESTRICT y comprobar que la API ya no las alcance. Las lecturas de Caja y el historial se conservan. La autorización de Ventas y cualquier operación fiscal quedan fuera de ese archivo.

## Verificaciones del original que siguen pendientes

- Inventario de consumidores desplegados o externos de `service_role` y PUBLIC, rutas indirectas, responsables e impacto del corte.
- Verificar el contrato UTC de futuras escrituras y los límites de Lima. La conciliación histórica se reabre si deja de acreditarse que Ventas y Caja están vacías.
- Cotejo completo y actualizado del catálogo efectivo, incluidos propietarios, enums, FK, triggers, políticas, índices, ACL y membresías.
- Copia previa autorizada y comprobable del original y ensayo de restauración aislado, con verificación de datos, definiciones, ACL y punto de corte.
