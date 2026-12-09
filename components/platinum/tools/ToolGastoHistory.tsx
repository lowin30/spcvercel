"use client"

import React, { useState } from "react"
import { GastoEvent } from "./types"
import { format } from "date-fns"
import { es } from "date-fns/locale"
import { Receipt, Eye, HardHat, Package, Edit, Trash2, Loader2, FileDown, CheckCircle2, Clock, Users } from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { eliminarGastoAction, togglePagadoBeneficiarioAction, marcarBeneficiarioPagadoBatchAction } from "@/app/actions/gastos"
import { KPICard } from "../kpi-card"
import { generarGastosTareaPDF } from "@/lib/gastos-pdf"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { useRouter } from "next/navigation"

export function ToolGastoHistory({
    initialData,
    userRole,
    tareaId,
    userId,
    onEdit,
    onDelete
}: {
    initialData: GastoEvent[],
    userRole?: string,
    tareaId?: string,
    userId?: string,
    onEdit?: (gasto: GastoEvent) => void,
    onDelete?: (id: number) => void
}) {
    const router = useRouter()
    const [gastosLocal, setGastosLocal] = useState<GastoEvent[]>(initialData || [])

    React.useEffect(() => {
        setGastosLocal(initialData || [])
    }, [initialData])

    const total = React.useMemo(() =>
        gastosLocal.reduce((acc, g) => acc + (Number(g.monto) || 0), 0)
    , [gastosLocal])

    // Resumen de mano de obra por ayudante (para que el supervisor liquide facil)
    const resumenAyudantes = React.useMemo(() => {
        const map = new Map<string, {
            nombre: string
            total: number
            pendiente: number
            pagado: number
            pendienteIds: number[]
        }>()

        gastosLocal.forEach(g => {
            if (g.detalle_tipo !== 'mano_de_obra') return
            const nombre = g.beneficiario_nombre?.trim() || 'sin asignar'
            const key = nombre.toLowerCase()
            const curr = map.get(key) || { nombre, total: 0, pendiente: 0, pagado: 0, pendienteIds: [] }
            const monto = Math.round(Number(g.monto) || 0)
            curr.total += monto
            if (g.pagado_beneficiario) {
                curr.pagado += monto
            } else {
                curr.pendiente += monto
                curr.pendienteIds.push(Number(String(g.event_id).replace('G-', '')))
            }
            map.set(key, curr)
        })

        return Array.from(map.values()).sort((a, b) => b.pendiente - a.pendiente || b.total - a.total)
    }, [gastosLocal])

    const [isGenerating, setIsGenerating] = useState(false)
    const [isMounted, setIsMounted] = useState(false)
    const [togglingId, setTogglingId] = useState<number | null>(null)
    const [batchLoadingKey, setBatchLoadingKey] = useState<string | null>(null)

    React.useEffect(() => {
        setIsMounted(true)
    }, [])

    const handleDownloadPDF = async (mode: 'materials' | 'full') => {
        if (!tareaId) return
        try {
            setIsGenerating(true)
            const { blob, filename } = await generarGastosTareaPDF(Number(tareaId), { mode })
            const url = window.URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.setAttribute('download', filename)
            document.body.appendChild(link)
            link.click()
            link.parentNode?.removeChild(link)
            window.URL.revokeObjectURL(url)
            toast.success("pdf generado exitosamente")
        } catch (error) {
            console.error("error al generar pdf:", error)
            const errorMsg = error instanceof Error ? error.message : "no se pudo generar el pdf"
            toast.error(errorMsg)
        } finally {
            setIsGenerating(false)
        }
    }

    const handleTogglePagadoAyudante = async (gasto: GastoEvent) => {
        const nextVal = !Boolean(gasto.pagado_beneficiario)
        setTogglingId(gasto.event_id)
        try {
            const res = await togglePagadoBeneficiarioAction(gasto.event_id, nextVal)
            if (!res.success) {
                toast.error(res.error || "no se pudo actualizar")
                return
            }
            setGastosLocal(prev => prev.map(g => g.event_id === gasto.event_id ? { ...g, pagado_beneficiario: nextVal } : g))
            toast.success(nextVal ? "marcado como pagado al ayudante" : "marcado como pendiente de pago")
            router.refresh()
        } finally {
            setTogglingId(null)
        }
    }

    const handlePagarAyudanteBatch = async (nombre: string, ids: number[]) => {
        if (ids.length === 0) return
        setBatchLoadingKey(nombre)
        try {
            const res = await marcarBeneficiarioPagadoBatchAction(ids, true)
            if (!res.success) {
                toast.error(res.error || "no se pudo actualizar")
                return
            }
            const idSet = new Set(ids)
            setGastosLocal(prev => prev.map(g => {
                const numId = Number(String(g.event_id).replace('G-', ''))
                return idSet.has(numId) ? { ...g, pagado_beneficiario: true } : g
            }))
            toast.success(`liquidado a ${nombre}`)
            router.refresh()
        } finally {
            setBatchLoadingKey(null)
        }
    }

    if (!gastosLocal || gastosLocal.length === 0) {
        return (
            <div className="text-center py-12 opacity-50 space-y-2">
                <Receipt className="w-12 h-12 mx-auto stroke-[1] text-muted-foreground" />
                <p className="text-sm font-medium">no hay gastos registrados aun</p>
            </div>
        )
    }

    const hasAyudantesResumen = resumenAyudantes.length > 0 && (userRole === 'admin' || userRole === 'supervisor')

    return (
        <div className="space-y-4">
            {/* Resumen Platinum Sticky */}
            <div className="sticky top-0 z-20 bg-background/95 backdrop-blur-md py-2 px-1 -mx-1 border-b border-border/10 mb-2">
                <div className="flex items-center gap-2">
                    <KPICard
                        label="total gastos de tarea"
                        value={isMounted ? `$ ${Math.round(total).toLocaleString("es-AR")}` : "$ ---"}
                        icon={Receipt}
                        color="text-violet-600"
                        bg="bg-violet-500/10"
                        className="border-violet-500/20 shadow-sm flex-1 sm:max-w-xs"
                    />
                    {tareaId && (
                        <div className="flex items-center gap-1">
                            <button
                                onClick={() => handleDownloadPDF('materials')}
                                disabled={isGenerating}
                                className={cn(
                                    "flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all active:scale-95 shadow-sm border",
                                    "bg-blue-500/10 text-blue-600 border-blue-500/20 hover:bg-blue-500/20",
                                    isGenerating && "opacity-50 cursor-not-allowed"
                                )}
                                title="reporte de materiales (facturacion)"
                            >
                                <Package className="w-4 h-4" />
                            </button>
                            <button
                                onClick={() => handleDownloadPDF('full')}
                                disabled={isGenerating}
                                className={cn(
                                    "flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-all active:scale-95 shadow-sm border",
                                    "bg-violet-500/10 text-violet-600 border-violet-500/20 hover:bg-violet-500/20",
                                    isGenerating && "opacity-50 cursor-not-allowed"
                                )}
                                title="historial detallado (platinum v3.0)"
                            >
                                {isGenerating ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <FileDown className="w-4 h-4" />
                                )}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Accordion compacto para liquidacion a ayudantes */}
            {hasAyudantesResumen && (
                <Accordion type="single" collapsible className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-3">
                    <AccordionItem value="ayudantes" className="border-none">
                        <AccordionTrigger className="py-2.5 hover:no-underline text-xs font-black lowercase text-zinc-700 dark:text-zinc-200">
                            <span className="flex items-center gap-2">
                                <Users className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                                mano de obra por ayudante ({resumenAyudantes.length})
                            </span>
                        </AccordionTrigger>
                        <AccordionContent className="pb-3 space-y-2">
                            {resumenAyudantes.map((item) => (
                                <div key={item.nombre} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs">
                                    <div className="min-w-0">
                                        <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate lowercase">{item.nombre}</p>
                                        <p className="text-[10px] text-zinc-500">
                                            total: $ {Math.round(item.total).toLocaleString("es-AR")} · pagado: $ {Math.round(item.pagado).toLocaleString("es-AR")}
                                        </p>
                                    </div>
                                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-zinc-100 dark:border-zinc-900">
                                        {item.pendiente > 0 ? (
                                            <>
                                                <span className="font-black text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                                    debe $ {Math.round(item.pendiente).toLocaleString("es-AR")}
                                                </span>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={batchLoadingKey === item.nombre}
                                                    onClick={() => handlePagarAyudanteBatch(item.nombre, item.pendienteIds)}
                                                    className="h-7 px-2.5 text-[10px] font-bold rounded-lg border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 shrink-0"
                                                >
                                                    {batchLoadingKey === item.nombre ? <Loader2 className="w-3 h-3 animate-spin" /> : "marcar pagado"}
                                                </Button>
                                            </>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                                <CheckCircle2 className="w-3.5 h-3.5" /> al dia
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            )}

            <div className="space-y-2 pb-4">
                {gastosLocal.map((gasto) => {
                    const canModify = !gasto.liquidado && (userRole === 'admin' || (userRole === 'supervisor' && gasto.id_usuario === userId))
                    const canToggleAyudante = gasto.detalle_tipo === 'mano_de_obra' && (userRole === 'admin' || (userRole === 'supervisor' && gasto.id_usuario === userId))

                    return (
                        <div
                            key={gasto.event_id}
                            className="group bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all hover:border-violet-500/30 hover:shadow-sm"
                        >
                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                <div className={cn(
                                    "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                                    gasto.detalle_tipo === 'material' ? "bg-blue-500/10 text-blue-600" : "bg-orange-500/10 text-orange-600"
                                )}>
                                    {gasto.detalle_tipo === 'material' ? <Package className="w-5 h-5" /> : <HardHat className="w-5 h-5" />}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                                        <span className="text-[10px] font-black text-violet-600 uppercase tracking-tighter leading-none">
                                            {gasto.codigo_tarea}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground font-bold">
                                            {(() => {
                                                if (!isMounted || !gasto.fecha) return '---'
                                                const dateObj = new Date(gasto.fecha)
                                                const isValid = !isNaN(dateObj.getTime())
                                                if (isValid && gasto.fecha.length === 10) {
                                                    dateObj.setMinutes(dateObj.getMinutes() + dateObj.getTimezoneOffset())
                                                }
                                                return isValid ? format(dateObj, 'dd MMM', { locale: es }) : '---'
                                            })()}
                                        </span>
                                        {gasto.beneficiario_nombre && (
                                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-orange-100 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300">
                                                para: {gasto.beneficiario_nombre}
                                            </span>
                                        )}
                                    </div>
                                    <h4 className="text-sm font-bold truncate leading-tight mb-1">{gasto.descripcion}</h4>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: gasto.ui_metadata?.color_perfil || '#cbd5e1' }} />
                                            <span className="text-[10px] text-muted-foreground font-medium truncate">{gasto.nombre_usuario?.split(' ')[0] || 'usuario'}</span>
                                        </div>
                                        {canToggleAyudante && (
                                            <button
                                                type="button"
                                                disabled={togglingId === gasto.event_id}
                                                onClick={() => handleTogglePagadoAyudante(gasto)}
                                                className={cn(
                                                    "inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full border transition-colors",
                                                    gasto.pagado_beneficiario
                                                        ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400"
                                                        : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400"
                                                )}
                                                title="click para cambiar estado de pago al ayudante"
                                            >
                                                {togglingId === gasto.event_id ? (
                                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                                ) : gasto.pagado_beneficiario ? (
                                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                                ) : (
                                                    <Clock className="w-2.5 h-2.5" />
                                                )}
                                                {gasto.pagado_beneficiario ? "pagado ayudante" : "pendiente ayudante"}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-zinc-100 dark:border-zinc-900/60 shrink-0">
                                <div className="sm:text-right shrink-0 flex items-center sm:block gap-2">
                                    <p className="text-base font-black tracking-tight whitespace-nowrap">$ {Math.round(gasto.monto).toLocaleString("es-AR")}</p>
                                    <div className="flex items-center justify-end gap-1 sm:mt-1">
                                        {(gasto.comprobante_url || gasto.imagen_procesada_url) && (
                                            <a
                                                href={gasto.imagen_procesada_url || gasto.comprobante_url || undefined}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="relative group/thumb overflow-hidden w-8 h-8 rounded-md border border-border/50 hover:border-violet-500 transition-all shadow-sm shrink-0"
                                            >
                                                <img
                                                    src={(gasto.imagen_procesada_url || gasto.comprobante_url || '').replace('/upload/', '/upload/w_120,c_fill,g_auto/')}
                                                    alt="Factura"
                                                    className="w-full h-full object-cover group-hover/thumb:scale-110 transition-transform"
                                                />
                                                <div className="absolute inset-0 bg-violet-600/20 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
                                                    <Eye className="w-3 h-3 text-white" />
                                                </div>
                                            </a>
                                        )}
                                        <div className={cn(
                                            "w-1.5 h-1.5 rounded-full ml-1",
                                            gasto.liquidado ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]" : "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.4)]"
                                        )} />
                                    </div>
                                </div>

                                {canModify && (
                                    <div className="flex items-center gap-1 border-l border-border/40 pl-2 ml-1">
                                        <button
                                            onClick={() => onEdit?.(gasto)}
                                            className="p-2 rounded-xl hover:bg-blue-500/10 text-blue-600 transition-all active:scale-95"
                                            title="editar gasto"
                                        >
                                            <Edit className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={async () => {
                                                if (confirm("¿estas seguro de eliminar este gasto y su comprobante fisico?")) {
                                                    try {
                                                        const result = await eliminarGastoAction(gasto.event_id)
                                                        if (!result.success) throw new Error(result.error)
                                                        toast.success("gasto y archivo eliminados")
                                                        setGastosLocal(prev => prev.filter(g => g.event_id !== gasto.event_id))
                                                        onDelete?.(gasto.event_id)
                                                    } catch (error: any) {
                                                        toast.error(error.message || "error al eliminar")
                                                    }
                                                }
                                            }}
                                            className="p-2 rounded-xl hover:bg-red-500/10 text-red-600 transition-all active:scale-95"
                                            title="eliminar gasto"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
