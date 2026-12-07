# VENT-17 · Contención de accesos a Ventas y Caja

Los hallazgos del original provienen de la revisión visual informada por el propietario. Esta fase ensaya una reconstrucción sintética en PostgreSQL 17.12. El respaldo queda excluido. La revisión visual no prueba el inventario completo de políticas, roles, funciones, vistas y grants heredados.

## Prevalidación y orden

| Orden | Cambio o verificación | Condición de avance |
|---|---|---|
| 0 | Revisar [diagnóstico de esquema](../hu-vent-15/diagnostico-esquema.sql), [diagnóstico de acceso](../hu-vent-15/diagnostico-acceso.sql) y los contratos locales. | Confirmar destino y autorización separada. Cotejar RLS, ACL de tablas y columnas, membresías, vistas, funciones expuestas, perfiles/Auth, PK/FK y enums `Role`, `MovementType`, `ShiftStatus`, `PaymentMethod` y `SaleStatus`. La evidencia visual no confirma esas condiciones completas. |
| 1 | Verificar propietarios, roles de Productos/Inventario, `session_uid`, `canonical_gtin` y `products_canonical_gtin_uidx`. | Reutilizar objetos compatibles. Comparar `SECURITY DEFINER`, `search_path`, EXECUTE, titularidad y tipos. Catalogar posibles funciones antiguas de escritura, incluidas las que usan SQL dinámico. Un grafo de dependencias de catálogo por sí solo no prueba su ausencia. |
| 2 | Aprobar precondiciones de Ventas y Caja sobre una ventana de mantenimiento. | Revisar `sales.createdAt`, precisión de timestamps de Caja, claves y duplicados de turno abierto. El tipo de columna no acredita la zona histórica. Resolver incompatibilidades mediante una decisión independiente. |
| 3 | Aplicar únicamente la variante definitiva local `docs/architecture/hu-vent-02/instalacion-ventas.sql` en un despliegue futuro aprobado. | Cierra las ACL de tabla y columna en Ventas, Líneas y Caja y retira las políticas abiertas de `authenticated` que cumplen el criterio ampliado de VENT-17: permisivas, solo para `authenticated`, con comando ALL, SELECT, INSERT, UPDATE o DELETE, `USING (true)` (INSERT no tiene USING) y WITH CHECK nulo o `true`. En el original son siete: tres ALL, dos INSERT y dos SELECT. Cualquier otra política en esas tres tablas (condición real, otro rol o restrictiva) detiene la instalación; las políticas de otras tablas no se tocan. Conserva ACL técnicas ajenas y aborta ante acceso efectivo heredado o vistas expuestas. También aborta si Caja conserva una ACL efectiva de `service_role`. Revisar cualquier consumidor antes de autorizar su retirada. El instalador conserva `confirm_sale` sin EXECUTE público o de API. |
| 4 | Aplicar [Caja](../hu-vent-05/instalacion-caja.sql) tras verificar el cierre anterior. | El instalador comprueba duplicados bajo bloqueo antes del índice parcial. Un duplicado histórico bloquea la etapa sin cerrar turnos ni eliminar registros. Verificar sesión, dueño, unicidad, cierre concurrente y recuperación por UUID. |
| 5 | Revisar [Historial](../hu-vent-09/instalacion-historial.sql) y [Dashboard](../hu-vent-10/instalacion-indicadores.sql) en ese orden. | Confirmar permisos por RPC, recibo propio, denegación de recibo ajeno y ausencia de lecturas directas de filas de Ventas. Mantener transportes deshabilitados durante la preparación. |
| 5a | Aplicar [compatibilidad Kardex–GTIN](compatibilidad-kardex-gtin.sql) si falta el EXECUTE del rol de Inventario. Solo depende de Productos e Inventario. | El ensayo reprodujo un fallo de entradas de inventario al reevaluar el índice GTIN en un UPDATE no-HOT. Conceder EXECUTE solo a `eagle_inventory_entry` tras confirmar el índice, la función y la ausencia de membresías de la API. Verificar entrada, reintento y denegación para CAJERO. |
| 6 | Revisar Billing según el [manifiesto VENT-15](../hu-vent-15/plan-instalacion.md). | Las tres migraciones privadas y el login de Billing requieren aprobación separada. La habilitación de Ventas no autoriza acceso al proveedor. |

Antes del cambio, recopilar agregados autorizados de turnos y descuadres, y guardar definiciones, propietarios, ACL, políticas y firmas. Para contar turnos abiertos duplicados sin listar cajeros, usar una sesión de lectura y, solo con autorización de lectura de datos, ejecutar:

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';
SELECT count(*) AS grupos_duplicados
FROM (
  SELECT "cashierId"
  FROM public.cash_register_shifts
  WHERE status = 'ABIERTO'
  GROUP BY "cashierId"
  HAVING count(*) > 1
) AS duplicados;
ROLLBACK;
```

El instalador de Ventas añade `inventory_movements.saleItemId` nullable, su FK y unicidad por línea. Los movimientos previos conservan `NULL`. La instalación se detiene ante un objeto incompatible o un nombre ya ocupado; no recrea GTIN ni reasigna movimientos históricos.

## Riesgos residuales e impacto

| Riesgo | Estado y decisión |
|---|---|
| Cascada de producto a Kardex | **Alto.** Se conserva la FK actual en VENT-17. Preparar en otra fase un cambio de `ON DELETE CASCADE` a `RESTRICT`, con prevalidación de la FK exacta y de cualquier cascada hacia líneas de venta. Usar desactivación para productos con trazabilidad. El borrado previo y su cascada son irreversibles con una reversión de ACL. |
| Borrado de producto | **Alto.** `product-delete.ts` conserva fallback directo ante RPC ausente. Debe dejar de utilizarse antes de aprobar el borrado. Revisar la RPC `delete_product`, que consulta `sale_items`. Su rol puede carecer de lectura tras el cierre o quedar limitado por RLS. Resolver con restricciones de integridad y control estrecho, sin restituir un SELECT amplio. |
| Ventas, Caja, Historial y Dashboard | Los adaptadores usan RPC y mantienen su transporte REAL deshabilitado. Los lectores históricos que aún dependan de acceso a tablas o Realtime deben migrarse a las RPC antes de habilitar operaciones. El modo DEMO se mantiene local. |
| Catálogo e Inventario | Conservar lecturas autorizadas del catálogo y operaciones existentes por RPC. No ampliar ACL de `products`, `profiles` ni `inventory_movements`. La prueba local usa Auth simulado y los SQL de alta e ingreso de inventario, sin ejercitar el servicio Auth remoto ni Storage. |
| Permisos y esquema efectivo | **Bloqueante.** Confirmar que el original no tenga rutas mediante funciones/vistas antiguas, roles técnicos preexistentes incompatibles o privilegios de servicio con dependencias pendientes. Cualquier discrepancia requiere revisión antes del DDL. |

## Detención y reversión

Detener ante duplicados, desajuste de tipos o zonas, una RPC inesperada, permisos extra, pérdida de acceso técnico legítimo, descuadre de stock/Kardex o fallo de conciliación. Mantener cerrado el transporte y conservar ventas, recepciones de Caja, recibos UUID y reservas fiscales. Un fallo antes de confirmar revierte la etapa. Si falla Caja después de confirmar la contención de Ventas, conservar la contención y resolver la causa antes de continuar.

Tras confirmar una etapa, retirar únicamente EXECUTE o configuración de transporte aprobados y revertir objetos aditivos solo después de comprobar sus dependencias. Restaurar permisos de escritura histórica volvería a abrir el riesgo. No borrar columnas con vínculos, eliminar movimientos, cerrar turnos, convertir timestamps, restaurar una copia antigua ni revertir ventas mediante cambios masivos. El despliegue, los cambios de roles y permisos, los tratamientos de datos históricos y cualquier activación requieren autorización específica.
