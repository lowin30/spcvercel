"use client"

import { useState, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { AjustesList } from "@/components/ajustes-list"
import { Search, Loader2, DollarSign, FileText, CheckCircle, Clock, CreditCard, AlertTriangle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"
import { pagarAjustesAdministrador, pagarAjustesPorFacturas } from "./actions"
import { generarAjustesPDF } from "@/lib/pdf-ajustes-generator"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"

// Tipos
interface FacturaConAjuste {
    id: number
    code: string
    nombre: string | null
    datos_afip: string | null
    afip_numero?: string | null
    total: number
    saldo_pendiente: number | string
    total_ajustes: number | string
    total_ajustes_calculados: number | string
    total_ajustes_pendientes: number | string
    total_ajustes_liquidados: number | string
    total_ajustes_todos: number | string
    tiene_ajustes_pendientes?: boolean
    tiene_ajustes_pagados?: boolean
    id_administrador: number | null
    pagada?: boolean
    nombre_edificio?: string | null
    direccion_edificio?: string | null
    cuit_edificio?: string | null
    titulo_tarea?: string | null
    code_tarea?: string | null
    presupuesto_final_code?: string | null
}

interface Administrador {
    id: number
    nombre: string
}

interface AjustesClientProps {
    user: any
    initialFacturas: FacturaConAjuste[]
    initialAdministradores: Administrador[]
}

export default function AjustesClient({ user, initialFacturas, initialAdministradores }: AjustesClientProps) {
    // Estados principales — inicializados con datos del Server Component
    const [administradores] = useState<Administrador[]>(initialAdministradores)
    const [pagandoAjustes, setPagandoAjustes] = useState(false)
    const [exportandoPDF, setExportandoPDF] = useState(false)
    const [seleccionOpen, setSeleccionOpen] = useState(false)
    const [seleccionIds, setSeleccionIds] = useState<number[]>([])
    const router = useRouter()

    // Filtros
    const [filtroAdmin, setFiltroAdmin] = useState<number | null>(null)
    const [searchQuery, setSearchQuery] = useState<string>("")
    const [vistaActual, setVistaActual] = useState<'pendientes' | 'liquidadas' | 'calculados' | 'todas'>('pendientes')

    // --- DATOS: Todo el filtrado es client-side sobre los datos precargados del servidor ---
    const todasLasFacturas = useMemo(() => {
        let resultado = initialFacturas || []
        // Filtro por administrador
        if (filtroAdmin && filtroAdmin !== 0) {
            resultado = resultado.filter(f => f.id_administrador === filtroAdmin)
        }
        return resultado
    }, [initialFacturas, filtroAdmin])

    const facturasBase = useMemo(() => {
        let facturasFiltradas = todasLasFacturas

        if (vistaActual === 'pendientes') {
            facturasFiltradas = facturasFiltradas.filter((f: any) => {
                const pendientes = typeof f.total_ajustes_pendientes === 'string'
                    ? parseFloat(f.total_ajustes_pendientes)
                    : f.total_ajustes_pendientes
                const pagadaBool = f.pagada === true || f.pagada === 'true' || f.pagada === 1 || f.pagada === 't'
                const saldoVal = typeof f.saldo_pendiente === 'string'
                    ? parseFloat(f.saldo_pendiente)
                    : (f.saldo_pendiente ?? 0)
                const saldoCero = Number.isFinite(saldoVal) ? saldoVal <= 0 : false
                return (pendientes || 0) > 0 && (pagadaBool || saldoCero)
            })
        } else if (vistaActual === 'liquidadas') {
            facturasFiltradas = facturasFiltradas.filter((f: any) => {
                const liquidados = typeof f.total_ajustes_liquidados === 'string'
                    ? parseFloat(f.total_ajustes_liquidados)
                    : f.total_ajustes_liquidados
                return liquidados > 0
            })
        } else if (vistaActual === 'calculados') {
            facturasFiltradas = facturasFiltradas.filter((f: any) => {
                const calculados = typeof f.total_ajustes_calculados === 'string'
                    ? parseFloat(f.total_ajustes_calculados)
                    : f.total_ajustes_calculados
                return calculados > 0
            })
        } else {
            facturasFiltradas = facturasFiltradas.filter((f: any) => {
                const todos = typeof f.total_ajustes_todos === 'string'
                    ? parseFloat(f.total_ajustes_todos)
                    : f.total_ajustes_todos
                return todos > 0
            })
        }

        return facturasFiltradas
    }, [todasLasFacturas, vistaActual])

    const totalCalculados = todasLasFacturas.reduce((sum, f) => {
        const val = typeof f.total_ajustes_calculados === 'string' ? parseFloat(f.total_ajustes_calculados) : f.total_ajustes_calculados
        return sum + (val || 0)
    }, 0)

    const totalPendientes = todasLasFacturas.reduce((sum, f) => {
        const val = typeof f.total_ajustes_pendientes === 'string' ? parseFloat(f.total_ajustes_pendientes) : f.total_ajustes_pendientes
        const pagadaBool = (f as any).pagada === true || (f as any).pagada === 'true' || (f as any).pagada === 1 || (f as any).pagada === 't'
        const saldoVal = typeof f.saldo_pendiente === 'string' ? parseFloat(f.saldo_pendiente as any) : ((f.saldo_pendiente as any) ?? 0)
        const saldoCero = Number.isFinite(saldoVal) ? saldoVal <= 0 : false
        if (!((pagadaBool || saldoCero))) return sum
        return sum + (val || 0)
    }, 0)

    const totalLiquidados = todasLasFacturas.reduce((sum, f) => {
        const val = typeof f.total_ajustes_liquidados === 'string' ? parseFloat(f.total_ajustes_liquidados) : f.total_ajustes_liquidados
        return sum + (val || 0)
    }, 0)

    const totalTodos = todasLasFacturas.reduce((sum, f) => {
        const val = typeof f.total_ajustes_todos === 'string' ? parseFloat(f.total_ajustes_todos) : f.total_ajustes_todos
        return sum + (val || 0)
    }, 0)

    const cantidadCalculados = todasLasFacturas.filter(f => {
        const val = typeof f.total_ajustes_calculados === 'string' ? parseFloat(f.total_ajustes_calculados) : f.total_ajustes_calculados
        return val > 0
    }).length

    const cantidadPendientes = todasLasFacturas.filter(f => {
        const val = typeof f.total_ajustes_pendientes === 'string' ? parseFloat(f.total_ajustes_pendientes) : f.total_ajustes_pendientes
        const pagadaBool = (f as any).pagada === true || (f as any).pagada === 'true' || (f as any).pagada === 1 || (f as any).pagada === 't'
        const saldoVal = typeof f.saldo_pendiente === 'string' ? parseFloat(f.saldo_pendiente as any) : ((f.saldo_pendiente as any) ?? 0)
        const saldoCero = Number.isFinite(saldoVal) ? saldoVal <= 0 : false
        return (val || 0) > 0 && (pagadaBool || saldoCero)
    }).length

    const cantidadLiquidadas = todasLasFacturas.filter(f => {
        const val = typeof f.total_ajustes_liquidados === 'string' ? parseFloat(f.total_ajustes_liquidados) : f.total_ajustes_liquidados
        return val > 0
    }).length

    const cantidadTodas = todasLasFacturas.filter(f => {
        const val = typeof f.total_ajustes_todos === 'string' ? parseFloat(f.total_ajustes_todos) : f.total_ajustes_todos
        return val > 0
    }).length

    const facturas = useMemo(() => {
        if (!searchQuery || searchQuery.trim() === '') {
            return facturasBase;
        }

        const termino = searchQuery.toLowerCase();
        return facturasBase.filter((f) => {
            const datosAfipStr = f.datos_afip
                ? (typeof f.datos_afip === 'string' ? f.datos_afip : JSON.stringify(f.datos_afip))
                : '';
            const afipStr = f.afip_numero ? String(f.afip_numero) : datosAfipStr;

            return (
                (f.code && f.code.toLowerCase().includes(termino)) ||
                (f.nombre && f.nombre.toLowerCase().includes(termino)) ||
                (afipStr && afipStr.toLowerCase().includes(termino)) ||
                (f.nombre_edificio && f.nombre_edificio.toLowerCase().includes(termino)) ||
                (f.direccion_edificio && f.direccion_edificio.toLowerCase().includes(termino)) ||
                (f.cuit_edificio && f.cuit_edificio.toLowerCase().includes(termino)) ||
                (f.titulo_tarea && f.titulo_tarea.toLowerCase().includes(termino)) ||
                (f.code_tarea && f.code_tarea.toLowerCase().includes(termino)) ||
                (f.presupuesto_final_code && f.presupuesto_final_code.toLowerCase().includes(termino))
            );
        });
    }, [facturasBase, searchQuery]);

    const tieneAdminSeleccionado = Boolean(filtroAdmin && filtroAdmin > 0)
    const administradorSeleccionado = administradores.find(a => a.id === filtroAdmin)
    const facturasAdminPendientes = tieneAdminSeleccionado
        ? (facturasBase || []).filter((f: any) => {
            const pendientes = typeof f.total_ajustes_pendientes === 'string'
                ? parseFloat(f.total_ajustes_pendientes as any)
                : (f.total_ajustes_pendientes || 0)
            const pagadaBool = f.pagada === true || f.pagada === 'true' || f.pagada === 1 || f.pagada === '1' || f.pagada === 't'
            const saldoVal = typeof f.saldo_pendiente === 'string'
                ? parseFloat(f.saldo_pendiente as any)
                : (f.saldo_pendiente ?? 0)
            const saldoCero = Number.isFinite(saldoVal) ? saldoVal <= 0 : false
            return f.id_administrador === filtroAdmin && (pendientes || 0) > 0 && (pagadaBool || saldoCero)
        })
        : []

    const totalAdminPendiente = facturasAdminPendientes.reduce((sum, f) => {
        const val = typeof f.total_ajustes_pendientes === 'string' ? parseFloat(f.total_ajustes_pendientes) : f.total_ajustes_pendientes
        return sum + (val || 0)
    }, 0)

    const handleAbrirSeleccion = () => {
        if (!tieneAdminSeleccionado) {
            toast.warning("Selecciona un administrador específico para poder pagar los ajustes.")
            return
        }
        if (facturasAdminPendientes.length === 0) {
            toast.warning("Este administrador no tiene ajustes pendientes para liquidar en la vista actual.")
            return
        }
        setSeleccionIds(facturasAdminPendientes.map((f: any) => f.id))
        setSeleccionOpen(true)
    }

    const handleToggleSeleccion = (id: number, checked: boolean) => {
        setSeleccionIds(prev => checked ? Array.from(new Set([...prev, id])) : prev.filter(x => x !== id))
    }

    const handlePagarSeleccionadas = async () => {
        if (!tieneAdminSeleccionado || !filtroAdmin) {
            toast.warning("Selecciona un administrador específico para poder pagar los ajustes.")
            return
        }
        if (!seleccionIds || seleccionIds.length === 0) {
            toast.error("Selecciona al menos una factura")
            return
        }

        const seleccionFacturas = (facturasAdminPendientes || []).filter((f: any) => seleccionIds.includes(f.id))
        if (seleccionFacturas.length === 0) {
            toast.error("No hay facturas válidas seleccionadas para este administrador.")
            return
        }
        const totalSeleccion = seleccionFacturas.reduce((sum: number, f: any) => {
            const val = typeof f.total_ajustes_pendientes === 'string' ? parseFloat(f.total_ajustes_pendientes as any) : (f.total_ajustes_pendientes || 0)
            return sum + (val || 0)
        }, 0)

        const confirmacion = confirm(
            `¿Confirmar pago de $${Math.round(totalSeleccion).toLocaleString("es-AR", { maximumFractionDigits: 0 })} en ajustes de ${administradorSeleccionado?.nombre}?\n\n` +
            `Facturas seleccionadas: ${seleccionFacturas.length}`
        )
        if (!confirmacion) return

        setPagandoAjustes(true)
        try {
            const result = await pagarAjustesPorFacturas(seleccionIds, filtroAdmin)
            if (result.success) {
                toast.success(
                    `✅ Se pagaron $${result.data?.totalPagado.toLocaleString("es-AR")} en ${result.data?.cantidadAjustes} ajustes`
                )

                try {
                    const facturasParaPDF = (seleccionFacturas || []).map((f: any) => ({
                        id: f.id,
                        nombre: f.nombre,
                        datos_afip: f.datos_afip,
                        total: f.total,
                        total_ajustes: typeof f.total_ajustes_pendientes === 'string'
                            ? parseFloat(f.total_ajustes_pendientes as any)
                            : (f.total_ajustes_pendientes || 0),
                    }))

                    const totalAjustesExport = facturasParaPDF.reduce((sum: number, ff: any) => sum + (Number(ff.total_ajustes) || 0), 0)

                    const pdfBlob = await generarAjustesPDF({
                        facturas: facturasParaPDF,
                        nombreAdministrador: administradorSeleccionado?.nombre,
                        totalAjustes: totalAjustesExport,
                    })

                    const url = URL.createObjectURL(pdfBlob)
                    const link = document.createElement("a")
                    link.href = url
                    link.download = `Ajustes_${administradorSeleccionado?.nombre || 'Admin'}_${format(new Date(), "dd-MM-yyyy")}.pdf`
                    document.body.appendChild(link)
                    link.click()
                    document.body.removeChild(link)
                } finally {
                    setSeleccionOpen(false)
                    router.refresh() // Re-ejecuta el Server Component para recargar datos frescos
                }
            } else {
                toast.error(result.error || "Error al pagar ajustes seleccionados")
            }
        } catch (error) {
            console.error("Error al pagar ajustes seleccionados:", error)
            toast.error("Error inesperado al procesar el pago")
        } finally {
            setPagandoAjustes(false)
        }
    }

    const handleExportarPDF = async () => {
        if (facturas.length === 0) {
            toast.error("No hay facturas para exportar")
            return
        }

        setExportandoPDF(true)

        try {
            const facturasParaPDF = facturas.map(f => ({
                id: f.id,
                nombre: f.nombre,
                datos_afip: f.datos_afip,
                total: f.total,
                total_ajustes: f.total_ajustes,
            }))

            const totalAjustesExport = facturas.reduce((sum, f) => {
                const ajuste = typeof f.total_ajustes === 'string' ? parseFloat(f.total_ajustes) : f.total_ajustes
                return sum + (ajuste || 0)
            }, 0)

            const pdfBlob = await generarAjustesPDF({
                facturas: facturasParaPDF,
                nombreAdministrador: administradorSeleccionado?.nombre,
                totalAjustes: totalAjustesExport,
            })

            const url = URL.createObjectURL(pdfBlob)
            const link = document.createElement("a")
            link.href = url
            link.download = `Ajustes_${administradorSeleccionado?.nombre || 'Todos'}_${format(new Date(), "dd-MM-yyyy")}.pdf`
            document.body.appendChild(link)
            link.click()
            document.body.removeChild(link)

            toast.success("PDF generado correctamente")
        } catch (error) {
            console.error("Error al generar PDF:", error)
            toast.error("Error al generar el PDF")
        } finally {
            setExportandoPDF(false)
        }
    }

    const formatCurrency = (amount: number) => `$${Math.round(amount || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`

    return (
        <div className="space-y-6">
            {/* HEADER */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Ajustes de Facturas</h1>
                <div className="flex w-full sm:w-auto flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Button
                        variant="outline"
                        onClick={handleExportarPDF}
                        disabled={exportandoPDF || facturas.length === 0}
                        className="w-full sm:w-auto"
                    >
                        {exportandoPDF ? (
                            <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Generando...</>
                        ) : (
                            <><FileText className="mr-2 h-4 w-4" /> Exportar PDF</>
                        )}
                    </Button>
                </div>
            </div>

            <Tabs value={vistaActual} onValueChange={(v) => setVistaActual(v as any)}>
                <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
                    <TabsTrigger value="pendientes">
                        🟠 Para Liquidar ({cantidadPendientes})
                    </TabsTrigger>
                    <TabsTrigger value="liquidadas">
                        ✅ Liquidadas ({cantidadLiquidadas})
                    </TabsTrigger>
                    <TabsTrigger value="calculados">
                        🟡 Calculados ({cantidadCalculados})
                    </TabsTrigger>
                    <TabsTrigger value="todas">
                        📋 Todas ({cantidadTodas})
                    </TabsTrigger>
                </TabsList>
            </Tabs>

            <div className="grid gap-4 md:grid-cols-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Calculados</CardTitle>
                        <Clock className="h-4 w-4 text-yellow-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-yellow-600">{formatCurrency(totalCalculados)}</div>
                        <p className="text-xs text-muted-foreground">{cantidadCalculados} facturas</p>
                    </CardContent>
                </Card>

                <Dialog open={seleccionOpen} onOpenChange={setSeleccionOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Seleccionar facturas a liquidar</DialogTitle>
                        </DialogHeader>
                        <div className="max-h-72 overflow-y-auto space-y-2">
                            {facturasAdminPendientes.map((f: any) => {
                                const monto = typeof f.total_ajustes_pendientes === 'string' ? parseFloat(f.total_ajustes_pendientes as any) : (f.total_ajustes_pendientes || 0)
                                const checked = seleccionIds.includes(f.id)
                                return (
                                    <label key={f.id} className="flex items-center gap-2 py-1">
                                        <Checkbox checked={checked} onCheckedChange={(val) => handleToggleSeleccion(f.id, Boolean(val))} />
                                        <span className="flex-1 truncate">
                                            {f.nombre || 'Sin nombre'}
                                            <span className="text-xs text-muted-foreground ml-1">({f.code})</span>
                                        </span>
                                        <span className="text-orange-600 font-semibold">${monto.toLocaleString('es-AR')}</span>
                                    </label>
                                )
                            })}
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setSeleccionOpen(false)}>Cancelar</Button>
                            <Button onClick={handlePagarSeleccionadas} disabled={pagandoAjustes || seleccionIds.length === 0} className="bg-orange-600 hover:bg-orange-700">
                                {pagandoAjustes ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando...</>) : 'Pagar seleccionadas'}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                <Card className="border-orange-500 border-2">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-orange-600">Para Liquidar</CardTitle>
                        <DollarSign className="h-4 w-4 text-orange-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-3xl font-bold text-orange-600">{formatCurrency(totalPendientes)}</div>
                        <p className="text-xs text-orange-700 font-medium">{cantidadPendientes} facturas</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-green-600">Liquidados</CardTitle>
                        <CheckCircle className="h-4 w-4 text-green-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-green-600">{formatCurrency(totalLiquidados)}</div>
                        <p className="text-xs text-muted-foreground">{cantidadLiquidadas} facturas</p>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Histórico</CardTitle>
                        <FileText className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{formatCurrency(totalTodos)}</div>
                        <p className="text-xs text-muted-foreground">Todos los ajustes</p>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Filtros</CardTitle>
                    <CardDescription>Filtra por administrador o busca en cualquier campo</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid gap-4 md:grid-cols-2">
                        <div>
                            <label className="text-sm font-medium mb-2 block">Buscar</label>
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Código, edificio, tarea, CUIT, dirección..."
                                    className="pl-8"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    title="Busca en: factura, edificio, tarea, presupuesto, CUIT, dirección, datos AFIP"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-sm font-medium mb-2 block">Administrador</label>
                            <Select
                                value={filtroAdmin?.toString() || "0"}
                                onValueChange={(v) => {
                                    const nextId = parseInt(v) || null
                                    setFiltroAdmin(nextId)
                                    setSeleccionOpen(false)
                                    setSeleccionIds([])
                                }}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Todos" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="0">Todos los administradores</SelectItem>
                                    {administradores.map((admin) => (
                                        <SelectItem key={admin.id} value={admin.id.toString()}>
                                            {admin.nombre}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {!tieneAdminSeleccionado && vistaActual === 'pendientes' && cantidadPendientes > 0 && (
                <Card className="border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30">
                    <CardHeader className="p-4 pb-2">
                        <CardTitle className="text-sm sm:text-base flex items-center gap-2 text-amber-900 dark:text-amber-200">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            Selecciona un administrador para pagar ajustes
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm text-amber-800 dark:text-amber-300/90">
                            Los pagos se realizan por separado para cada administrador. Elige uno en el filtro &quot;Administrador&quot; antes de liquidar.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 pt-2">
                        <Button
                            onClick={handleAbrirSeleccion}
                            variant="outline"
                            className="w-full sm:w-auto border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                        >
                            <CreditCard className="mr-2 h-4 w-4" /> Pagar Ajustes
                        </Button>
                    </CardContent>
                </Card>
            )}

            {tieneAdminSeleccionado && facturasAdminPendientes.length > 0 && (
                <Card className="border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20">
                    <CardHeader className="p-4 pb-2">
                        <CardTitle className="text-sm sm:text-base text-orange-900 dark:text-orange-200">
                            💰 Ajustes Pendientes - {administradorSeleccionado?.nombre}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm text-orange-800 dark:text-orange-300/90">
                            Total a pagar: <span className="font-bold text-orange-600 dark:text-orange-400 text-base sm:text-lg">{formatCurrency(totalAdminPendiente)}</span>
                            <br />
                            {facturasAdminPendientes.length} factura{facturasAdminPendientes.length !== 1 ? 's' : ''}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 pt-2">
                        <Button
                            onClick={handleAbrirSeleccion}
                            disabled={pagandoAjustes}
                            className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white"
                        >
                            {pagandoAjustes ? (
                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando...</>
                            ) : (
                                <><CreditCard className="mr-2 h-4 w-4" /> Pagar Ajustes</>
                            )}
                        </Button>
                    </CardContent>
                </Card>
            )}

            <Card>
                <CardHeader>
                    <CardTitle>Listado de Facturas con Ajustes</CardTitle>
                    <CardDescription>
                        Mostrando {facturas.length} factura{facturas.length !== 1 ? 's' : ''}
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <AjustesList facturas={facturas} />
                </CardContent>
            </Card>
        </div>
    )
}
