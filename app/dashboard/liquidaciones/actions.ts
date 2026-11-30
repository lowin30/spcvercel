'use server'

import { createServerClient } from '@/lib/supabase-server'
import { revalidatePath } from "next/cache"

export type CreateLiquidacionState = {
    success: boolean
    message: string
    data?: any
}

export async function createLiquidacionAction(prevState: any, formData: FormData): Promise<CreateLiquidacionState> {
    const supabase = await createServerClient()
    const rawData = Object.fromEntries(formData.entries())

    // Parse numeric fields safely
    const parseNumber = (key: string) => {
        const val = rawData[key]
        return val ? Number(val) : 0
    }

    const parseBoolean = (key: string) => rawData[key] === 'true'

    const payload = {
        id_presupuesto_base: parseNumber('id_presupuesto_base'),
        id_tarea: parseNumber('id_tarea'),
        id_usuario_admin: rawData.id_usuario_admin as string,
        id_usuario_supervisor: rawData.id_usuario_supervisor as string,
        gastos_reales: parseNumber('gastos_reales'),
        ganancia_neta: parseNumber('ganancia_neta'),
        ganancia_supervisor: parseNumber('ganancia_supervisor'),
        ganancia_admin: parseNumber('ganancia_admin'),
        total_supervisor: parseNumber('total_supervisor'),
        code: rawData.code as string,
        total_base: parseNumber('total_base'),
        ajuste_admin: parseNumber('ajuste_admin'),
        id_factura: null,
        sobrecosto: parseBoolean('sobrecosto'),
        monto_sobrecosto: parseNumber('monto_sobrecosto'),
        sobrecosto_supervisor: parseNumber('sobrecosto_supervisor'),
        sobrecosto_admin: parseNumber('sobrecosto_admin')
    }

    try {
        // 1. Insertar usando el cliente de servidor (Sujeto a RLS si se configuró, o bypass controlado por rol en app)
        const { data, error } = await supabase
            .from('liquidaciones_nuevas')
            .insert(payload)
            .select('id')
            .single()

        if (error) {
            console.error("Error Server Action createLiquidacion:", error)
            return { success: false, message: `Error BD: ${error.message}` }
        }

        // 2. Ejecutar RPC de liquidación de gastos
        const { error: rpcError } = await supabase.rpc('liquidar_gastos_supervision', {
            p_id_tarea: payload.id_tarea,
            p_id_liquidacion: data.id
        })

        if (rpcError) {
            console.error("Error RPC liquidar_gastos_supervision:", rpcError)
            return {
                success: true,
                message: "Liquidación creada, pero hubo error al marcar gastos como liquidados.",
                data
            }
        }

        revalidatePath('/dashboard/liquidaciones')
        return { success: true, message: "Liquidación creada con éxito", data }

    } catch (e: any) {
        console.error("Exception createLiquidacionAction:", e)
        return { success: false, message: `Error del servidor: ${e.message}` }
    }
}

export async function createAdelantoAction(formData: FormData): Promise<CreateLiquidacionState> {
    const supabase = await createServerClient()
    const rawData = Object.fromEntries(formData.entries())

    const rawMonto = Number(rawData.monto)
    const montoEntero = Math.round(rawMonto)

    const payload = {
        usuario_id: rawData.usuario_id as string,
        monto: montoEntero,
        descripcion: (rawData.descripcion as string) || '',
        fecha: (rawData.fecha as string) || new Date().toLocaleDateString("sv-SE")
    }

    if (!payload.usuario_id || isNaN(payload.monto) || payload.monto <= 0) {
        return { success: false, message: "usuario y monto valido son obligatorios" }
    }

    try {
        const { error } = await supabase
            .from('adelantos')
            .insert(payload)

        if (error) {
            console.error("error createAdelantoAction:", error)
            return { success: false, message: `error bd: ${error.message}` }
        }

        revalidatePath('/dashboard/liquidaciones')
        return { success: true, message: "adelanto registrado con exito" }
    } catch (e: any) {
        console.error("exception createAdelantoAction:", e)
        return { success: false, message: `error del servidor: ${e.message}` }
    }
}

export async function deleteAdelantoAction(id: string): Promise<CreateLiquidacionState> {
    const supabase = await createServerClient()
    
    try {
        // Verificar que no esté liquidado
        const { data: adelanto, error: fetchError } = await supabase
            .from('adelantos')
            .select('estado_liquidado')
            .eq('id', id)
            .single()

        if (fetchError || !adelanto) return { success: false, message: "adelanto no encontrado" }
        if (adelanto.estado_liquidado) return { success: false, message: "no se puede borrar un adelanto ya liquidado" }

        const { error } = await supabase
            .from('adelantos')
            .delete()
            .eq('id', id)

        if (error) throw error

        revalidatePath('/dashboard/liquidaciones')
        return { success: true, message: "adelanto eliminado" }
    } catch (e: any) {
        return { success: false, message: `error: ${e.message}` }
    }
}

export async function updateAdelantoAction(id: string, data: { monto?: number, descripcion?: string }): Promise<CreateLiquidacionState> {
    const supabase = await createServerClient()

    try {
        const updatePayload: any = {}
        if (data.monto !== undefined) {
            updatePayload.monto = Math.round(Number(data.monto))
        }
        if (data.descripcion !== undefined) {
            updatePayload.descripcion = data.descripcion
        }

        const { error } = await supabase
            .from('adelantos')
            .update(updatePayload)
            .eq('id', id)

        if (error) throw error

        revalidatePath('/dashboard/liquidaciones')
        return { success: true, message: "adelanto actualizado" }
    } catch (e: any) {
        return { success: false, message: `error: ${e.message}` }
    }
}

export async function deleteLiquidacionAction(id: number): Promise<CreateLiquidacionState> {
    const supabase = await createServerClient()

    try {
        // 1. Desvincular gastos (gastos_tarea)
        const { error: errorGastos } = await supabase
            .from('gastos_tarea')
            .update({ 
                liquidado: false, 
                id_liquidacion: null, 
                estado: 'aprobado' 
            })
            .eq('id_liquidacion', id)

        if (errorGastos) throw errorGastos

        // NEW: 2. Desvincular jornales (partes_de_trabajo)
        const { error: errorJornales } = await supabase
            .from('partes_de_trabajo')
            .update({ 
                liquidado: false, 
                id_liquidacion: null 
            })
            .eq('id_liquidacion', id)

        if (errorJornales) throw errorJornales

        // 3. Desvincular adelantos (adelantos)
        const { error: errorAdelantos } = await supabase
            .from('adelantos')
            .update({ 
                estado_liquidado: false, 
                liquidacion_id: null 
            })
            .eq('liquidacion_id', id)

        if (errorAdelantos) throw errorAdelantos

        // 4. Borrar la liquidación
        const { error: errorLiq } = await supabase
            .from('liquidaciones_nuevas')
            .delete()
            .eq('id', id)

        if (errorLiq) throw errorLiq

        revalidatePath('/dashboard/liquidaciones')
        return { success: true, message: "liquidacion eliminada y gastos rehabilitados" }
    } catch (e: any) {
        console.error("Error deleteLiquidacionAction:", e)
        return { success: false, message: `error al eliminar: ${e.message}` }
    }
}
