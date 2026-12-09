/**
 * SPC TOOLS: loaders de partes de trabajo
 * funciones de lectura server-side usando vistas SQL
 */

import { getSupabaseServer } from '@/lib/supabase-server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { fetchUsuariosParaSelectores } from '@/lib/usuarios-server'

import type {
    PaseListaItem,
    TareaConTrabajadores,
    ResumenPlanificacion,
    AgendaData,
    AgendaEvento
} from './types'

/**
 * obtener tareas activas con trabajadores asignados (para selectores)
 */
export async function getTareasActivasConTrabajadores(
    userId: string,
    userRol: string
): Promise<TareaConTrabajadores[]> {
    // 1. Obtener todas las tareas activas (mismo criterio que /dashboard/tareas solapa 'activas') via supabaseAdmin con filtro de rol estricto
    let query = supabaseAdmin
        .from('vista_tareas_completa')
        .select('*')
        .eq('finalizada', false)
        .not('id_estado_nuevo', 'in', '(4,7,9,11)')
        .order('titulo')

    // 2. Filtrar por rol si no es admin
    if (userRol === 'supervisor') {
        const { data: asigns } = await supabaseAdmin
            .from('supervisores_tareas')
            .select('id_tarea')
            .eq('id_supervisor', userId)

        const ids = asigns?.map(a => a.id_tarea) || []
        if (ids.length === 0) return []
        query = query.in('id', ids)
    } else if (userRol === 'trabajador') {
        const { data: asigns } = await supabaseAdmin
            .from('trabajadores_tareas')
            .select('id_tarea')
            .eq('id_trabajador', userId)

        const ids = asigns?.map(a => a.id_tarea) || []
        if (ids.length === 0) return []
        query = query.in('id', ids)
    }

    const { data: tareas, error } = await query
    if (error || !tareas) return []

    // 3. Mapear al tipo TareaConTrabajadores
    return tareas.map(t => {
        const trabajadoresJson = Array.isArray(t.trabajadores_json) ? t.trabajadores_json : []
        const visitasJson = Array.isArray((t as any).visitas_json) ? (t as any).visitas_json : []
        return {
            id: t.id,
            titulo: t.titulo,
            code: t.code || '',
            nombre_edificio: t.nombre_edificio || '',
            fecha_visita: t.fecha_visita || null,
            visitas_json: visitasJson,
            trabajadores: trabajadoresJson.map((tr: any) => ({
                id: tr.id,
                nombre: tr.nombre || tr.email?.split('@')[0] || 'Sin nombre',
                email: tr.email || '',
                color_perfil: tr.color_perfil || '#6366f1'
            }))
        }
    })
}

/**
 * obtener partes del dia para el pase de lista
 */
export async function getPartesDelDia(
    fecha: string,
    userId: string,
    userRol: string
): Promise<PaseListaItem[]> {
    let query = supabaseAdmin
        .from('vista_actividad_maestra_god_mode')
        .select('*')
        .eq('tipo_evento', 'JORNAL')
        .eq('fecha', fecha)

    // filtrar por rol
    if (userRol === 'supervisor') {
        query = query.eq('id_supervisor', userId)
    } else if (userRol === 'trabajador') {
        query = query.eq('id_usuario', userId)
    }

    const { data, error } = await query

    if (error || !data) return []

    return data.map((a: any) => ({
        id: a.event_id,
        id_tarea: a.id_tarea,
        titulo_tarea: a.titulo_tarea || '',
        codigo_tarea: a.codigo_tarea || '',
        nombre_edificio: a.nombre_edificio || '',
        id_trabajador: a.id_usuario,
        nombre_trabajador: a.nombre_usuario || a.email_usuario?.split('@')[0] || '',
        email_trabajador: a.email_usuario || '',
        color_trabajador: a.ui_metadata?.color_perfil || '#6366f1',
        fecha: a.fecha,
        tipo_jornada: a.detalle_tipo,
        estado: a.estado || 'confirmado',
    }))
}

/**
 * obtener partes de la semana actual (para planificador)
 */
export async function getPartesSemana(
    fechaInicio: string,
    fechaFin: string,
    userId: string,
    userRol: string
): Promise<PaseListaItem[]> {
    let query = supabaseAdmin
        .from('vista_actividad_maestra_god_mode')
        .select('*')
        .eq('tipo_evento', 'JORNAL')
        .gte('fecha', fechaInicio)
        .lte('fecha', fechaFin)

    if (userRol === 'supervisor') {
        query = query.eq('id_supervisor', userId)
    } else if (userRol === 'trabajador') {
        query = query.eq('id_usuario', userId)
    }

    const { data, error } = await query
    if (error || !data) return []

    return data.map((a: any) => ({
        id: a.event_id,
        id_tarea: a.id_tarea,
        titulo_tarea: a.titulo_tarea || '',
        codigo_tarea: a.codigo_tarea || '',
        nombre_edificio: a.nombre_edificio || '',
        id_trabajador: a.id_usuario,
        nombre_trabajador: a.nombre_usuario || a.email_usuario?.split('@')[0] || '',
        email_trabajador: a.email_usuario || '',
        color_trabajador: a.ui_metadata?.color_perfil || '#6366f1',
        fecha: a.fecha,
        tipo_jornada: a.detalle_tipo,
        estado: a.estado || 'confirmado',
    }))
}

/**
 * resumen de planificacion (KPIs)
 */
export async function getResumenPlanificacion(
    fechaInicio: string,
    fechaFin: string,
    userId: string,
    userRol: string
): Promise<ResumenPlanificacion> {
    const partes = await getPartesSemana(fechaInicio, fechaFin, userId, userRol)

    return {
        total_proyectados: partes.filter(p => p.estado === 'proyectado').length,
        total_confirmados: partes.filter(p => p.estado === 'confirmado').length,
        total_pendientes: partes.filter(p => p.estado === 'proyectado').length,
        trabajadores_activos: new Set(partes.map(p => p.id_trabajador)).size,
        tareas_con_actividad: new Set(partes.map(p => p.id_tarea)).size,
    }
}

/**
 * LOADER AGENDA PLATINUM v2
 * Unifica todo en una sola carga server-side
 */
export async function getAgendaDataV2(params: {
    userId: string
    userRol: string
    edificioId?: number
    trabajadorId?: string
    fechaDesde: string
    fechaHasta: string
}): Promise<AgendaData> {
    const { userId, userRol, edificioId, trabajadorId, fechaDesde, fechaHasta } = params

    // 1. Cargar Gastos y Jornales CONFIRMADOS (nunca proyectados) desde vista actividad maestra
    let queryActividad = supabaseAdmin
        .from('vista_actividad_maestra_god_mode')
        .select('*')
        .gte('fecha', fechaDesde)
        .lte('fecha', fechaHasta)

    if (userRol === 'supervisor') {
        queryActividad = queryActividad.eq('id_supervisor', userId)
    } else if (userRol === 'trabajador') {
        queryActividad = queryActividad.eq('id_usuario', userId)
    }

    if (edificioId && edificioId !== 0) {
        queryActividad = queryActividad.eq('id_edificio', edificioId)
    }

    if (trabajadorId && trabajadorId !== "0") {
        queryActividad = queryActividad.eq('id_usuario', trabajadorId)
    }

    const { data: actividadRaw } = await queryActividad
    const actividad = (actividadRaw || []).filter(
        (a: any) => a.tipo_evento !== 'JORNAL' || a.estado === 'confirmado'
    )

    // 2. Cargar Tareas activas (mismo criterio que /dashboard/tareas solapa 'activas')
    let queryTareas = supabaseAdmin
        .from('vista_tareas_completa')
        .select('*')
        .eq('finalizada', false)
        .not('id_estado_nuevo', 'in', '(4,7,9,11)')

    let supervisorTaskIds = new Set<number>()
    let trabajadorTaskIds = new Set<number>()

    if (userRol === 'supervisor') {
        const { data: asigns } = await supabaseAdmin
            .from('supervisores_tareas')
            .select('id_tarea')
            .eq('id_supervisor', userId)
        asigns?.forEach(a => supervisorTaskIds.add(a.id_tarea))
    } else if (userRol === 'trabajador') {
        const { data: asigns } = await supabaseAdmin
            .from('trabajadores_tareas')
            .select('id_tarea')
            .eq('id_trabajador', userId)
        asigns?.forEach(a => trabajadorTaskIds.add(a.id_tarea))
    }

    if (edificioId && edificioId !== 0) {
        queryTareas = queryTareas.eq('id_edificio', edificioId)
    }

    const { data: tareas } = await queryTareas

    // 3. Unificar Eventos
    const eventos: AgendaEvento[] = []

    // Mapear actividad (Jornales confirmados y Gastos)
    actividad.forEach((a: any) => {
        eventos.push({
            id: a.event_id,
            tipo: a.tipo_evento === 'JORNAL' ? 'confirmado' : 'gasto',
            fecha: a.fecha,
            id_tarea: a.id_tarea,
            titulo: a.titulo_tarea || a.descripcion || 'Actividad',
            nombre_edificio: a.nombre_edificio,
            id_usuario: a.id_usuario,
            nombre_usuario: a.nombre_usuario || a.email_usuario?.split('@')[0],
            tipo_jornada: a.detalle_tipo,
        })
    })

    // Mapear visitas operativas desde tareas.visitas_json (y fallback fecha_visita)
    tareas?.forEach((t: any) => {
        const rawVisitas: any[] = Array.isArray(t.visitas_json) ? t.visitas_json : []
        const listaVisitas: Array<{ fecha: string; id_usuario?: string | null; nombre_usuario?: string | null; nota?: string | null }> =
            rawVisitas.length > 0
                ? rawVisitas
                : (t.fecha_visita ? [{ fecha: String(t.fecha_visita).split(/[ T]/)[0] }] : [])

        const trabajadoresArr = Array.isArray(t.trabajadores_json) ? t.trabajadores_json : []

        listaVisitas.forEach((v, idx) => {
            if (!v || !v.fecha) return
            const fechaVisita = String(v.fecha).split(/[ T]/)[0]
            if (fechaVisita < fechaDesde || fechaVisita > fechaHasta) return

            // Seguridad por rol (incluye visitas asignadas directamente en visitas_json)
            if (userRol === 'supervisor') {
                const esSuTarea = supervisorTaskIds.has(t.id)
                const esSuVisita = v.id_usuario === userId
                if (!esSuTarea && !esSuVisita) return
            } else if (userRol === 'trabajador') {
                const enCuadrilla = trabajadorTaskIds.has(t.id)
                const esSuVisita = v.id_usuario === userId
                if (!enCuadrilla && !esSuVisita) return
                // Si la visita especifica otra persona distinta y no es para este trabajador, evitar ruido
                if (v.id_usuario && v.id_usuario !== userId) return
            }

            // Filtro de persona en AgendaFilters (?asignado=...)
            if (trabajadorId && trabajadorId !== '0') {
                const matchVisitaUser = v.id_usuario === trabajadorId
                const matchCuadrilla = !v.id_usuario && trabajadoresArr.some((tr: any) => tr.id === trabajadorId)
                if (!matchVisitaUser && !matchCuadrilla) return
            }

            eventos.push({
                id: `visita-${t.id}-${fechaVisita}-${v.id_usuario || idx}`,
                tipo: 'visita',
                fecha: fechaVisita,
                id_tarea: t.id,
                titulo: t.titulo,
                nombre_edificio: t.nombre_edificio,
                id_usuario: v.id_usuario || undefined,
                nombre_usuario: v.nombre_usuario || undefined,
                nota: v.nota || undefined,
                id_estado_tarea: t.id_estado_nuevo || 1,
                estado_tarea: t.estado_tarea || 'Pendiente',
                prioridad: t.prioridad || 'media'
            })
        })
    })

    // 4. Catalogos para filtros y agendamiento
    const [edificiosRes, usuariosRes, estadosRes, tareasActivas] = await Promise.all([
        supabaseAdmin.from('edificios').select('id, nombre').order('nombre'),
        userRol !== 'trabajador'
            ? fetchUsuariosParaSelectores({ includeAdmins: true }).then(data => ({ data }))
            : Promise.resolve({ data: [] }),
        supabaseAdmin.from('estados_tareas').select('id, nombre, color').order('orden'),
        getTareasActivasConTrabajadores(userId, userRol)
    ])

    return {
        eventos,
        resumen: {
            total_proyectados: eventos.filter(e => e.tipo === 'visita').length,
            total_confirmados: eventos.filter(e => e.tipo === 'confirmado').length,
            total_pendientes: eventos.filter(e => e.tipo === 'visita').length,
            trabajadores_activos: new Set(eventos.filter(e => e.id_usuario).map(e => e.id_usuario)).size,
            tareas_con_actividad: new Set(eventos.filter(e => e.id_tarea).map(e => e.id_tarea)).size,
        },
        catalogos: {
            edificios: edificiosRes.data || [],
            usuarios: (usuariosRes as any).data || [],
            estados: estadosRes.data || [],
            tareas: tareasActivas || []
        }
    }
}
