"use client"

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { PlusCircle, Loader2, Landmark, ChevronDown, ChevronUp, History, Info, Trash2, Check, X, Edit2, Search, ExternalLink } from 'lucide-react'
import { formatDate } from '@/lib/date-utils'
import { toast } from 'sonner'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { generarPagoLiquidacionesPDF } from '@/lib/pdf-liquidaciones-bulk-generator'
import { LiquidacionDTO, CuentaCorrienteDTO } from '@/app/dashboard/liquidaciones/loader'
import { AdelantoTool } from '@/components/tools/AdelantoTool'
import { createAdelantoAction, deleteAdelantoAction, updateAdelantoAction, deleteLiquidacionAction } from "@/app/dashboard/liquidaciones/actions"
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { motion, AnimatePresence } from 'framer-motion'
import Fuse from 'fuse.js'

interface LiquidacionesClientWrapperProps {
    initialLiquidaciones: LiquidacionDTO[]
    initialCuentaCorriente: CuentaCorrienteDTO | null
    userRole: string
    supervisores?: { id: string; email: string; nombre?: string }[]
}

export function LiquidacionesClientWrapper({
    initialLiquidaciones: liquidaciones,
    initialCuentaCorriente,
    userRole,
    supervisores = []
}: LiquidacionesClientWrapperProps) {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()

    const [loading, setLoading] = useState(false)
    const [isAdelantoOpen, setIsAdelantoOpen] = useState(false)
    const [selectedIds, setSelectedIds] = useState<(number | string)[]>([])
    const [expandedAdelantos, setExpandedAdelantos] = useState<number[]>([])
    const [editingAdelantoId, setEditingAdelantoId] = useState<string | null>(null)
    const [editValues, setEditValues] = useState<{ id: string, descripcion: string, monto: number } | null>(null)
    const [isActionLoading, setIsActionLoading] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState('')

    // Filtros desde URL (Next.js 15 Server-First)
    const supervisorEmail = searchParams.get('supervisor') || '_todos_'
    const estado = searchParams.get('estado') || 'no_pagadas'

    const activeSupervisor = supervisores.find(s => s.email === supervisorEmail)

    const supabase = createClient()

    const updateFilters = (key: string, value: string) => {
        const params = new URLSearchParams(searchParams.toString())
        if (value === '_todos_') {
            params.delete(key)
        } else {
            params.set(key, value)
        }
        router.push(`${pathname}?${params.toString()}`)
        setSelectedIds([]) // Limpiar selección al filtrar
    }

    const formatCurrency = (amount: number | undefined) => {
        if (amount === undefined) return '-'
        return new Intl.NumberFormat('es-AR', {
            style: 'currency',
            currency: 'ARS',
            minimumFractionDigits: 0,
        }).format(amount);
    };

    // Fuse.js: busqueda difusa tolerante a errores y palabras parciales
    const fuseInstance = useMemo(() => new Fuse(liquidaciones, {
        keys: [
            { name: 'titulo_tarea', weight: 0.7 },
            { name: 'code', weight: 0.15 },
            { name: 'code_factura', weight: 0.15 }
        ],
        threshold: 0.35,
        minMatchCharLength: 2,
        ignoreLocation: true,
    }), [liquidaciones])

    const liquidacionesFiltradas = useMemo(() => {
        if (!searchTerm.trim()) return liquidaciones
        return fuseInstance.search(searchTerm).map(r => r.item)
    }, [searchTerm, liquidaciones, fuseInstance])

    // KPIs sobre resultados filtrados
    const kpiPendiente = useMemo(() => liquidacionesFiltradas.filter(l => !l.pagada).reduce((acc, l) => acc + (l.total_supervisor || 0), 0), [liquidacionesFiltradas])
    const kpiPagado = useMemo(() => liquidacionesFiltradas.filter(l => l.pagada).reduce((acc, l) => acc + (l.total_supervisor || 0), 0), [liquidacionesFiltradas])

    const visibleTaskIds = liquidacionesFiltradas.filter(l => !l.pagada).map(l => l.id)
    const visibleAdvanceIds = initialCuentaCorriente?.detalle_adelantos_json.map(a => a.id) || []
    const allVisibleIds = [...visibleTaskIds, ...visibleAdvanceIds]

    const allSelected = allVisibleIds.length > 0 && allVisibleIds.every(id => selectedIds.includes(id))
    const isIndeterminate = allVisibleIds.some(id => selectedIds.includes(id)) && !allSelected

    // Calculo de totales sobre TODAS las liquidaciones (conserva seleccion al buscar)
    const totals = liquidaciones.reduce((acc, liq) => {
        if (selectedIds.includes(liq.id) && !liq.pagada) {
            acc.bruto += (liq.total_supervisor || 0)
        }
        return acc
    }, { bruto: 0 })

    // Nota: El adelanto es por supervisor, no por liquidación. 
    // Si filtramos por supervisor, podemos mostrar el total de adelantos pendientes una sola vez.
    const uniqueSupervisorIds = Array.from(new Set(
        liquidaciones
            .filter(l => selectedIds.includes(l.id))
            .map(l => l.id_usuario_supervisor)
            .filter(Boolean)
    ))

    // Calculo de adelantos granulares (Phase 2.2)
    const totalAdelantosPosibles = initialCuentaCorriente?.total_adelantos_pendientes || 0
    const allAdvancesSelected = visibleAdvanceIds.length > 0 && visibleAdvanceIds.every(id => selectedIds.includes(id))
    
    const totalAdelantosADeducir = (initialCuentaCorriente?.detalle_adelantos_json || [])
        .reduce((acc, curr) => selectedIds.includes(curr.id) ? acc + curr.monto : acc, 0)

    const totalSeleccionadoNeto = totals.bruto - totalAdelantosADeducir

    const toggleSelectAll = (checked: boolean | string) => {
        const isChecked = checked === true || checked === 'indeterminate'
        if (isChecked) {
            setSelectedIds(allVisibleIds)
        } else {
            setSelectedIds([]) 
        }
    }

    const toggleSelect = (id: number | string, checked: boolean | string) => {
        const isChecked = checked === true || checked === 'indeterminate'
        setSelectedIds(prev => isChecked ? Array.from(new Set([...prev, id])) : prev.filter(x => x !== id))
    }

    const toggleAdelantos = (id: number) => {
        setExpandedAdelantos(prev => 
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        )
    }

    const handleUpdateAdelanto = async (id: string) => {
        if (!editValues || isActionLoading) return
        setIsActionLoading(id)
        try {
            const res = await updateAdelantoAction(id, { 
                descripcion: editValues.descripcion, 
                monto: editValues.monto 
            })
            if (res.success) {
                toast.success("adelanto actualizado")
                setEditingAdelantoId(null)
                router.refresh()
            } else {
                toast.error(res.message)
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsActionLoading(null)
        }
    }

    const handleDeleteAdelanto = async (id: string) => {
        if (!window.confirm("¿borrar este adelanto pendiente?")) return
        setIsActionLoading(id)
        try {
            const res = await deleteAdelantoAction(id)
            if (res.success) {
                toast.success("adelanto eliminado")
                setSelectedIds(prev => prev.filter(x => x !== id))
                router.refresh()
            } else {
                toast.error(res.message)
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsActionLoading(null)
        }
    }

    const handleDeleteLiquidacion = async (id: number, pagada: boolean) => {
        const confirmMsg = pagada 
            ? "¿esta liquidacion ya figura como PAGADA. ¿estas seguro de que quieres eliminarla y rehabilitar los gastos?"
            : "¿borrar esta liquidacion y rehabilitar sus gastos?"
        
        if (!window.confirm(confirmMsg)) return
        
        setIsActionLoading(id.toString())
        try {
            const res = await deleteLiquidacionAction(id)
            if (res.success) {
                toast.success("liquidacion eliminada")
                router.refresh()
            } else {
                toast.error(res.message)
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setIsActionLoading(null)
        }
    }

    const pagarSeleccionadas = async () => {
        const seleccionadasSoloIds = selectedIds.filter(id => typeof id === 'number') as number[]
        const adelantosIds = selectedIds.filter(id => typeof id === 'string') as string[]
        
        if (seleccionadasSoloIds.length === 0) return

        // Regla estricta: liquidar y pagar a un solo supervisor a la vez
        const supsEnLiqs = Array.from(new Set(
            liquidaciones
                .filter(l => seleccionadasSoloIds.includes(l.id))
                .map(l => l.email_supervisor || l.id_usuario_supervisor)
                .filter(Boolean)
        ))

        const supsEnAds = Array.from(new Set(
            (initialCuentaCorriente?.detalle_adelantos_json || [])
                .filter(a => adelantosIds.includes(a.id))
                .map(a => a.email_supervisor || a.usuario_id)
                .filter(Boolean)
        ))

        const totalSups = new Set([...supsEnLiqs, ...supsEnAds])
        if (totalSups.size > 1) {
            toast.error("debes pagar a un solo supervisor a la vez. no se pueden mezclar supervisores.")
            return
        }
        
        const mensaje = adelantosIds.length > 0
            ? `confirmar pago neto de ${formatCurrency(totalSeleccionadoNeto)}?\n(bruto: ${formatCurrency(totals.bruto)} - adelantos saldados: ${formatCurrency(totalAdelantosADeducir)})`
            : `confirmar pago bruto de ${formatCurrency(totals.bruto)}?\n(no se descontaran adelantos)`

        const confirmado = window.confirm(mensaje)
        if (!confirmado) return

        setLoading(true)
        try {
            const { data, error } = await supabase.rpc('pagar_liquidaciones_supervisores', { 
                p_ids: seleccionadasSoloIds,
                p_adelantos_ids: adelantosIds 
            })

            if (error) throw error

            const result = Array.isArray(data) ? data[0] : (data as any)
            const count = result?.cantidad_actualizadas || 0
            const tot = Number(result?.total_pagado || 0)

            toast.success('pago completado', { description: `actualizadas: ${count} — total pagado: ${formatCurrency(tot)}` })

            // Generar PDF
            try {
                const itemsParaPdf = liquidaciones
                    .filter(l => selectedIds.includes(l.id))
                    .map(l => ({
                        titulo_tarea: l.titulo_tarea || 'N/A',
                        total_base: l.total_base || 0,
                        gastos_reales: l.gastos_reales || 0,
                        ganancia_neta: l.ganancia_neta || 0,
                        ganancia_supervisor: l.ganancia_supervisor || 0,
                        total_supervisor: l.total_supervisor || 0,
                        detalle_gastos_json: l.detalle_gastos_json || []
                    }))

                const supEmail = (supervisorEmail && supervisorEmail !== '_todos_')
                    ? supervisorEmail
                    : (liquidaciones.find(l => selectedIds.includes(l.id)) as any)?.email_supervisor

                // Detalle de adelantos para el reporte (Solo los seleccionados)
                const detalleAdelantos = (initialCuentaCorriente?.detalle_adelantos_json || [])
                    .filter(a => selectedIds.includes(a.id))

                const blob = await generarPagoLiquidacionesPDF({
                    liquidaciones: itemsParaPdf,
                    totalPagado: totalSeleccionadoNeto,
                    supervisorEmail: supEmail,
                    adelantos: {
                        total: totalAdelantosADeducir,
                        items: detalleAdelantos
                    }
                } as any)

                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url

                // Nombre descriptivo con supervisor real y timestamp para evitar (1)
                const supObj = supervisores.find(s => s.email === supEmail)
                const firstLiq = liquidaciones.find(l => selectedIds.includes(l.id))
                const rawName = supObj?.nombre || firstLiq?.nombre_supervisor || (supEmail ? supEmail.split('@')[0] : 'supervisor')
                const cleanName = rawName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
                const now = new Date()
                const fechaStr = now.toLocaleDateString("sv-SE")
                const horaStr = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`

                a.download = `liquidacion_${cleanName}_${fechaStr}_${horaStr}.pdf`
                a.click()
                URL.revokeObjectURL(url)

            } catch (pdfErr) {
                console.error("error generando pdf:", pdfErr)
                toast.error("pago registrado, pero fallo la generacion del pdf")
            }

            // Refrescar para ver cambios
            router.refresh()
            setSelectedIds([])

        } catch (err: any) {
            toast.error('error al pagar', { description: err.message })
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="w-full max-w-full min-w-0 px-1 sm:px-0 py-1 space-y-4 pb-44 sm:pb-8 overflow-x-hidden">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between min-w-0">
                <div className="space-y-1 min-w-0">
                    <h1 className="text-xl sm:text-3xl font-black tracking-tight text-zinc-950 dark:text-white">liquidaciones <span className="text-zinc-500 font-serif italic">platinum</span></h1>
                    <p className="text-zinc-500 text-[11px] sm:text-sm uppercase tracking-wider sm:tracking-widest font-bold break-words">
                        finanzas de supervisor y gestion de capital.
                    </p>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                    {userRole === 'admin' && (
                        <Dialog open={isAdelantoOpen} onOpenChange={setIsAdelantoOpen}>
                            <DialogTrigger asChild>
                                <Button variant="outline" className="flex-1 sm:flex-none bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 rounded-2xl font-bold text-xs sm:text-sm">
                                    <Landmark className="mr-2 h-4 w-4 shrink-0" />
                                    + anotar adelanto
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="w-[95vw] max-w-md p-0 bg-transparent border-none shadow-none [&>button]:hidden">
                                <AdelantoTool 
                                    supervisores={supervisores} 
                                    defaultSupervisorId={activeSupervisor?.id}
                                    onClose={() => {
                                        setIsAdelantoOpen(false)
                                        router.refresh()
                                    }}
                                />
                            </DialogContent>
                        </Dialog>
                    )}

                    {userRole === 'admin' && (
                        <Button asChild className="flex-1 sm:flex-none bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white rounded-2xl font-black text-xs sm:text-sm">
                            <Link href={supervisorEmail && supervisorEmail !== '_todos_' ? `/dashboard/liquidaciones/nueva?supervisor=${encodeURIComponent(supervisorEmail)}` : "/dashboard/liquidaciones/nueva"}>
                                <PlusCircle className="mr-2 h-4 w-4 shrink-0" />
                                + nueva liquidacion
                            </Link>
                        </Button>
                    )}
                </div>
            </div>

            {/* Accesos Rapidos por Supervisor (Platinum Pills) */}
            {userRole === 'admin' && supervisores.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 min-w-0">
                    <span className="text-[10px] font-black uppercase text-zinc-400 mr-1">supervisor:</span>
                    <button
                        onClick={() => updateFilters('supervisor', '_todos_')}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all ${
                            supervisorEmail === '_todos_'
                                ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-sm ring-1 ring-zinc-800 dark:ring-zinc-200'
                                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800'
                        }`}
                    >
                        todos
                    </button>
                    {supervisores.map(s => {
                        const isSelected = supervisorEmail === s.email
                        const label = s.nombre || s.email.split('@')[0]
                        return (
                            <button
                                key={s.id}
                                onClick={() => updateFilters('supervisor', s.email)}
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all max-w-full truncate ${
                                    isSelected
                                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950 shadow-sm ring-1 ring-emerald-600'
                                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800'
                                }`}
                            >
                                {label}
                            </button>
                        )
                    })}
                </div>
            )}

            {/* Buscador Fuzzy Platinum */}
            <div className="space-y-3">
                <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                    <Input
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        placeholder="buscar por tarea, codigo... (tolera errores)"
                        className="pl-10 pr-10 h-12 rounded-2xl bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 text-sm"
                    />
                    {searchTerm && (
                        <button
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors p-1"
                            aria-label="limpiar busqueda"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>

                {/* Filtros secundarios */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                    {userRole === 'admin' && (
                        <div className="space-y-1.5 min-w-0">
                            <label className="text-[10px] font-black uppercase text-zinc-500 ml-1">filtrar por supervisor</label>
                            <Select value={supervisorEmail} onValueChange={(v) => updateFilters('supervisor', v)}>
                                <SelectTrigger className="w-full min-w-0 [&>span]:truncate bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-300 h-11 rounded-2xl">
                                    <SelectValue placeholder="todos los supervisores" />
                                </SelectTrigger>
                                <SelectContent className="max-w-[92vw] bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800">
                                    <SelectItem value="_todos_">todos los supervisores</SelectItem>
                                    {supervisores.map(s => (
                                        <SelectItem key={s.id} value={s.email}>
                                            {s.nombre || s.email}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <div className="space-y-1.5 min-w-0">
                        <label className="text-[10px] font-black uppercase text-zinc-500 ml-1">estado de pago</label>
                        <Select value={estado} onValueChange={(v) => updateFilters('estado', v)}>
                            <SelectTrigger className="w-full min-w-0 [&>span]:truncate bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-950 dark:text-zinc-300 h-11 rounded-2xl">
                                <SelectValue placeholder="estado" />
                            </SelectTrigger>
                            <SelectContent className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800">
                                <SelectItem value="no_pagadas">no pagadas</SelectItem>
                                <SelectItem value="pagadas">pagadas</SelectItem>
                                <SelectItem value="todas">todas</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            </div>

            {/* Sumario de Seleccion (FAB Movil / Sticky Desktop) */}
            <AnimatePresence>
                {selectedIds.length > 0 && (
                    <motion.div 
                        initial={{ y: 100 }}
                        animate={{ y: 0 }}
                        exit={{ y: 100 }}
                        className="fixed bottom-4 left-3 right-3 z-50 sm:relative sm:bottom-0 sm:left-0 sm:right-0"
                    >
                        <Card className="bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border-emerald-500/30 shadow-2xl shadow-emerald-500/10 rounded-3xl overflow-hidden">
                            <CardContent className="p-3 sm:p-4 flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-center justify-between">
                                <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 w-full sm:w-auto">
                                    <div className="hidden sm:block shrink-0">
                                        <Badge variant="outline" className="border-emerald-500/50 text-emerald-700 dark:text-emerald-400 bg-emerald-500/5">
                                            {selectedIds.length} seleccionadas
                                        </Badge>
                                    </div>
                                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-x-4 gap-y-2 w-full sm:w-auto">
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-[10px] font-black uppercase text-zinc-500 dark:text-zinc-400">bruto acumulado</span>
                                            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{formatCurrency(totals.bruto)}</span>
                                        </div>
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-500">deduccion adelantos</span>
                                            <span className="text-sm font-bold text-rose-600 dark:text-rose-400">-{formatCurrency(totalAdelantosADeducir)}</span>
                                        </div>
                                        <div className="flex flex-col sm:ml-2 border-t sm:border-t-0 sm:border-l border-zinc-200 dark:border-zinc-800 pt-2 sm:pt-0 sm:pl-6 col-span-2">
                                            <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-500">pago neto final</span>
                                            <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(totalSeleccionadoNeto)}</span>
                                        </div>
                                    </div>
                                </div>
                                <Button 
                                    onClick={pagarSeleccionadas} 
                                    disabled={loading}
                                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-black px-6 h-11 rounded-2xl shadow-lg shadow-emerald-600/20 shrink-0"
                                >
                                    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'confirmar y pagar'}
                                </Button>
                            </CardContent>
                        </Card>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-900 rounded-2xl">
                    <CardContent className="p-3">
                        <p className="text-[9px] font-black uppercase text-zinc-400 tracking-widest">pendiente</p>
                        <p className="text-lg font-black text-rose-600 dark:text-rose-400 mt-0.5">{formatCurrency(kpiPendiente)}</p>
                    </CardContent>
                </Card>
                <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-900 rounded-2xl">
                    <CardContent className="p-3">
                        <p className="text-[9px] font-black uppercase text-zinc-400 tracking-widest">cobrado</p>
                        <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCurrency(kpiPagado)}</p>
                    </CardContent>
                </Card>
                {initialCuentaCorriente && initialCuentaCorriente.total_adelantos_pendientes > 0 && (
                    <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-900 rounded-2xl col-span-2 sm:col-span-1">
                        <CardContent className="p-3">
                            <p className="text-[9px] font-black uppercase text-zinc-400 tracking-widest">adelantos activos</p>
                            <p className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5">-{formatCurrency(initialCuentaCorriente.total_adelantos_pendientes)}</p>
                        </CardContent>
                    </Card>
                )}
            </div>

            {/* Listado Principal - Platinum Cards */}
            <div className="space-y-4">
                <div className="flex items-center gap-2 px-1">
                    <Checkbox 
                        checked={allSelected ? true : (isIndeterminate ? 'indeterminate' : false)} 
                        onCheckedChange={toggleSelectAll} 
                        className="rounded-md border-zinc-300 dark:border-zinc-700 data-[state=checked]:bg-zinc-900 dark:data-[state=checked]:bg-zinc-100" 
                    />
                    <span className="text-xs font-bold uppercase tracking-widest text-zinc-600">
                        {searchTerm ? `${liquidacionesFiltradas.length} resultado${liquidacionesFiltradas.length !== 1 ? 's' : ''}` : `seleccionar toda la lista (${allVisibleIds.length})`}
                    </span>
                </div>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Tarjeta Especial de Adelantos (Saldo Vivo Granular) */}
                    {totalAdelantosPosibles > 0 && estado !== 'pagadas' && (
                        <Card className={`bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50 hover:border-rose-300 dark:hover:border-rose-800 transition-colors rounded-3xl overflow-hidden group lg:col-span-2 ${totalAdelantosADeducir > 0 ? 'ring-1 ring-rose-500/30 border-rose-500/20' : ''}`}>
                            <div className="p-3 sm:p-4 flex items-start sm:items-center gap-3">
                                <Checkbox 
                                    checked={allAdvancesSelected} 
                                    onCheckedChange={(c) => {
                                        const isChecked = c === true || c === 'indeterminate'
                                        if (isChecked) {
                                            setSelectedIds(prev => Array.from(new Set([...prev, ...visibleAdvanceIds])))
                                        } else {
                                            setSelectedIds(prev => prev.filter(x => !visibleAdvanceIds.includes(x as string)))
                                        }
                                    }}
                                    className="mt-0.5 sm:mt-0 h-5 w-5 rounded-lg border-rose-300 dark:border-rose-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600 shrink-0"
                                />
                                <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3">
                                    <div className="min-w-0">
                                        <h3 className="font-bold text-sm sm:text-base text-rose-950 dark:text-rose-100 flex items-center gap-2">
                                            <Landmark className="h-4 w-4 text-rose-600 dark:text-rose-500 shrink-0" />
                                            <span className="truncate">saldar cuenta corriente</span>
                                        </h3>
                                        <p className="text-[10px] font-black uppercase text-rose-600/70 dark:text-rose-400/70 tracking-widest mt-0.5">
                                            adelantos pendientes de liquidar.
                                        </p>
                                    </div>
                                    <div className="sm:text-right shrink-0">
                                        <span className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400">-{formatCurrency(totalAdelantosPosibles)}</span>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Detalle Expandible de Cuenta Corriente (Phase 2.1) */}
                            {initialCuentaCorriente?.detalle_adelantos_json && initialCuentaCorriente.detalle_adelantos_json.length > 0 && (
                                <div className="px-3 pb-3 sm:px-4 sm:pb-4 space-y-2.5">
                                    <button 
                                        onClick={() => setExpandedAdelantos(prev => prev.includes(0) ? [] : [0])}
                                        className="flex items-center gap-1.5 text-[10px] font-black uppercase text-rose-600/80 dark:text-rose-400/80 hover:text-rose-500 transition-colors"
                                    >
                                        {expandedAdelantos.includes(0) ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                        ver desglose de cuenta corriente ({initialCuentaCorriente.detalle_adelantos_json.length})
                                    </button>
                                    <AnimatePresence>
                                        {expandedAdelantos.includes(0) && (
                                            <motion.div 
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                className="overflow-hidden"
                                            >
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                                    {initialCuentaCorriente.detalle_adelantos_json.map((a) => {
                                                        const isEditing = editingAdelantoId === a.id
                                                        const isLoading = isActionLoading === a.id

                                                        return (
                                                            <div key={a.id} className={`flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 bg-rose-500/5 dark:bg-rose-500/10 rounded-xl border transition-all ${selectedIds.includes(a.id) ? 'border-rose-500/40 bg-rose-500/10' : 'border-rose-500/15'} text-[11px] group/item`}>
                                                                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                                                    <Checkbox 
                                                                        checked={selectedIds.includes(a.id)}
                                                                        onCheckedChange={(c) => toggleSelect(a.id, c)}
                                                                        disabled={isEditing || !!isLoading}
                                                                        className="mt-0.5 h-4 w-4 rounded-md border-rose-300 dark:border-rose-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600 shrink-0"
                                                                    />
                                                                    
                                                                    {isEditing ? (
                                                                        <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                                                                            <Input 
                                                                                value={editValues?.descripcion}
                                                                                onChange={(e) => setEditValues(prev => prev ? { ...prev, descripcion: e.target.value } : null)}
                                                                                className="h-8 text-[11px] bg-white dark:bg-zinc-900 border-rose-200 dark:border-rose-800"
                                                                                autoFocus
                                                                            />
                                                                            <div className="flex items-center gap-1.5">
                                                                                <Input 
                                                                                    type="number"
                                                                                    step="1"
                                                                                    min="1"
                                                                                    value={editValues?.monto}
                                                                                    onChange={(e) => setEditValues(prev => prev ? { ...prev, monto: Math.round(Number(e.target.value)) } : null)}
                                                                                    className="h-8 flex-1 sm:w-24 text-[11px] bg-white dark:bg-zinc-900 border-rose-200 dark:border-rose-800"
                                                                                />
                                                                                <Button 
                                                                                    size="icon" 
                                                                                    className="h-8 w-8 bg-emerald-600 hover:bg-emerald-500 rounded-lg shrink-0"
                                                                                    onClick={() => handleUpdateAdelanto(a.id)}
                                                                                    disabled={!!isLoading}
                                                                                >
                                                                                    {isLoading ? <Loader2 className="h-3 w-3 animate-spin"/> : <Check className="h-3 w-3"/>}
                                                                                </Button>
                                                                                <Button 
                                                                                    size="icon" 
                                                                                    variant="ghost" 
                                                                                    className="h-8 w-8 text-rose-500 hover:bg-rose-500/10 rounded-lg shrink-0"
                                                                                    onClick={() => setEditingAdelantoId(null)}
                                                                                    disabled={!!isLoading}
                                                                                >
                                                                                    <X className="h-3 w-3"/>
                                                                                </Button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <div className="flex-1 flex items-start justify-between gap-2 min-w-0">
                                                                            <div className="flex flex-col min-w-0 flex-1">
                                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                                    <span className="text-rose-950 dark:text-rose-200 font-bold break-words">{a.descripcion}</span>
                                                                                    {a.nombre_supervisor && (
                                                                                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200">
                                                                                            {a.nombre_supervisor}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                                <span className="text-rose-600/70 dark:text-rose-400/70 text-[9px] uppercase font-black">{formatDate(a.fecha)}</span>
                                                                            </div>
                                                                            <span className="text-rose-600 dark:text-rose-400 font-black shrink-0 whitespace-nowrap">{formatCurrency(a.monto)}</span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                
                                                                {!isEditing && (
                                                                    <div className="flex items-center justify-end gap-1 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 transition-opacity shrink-0 border-t sm:border-t-0 border-rose-500/10 pt-1 sm:pt-0">
                                                                        <Button 
                                                                            size="icon" 
                                                                            variant="ghost" 
                                                                            className="h-7 w-7 text-zinc-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg"
                                                                            onClick={() => {
                                                                                setEditingAdelantoId(a.id)
                                                                                setEditValues({ id: a.id, descripcion: a.descripcion, monto: a.monto })
                                                                            }}
                                                                        >
                                                                            <Edit2 className="h-3 w-3"/>
                                                                        </Button>
                                                                        <Button 
                                                                            size="icon" 
                                                                            variant="ghost" 
                                                                            className="h-7 w-7 text-zinc-500 dark:text-zinc-400 hover:text-rose-600 hover:bg-rose-600/10 rounded-lg"
                                                                            onClick={() => handleDeleteAdelanto(a.id)}
                                                                            disabled={!!isLoading}
                                                                        >
                                                                            <Trash2 className="h-3 w-3"/>
                                                                        </Button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )
                                                    })}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            )}
                        </Card>
                    )}

                    {liquidacionesFiltradas.length > 0 ? (
                        liquidacionesFiltradas.map((liq) => {
                            const bruto = liq.total_supervisor || 0
                            const tareaCode = `TAR-${String(liq.id_tarea).padStart(5, '0')}`

                            return (
                                <Card key={liq.id} className={`bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-900 hover:border-zinc-300 dark:hover:border-zinc-800 transition-colors rounded-2xl overflow-hidden group ${selectedIds.includes(liq.id) ? 'ring-1 ring-emerald-500/30 border-emerald-500/20' : ''}`}>
                                    <div className="p-3 sm:p-4 flex items-start gap-2.5 sm:gap-3">
                                        <div className="pt-0.5 shrink-0">
                                            <Checkbox 
                                                checked={selectedIds.includes(liq.id)} 
                                                onCheckedChange={(c) => toggleSelect(liq.id, c)}
                                                disabled={!!liq.pagada}
                                                className="h-5 w-5 rounded-lg border-zinc-300 dark:border-zinc-700 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                            />
                                        </div>
                                        <div className="flex-1 min-w-0 space-y-2.5">
                                            <div className="min-w-0">
                                                {/* Link directo a la tarea */}
                                                <Link
                                                    href={`/dashboard/tareas/${liq.id_tarea}`}
                                                    className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400 hover:underline mb-0.5"
                                                >
                                                    {tareaCode}
                                                    <ExternalLink className="h-2.5 w-2.5" />
                                                </Link>
                                                <h3 className="font-bold text-sm sm:text-base text-zinc-950 dark:text-zinc-100 leading-snug break-words">{liq.titulo_tarea || 'sin titulo'}</h3>
                                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1">
                                                    <span className="text-[10px] font-black text-zinc-400 uppercase tracking-tighter break-all">{liq.code}</span>
                                                    {/* Solo admin ve el codigo de factura */}
                                                    {userRole === 'admin' && liq.code_factura && (
                                                        <>
                                                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                            <span className="text-[10px] font-black text-zinc-400 uppercase tracking-tighter">{liq.code_factura}</span>
                                                        </>
                                                    )}
                                                    {userRole === 'admin' && liq.nombre_supervisor && (
                                                        <>
                                                            <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">{liq.nombre_supervisor}</span>
                                                        </>
                                                    )}
                                                    <span className="text-zinc-300 dark:text-zinc-700">·</span>
                                                    <span className="text-[10px] font-bold text-zinc-400">{formatDate(liq.created_at)}</span>
                                                    {liq.pagada && <Badge className="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 text-[9px] font-black uppercase px-1.5 h-4">pagada</Badge>}
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 p-2.5 sm:p-3 bg-zinc-50 dark:bg-zinc-900/50 rounded-xl border border-zinc-100 dark:border-zinc-900">
                                                <div className="flex flex-col min-w-0">
                                                    <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-500">{liq.pagada ? 'cobrado' : 'a cobrar'}</span>
                                                    <span className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 leading-none mt-1">{formatCurrency(bruto)}</span>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <Button 
                                                        variant="ghost" 
                                                        size="icon" 
                                                        asChild 
                                                        className="h-8 w-8 text-zinc-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 rounded-xl"
                                                    >
                                                        <Link href={`/dashboard/liquidaciones/${liq.id}`}><Info className="h-4 w-4" /></Link>
                                                    </Button>
                                                    
                                                    {userRole === 'admin' && (
                                                        <Button 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            className="h-8 w-8 text-zinc-500 dark:text-zinc-400 hover:text-rose-600 hover:bg-rose-600/10 rounded-xl"
                                                            onClick={() => handleDeleteLiquidacion(liq.id, !!liq.pagada)}
                                                            disabled={isActionLoading === liq.id.toString()}
                                                        >
                                                            {isActionLoading === liq.id.toString() 
                                                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> 
                                                                : <Trash2 className="h-3.5 w-3.5" />
                                                            }
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            )
                        })
                    ) : (
                        <div className="col-span-full h-40 flex flex-col items-center justify-center bg-white dark:bg-zinc-950 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-3xl">
                            <History className="h-8 w-8 text-zinc-300 dark:text-zinc-800 mb-2" />
                            <p className="text-zinc-400 dark:text-zinc-600 font-black uppercase text-[10px] tracking-widest">sin liquidaciones encontradas</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
