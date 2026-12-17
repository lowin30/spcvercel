import "server-only"
import { createServerClient } from '@/lib/supabase-server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { validateSessionAndGetUser } from "@/lib/auth-bridge"

import { executeSecureQuery } from "@/lib/rls-error-handler"
import { fetchUsuariosParaSelectores } from "@/lib/usuarios-server"

// Tipos base para los datos retornados
export type Tarea = {
    id: number
    code: string
    titulo: string
    descripcion: string
    id_estado_nuevo: number
    estado_tarea: string
    prioridad: string
    finalizada: boolean
    fecha_visita: string | null
    created_at: string
    // Relaciones
    id_edificio: number
    nombre_edificio: string
    direccion_edificio: string
    id_administrador: number
    nombre_administrador: string
    // Agregaciones Atómicas (Modo Dios)
    trabajadores_json?: any[]
    supervisores_json?: any[]
    departamentos_json?: any[]
    finanzas_json?: any // Solo Admin
    gastos_json?: any // Solo Supervisor
    es_particular?: boolean
    // Flags de permisos (opcional, calculado)
    can_edit: boolean
}


export type TareasFilterParams = {
    id_administrador?: string
    id_edificio?: string
    estado?: string
    id_supervisor?: string
    search?: string
    view?: string
    sort?: string
}

export async function getTareasData(filters?: TareasFilterParams) {
    try {
        const usuario = await validateSessionAndGetUser()
        const { id: userId, rol } = usuario;

        // 1. Instanciamos el cliente User-bound (NO admin) para aprovechar el RLS V2
        const supabase = await createServerClient();
        if (!supabase) throw new Error("No Supabase Client");

        let primaryView = 'vista_tareas_completa';
        if (rol === 'admin') primaryView = 'vista_tareas_admin';
        else if (rol === 'supervisor') primaryView = 'vista_tareas_supervisor';

        // 3. Query principal normalizada
        // RLS y PostgreSQL se encargan de filtar la base según el rol ahora.
        let query = supabase
            .from(primaryView)
            .select('*')
            .order('created_at', { ascending: false });

        // 5. Aplicar Filtros Dinámicos (Search Params)
        if (filters) {
            if (!filters.estado || filters.estado === '_todos_') {
                const view = filters.view || 'activas';
                switch (view) {
                    case 'activas':
                        // ES Activa solo si finalizada = false Y su estado NO ES (4, 7, 9, 11)
                        query = query.eq('finalizada', false).not('id_estado_nuevo', 'in', '(4,7,9,11)');
                        break;
                    case 'enviadas':
                        // Pestaña Enviadas exclusiva para estado 4 (Enviado) que no esté terminado
                        query = query.eq('id_estado_nuevo', 4).eq('finalizada', false);
                        break;
                    case 'finalizadas':
                        // Pestaña Finalizadas: finalizada = true O estados (7, 9, 11)
                        query = query.or('finalizada.eq.true,id_estado_nuevo.in.(7,9,11)');
                        break;
                    case 'por_cobrar': {
                        // Solo tareas donde se trabajo y no esten cerradas sin respuesta (vencido = 11)
                        query = query.eq('se_trabajo', true).neq('id_estado_nuevo', 11);
                        break;
                    }
                }
            }

            if (filters.id_administrador && filters.id_administrador !== '_todos_') {
                query = query.eq('id_administrador', filters.id_administrador)
            }
            if (filters.id_edificio && filters.id_edificio !== '_todos_') {
                query = query.eq('id_edificio', filters.id_edificio)
            }
            if (filters.estado && filters.estado !== '_todos_') {
                const estadoId = parseInt(filters.estado)
                if (!isNaN(estadoId)) {
                    query = query.eq('id_estado_nuevo', estadoId)
                }
            }
            // 🔐 SEGURIDAD: Si es supervisor, forzamos el filtrado por sus tareas asignadas
            // Independientemente de si viene el filtro en la URL o no.
            if (rol === 'supervisor') {
                const targetSupervisorId = (filters.id_supervisor && filters.id_supervisor !== '_todos_') 
                    ? filters.id_supervisor 
                    : userId;
                
                const { data: tSup } = await supabaseAdmin
                    .from('supervisores_tareas')
                    .select('id_tarea')
                    .eq('id_supervisor', targetSupervisorId)
                
                const ids = tSup?.map(t => t.id_tarea) || []
                if (ids.length > 0) query = query.in('id', ids)
                else return []
            } else if (filters.id_supervisor && filters.id_supervisor !== '_todos_') {
                // Admin filtrando por un supervisor específico
                const { data: tSup } = await supabaseAdmin
                    .from('supervisores_tareas')
                    .select('id_tarea')
                    .eq('id_supervisor', filters.id_supervisor)
                const ids = tSup?.map(t => t.id_tarea) || []
                if (ids.length > 0) query = query.in('id', ids)
                else return []
            }
            if (filters.search) {
                const term = filters.search;
                query = query.or(`titulo.ilike.%${term}%,code.ilike.%${term}%,descripcion.ilike.%${term}%,nombre_edificio.ilike.%${term}%`)
            }
        } else {
            // Default view: activas
            query = query.eq('finalizada', false).not('id_estado_nuevo', 'in', '(4,7,9,11)');
            
            // 🔐 SEGURIDAD: Incluso sin filtros, el supervisor solo ve lo suyo
            if (rol === 'supervisor') {
                const { data: tSup } = await supabaseAdmin
                    .from('supervisores_tareas')
                    .select('id_tarea')
                    .eq('id_supervisor', userId)
                const ids = tSup?.map(t => t.id_tarea) || []
                if (ids.length > 0) query = query.in('id', ids)
                else return []
            }
        }

        // 🛡️ Envolver en el Escudo RLS (Captura silenciosa 42501)
        const result = await executeSecureQuery(query);

        if (!result.success) {
            console.warn("🛡️ Pilot RLS Blocked Tareas query para user:", userId);
            return [];
        }

        let filteredData = result.data || [];

        // 6. Post-filtro para tab 'por_cobrar': excluir tareas con liquidacion pagada O presupuesto final rechazado
        const idsEnVista = filteredData.map((t: any) => t.id).filter(Boolean);
        let liqsMap = new Map<number, { pagada: boolean; fecha_pago: string | null; total_supervisor: number | null }>();
        let tareasConPFRechazado = new Set<number>();

        if (idsEnVista.length > 0) {
            const liqsPromise = supabaseAdmin
                .from('liquidaciones_nuevas')
                .select('id_tarea, pagada, fecha_pago, created_at, total_supervisor')
                .in('id_tarea', idsEnVista);

            const pfRechazadosPromise = filters?.view === 'por_cobrar'
                ? supabaseAdmin
                    .from('presupuestos_finales')
                    .select('id_tarea')
                    .in('id_tarea', idsEnVista)
                    .eq('id_estado', 5) // 5 = rechazado (estados_presupuestos)
                : Promise.resolve({ data: null });

            const [liqsRes, pfRechazadosRes] = await Promise.all([liqsPromise, pfRechazadosPromise]);

            if (liqsRes.data) {
                liqsRes.data.forEach((l: any) => {
                    liqsMap.set(l.id_tarea, {
                        pagada: !!l.pagada,
                        fecha_pago: l.fecha_pago || l.created_at || null,
                        total_supervisor: Number(l.total_supervisor) || 0
                    });
                });
            }

            if (pfRechazadosRes.data) {
                pfRechazadosRes.data.forEach((pf: any) => tareasConPFRechazado.add(pf.id_tarea));
            }
        }

        if (filters?.view === 'por_cobrar') {
            filteredData = filteredData.filter((t: any) => {
                if (tareasConPFRechazado.has(t.id)) return false; // excluir si tiene PF rechazado
                const liq = liqsMap.get(t.id);
                return !liq || !liq.pagada;
            });
        }

        // Mapear info de liquidacion/pago en cada tarea
        let enrichedData = filteredData.map((t: any) => {
            const liq = liqsMap.get(t.id);
            return {
                ...t,
                tiene_liquidacion_impaga: liq ? !liq.pagada : false,
                fecha_pago: liq?.fecha_pago || null,
                monto_cobrado: liq?.total_supervisor || null,
                pagada: liq?.pagada || false
            };
        });

        // 7. Ordenamiento dinamico (Sort parameter)
        const sortOption = filters?.sort || (filters?.view === 'finalizadas' ? 'ultimo_pago' : 'recientes');

        enrichedData.sort((a: any, b: any) => {
            if (sortOption === 'ultimo_pago') {
                const dateA = a.fecha_pago ? new Date(a.fecha_pago).getTime() : 0;
                const dateB = b.fecha_pago ? new Date(b.fecha_pago).getTime() : 0;
                if (dateA !== dateB) return dateB - dateA; // Mas reciente cobrado primero
                return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            } else if (sortOption === 'visita') {
                const dateA = a.fecha_visita ? new Date(a.fecha_visita).getTime() : Infinity;
                const dateB = b.fecha_visita ? new Date(b.fecha_visita).getTime() : Infinity;
                if (dateA !== dateB) return dateA - dateB; // Mas proxima primero
                return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            } else if (sortOption === 'alfabetico') {
                const titleA = (a.titulo || '').toLowerCase();
                const titleB = (b.titulo || '').toLowerCase();
                return titleA.localeCompare(titleB);
            } else if (sortOption === 'supervisor') {
                const supA = (a.supervisores_emails || '').toLowerCase();
                const supB = (b.supervisores_emails || '').toLowerCase();
                return supA.localeCompare(supB);
            } else {
                // Default: recientes por created_at
                return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            }
        });

        return enrichedData;

    } catch (error) {
        console.error("Loader Error:", error);
        if ((error as any).message?.includes("No hay sesión")) {
            throw new Error("Unauthorized");
        }
        throw error;
    }
}

export async function getTareasCounts(filters?: TareasFilterParams) {
    try {
        const usuario = await validateSessionAndGetUser()
        if (!usuario) return { activas: 0, enviadas: 0, finalizadas: 0, por_cobrar: 0, todas: 0 }

        const { id: userId, rol } = usuario

        let primaryView = 'vista_tareas_completa';
        if (rol === 'admin') primaryView = 'vista_tareas_admin';
        else if (rol === 'supervisor') primaryView = 'vista_tareas_supervisor';

        // Reutilizamos la lógica de filtrado base
        // Solicitamos tiene_presupuesto_base para el cálculo de conteo del supervisor
        let query = supabaseAdmin
            .from(primaryView)
            .select('id, id_estado_nuevo, finalizada, se_trabajo');

        // Aplicamos seguridad por rol
        if (rol === 'admin') {
            // Se eliminó el filtro neq(id_estado_nuevo, 9) para permitir ver tareas liquidadas (SPC Protocol v92.1)
        } else if (rol === 'supervisor') {
            const { data: asignaciones } = await supabaseAdmin
                .from('supervisores_tareas')
                .select('id_tarea')
                .eq('id_supervisor', userId)
            const ids = asignaciones?.map(a => a.id_tarea) || []
            if (ids.length > 0) query = query.in('id', ids)
            else return { activas: 0, enviadas: 0, finalizadas: 0, todas: 0 }
        } else if (rol === 'trabajador') {
            const { data: asignaciones } = await supabaseAdmin
                .from('trabajadores_tareas')
                .select('id_tarea')
                .eq('id_trabajador', userId)
            const ids = asignaciones?.map(a => a.id_tarea) || []
            if (ids.length > 0) query = query.in('id', ids)
            else return { activas: 0, enviadas: 0, finalizadas: 0, todas: 0 }
        }

        // Aplicamos filtros globales (admin, edificio, supervisor, search)
        if (filters) {
            if (filters.id_administrador && filters.id_administrador !== '_todos_') {
                query = query.eq('id_administrador', filters.id_administrador)
            }
            if (filters.id_edificio && filters.id_edificio !== '_todos_') {
                query = query.eq('id_edificio', filters.id_edificio)
            }
            if (filters.id_supervisor && filters.id_supervisor !== '_todos_') {
                const { data: tSup } = await supabaseAdmin
                    .from('supervisores_tareas')
                    .select('id_tarea')
                    .eq('id_supervisor', filters.id_supervisor)
                const ids = tSup?.map(t => t.id_tarea) || []
                if (ids.length > 0) query = query.in('id', ids)
                else return { activas: 0, enviadas: 0, finalizadas: 0, todas: 0 }
            }
            if (filters.search) {
                query = query.or(`titulo.ilike.%${filters.search}%,code.ilike.%${filters.search}%,descripcion.ilike.%${filters.search}%,nombre_edificio.ilike.%${filters.search}%`)
            }
        }

        const { data: tareas } = await query

        if (!tareas) return { activas: 0, enviadas: 0, finalizadas: 0, por_cobrar: 0, todas: 0 }

        // Agrupamos y contamos en JS (eficiente para el volumen esperado)
        const counts = {
            activas: 0,
            enviadas: 0,
            finalizadas: 0,
            por_cobrar: 0,
            todas: tareas.length
        }

        tareas.forEach(t => {
            const id = t.id_estado_nuevo;
            const isFinished = t.finalizada === true || [7, 9, 11].includes(id);
            const isSent = !t.finalizada && id === 4;

            if (isFinished) {
                counts.finalizadas++;
            } else if (isSent) {
                counts.enviadas++;
            } else {
                counts.activas++;
            }
        });

        // Conteo de por_cobrar: tareas terminadas cuyo pago al supervisor sigue pendiente (sin liquidacion o con liquidacion impaga)
        const idsTerminadas = tareas
            .filter((t: any) => t.se_trabajo === true && t.id_estado_nuevo !== 11)
            .map((t: any) => t.id)
            .filter(Boolean);

        if (idsTerminadas.length > 0) {
            const [pbPendientes, liquidadasPagadas, pfRechazados] = await Promise.all([
                supabaseAdmin
                    .from('presupuestos_base')
                    .select('id_tarea')
                    .in('id_tarea', idsTerminadas),
                supabaseAdmin
                    .from('liquidaciones_nuevas')
                    .select('id_tarea')
                    .in('id_tarea', idsTerminadas)
                    .eq('pagada', true),
                supabaseAdmin
                    .from('presupuestos_finales')
                    .select('id_tarea')
                    .in('id_tarea', idsTerminadas)
                    .eq('id_estado', 5) // 5 = rechazado (estados_presupuestos)
            ]);
            const idsConPago = new Set((liquidadasPagadas.data || []).map((l: any) => l.id_tarea));
            const idsConPFRechazado = new Set((pfRechazados.data || []).map((pf: any) => pf.id_tarea));
            counts.por_cobrar = (pbPendientes.data || [])
                .filter((pb: any) => !idsConPago.has(pb.id_tarea) && !idsConPFRechazado.has(pb.id_tarea))
                .length;
        }

        return counts
    } catch (e) {
        console.error("Error calculating counts:", e)
        return { activas: 0, enviadas: 0, finalizadas: 0, por_cobrar: 0, todas: 0 }
    }
}

// Helper para tareas candidatas a presupuesto final (Optimización pendiente a SQL)
export async function getTareasParaPresupuesto() {
    /**
     * @description Retorna tareas activas que aún no tienen un presupuesto final asignado.
     * @note Candidato a ser una vista SQL dedicada para eliminar el filtrado 'NOT IN' en el cliente.
     */
    const { data: conPF } = await supabaseAdmin
        .from('presupuestos_finales')
        .select('id_tarea')
        .not('id_tarea', 'is', null);

    const idsConPF = conPF?.map(x => x.id_tarea) || [];

    let query = supabaseAdmin
        .from('tareas')
        .select('*')
        .neq('id_estado_nuevo', 9);

    if (idsConPF.length > 0) {
        query = query.not('id', 'in', `(${idsConPF.join(',')})`);
    }

    const { data, error } = await query.order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
}

export async function getRecordatorios(rol: string, userId: string) {
    if (rol === 'admin') {
        const { data } = await supabaseAdmin
            .from('vista_admin_recordatorios_tareas_unificada')
            .select('*')
            .limit(50);
        return data || [];
    } else if (rol === 'supervisor') {
        const { data } = await supabaseAdmin
            .from('vista_sup_recordatorios_tareas_unificada')
            .select('*')
            .limit(50);
        return data || [];
    }
    return [];
}


export async function getTareaDetail(id: string) {
    try {
        const usuario = await validateSessionAndGetUser()
        if (!usuario) throw new Error("Usuario no encontrado")

        const tareaId = parseInt(id)
        if (isNaN(tareaId)) throw new Error("ID de tarea inválido")

        const supabase = await createServerClient();
        const rol = usuario.rol;

        // 1. DETERMINAR VISTA SEGÚN ROL (Silo de Seguridad)
        // Supervisores usan vista_tareas_completa (igual que el listado).
        // RLS V2 filtra por supervisores_tareas.id_supervisor = auth.uid().
        // Los filtros de estado (Activas/Finalizadas) viven en el JS (tabs), no en la vista.
        let primaryView = "vista_tareas_completa";
        if (rol === 'admin') primaryView = "vista_tareas_admin";
        else if (rol === 'supervisor') {
            primaryView = "vista_tareas_supervisor";
            
            // 🛡️ GUARDIA DE SEGURIDAD PLATINUM: Verificar asignación real
            const { data: asignacion } = await supabaseAdmin
                .from('supervisores_tareas')
                .select('id_tarea')
                .eq('id_supervisor', usuario.id)
                .eq('id_tarea', tareaId)
                .maybeSingle();
            
            if (!asignacion) {
                console.warn(`🛡️ Intento de acceso no autorizado: Supervisor ${usuario.email} -> Tarea ${tareaId}`);
                throw new Error("No tienes permiso para ver esta tarea");
            }
        }

        // 2. CARGA ATÓMICA
        const [tareaRes, comentariosRes, estadosRes, supervisoresDispRes, workersDispRes, allUsersRes, depsDispRes, contactosRes, gastosDirectRes] = await Promise.all([
            // La joya de la corona: Datos de la tarea + Finanzas/Gastos inyectados por el SQL
            supabase.from(primaryView).select("*").eq("id", tareaId).single(),

            // Comentarios ya enriquecidos con autor (Zero-Join logic)
            supabaseAdmin.from("vista_comentarios_detallada").select("*").eq("id_tarea", tareaId).order("created_at", { ascending: false }),

            // Catálogos necesarios para interacción
            supabaseAdmin.from("estados_tareas").select("*").order("orden"),
            supabaseAdmin.from("usuarios").select("id, email, nombre, color_perfil, code").eq("rol", "supervisor"),
            supabaseAdmin.from("usuarios").select("id, email, nombre, color_perfil, configuracion_trabajadores!inner(activo)").eq("rol", "trabajador").eq("configuracion_trabajadores.activo", true),
            fetchUsuariosParaSelectores({ includeAdmins: true }).then(data => ({ data })),

            // Contexto de la tarea
            supabaseAdmin.from("departamentos").select("id, codigo, propietario, notas, edificio_id"),
            supabaseAdmin.from("contactos").select("id, numero:telefono, nombre_contacto:nombreReal, nombre, relacion, es_principal, departamento_id, id_padre"),

            // Gastos directos - REFACTORIZADO para protocolo platinum v3.0 (transparencia total sin filtros de liquidacion)
            supabaseAdmin.from("gastos_tarea").select("*, usuarios!gastos_tarea_id_usuario_fkey(id, email, nombre, rol, color_perfil)").eq("id_tarea", tareaId).order("created_at", { ascending: false }),
        ]);

        if (gastosDirectRes.error) {
            console.error("Error cargando gastos_tarea en getTareaDetail:", gastosDirectRes.error);
        }

        if (tareaRes.error || !tareaRes.data) throw new Error("Tarea no encontrada");
        const tareaData = tareaRes.data;

        // 3. EXTRACCIÓN DE DATOS INYECTADOS (Modo Dios)

        // A. Finanzas (Solo Admin)
        let pbData = null;
        let pfFinal = null;
        if (rol === 'admin' && (tareaData as any).finanzas_json) {
            const finanzas = (tareaData as any).finanzas_json;
            pbData = finanzas.pb;
            pfFinal = finanzas.pf;
            if (pfFinal) {
                pfFinal.tiene_facturas = finanzas.tiene_facturas;
                pfFinal.facturas_pagadas = finanzas.facturas_pagadas;
                // Mapear estado_codigo desde id_estado para que la UI pueda evaluar estado sin query extra
                // estados_presupuestos: 1=borrador, 2=enviado, 3=aceptado, 4=facturado, 5=rechazado
                const estadosMap: Record<number, string> = { 1: 'borrador', 2: 'enviado', 3: 'aceptado', 4: 'facturado', 5: 'rechazado' }
                pfFinal.estado_codigo = estadosMap[pfFinal.id_estado] || null

                // Cargar factura real directamente desde la base de datos si tiene facturas
                if (finanzas.tiene_facturas && pfFinal.id) {
                    const { data: fac } = await supabaseAdmin
                        .from('facturas')
                        .select('id, code, total, saldo_pendiente, pagada, id_estado_nuevo, estados_facturas:id_estado_nuevo(nombre)')
                        .eq('id_presupuesto_final', pfFinal.id)
                        .order('id', { ascending: false })
                        .maybeSingle();

                    if (fac) {
                        pfFinal.factura = {
                            id: fac.id,
                            code: fac.code,
                            total: fac.total,
                            saldo_pendiente: fac.saldo_pendiente ? Number(fac.saldo_pendiente) : 0,
                            pagada: !!fac.pagada,
                            estado_nombre: (fac.estados_facturas as any)?.nombre || null
                        };
                    }
                }
            }
        }
        // B. Gastos y PB (Supervisor)
        else if (rol === 'supervisor' && (tareaData as any).gastos_json) {
            const gastosContext = (tareaData as any).gastos_json;
            pbData = gastosContext.pb;
            // El supervisor no ve PF
        }

        // 4. MAPEO DE TRABAJADORES (Legacy Compatibility)
        const trabajadoresAsignados = (tareaData.trabajadores_json || []).map((t: any) => ({
            usuarios: {
                id: t.id,
                email: t.nombre,
                color_perfil: t.color_perfil || null
            }
        }));

        let edificioMapaUrl: string | null = (tareaData as any).mapa_url || null;
        if (!edificioMapaUrl && tareaData.id_edificio) {
            const { data: edInfo } = await supabaseAdmin
                .from("edificios")
                .select("mapa_url")
                .eq("id", tareaData.id_edificio)
                .maybeSingle();
            edificioMapaUrl = edInfo?.mapa_url || null;
        }

        // 5. TRADUCCIÓN A FORMATO LEGACY (Para no romper el Detail View)
        const tareaLegacy = {
            ...tareaData,
            edificios: {
                id: tareaData.id_edificio,
                nombre: tareaData.nombre_edificio,
                direccion: tareaData.direccion_edificio,
                cuit: null,
                notas: (tareaData as any).notas_edificio || null,
                mapa_url: edificioMapaUrl,
            }
        };

        // 6. FILTRADO DE CATÁLOGOS CONTEXTUALES
        const departamentosEdificio = depsDispRes.data?.filter(d => (d as any).edificio_id === tareaData.id_edificio) || [];

        // Enriquecer departamentos_json de la tarea con notas y propietario actuales desde departamentos
        const deptMap = new Map<number, any>();
        (depsDispRes.data || []).forEach((d: any) => {
            deptMap.set(Number(d.id), d);
        });
        if (Array.isArray(tareaData.departamentos_json)) {
            tareaData.departamentos_json = tareaData.departamentos_json.map((d: any) => {
                const depId = Number(d.id_departamento ?? d.id);
                const depInfo = deptMap.get(depId);
                return {
                    ...d,
                    id: String(depId),
                    codigo: d.codigo || depInfo?.codigo || "",
                    propietario: d.propietario ?? depInfo?.propietario ?? null,
                    notas: depInfo?.notas ?? d.notas ?? null,
                };
            });
        }

        // Obtener IDs de departamentos vinculados a la tarea para filtrado selectivo de teléfonos
        const deptIdsVinculados = (tareaData.departamentos_json || []).map((d: any) => Number(d.id_departamento ?? d.id));

        const contactosEdificio = (contactosRes.data || [])
            .filter(c => {
                const contact = c as any;
                const esDeDeptoVinculado = contact.departamento_id != null && deptIdsVinculados.includes(Number(contact.departamento_id));
                const nombreVisible = (contact.nombre_contacto || contact.nombre || "").trim();
                const esGlobalConIdentidad = contact.id_padre === tareaData.id_edificio && contact.departamento_id === null && nombreVisible !== "";

                return esDeDeptoVinculado || esGlobalConIdentidad;
            })
            .map((c: any) => ({
                ...c,
                nombre_contacto: c.nombre_contacto || c.nombre || "Contacto",
            }))
            .sort((a: any, b: any) => (b.es_principal ? 1 : 0) - (a.es_principal ? 1 : 0));

        // 7. HIDRATACIÓN ATÓMICA DEL SUPERVISOR (NEW - Modo Dios)
        let supervisorData = null;
        if (tareaData.supervisores_json && tareaData.supervisores_json.length > 0) {
            const s = tareaData.supervisores_json[0];
            supervisorData = {
                usuarios: {
                    id: s.id,
                    email: s.email,
                    nombre: s.nombre,
                    color_perfil: s.color_perfil
                }
            };
        }

        // 8. CÁLCULO DE TOTALES FINANCIEROS (Modo Dios) - Usando datos sin filtrar para transparencia total
        const gastosMapeados = (gastosDirectRes.data || []).map((g: any) => ({
            event_id: g.id,
            fecha: g.fecha_gasto || g.created_at?.split('T')[0],
            id_usuario: g.id_usuario,
            id_tarea: g.id_tarea,
            tipo_evento: 'GASTO' as const,
            detalle_tipo: g.tipo_gasto,
            monto: Number(g.monto),
            liquidado: !!g.liquidado,
            id_liquidacion: g.id_liquidacion,
            descripcion: g.descripcion,
            created_at: g.created_at,
            comprobante_url: g.comprobante_url,
            imagen_procesada_url: g.imagen_procesada_url,
            email_usuario: g.usuarios?.email || '',
            nombre_usuario: g.usuarios?.nombre || '',
            rol_usuario: g.usuarios?.rol || '',
            beneficiario_id: g.beneficiario_id || null,
            beneficiario_nombre: g.beneficiario_nombre || null,
            pagado_beneficiario: Boolean(g.pagado_beneficiario),
            titulo_tarea: tareaData.titulo,
            codigo_tarea: tareaData.code || tareaData.codigo,
            nombre_edificio: tareaData.nombre_edificio,
            direccion_edificio: tareaData.direccion_edificio,
            id_supervisor: supervisorData?.usuarios?.id || null,
            ui_metadata: {
                color_perfil: g.usuarios?.color_perfil || '#888888',
                icon: g.tipo_gasto === 'material' ? 'package' : 'receipt',
                status_color: g.liquidado ? '#10b981' : '#f59e0b'
            }
        }));

        const total_gastos_reales = gastosMapeados.reduce((acc: number, g: any) => acc + (Number(g.monto) || 0), 0);

        const visitasFromTask = Array.isArray((tareaData as any).visitas_json) && (tareaData as any).visitas_json.length > 0
            ? (tareaData as any).visitas_json
            : (tareaData.fecha_visita ? [{ fecha: String(tareaData.fecha_visita).split(/[ T]/)[0] }] : []);

        return {
            tarea: tareaLegacy,
            userDetails: usuario,
            supervisor: supervisorData,
            trabajadoresAsignados,
            trabajadoresDisponibles: workersDispRes.data?.map(t => ({ id: t.id, email: t.email, nombre: (t as any).nombre || '', color_perfil: t.color_perfil })) || [],
            supervisoresDisponibles: supervisoresDispRes.data || [],
            usuariosDisponibles: allUsersRes.data || [],
            comentarios: comentariosRes.data?.map(c => ({
                ...c,
                usuarios: {
                    id: c.id_usuario,
                    email: c.email_autor,
                    nombre: c.nombre_autor,
                    code: c.codigo_autor,
                    color_perfil: c.color_autor
                }
            })) || [],
            presupuestoBase: pbData,
            presupuestoFinal: pfFinal,
            proyectados: visitasFromTask,
            gastos: gastosMapeados,
            total_gastos: total_gastos_reales,
            estados: estadosRes.data || [],
            departamentosDisponibles: departamentosEdificio,
            contactos: contactosEdificio
        };

    } catch (error) {
        console.error("Loader Detail Error:", error)
        throw new Error("No se pudo cargar el detalle de la tarea")
    }
}

export async function getCatalogsForWizard() {
    let currentUserRol = null;
    let currentUserId = null;

    try {
        const usuario = await validateSessionAndGetUser();
        if (usuario) {
            currentUserRol = usuario.rol;
            currentUserId = usuario.id;
        }
    } catch (e) {
        console.error("Error validando sesion en catalogos:", e);
    }

    const supabase = await createServerClient();
    const [adminsRes, supervisorsRes, workersRes] = await Promise.all([
        supabase.from('administradores').select('id, nombre').eq('estado', 'activo').order('nombre'),
        supabase.from('usuarios').select('id, email, code').eq('rol', 'supervisor'),
        supabase.from('usuarios').select('id, email, code').eq('rol', 'trabajador')
    ])

    return {
        administradores: adminsRes.data || [],
        supervisores: supervisorsRes.data || [],
        trabajadores: workersRes.data || [],
        currentUserRol,
        currentUserId
    }
}

export async function getPresupuestosBase(tareaIds: number[]) {
    if (!tareaIds || tareaIds.length === 0) return {}

    const { data } = await supabaseAdmin
        .from('presupuestos_base')
        .select('*')
        .in('id_tarea', tareaIds)
        .order('created_at', { ascending: false })

    // Return Record<tareaId, PresupuestoBase>
    const map: Record<number, any> = {}
    if (data) {
        data.forEach((pb: any) => {
            if (!map[pb.id_tarea]) {
                map[pb.id_tarea] = pb
            }
        })
    }
    return map
}
