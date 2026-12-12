"use client"

import { useState, useEffect, useMemo, useCallback } from 'react'
import { createClient } from '@/lib/supabase-client'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CandidateTaskDTO } from '@/app/dashboard/liquidaciones/nueva/loader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Info, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DesgloseGastosReales } from '@/components/desglose-gastos-reales'

interface LiquidacionesNuevaFormProps {
    initialCandidates: CandidateTaskDTO[]
    userRole: string
    supervisores: { id: string; email: string; nombre?: string }[]
    currentUserId: string
}

type Calculos = {
    gananciaNeta: number
    gananciaSupervisor: number
    gananciaAdmin: number
    totalSupervisor: number
    sobrecosto: boolean
    montoSobrecosto: number
    sobrecostoSupervisor: number
    sobrecostoAdmin: number
}

// Función auxiliar para mostrar valores monetarios
const MontoFormateado = ({ valor }: { valor: number }) => {
    const esNegativo = valor < 0
    return (
        <span className={`font-mono ${esNegativo ? 'text-red-500' : ''}`}>
            ${valor.toLocaleString('es-AR')}
        </span>
    )
}

export function LiquidacionesNuevaForm({ initialCandidates, userRole, supervisores, currentUserId }: LiquidacionesNuevaFormProps) {
    const supabase = createClient()
    const router = useRouter()
    const searchParams = useSearchParams()

    const [loading, setLoading] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)

    // Estados de datos
    // Usamos un estado local para permitir filtros CLIENT-SIDE sobre la lista YA SEGURA del servidor
    const [presupuestos, setPresupuestos] = useState<CandidateTaskDTO[]>(initialCandidates)
    const [selectedPresupuestoId, setSelectedPresupuestoId] = useState<string>('')
    const [gastosReales, setGastosReales] = useState<number | null>(null)
    const [ajusteAdmin, setAjusteAdmin] = useState<number>(0)

    // Estados de filtros (Visuales sobre data segura)
    const [filtroSupervisor, setFiltroSupervisor] = useState(true) // Solo con supervisor por defecto
    const initialSupervisor = searchParams.get('supervisor') || '_todos_'
    const [supervisorEmail, setSupervisorEmail] = useState<string | '_todos_' | ''>(initialSupervisor)
    const [busquedaTexto, setBusquedaTexto] = useState("")
    
    // --- NUEVOS ESTADOS PARA MODO MASIVO (v92.10) ---
    const [isBulkMode, setIsBulkMode] = useState(false)
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
    const [processingBulk, setProcessingBulk] = useState(false)

    // Aplicar filtros visuales localmente
    useEffect(() => {
        let filtered = [...initialCandidates]

        if (busquedaTexto) {
            filtered = filtered.filter(p => p.titulo_tarea.toLowerCase().includes(busquedaTexto.toLowerCase()))
        }

        if (filtroSupervisor) {
            filtered = filtered.filter(p => p.id_supervisor !== null)
        }

        if (userRole === 'admin' && supervisorEmail && supervisorEmail !== '_todos_') {
            filtered = filtered.filter(p => p.email_supervisor === supervisorEmail)
        }

        setPresupuestos(filtered)
    }, [initialCandidates, busquedaTexto, filtroSupervisor, supervisorEmail, userRole])

    // Presupuesto seleccionado
    const selectedPresupuesto = useMemo(() => {
        return presupuestos.find(p => p.id.toString() === selectedPresupuestoId)
    }, [selectedPresupuestoId, presupuestos])

    // Efecto para obtener los gastos reales cuando se selecciona un presupuesto
    // MANTENEMOS RPC O SERVER ACTION PARA ESTO? 
    // La instrucción dice "QUIRURGICO", no cambiar lógica. Mantener RPC es lo más seguro para no romper nada.
    useEffect(() => {
        const fetchGastosReales = async () => {
            if (!selectedPresupuesto) {
                setGastosReales(null)
                return
            }

            const { data, error } = await supabase.rpc('calcular_gastos_reales_de_tarea', {
                p_id_tarea: selectedPresupuesto.id_tarea
            })

            if (error) {
                toast.error('Error al calcular los gastos reales de la tarea.')
                console.error(error)
                setGastosReales(null)
            } else {
                setGastosReales(data)
            }
        }

        fetchGastosReales()
    }, [selectedPresupuesto])


    // Memo para calcular las ganancias (LOGICA INTACTA)
    const calculos = useMemo((): Calculos | null => {
        if (!selectedPresupuesto || gastosReales === null) return null
        const totalBaseInt = Math.round(selectedPresupuesto.total ?? 0)
        const gastosRealesInt = Math.round(gastosReales)
        const propietario = !!selectedPresupuesto.es_propietario

        if (totalBaseInt <= 0) {
            return {
                gananciaNeta: 0,
                gananciaSupervisor: 0,
                gananciaAdmin: 0,
                totalSupervisor: propietario ? 0 : gastosRealesInt,
                sobrecosto: false,
                montoSobrecosto: 0,
                sobrecostoSupervisor: 0,
                sobrecostoAdmin: 0
            }
        }

        const gananciaNetaInt = totalBaseInt - gastosRealesInt

        if (propietario) {
            return {
                gananciaNeta: gananciaNetaInt,
                gananciaSupervisor: 0,
                gananciaAdmin: gananciaNetaInt,
                totalSupervisor: 0,
                sobrecosto: false,
                montoSobrecosto: 0,
                sobrecostoSupervisor: 0,
                sobrecostoAdmin: 0
            }
        }

        const gananciaSupervisorInt = Math.round(gananciaNetaInt * 0.5)
        const gananciaAdminInt = gananciaNetaInt - gananciaSupervisorInt
        const haySobrecosto = gananciaNetaInt < 0
        const montoSobrecostoInt = haySobrecosto ? Math.abs(gananciaNetaInt) : 0
        const sobrecostoSupervisorInt = haySobrecosto ? Math.abs(gananciaSupervisorInt) : 0
        const sobrecostoAdminInt = haySobrecosto ? Math.abs(gananciaAdminInt) : 0
        const totalSupervisorInt = gananciaSupervisorInt + gastosRealesInt

        return {
            gananciaNeta: gananciaNetaInt,
            gananciaSupervisor: gananciaSupervisorInt,
            gananciaAdmin: gananciaAdminInt,
            totalSupervisor: totalSupervisorInt,
            sobrecosto: haySobrecosto,
            montoSobrecosto: montoSobrecostoInt,
            sobrecostoSupervisor: sobrecostoSupervisorInt,
            sobrecostoAdmin: sobrecostoAdminInt
        }
    }, [selectedPresupuesto, gastosReales, currentUserId])

    // Manejador para crear la liquidación (LOGICA INTACTA, EXCEPTO REDIRECT)
    const handleCreateLiquidacion = async () => {
        if (!selectedPresupuesto || !calculos || !selectedPresupuesto.id_supervisor) {
            toast.error('Faltan datos para crear la liquidación. Asegúrese de que la tarea tenga un supervisor asignado.')
            return
        }

        setIsSubmitting(true)

        try {
            // Usar currentUserId prop en lugar de getUser() para consistencia
            const adminId = currentUserId
            const supervisorId = selectedPresupuesto.id_supervisor

            const timestamp = new Date().getTime()
            const randomSuffix = Math.floor(Math.random() * 1000)
            const code = `LIQ-${timestamp}-${randomSuffix}`

            const gastosRealesIntForInsert = Math.round(gastosReales ?? 0)
            const totalBaseIntForInsert = Math.round(selectedPresupuesto.total ?? 0)
            const ajusteAdminIntForInsert = Math.round(ajusteAdmin ?? 0)

            // Re-calculo para insert (usando flag real)
            const propietario = !!selectedPresupuesto.es_propietario
            const gananciaNetaInt = totalBaseIntForInsert > 0 ? (totalBaseIntForInsert - gastosRealesIntForInsert) : 0
            let gananciaSupervisorInt = Math.round(gananciaNetaInt * 0.5)
            let gananciaAdminInt = gananciaNetaInt - gananciaSupervisorInt
            if (propietario) {
                gananciaSupervisorInt = 0
                gananciaAdminInt = gananciaNetaInt
            }
            const totalSupervisorInsert = totalBaseIntForInsert > 0
                ? (propietario ? 0 : (gananciaSupervisorInt + gastosRealesIntForInsert))
                : (propietario ? 0 : gastosRealesIntForInsert)

            const haySobrecostoInsert = (!propietario && totalBaseIntForInsert > 0 && gananciaNetaInt < 0)
            const montoSobrecostoInsert = haySobrecostoInsert ? Math.abs(gananciaNetaInt) : 0
            const sobrecostoSupervisorInsert = haySobrecostoInsert ? Math.abs(Math.round(gananciaNetaInt * 0.5)) : 0
            const sobrecostoAdminInsert = haySobrecostoInsert ? Math.abs(gananciaAdminInt) : 0


            // --- SERVER ACTION MIGRATION (v83.7) ---
            const formData = new FormData()
            formData.append('id_presupuesto_base', selectedPresupuesto.id.toString())
            formData.append('id_tarea', selectedPresupuesto.id_tarea.toString())
            formData.append('id_usuario_admin', adminId)
            formData.append('id_usuario_supervisor', supervisorId)
            formData.append('gastos_reales', gastosRealesIntForInsert.toString())
            formData.append('ganancia_neta', gananciaNetaInt.toString())
            formData.append('ganancia_supervisor', gananciaSupervisorInt.toString())
            formData.append('ganancia_admin', gananciaAdminInt.toString())
            formData.append('total_supervisor', totalSupervisorInsert.toString())
            formData.append('code', code)
            formData.append('total_base', totalBaseIntForInsert.toString())
            formData.append('ajuste_admin', ajusteAdminIntForInsert.toString())
            formData.append('sobrecosto', haySobrecostoInsert.toString())
            formData.append('monto_sobrecosto', montoSobrecostoInsert.toString())
            formData.append('sobrecosto_supervisor', sobrecostoSupervisorInsert.toString())
            formData.append('sobrecosto_admin', sobrecostoAdminInsert.toString())

            // Dynamic Import of Server Action to avoid Client Component issues if not handled
            const { createLiquidacionAction } = await import('@/app/dashboard/liquidaciones/actions')

            const result = await createLiquidacionAction(null, formData)

            if (!result || !result.success) {
                throw new Error(result?.message || "Error desconocido al crear liquidación")
            }

            // Identificar supervisor de la tarea actual
            const currentSupervisorId = selectedPresupuesto.id_supervisor
            const currentSupervisorEmail = selectedPresupuesto.email_supervisor

            // Verificar si quedan más tareas candidatas para este mismo supervisor
            const remainingTasksForSup = presupuestos.filter(
                p => p.id.toString() !== selectedPresupuestoId && 
                (p.id_supervisor === currentSupervisorId || (currentSupervisorEmail && p.email_supervisor === currentSupervisorEmail))
            )

            // Reset y Refrescar
            setSelectedPresupuestoId('')
            setGastosReales(null)
            setAjusteAdmin(0)

            if (remainingTasksForSup.length > 0) {
                toast.success(`Liquidación creada con éxito. Quedan ${remainingTasksForSup.length} tarea(s) pendiente(s) para este supervisor.`)
                if (userRole === 'admin' && currentSupervisorEmail) {
                    setSupervisorEmail(currentSupervisorEmail)
                }
                router.refresh()
            } else {
                toast.success('Liquidación creada con éxito. Redirigiendo a liquidaciones...')
                router.push('/dashboard/liquidaciones')
                router.refresh()
            }

        } catch (error: any) {
            toast.error('Error al crear la liquidación: ' + error.message)
            console.error('Error detallado:', error)
        } finally {
            setIsSubmitting(false)
        }
    }

    // --- NUEVA FUNCIÓN PARA LIQUIDACIÓN MASIVA (v92.10) ---
    const handleCreateBulkLiquidaciones = async () => {
        if (selectedIds.size === 0) {
            toast.error('Selecciona al menos una tarea para liquidar.')
            return
        }

        setProcessingBulk(true)
        let successes = 0
        let errors = 0

        const { createLiquidacionAction } = await import('@/app/dashboard/liquidaciones/actions')
        const adminId = currentUserId

        // Procesamiento secuencial para evitar race conditions y sobrecarga
        for (const id of Array.from(selectedIds)) {
            const p = initialCandidates.find(item => item.id === id)
            if (!p || !p.id_supervisor) {
                errors++
                continue
            }

            try {
                // 1. Obtener gastos reales para esta tarea específica
                const { data: grData, error: grError } = await supabase.rpc('calcular_gastos_reales_de_tarea', {
                    p_id_tarea: p.id_tarea
                })

                if (grError) throw grError
                const gr = grData || 0

                // 2. Cálculos (Misma lógica que individual)
                const totalBaseInt = Math.round(p.total ?? 0)
                const gastosRealesInt = Math.round(gr)
                const propietario = !!p.es_propietario
                
                const gananciaNetaInt = totalBaseInt > 0 ? (totalBaseInt - gastosRealesInt) : 0
                let gananciaSupervisorInt = Math.round(gananciaNetaInt * 0.5)
                let gananciaAdminInt = gananciaNetaInt - gananciaSupervisorInt
                
                if (propietario) {
                    gananciaSupervisorInt = 0
                    gananciaAdminInt = gananciaNetaInt
                }

                const totalSupervisorInsert = totalBaseInt > 0
                    ? (propietario ? 0 : (gananciaSupervisorInt + gastosRealesInt))
                    : (propietario ? 0 : gastosRealesInt)

                const haySobrecostoInsert = (!propietario && totalBaseInt > 0 && gananciaNetaInt < 0)
                const montoSobrecostoInsert = haySobrecostoInsert ? Math.abs(gananciaNetaInt) : 0
                
                const timestamp = new Date().getTime()
                const randomSuffix = Math.floor(Math.random() * 1000)
                const code = `LIQ-B-${timestamp}-${randomSuffix}`

                // 3. Preparar FormData
                const formData = new FormData()
                formData.append('id_presupuesto_base', p.id.toString())
                formData.append('id_tarea', p.id_tarea.toString())
                formData.append('id_usuario_admin', adminId)
                formData.append('id_usuario_supervisor', p.id_supervisor)
                formData.append('gastos_reales', gastosRealesInt.toString())
                formData.append('ganancia_neta', gananciaNetaInt.toString())
                formData.append('ganancia_supervisor', gananciaSupervisorInt.toString())
                formData.append('ganancia_admin', gananciaAdminInt.toString())
                formData.append('total_supervisor', totalSupervisorInsert.toString())
                formData.append('code', code)
                formData.append('total_base', totalBaseInt.toString())
                formData.append('ajuste_admin', "0") // En masa no permitimos ajuste individual por ahora
                formData.append('sobrecosto', haySobrecostoInsert.toString())
                formData.append('monto_sobrecosto', montoSobrecostoInsert.toString())
                formData.append('sobrecosto_supervisor', (haySobrecostoInsert ? Math.abs(Math.round(gananciaNetaInt * 0.5)) : 0).toString())
                formData.append('sobrecosto_admin', (haySobrecostoInsert ? Math.abs(gananciaNetaInt - Math.round(gananciaNetaInt * 0.5)) : 0).toString())

                const result = await createLiquidacionAction(null, formData)
                if (result?.success) successes++
                else errors++

            } catch (err) {
                console.error(`Error liquidando tarea ${id}:`, err)
                errors++
            }
        }

        setProcessingBulk(false)
        if (successes > 0) {
            toast.success(`${successes} liquidación(es) creada(s) con éxito. Redirigiendo...`)
            setSelectedIds(new Set())
            router.push('/dashboard/liquidaciones')
            router.refresh()
        }
        if (errors > 0) {
            toast.error(`${errors} tareas fallaron en el proceso masivo.`)
        }
    }

    return (
        <div className="w-full max-w-full min-w-0 px-1 sm:px-0 py-1 space-y-4 overflow-x-hidden">
            <h1 className="text-xl sm:text-2xl font-bold mb-2 lowercase">crear nueva liquidacion de supervisor</h1>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                {/* Columna de Filtros y Selección */}
                <div className="space-y-4 min-w-0">
                    {/* Filtros */}
                    <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
                        <CardHeader className="p-4 pb-3">
                            <CardTitle className="text-base lowercase">filtros</CardTitle>
                        </CardHeader>
                        <CardContent className="p-4 pt-0 space-y-3">
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    variant={filtroSupervisor ? "default" : "outline"}
                                    onClick={() => setFiltroSupervisor(!filtroSupervisor)}
                                    size="sm"
                                >
                                    {filtroSupervisor ? "Con Supervisor" : "Todas"}
                                </Button>
                            </div>
                            {userRole === 'admin' && (
                                <div>
                                    <Select value={supervisorEmail || '_todos_'} onValueChange={(v) => setSupervisorEmail(v)}>
                                        <SelectTrigger className="w-full [&>span]:truncate">
                                            <SelectValue placeholder="todos los supervisores" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="_todos_">todos los supervisores</SelectItem>
                                            {supervisores.map(s => (
                                                <SelectItem key={s.id} value={s.email}>
                                                    {s.nombre ? `${s.nombre} (${s.email})` : s.email}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                            <Input
                                placeholder="Buscar por título de tarea..."
                                value={busquedaTexto}
                                onChange={(e) => setBusquedaTexto(e.target.value)}
                            />
                        </CardContent>
                    </Card>

                    <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
                        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-3">
                            <CardTitle className="text-base lowercase">1. seleccionar tarea a liquidar</CardTitle>
                            <div className="flex items-center space-x-2 shrink-0">
                                <Label htmlFor="bulk-mode" className="text-xs cursor-pointer">modo masivo</Label>
                                <Switch 
                                    id="bulk-mode" 
                                    checked={isBulkMode} 
                                    onCheckedChange={(checked) => {
                                        setIsBulkMode(checked)
                                        setSelectedIds(new Set())
                                    }}
                                />
                            </div>
                        </CardHeader>
                        <CardContent className="p-4 pt-0">
                            {isBulkMode ? (
                                <div className="space-y-4">
                                    {(supervisorEmail === '_todos_' || !supervisorEmail) ? (
                                        <Alert>
                                            <Info className="h-4 w-4" />
                                            <AlertTitle>Filtro requerido</AlertTitle>
                                            <AlertDescription>
                                                Para usar el modo masivo, selecciona primero un supervisor específico.
                                            </AlertDescription>
                                        </Alert>
                                    ) : (
                                        <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto">
                                            <Table>
                                                <TableHeader>
                                                    <TableRow className="bg-zinc-50 dark:bg-zinc-900/50">
                                                        <TableHead className="w-[40px]">
                                                            <Checkbox 
                                                                checked={selectedIds.size === presupuestos.length && presupuestos.length > 0}
                                                                onCheckedChange={(checked) => {
                                                                    if (checked) {
                                                                        setSelectedIds(new Set(presupuestos.map(p => p.id)))
                                                                    } else {
                                                                        setSelectedIds(new Set())
                                                                    }
                                                                }}
                                                            />
                                                        </TableHead>
                                                        <TableHead>Tarea</TableHead>
                                                        <TableHead className="text-right whitespace-nowrap">Monto Base</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {presupuestos.length === 0 ? (
                                                        <TableRow>
                                                            <TableCell colSpan={3} className="text-center py-4 text-muted-foreground">
                                                                No hay tareas para liquidar con este filtro.
                                                            </TableCell>
                                                        </TableRow>
                                                    ) : (
                                                        presupuestos.map((p) => (
                                                            <TableRow key={p.id}>
                                                                <TableCell>
                                                                    <Checkbox 
                                                                        checked={selectedIds.has(p.id)}
                                                                        onCheckedChange={(checked) => {
                                                                            const next = new Set(selectedIds)
                                                                            if (checked) next.add(p.id)
                                                                            else next.delete(p.id)
                                                                            setSelectedIds(next)
                                                                        }}
                                                                    />
                                                                </TableCell>
                                                                <TableCell className="font-medium max-w-[170px] sm:max-w-none">
                                                                    <div className="truncate">{p.titulo_tarea}</div>
                                                                    <div className="text-[10px] text-muted-foreground">{p.code}</div>
                                                                </TableCell>
                                                                <TableCell className="text-right font-mono text-xs whitespace-nowrap">
                                                                    ${Math.round(p.total || 0).toLocaleString('es-AR')}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))
                                                    )}
                                                </TableBody>
                                            </Table>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <Label htmlFor="presupuesto-select">Tarea (Presupuesto Base)</Label>
                            <Select
                                value={selectedPresupuestoId}
                                onValueChange={setSelectedPresupuestoId}
                                disabled={loading || isSubmitting}
                            >
                                <SelectTrigger id="presupuesto-select" className="w-full overflow-hidden [&>span]:truncate [&>span]:block">
                                    <SelectValue placeholder={presupuestos.length === 0 ? 'No hay tareas disponibles' : 'Selecciona una tarea'}>
                                        {selectedPresupuesto
                                            ? `${selectedPresupuesto.titulo_tarea || 'Tarea sin título'} ($${Math.round(selectedPresupuesto.total || 0).toLocaleString('es-AR')})`
                                            : undefined}
                                    </SelectValue>
                                </SelectTrigger>
                                <SelectContent className="max-w-[92vw]">
                                    {presupuestos.map(p => (
                                        <SelectItem key={p.id} value={p.id.toString()}>
                                            <div className="flex flex-col gap-1 py-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-medium">{p.titulo_tarea || 'Tarea sin título'}</span>
                                                    <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs">
                                                        {p.aprobado ? 'Aprobado' : 'Pendiente'}
                                                    </Badge>
                                                </div>
                                                <div className="text-xs text-muted-foreground flex flex-col sm:flex-row sm:gap-3">
                                                    <span>Base: ${p.total?.toLocaleString('es-AR') || 'N/A'}</span>
                                                    <span className="hidden sm:inline">•</span>
                                                    <span>Supervisor: {p.nombre_supervisor ? `${p.nombre_supervisor} (${p.email_supervisor})` : (p.email_supervisor || 'Sin asignar')}</span>
                                                </div>
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {!isBulkMode ? (
                        <Button
                            onClick={handleCreateLiquidacion}
                            disabled={!calculos || isSubmitting}
                            className="w-full"
                        >
                            {isSubmitting ? 'Creando Liquidación...' : 'Crear Liquidación'}
                        </Button>
                    ) : (
                        <Button
                            onClick={handleCreateBulkLiquidaciones}
                            disabled={selectedIds.size === 0 || processingBulk}
                            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                            {processingBulk ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Procesando {selectedIds.size} tareas...
                                </>
                            ) : (
                                `Liquidar en Lote (${selectedIds.size})`
                            )}
                        </Button>
                    )}
                </div>

                {/* Columna de Resumen de Cálculo */}
                <div className="min-w-0">
                    {selectedPresupuesto && (
                        <Card className="bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
                            <CardHeader className="p-4 pb-3">
                                <CardTitle className="text-base lowercase">2. resumen de liquidacion</CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 pt-0 space-y-3">
                                <h3 className="font-semibold text-base sm:text-lg break-words">{selectedPresupuesto.titulo_tarea || 'Tarea sin título'}</h3>
                                <div className="flex justify-between items-baseline gap-2 text-sm">
                                    <span className="text-muted-foreground">Monto Presupuesto Base:</span>
                                    <span className="font-mono shrink-0">${Math.round(selectedPresupuesto.total || 0).toLocaleString('es-AR')}</span>
                                </div>
                                <div className="flex justify-between items-baseline gap-2 text-sm">
                                    <span className="text-muted-foreground">(-) Gastos Reales de Tarea:</span>
                                    <span className="font-mono shrink-0">{gastosReales !== null ? `$${Math.round(gastosReales).toLocaleString('es-AR')}` : 'Calculando...'}</span>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between">
                                        <Label htmlFor="ajuste-admin">Ajuste Administrativo:</Label>
                                        <span className="font-mono">${ajusteAdmin.toLocaleString('es-AR')}</span>
                                    </div>
                                    <div>
                                        <Input
                                            id="ajuste-admin"
                                            type="number"
                                            step="1"
                                            min="0"
                                            value={ajusteAdmin.toString()}
                                            onChange={(e) => setAjusteAdmin(Math.round(Number(e.target.value)) || 0)}
                                            className="w-full"
                                            placeholder="0"
                                            disabled={isSubmitting}
                                        />
                                    </div>
                                </div>
                                <hr />
                                {calculos && (
                                    <>
                                        <div className="flex justify-between font-bold text-lg">
                                            <span>(=) Ganancia Neta:</span>
                                            <span className="font-mono">${calculos.gananciaNeta.toLocaleString('es-AR')}</span>
                                        </div>
                                        <hr />
                                        <div className="text-sm space-y-2 pt-2">
                                            {calculos.sobrecosto ? (
                                                <>
                                                    <p className="text-center font-bold text-red-500">¡ATENCIÓN! HAY SOBRECOSTO</p>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Neta:</span>
                                                        <MontoFormateado valor={calculos.gananciaNeta} />
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Supervisor (50%):</span>
                                                        <MontoFormateado valor={calculos.gananciaSupervisor} />
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Administración (50%):</span>
                                                        <MontoFormateado valor={calculos.gananciaAdmin} />
                                                    </div>
                                                    <div className="mt-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                                                        <span className="text-xs text-zinc-500 dark:text-zinc-400">Campos de sobrecosto registrados:</span>
                                                        <div className="flex justify-between">
                                                            <span>Monto sobrecosto:</span>
                                                            <MontoFormateado valor={calculos.montoSobrecosto} />
                                                        </div>
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <p className="text-center text-muted-foreground">Distribución de Ganancias</p>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Neta:</span>
                                                        <MontoFormateado valor={calculos.gananciaNeta} />
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Supervisor (50%):</span>
                                                        <MontoFormateado valor={calculos.gananciaSupervisor} />
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>Ganancia Administración (50%):</span>
                                                        <MontoFormateado valor={calculos.gananciaAdmin} />
                                                    </div>
                                                </>
                                            )}

                                            <hr className="my-3" />
                                            <div className="bg-primary/5 p-3 rounded-lg border border-primary/20">
                                                <p className="text-xs text-muted-foreground mb-2 text-center font-medium">LIQUIDACIÓN FINAL - SUPERVISOR</p>
                                                <div className="space-y-1 text-sm">
                                                    <div className="flex justify-between">
                                                        <span>Ganancia del Supervisor:</span>
                                                        <MontoFormateado valor={calculos.gananciaSupervisor} />
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span>(+) Gastos Reales (reembolso):</span>
                                                        <span className="font-mono">${gastosReales?.toLocaleString('es-AR')}</span>
                                                    </div>
                                                    <hr className="my-2" />
                                                    <div className="flex justify-between font-bold text-base text-primary">
                                                        <span>TOTAL A PAGAR:</span>
                                                        <span className="font-mono">${calculos.totalSupervisor.toLocaleString('es-AR')}</span>
                                                    </div>
                                                </div>
                                                <p className="text-[10px] text-muted-foreground mt-2 text-center italic">
                                                    * Incluye reembolso de gastos pagados por el supervisor
                                                </p>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    {selectedPresupuesto && gastosReales !== null && (
                        <div className="mt-6">
                            <DesgloseGastosReales
                                idTarea={selectedPresupuesto.id_tarea}
                                totalGastos={gastosReales}
                            />
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
