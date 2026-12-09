import { supabaseAdmin } from '@/lib/supabase-admin'
import { SYSTEM_USER_EMAIL, SYSTEM_USER_ID, type UsuarioSelectorItem, isSystemUser } from '@/lib/usuarios-utils'

/**
 * Carga usuarios reales y activos desde servidor para selectores de agenda y gastos:
 * - Trabajadores solo si tienen configuracion_trabajadores.activo = true
 * - Supervisores (y opcionalmente admins reales), excluyendo siempre SPC SYSTEM
 */
export async function fetchUsuariosParaSelectores(options?: {
    includeAdmins?: boolean
}): Promise<UsuarioSelectorItem[]> {
    const includeAdmins = Boolean(options?.includeAdmins)
    const staffRoles = includeAdmins ? ['supervisor', 'admin'] : ['supervisor']

    const [trabajadoresRes, staffRes] = await Promise.all([
        supabaseAdmin
            .from('usuarios')
            .select('id, email, nombre, rol, color_perfil, configuracion_trabajadores!inner(activo)')
            .eq('rol', 'trabajador')
            .eq('configuracion_trabajadores.activo', true)
            .neq('id', SYSTEM_USER_ID)
            .neq('email', SYSTEM_USER_EMAIL)
            .order('nombre'),
        supabaseAdmin
            .from('usuarios')
            .select('id, email, nombre, rol, color_perfil')
            .in('rol', staffRoles)
            .neq('id', SYSTEM_USER_ID)
            .neq('email', SYSTEM_USER_EMAIL)
            .order('nombre'),
    ])

    const seen = new Set<string>()
    const combined: UsuarioSelectorItem[] = []

    const appendClean = (rows: any[] | null | undefined) => {
        for (const r of rows || []) {
            if (!r?.id || seen.has(r.id) || isSystemUser(r)) continue
            seen.add(r.id)
            combined.push({
                id: r.id,
                email: r.email || null,
                nombre: r.nombre || null,
                rol: r.rol || null,
                color_perfil: r.color_perfil || null,
            })
        }
    }

    appendClean(trabajadoresRes.data)
    appendClean(staffRes.data)

    return combined
}
