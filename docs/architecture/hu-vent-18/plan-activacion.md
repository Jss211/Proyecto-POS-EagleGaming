# VENT-18 · Protección del historial de productos

## Auditoría local

| Área | Hallazgo y corrección |
|---|---|
| Productos | `ProductDeleteDialog` llama a `deleteProduct`. El servicio hacía un DELETE sobre `products` al recibir `PGRST202`. La ruta real queda limitada a `delete_product`. El borrado DEMO opera sobre el estado local. No se halló una ruta de borrado de productos en el backend. |
| RPC de eliminación | HU-PROD-03 valida ADMIN con `can_update_product`, consulta `sale_items` y borra como `eagle_product_editor`. La consulta depende de un grant de columna y de RLS. VENT-18 usa las FK para hacer cumplir la integridad aunque las líneas estén ocultas por RLS. Conserva la firma, el propietario, el control ADMIN y la respuesta `{ id }`. Un producto referenciado devuelve `23503`, y un ID inexistente devuelve `P0002`. |
| Estado del producto | El botón «Desactivar producto» abre el diálogo existente si el producto está activo y el permiso de estado está confirmado. El usuario confirma `set_product_active` con la versión `updatedAt`. La RPC usa `eagle_product_status`. El estado inactivo conserva stock e historial. `confirm_sale` rechaza nuevas ventas del producto. |
| Kardex y Ventas | Prisma declaraba cascada de producto a Kardex. El SQL histórico de Ventas declaraba cascada de producto a línea, mientras que Prisma usaba Restrict para esa relación obligatoria. La migración admite ambas variantes de línea y deja ambas FK de producto en Restrict. Conserva los nombres, acciones ON UPDATE, PK e IDs. El vínculo de Kardex a la línea de venta de VENT-17 debe existir y ser restrictivo o NO ACTION. La FK de línea a cabecera queda fuera del cambio. |
| RLS y permisos | El navegador conserva las operaciones legítimas por RPC y la lectura de catálogo según RLS. El editor conserva DELETE en Productos para la RPC. Se retiran sus grants legados de DELETE en Kardex y SELECT de `sale_items.productId`. Registrador, Inventario, Estado y Ventas mantienen sus operaciones específicas. Se comprueba que los roles técnicos de Productos, Inventario y Ventas carezcan de privilegios destructivos ajenos a su contrato y que la API no pueda alcanzarlos mediante membresías. |

## Precondiciones y autorización

1. Los hallazgos del Supabase original proceden de VENT-17 y de la revisión informada por el propietario. La cascada observada en Kardex coincide con el Prisma histórico. La acción efectiva de la FK de líneas de venta, las ACL heredadas y las rutas indirectas requieren verificación en el original. Ejecutar el diagnóstico VENT-18 y el diagnóstico de acceso VENT-15 en una sesión autorizada de solo lectura. Comparar FK, triggers, RLS, propietarios, membresías, grants y rutinas con el contrato local. Revisar también vistas encadenadas, otros esquemas expuestos, SQL dinámico y roles de servicio. Los listados del diagnóstico dan candidatos y requieren revisión de las rutas indirectas.
2. Confirmar el cierre VENT-17, `inventory_sale_item_fk`, el índice GTIN válido, la compatibilidad Kardex–GTIN y las RPC existentes de edición, eliminación, estado y entradas. Confirmar que la RPC de borrado pertenece a `eagle_product_editor`, que su política permite el DELETE esperado y que ningún consumidor requiere los grants legados que se retiran. Si falta la RPC o su titularidad difiere, mantener el borrado cerrado y preparar una instalación específica aprobada. El instalador legado HU-PROD-03 concedía los permisos que se retiran en esta fase, por lo que queda fuera del procedimiento futuro.
3. Autorizar por separado la lectura del diagnóstico, el DDL y los cambios de ACL del original, y el despliegue del frontend. Aplicar [la migración](proteccion-historial.sql) con un rol de mantenimiento que pueda alterar las tres tablas y reemplazar la RPC conservando su dueño. Usar una ventana de mantenimiento. Los bloqueos exclusivos y el escaneo de validación pueden esperar o exceder el límite en tablas grandes. Medir y resolver cualquier discrepancia antes de reintentar. Una FK inesperada o incompatible, un trigger DELETE personalizado de Productos o un privilegio destructivo residual provocan rollback.
4. Repetir [el diagnóstico](diagnostico.sql). Confirmar las dos FK a Productos validadas con RESTRICT, el vínculo de Kardex a la línea, el índice GTIN y las ACL. Comparar agregados autorizados previos y posteriores de movimientos y líneas y verificar en un entorno de prueba el borrado de un fixture sin referencias, el rechazo del borrado con historial, el cambio de estado, la lectura de Kardex y una entrada. Retener la autorización de borrado en el original hasta cerrar esas verificaciones.

**Bloqueante para la activación.** El contrato local de `eagle_product_status` carece de EXECUTE sobre `canonical_gtin`. Un UPDATE no-HOT que reevalúa el índice devuelve `42501` y revierte el cambio de estado. El caso se reproduce con el índice auxiliar del arnés sobre `updatedAt`, mientras que un UPDATE HOT puede completar el cambio con las mismas ACL. Una prueba exitosa aislada no garantiza compatibilidad. Verificar el permiso efectivo y el caso no-HOT en el contrato destinado al original antes de autorizar la activación. La migración VENT-18 no amplía privilegios.

En tablas grandes, comprobar si las columnas `productId` de ambas tablas hijas ya tienen índices utilizables. PostgreSQL puede escanearlas para comprobar un borrado cuando faltan esos índices. Los cambios de índices de rendimiento requieren una revisión separada.

## Reversión

Un error antes de COMMIT revierte FK, función y ACL juntas. Si tras COMMIT se debe detener el flujo, conservar las dos FK RESTRICT y retirar temporalmente EXECUTE sobre `public.delete_product(text)` a `authenticated` mediante un cambio autorizado. Mantener la opción de desactivación. Para reabrir el flujo, verificar ausencia de grants heredados y autorizar la restitución del EXECUTE. Conservar las restricciones y los registros históricos durante todo el proceso.

## Ensayo local

El módulo [ensayo-historial.mjs](ensayo-historial.mjs) extiende el arnés desechable de VENT-17. Para reproducir, compilar el backend y agregar al final del bloque `try` de una copia del arnés en el mismo directorio:

```js
const { verifyProductHistory } = await import("../../../../../docs/architecture/hu-vent-18/ensayo-historial.mjs")
await verifyProductHistory({ query, sell, request, product, literal, state, bootstrap, repo, registered, movement })
```

Ejecutar la copia con Node y pasar el directorio `bin` de PostgreSQL 17.12. El arnés monta un clúster local efímero en loopback y usa fixtures sintéticos.
