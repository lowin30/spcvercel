## seguridad, rls y resolucion del linter de supabase

1. ley de oro (ceguera del supervisor):
- el supervisor jamas puede leer la tabla 'presupuestos_finales', ni facturas a clientes, ni sueldos base en 'configuracion_trabajadores', ni adelantos ajenos.
- prohibido crear politicas rls en esas tablas para complacer al linter.

2. vistas y security_invoker:
- las 4 vistas operativas de supervisores ('vista_pb_supervisor', 'vista_liquidaciones_completa', 'vista_liquidaciones_supervisores_listado', 'vista_cuenta_corriente_supervisores') deben conservarse siempre como SECURITY DEFINER intencionales para actuar como cajas negras y no romper la ceguera del supervisor. prohibido pasar a security_invoker.
- la vista 'captacion_vista_completa' lleva 'security_invoker = true'.
- prohibido aplicar bucles automaticos de security_invoker sobre las vistas.

3. funciones rpc operativas vs triggers:
- las 38 funciones rpc del negocio ('crear_tarea_con_asignaciones', 'buscar_edificios_super_inteligente', 'pagar_liquidaciones_supervisores', 'calcular_gastos_reales_de_tarea', etc.) deben conservar 'GRANT EXECUTE TO authenticated' porque el frontend las consume directamente.
- las funciones que son estrictamente triggers internos ('sync_rol_to_auth', 'sync_factura_pagada', etc.) o funciones de sistema ('upsert_usuario_rol', 'force_jwt_refresh', 'custom_access_token_hook') no deben tener EXECUTE para authenticated ni anon.

4. modulo de captacion (prospeccion externa con claude/gemini):
- las tablas 'captacion_contactos', 'captacion_interacciones' y la vista 'captacion_vista_completa' son de uso exclusivo para captacion con claude/gemini.
- no se usan en la app next.js pero esta estrictamente prohibido eliminarlas o cambiar sus nombres.
- sus politicas rls de escritura exigen 'auth.uid() IS NOT NULL'.

5. storage y bucket comprobantes:
- el bucket 'comprobantes' requiere politica SELECT publica para permitir que el generador de reportes en pdf (lib/pdf-utils.ts) liste y descargue los archivos de tareas via storage.list(). prohibido eliminar esta politica.

6. documentacion completa:
- consultar siempre 'docs/DOCS-SEGURIDAD-Y-LINTER-SUPABASE.md' para detalles forenses exhaustivos antes de cualquier propuesta sql.
