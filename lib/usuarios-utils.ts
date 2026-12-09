export const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000'
export const SYSTEM_USER_EMAIL = 'system@spc.com'

export interface UsuarioSelectorItem {
    id: string
    email?: string | null
    nombre?: string | null
    rol?: string | null
    color_perfil?: string | null
}

/**
 * Identifica cuentas tecnicas del sistema que no deben mostrarse en selectores de personas reales.
 */
export function isSystemUser(u?: { id?: string | null; email?: string | null } | null): boolean {
    if (!u) return true
    const id = String(u.id || '').trim()
    const email = String(u.email || '').trim().toLowerCase()
    return !id || id === SYSTEM_USER_ID || email === SYSTEM_USER_EMAIL
}

/**
 * Devuelve nombre legible del usuario para ordenar y mostrar en selectores.
 */
export function getUsuarioSelectorLabel(u: UsuarioSelectorItem): string {
    if (u.nombre && u.nombre.trim()) return u.nombre.trim()
    if (u.email) return u.email.split('@')[0]
    return 'sin nombre'
}

const ROLE_ORDER_GASTOS: Record<string, number> = {
    trabajador: 0,
    supervisor: 1,
}

const ROLE_ORDER_VISITAS: Record<string, number> = {
    trabajador: 0,
    supervisor: 1,
    admin: 2,
}

/**
 * Filtra beneficiarios validos para gastos de mano de obra:
 * - excluye cuentas de sistema y administradores (no son ayudantes)
 * - excluye al propio supervisor para evitar auto-asignacion y doble cobro
 * - ordena trabajadores (ayudantes) primero y otros supervisores despues
 */
export function filterAyudantesParaGasto<T extends UsuarioSelectorItem>(
    usuarios: T[],
    currentUserId?: string,
    currentUserRole?: string
): T[] {
    return (usuarios || [])
        .filter((u) => {
            if (isSystemUser(u)) return false
            if (u.rol === 'admin') return false
            if (currentUserRole === 'supervisor' && currentUserId && u.id === currentUserId) {
                return false
            }
            return u.rol === 'trabajador' || u.rol === 'supervisor' || !u.rol
        })
        .sort((a, b) => {
            const rankA = ROLE_ORDER_GASTOS[a.rol || ''] ?? 2
            const rankB = ROLE_ORDER_GASTOS[b.rol || ''] ?? 2
            if (rankA !== rankB) return rankA - rankB
            return getUsuarioSelectorLabel(a).localeCompare(getUsuarioSelectorLabel(b), 'es')
        })
}

/**
 * Filtra usuarios reales para asignacion operativa en agenda / visitas (excluye SPC SYSTEM).
 */
export function filterUsuariosParaVisitas<T extends UsuarioSelectorItem>(usuarios: T[]): T[] {
    return (usuarios || [])
        .filter((u) => !isSystemUser(u))
        .sort((a, b) => {
            const rankA = ROLE_ORDER_VISITAS[a.rol || ''] ?? 3
            const rankB = ROLE_ORDER_VISITAS[b.rol || ''] ?? 3
            if (rankA !== rankB) return rankA - rankB
            return getUsuarioSelectorLabel(a).localeCompare(getUsuarioSelectorLabel(b), 'es')
        })
}
