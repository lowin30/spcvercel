'use server'

import { validateSessionAndGetUser } from '@/lib/auth-bridge'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { revalidatePath } from 'next/cache'

export interface VisitaItem {
    fecha: string // YYYY-MM-DD
    id_usuario?: string | null
    nombre_usuario?: string | null
    nota?: string | null
}

export interface VisitaActionResult {
    ok: boolean
    data?: { visitas: VisitaItem[]; fecha_visita: string | null }
    error?: string
}

function getHoyArgentina(): string {
    return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
}

export function normalizeVisitasList(visitas: VisitaItem[]): VisitaItem[] {
    const map = new Map<string, VisitaItem>()

    for (const v of visitas || []) {
        if (!v || !v.fecha) continue
        const cleanFecha = String(v.fecha).split(/[ T]/)[0].trim()
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanFecha)) continue

        const cleanUser = v.id_usuario ? String(v.id_usuario).trim() : null
        const cleanName = v.nombre_usuario ? String(v.nombre_usuario).trim() : null
        const cleanNota = v.nota ? String(v.nota).trim() : null

        const key = `${cleanFecha}::${cleanUser || ''}`
        map.set(key, {
            fecha: cleanFecha,
            ...(cleanUser ? { id_usuario: cleanUser } : {}),
            ...(cleanName ? { nombre_usuario: cleanName } : {}),
            ...(cleanNota ? { nota: cleanNota } : {}),
        })
    }

    return Array.from(map.values()).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

export function computeProximaFechaVisita(visitas: VisitaItem[]): string | null {
    if (!visitas || visitas.length === 0) return null
    const hoy = getHoyArgentina()
    const sorted = [...visitas].sort((a, b) => a.fecha.localeCompare(b.fecha))
    const proxima = sorted.find(v => v.fecha >= hoy) || null
    return proxima ? `${proxima.fecha} 09:00:00` : null
}

async function verificarPermisoTarea(userId: string, rol: string, idTarea: number): Promise<string | null> {
    if (rol === 'admin') return null
    if (rol !== 'supervisor') {
        return 'solo administradores y supervisores pueden programar visitas'
    }

    const { data: supOk } = await supabaseAdmin
        .from('supervisores_tareas')
        .select('id')
        .eq('id_tarea', idTarea)
        .eq('id_supervisor', userId)
        .maybeSingle()

    if (!supOk) {
        return 'no estas asignado como supervisor de esta tarea'
    }
    return null
}

function revalidarRutasVisitas(idTarea: number) {
    revalidatePath('/dashboard/tareas')
    revalidatePath(`/dashboard/tareas/${idTarea}`)
    revalidatePath('/dashboard/agenda')
    revalidatePath('/dashboard')
}

/**
 * Reemplaza o guarda el listado completo de visitas de una tarea (mundo operativo, costo $0).
 * Sincroniza automaticamente tareas.fecha_visita con la proxima visita futura o de hoy.
 */
export async function saveVisitasTareaAction(params: {
    id_tarea: number
    visitas: VisitaItem[]
}): Promise<VisitaActionResult> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user) return { ok: false, error: 'sesion no valida' }

        const permisoError = await verificarPermisoTarea(user.id, user.rol, params.id_tarea)
        if (permisoError) return { ok: false, error: permisoError }

        const normalized = normalizeVisitasList(params.visitas)
        const nextFechaVisita = computeProximaFechaVisita(normalized)

        const { error } = await supabaseAdmin
            .from('tareas')
            .update({
                visitas_json: normalized,
                fecha_visita: nextFechaVisita,
            })
            .eq('id', params.id_tarea)

        if (error) {
            return { ok: false, error: error.message }
        }

        revalidarRutasVisitas(params.id_tarea)
        return {
            ok: true,
            data: { visitas: normalized, fecha_visita: nextFechaVisita }
        }
    } catch (e: any) {
        return { ok: false, error: e.message || 'error al guardar visitas' }
    }
}

/**
 * Agrega una o varias visitas a las ya existentes de una tarea (ideal desde /dashboard/agenda).
 */
export async function addVisitasTareaAction(params: {
    id_tarea: number
    fechas: string[]
    id_usuario?: string | null
    nombre_usuario?: string | null
    nota?: string | null
}): Promise<VisitaActionResult> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user) return { ok: false, error: 'sesion no valida' }

        const permisoError = await verificarPermisoTarea(user.id, user.rol, params.id_tarea)
        if (permisoError) return { ok: false, error: permisoError }

        if (!params.fechas || params.fechas.length === 0) {
            return { ok: false, error: 'selecciona al menos un dia' }
        }

        const { data: tarea, error: fetchError } = await supabaseAdmin
            .from('tareas')
            .select('visitas_json, fecha_visita')
            .eq('id', params.id_tarea)
            .single()

        if (fetchError || !tarea) {
            return { ok: false, error: 'tarea no encontrada' }
        }

        const actuales: VisitaItem[] = Array.isArray(tarea.visitas_json) ? tarea.visitas_json : []
        const nuevas: VisitaItem[] = params.fechas.map(f => ({
            fecha: f,
            id_usuario: params.id_usuario || null,
            nombre_usuario: params.nombre_usuario || null,
            nota: params.nota || null,
        }))

        const merged = normalizeVisitasList([...actuales, ...nuevas])
        const nextFechaVisita = computeProximaFechaVisita(merged)

        const { error: updateError } = await supabaseAdmin
            .from('tareas')
            .update({
                visitas_json: merged,
                fecha_visita: nextFechaVisita,
            })
            .eq('id', params.id_tarea)

        if (updateError) return { ok: false, error: updateError.message }

        revalidarRutasVisitas(params.id_tarea)
        return {
            ok: true,
            data: { visitas: merged, fecha_visita: nextFechaVisita }
        }
    } catch (e: any) {
        return { ok: false, error: e.message || 'error al agregar visitas' }
    }
}

/**
 * Elimina una visita puntual de tareas.visitas_json y recalcula fecha_visita.
 */
export async function removeVisitaTareaAction(params: {
    id_tarea: number
    fecha: string
    id_usuario?: string | null
}): Promise<VisitaActionResult> {
    try {
        const user = await validateSessionAndGetUser()
        if (!user) return { ok: false, error: 'sesion no valida' }

        const permisoError = await verificarPermisoTarea(user.id, user.rol, params.id_tarea)
        if (permisoError) return { ok: false, error: permisoError }

        const { data: tarea, error: fetchError } = await supabaseAdmin
            .from('tareas')
            .select('visitas_json')
            .eq('id', params.id_tarea)
            .single()

        if (fetchError || !tarea) {
            return { ok: false, error: 'tarea no encontrada' }
        }

        const actuales: VisitaItem[] = Array.isArray(tarea.visitas_json) ? tarea.visitas_json : []
        const targetFecha = String(params.fecha).split(/[ T]/)[0]
        const targetUser = params.id_usuario || null

        const restantes = actuales.filter(v => {
            const vFecha = String(v.fecha).split(/[ T]/)[0]
            const vUser = v.id_usuario || null
            if (targetUser) {
                return !(vFecha === targetFecha && vUser === targetUser)
            }
            return !(vFecha === targetFecha && !vUser)
        })

        const normalized = normalizeVisitasList(restantes)
        const nextFechaVisita = computeProximaFechaVisita(normalized)

        const { error: updateError } = await supabaseAdmin
            .from('tareas')
            .update({
                visitas_json: normalized,
                fecha_visita: nextFechaVisita,
            })
            .eq('id', params.id_tarea)

        if (updateError) return { ok: false, error: updateError.message }

        revalidarRutasVisitas(params.id_tarea)
        return {
            ok: true,
            data: { visitas: normalized, fecha_visita: nextFechaVisita }
        }
    } catch (e: any) {
        return { ok: false, error: e.message || 'error al eliminar visita' }
    }
}
