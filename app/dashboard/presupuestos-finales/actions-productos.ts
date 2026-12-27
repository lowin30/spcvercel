'use server'

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { supabaseAdmin } from "@/lib/supabase-admin"
import { validateSessionAndGetUser } from "@/lib/auth-bridge"

const CrearProductoSchema = z.object({
    nombre: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(200),
    descripcion: z.string().trim().max(2000).optional().nullable(),
    precio: z.number().finite().min(0, "El precio no puede ser negativo"),
    categoria_id: z.string().uuid("Selecciona una categoría válida"),
    palabras_clave: z.string().trim().max(500).optional().nullable(),
})

export async function crearProductoDesdePresupuestoAction(input: z.infer<typeof CrearProductoSchema>) {
    try {
        const user = await validateSessionAndGetUser()
        if (!user || user.rol !== 'admin') {
            return { success: false, error: "Acceso denegado. Solo administradores pueden crear productos." }
        }

        const parsed = CrearProductoSchema.safeParse(input)
        if (!parsed.success) {
            return { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos" }
        }

        const precioRedondeado = Math.round(parsed.data.precio)
        const historialInicial = [
            {
                fecha: new Date().toISOString(),
                anterior: null,
                nuevo: precioRedondeado,
                origen: 'manual',
                usuario: user.id || null,
            }
        ]

        const { data, error } = await supabaseAdmin
            .from('productos')
            .insert({
                nombre: parsed.data.nombre,
                descripcion: parsed.data.descripcion || null,
                precio: precioRedondeado,
                categoria_id: parsed.data.categoria_id,
                palabras_clave: parsed.data.palabras_clave || null,
                activo: true,
                origen_precio: 'manual',
                historial_precios: historialInicial,
            })
            .select('id, code, nombre, descripcion, precio, categoria_id, activo, origen_precio, palabras_clave, historial_precios, categorias_productos(id, nombre)')
            .single()

        if (error || !data) {
            console.error("[crearProductoDesdePresupuestoAction] Error:", error)
            return { success: false, error: error?.message || "No se pudo guardar el producto." }
        }

        revalidatePath('/dashboard/productos')
        revalidatePath('/dashboard/presupuestos-finales')
        return { success: true, data }
    } catch (err: any) {
        console.error("[crearProductoDesdePresupuestoAction] Exception:", err)
        return { success: false, error: err?.message || "Error inesperado al crear producto." }
    }
}
