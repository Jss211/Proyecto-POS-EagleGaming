# EagleGaming ERP

Sistema POS/ERP para tienda de productos gaming.

## Stack
- Frontend: React + TypeScript + Vite, Tailwind CSS, React Hook Form, TanStack Query, Recharts, Zod
- Backend: Node.js + Express + Prisma (monolito modular, sin microservicios)
- Base de datos: PostgreSQL (Supabase). Pruebas locales con PostgreSQL 17.12

## Módulos
Dashboard, Ventas, Productos, Inventario (Kardex), Clientes, Proveedores, Compras, Caja y turnos, Facturación (comprobantes DEMO, impresión térmica 80 mm y A4, APISUNAT prevista), Garantías, Servicio técnico, Reportes, Configuración.

## Método de trabajo
- Un módulo o historia de usuario (HU) a la vez, por fases Scrum.
- Orden: análisis (solo lectura) -> plan (alcance, archivos, criterios de aceptación) -> implementación -> pruebas -> resumen de lo modificado, validado y pendiente.
- No salir del alcance pedido. Explicar los cambios antes de aplicarlos.
- No reescribir archivos innecesariamente. Revisar primero lo existente.

## Reglas estrictas
- No modificar el Supabase original (ixniekgyypunwpsuotbl) sin autorización específica.
- No tocar el Supabase de respaldo (djkzkvbiaauvdyqoazub) ni crear un tercer proyecto Supabase.
- Las consultas de diagnóstico se ejecutan SOLO contra PostgreSQL 17.12 local, nunca contra un Supabase remoto.
- Cada consulta de diagnóstico va en una transacción READ ONLY y termina con ROLLBACK.
- No ejecutar migraciones, ni conceder ni revocar permisos.
- No usar Docker (la virtualización no está disponible).
- No modificar archivos .env sin autorización.
- No hacer commit, push ni publicar sin autorización.
- No activar ventas reales ni Caja REAL antes de cerrar la seguridad.
- No contactar APISUNAT durante las pruebas de preparación.
- No generar capturas ni documentación innecesarias.

## Estado actual (seguridad, HU VENT-17 a VENT-24)
- VENT-21: reportado como validado localmente en el informe, pero NO re-verificado. Los diagnósticos B y D son más estrechos que el instalador (ver auditoría del 2026-12-07).
- VENT-24: histórico conciliado (Ventas y Caja vacías en la captura autorizada).
- VENT-23: BLOQUEADO para instalar. Paquete reproducible de 49 archivos con huellas SHA-256.
- Pendientes para desbloquear la instalación:
  1. Evidencia completa del catálogo y permisos efectivos del Supabase original.
  2. Confirmar consumidores desplegados de service_role, PUBLIC y roles técnicos.
  3. Copia de recuperación autorizada y restauración aislada comprobada.
- La instalación sigue bloqueada. No intentar habilitarla ni hacer cambios remotos.
