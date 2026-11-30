# indice maestro de documentacion spc

este directorio centraliza toda la documentacion tecnica, comercial, de base de datos y arquitectura del sistema spc.

---

## 1. seguridad, rls y base de datos (supabase)

- [docs/DOCS-SEGURIDAD-Y-LINTER-SUPABASE.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/DOCS-SEGURIDAD-Y-LINTER-SUPABASE.md): guia definitiva del estado de seguridad, resolucion del linter de supabase, explicacion de los 4 errores de vistas intencionales (ceguera del supervisor), cierre de rpcs y politicas de captacion.
- [docs/SEGURIDAD-SUPABASE-CONFIGURACION.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/SEGURIDAD-SUPABASE-CONFIGURACION.md): catalogo completo de tablas, vistas y roles de supabase.
- [docs/spc-bridge-protocol.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/spc-bridge-protocol.md): protocolo de autenticacion native oidc de supabase y sincronizacion de sesiones con identity bridge v3.0.

---

## 2. logica de negocio, estados y finanzas

- [docs/estados.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/estados.md): maquina de estados de tareas (`estados_tareas`), presupuestos finales (`estados_presupuestos`) y facturas (`estados_facturas`), incluyendo sincronizacion automatica por triggers.
- [docs/DOCS-LIQUIDACIONES-Y-AJUSTES.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/DOCS-LIQUIDACIONES-Y-AJUSTES.md): logica matematica de liquidaciones, distribucion 50/50, cobro de mano de obra y descuentos por porcentaje default de administradores.
- [docs/audit-internas-finanzas-v2.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/audit-internas-finanzas-v2.md): auditoria forense de calculos financieros y balances.
- [docs/audit-factura-nueva-gold-standard.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/audit-factura-nueva-gold-standard.md): estandar de creacion y emision de facturas.

---

## 3. arquitectura del sistema y protocolos

- [docs/DOCUMENTACION-COMPLETA-SPC.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/DOCUMENTACION-COMPLETA-SPC.md): manual arquitectural global de la aplicacion next.js (loaders, server actions, rutas y componentes).
- [docs/RESUMEN-ESTRUCTURA-SPC.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/RESUMEN-ESTRUCTURA-SPC.md): resumen ejecutivo de la estructura de carpetas y flujos principales.
- [docs/spc-protocol-v2-1.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/spc-protocol-v2-1.md): protocolo general de ejecucion de cambios v2.1.
- [docs/spc2.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/spc2.md): notas de migracion a spc2.

---

## 4. mobile y despliegues

- [docs/ANDROID-TWA-MAINTENANCE.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/ANDROID-TWA-MAINTENANCE.md): mantenimiento, generacion de assets y actualizacion de la aplicacion android twa (trusted web activity).
- [docs/CHANGELOG.md](file:///c:/Users/Central%201/Downloads/spc7/spc/spc/docs/CHANGELOG.md): registro historico de versiones y cambios del sistema.
