"use client"

import React, { useState, useMemo, useEffect } from "react"
import { format, parseISO, startOfToday } from "date-fns"
import { es } from "date-fns/locale"
import {
    Calendar as CalendarIcon,
    Loader2,
    CalendarPlus,
    Users,
    CheckCircle2,
    Briefcase,
    StickyNote,
    Search,
    X
} from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { saveVisitasTareaAction, addVisitasTareaAction, VisitaItem } from "@/app/dashboard/tareas/visitas-actions"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { filterUsuariosParaVisitas, isSystemUser } from "@/lib/usuarios-utils"

export interface UsuarioSimple {
    id: string
    nombre?: string | null
    email?: string | null
    rol?: string | null
    color_perfil?: string | null
}

export interface TareaSelectorItem {
    id: number
    titulo: string
    code?: string
    nombre_edificio?: string
    visitas_json?: VisitaItem[]
    trabajadores?: UsuarioSimple[]
}

interface QuickTaskPlannerProps {
    tareaId?: number
    tareaTitulo?: string
    existingVisitas?: VisitaItem[]
    trabajadoresAsignados?: UsuarioSimple[]
    usuariosDisponibles?: UsuarioSimple[]
    /** Opcional: para modo Agenda donde primero se elige la tarea */
    availableTasks?: TareaSelectorItem[]
    /** Fechas preseleccionadas (ej. al hacer click en el dia 4 en Agenda) */
    initialDates?: Date[]
    /** 'replace' actualiza visitas_json completo de la tarea; 'append' suma las fechas seleccionadas */
    saveMode?: 'replace' | 'append'
    /** Si true, se renderiza embebido dentro de otro scroll container (ej. Drawer movil) */
    embedded?: boolean
    onSuccess?: () => void
    onCancel?: () => void
}

function getUserDisplayName(u: UsuarioSimple): string {
    if (u.nombre && u.nombre.trim()) return u.nombre.trim()
    if (u.email) return u.email.split("@")[0]
    return "sin nombre"
}

export default function QuickTaskPlanner({
    tareaId: initialTareaId,
    tareaTitulo: initialTareaTitulo,
    existingVisitas = [],
    trabajadoresAsignados = [],
    usuariosDisponibles = [],
    availableTasks = [],
    initialDates,
    saveMode = 'replace',
    embedded = false,
    onSuccess,
    onCancel
}: QuickTaskPlannerProps) {
    const router = useRouter()
    const [selectedTaskId, setSelectedTaskId] = useState<number>(initialTareaId || 0)
    const [taskSearch, setTaskSearch] = useState("")

    const activeTaskObj = useMemo(() => {
        if (availableTasks.length > 0 && selectedTaskId) {
            return availableTasks.find(t => t.id === selectedTaskId)
        }
        return undefined
    }, [availableTasks, selectedTaskId])

    const effectiveTitulo = activeTaskObj?.titulo || initialTareaTitulo || "seleccionar tarea"
    const effectiveVisitas = activeTaskObj?.visitas_json || existingVisitas

    // Fechas iniciales: initialDates (ej. dia 4 en Agenda) o visitas existentes futuras/de hoy en modo replace
    const computedInitialDates = useMemo(() => {
        if (initialDates && initialDates.length > 0) return initialDates
        if (saveMode === 'replace' && effectiveVisitas.length > 0) {
            const hoyStr = format(startOfToday(), "yyyy-MM-dd")
            const datesMap = new Map<string, Date>()
            effectiveVisitas.forEach(v => {
                if (!v?.fecha) return
                const clean = String(v.fecha).split(/[ T]/)[0]
                if (clean >= hoyStr && /^\d{4}-\d{2}-\d{2}$/.test(clean)) {
                    datesMap.set(clean, parseISO(`${clean}T12:00:00`))
                }
            })
            return Array.from(datesMap.values())
        }
        return []
    }, [initialDates, saveMode, effectiveVisitas])

    const [selectedDays, setSelectedDays] = useState<Date[]>(computedInitialDates)
    const [visitasLocal, setVisitasLocal] = useState<VisitaItem[]>(effectiveVisitas)
    const [selectedUserId, setSelectedUserId] = useState<string>("_ninguno_")
    const [nota, setNota] = useState<string>("")
    const [isSaving, setIsSaving] = useState(false)

    useEffect(() => {
        setVisitasLocal(effectiveVisitas)
    }, [effectiveVisitas])

    const futureVisitasLocal = useMemo(() => {
        const hoyStr = format(startOfToday(), "yyyy-MM-dd")
        return visitasLocal
            .map((v, idx) => ({ v, idx, fechaClean: String(v?.fecha || "").split(/[ T]/)[0] }))
            .filter(item => item.fechaClean >= hoyStr && /^\d{4}-\d{2}-\d{2}$/.test(item.fechaClean))
            .sort((a, b) => a.fechaClean.localeCompare(b.fechaClean))
    }, [visitasLocal])

    const handleRemoveVisitaChip = (originalIdx: number, fechaClean: string) => {
        const nextList = visitasLocal.filter((_, idx) => idx !== originalIdx)
        setVisitasLocal(nextList)
        const stillHasDate = nextList.some(v => String(v?.fecha || "").split(/[ T]/)[0] === fechaClean)
        if (!stillHasDate) {
            setSelectedDays(prev => prev.filter(d => format(d, "yyyy-MM-dd") !== fechaClean))
        }
    }

    // Unificar usuarios disponibles: priorizar cuadrilla de la tarea, luego el resto (trabajadores activos/supervisores/admin reales)
    const listaPersonas = useMemo(() => {
        const cuadrilla = activeTaskObj?.trabajadores || trabajadoresAsignados || []
        const seen = new Set<string>()
        const merged: Array<UsuarioSimple & { esCuadrilla?: boolean }> = []

        cuadrilla.forEach(u => {
            if (u?.id && !seen.has(u.id) && !isSystemUser(u)) {
                seen.add(u.id)
                merged.push({ ...u, esCuadrilla: true })
            }
        })
        filterUsuariosParaVisitas(usuariosDisponibles).forEach(u => {
            if (u?.id && !seen.has(u.id)) {
                seen.add(u.id)
                merged.push({ ...u, esCuadrilla: false })
            }
        })
        return merged
    }, [activeTaskObj, trabajadoresAsignados, usuariosDisponibles])

    const filteredTasks = useMemo(() => {
        if (!taskSearch.trim()) return availableTasks
        const q = taskSearch.toLowerCase()
        return availableTasks.filter(t =>
            t.titulo.toLowerCase().includes(q) ||
            (t.nombre_edificio || "").toLowerCase().includes(q) ||
            (t.code || "").toLowerCase().includes(q)
        )
    }, [availableTasks, taskSearch])

    const selectedPersonObj = useMemo(
        () => (selectedUserId !== "_ninguno_" ? listaPersonas.find(u => u.id === selectedUserId) : undefined),
        [selectedUserId, listaPersonas]
    )

    const handleSave = async () => {
        if (!selectedTaskId) {
            toast.error("selecciona una tarea")
            return
        }
        if (selectedDays.length === 0) {
            toast.error("selecciona al menos un dia")
            return
        }

        try {
            setIsSaving(true)
            const chosenPersonName = selectedPersonObj ? getUserDisplayName(selectedPersonObj) : null
            const chosenPersonId = selectedPersonObj ? selectedPersonObj.id : null
            const cleanNota = nota.trim() || null
            const formattedDates = Array.from(new Set(selectedDays.map(d => format(d, "yyyy-MM-dd"))))

            let res
            if (saveMode === 'append') {
                res = await addVisitasTareaAction({
                    id_tarea: selectedTaskId,
                    fechas: formattedDates,
                    id_usuario: chosenPersonId,
                    nombre_usuario: chosenPersonName,
                    nota: cleanNota,
                })
            } else {
                // Conservar visitas pasadas y preservar entradas existentes sin pisar a otras personas
                const hoyStr = format(startOfToday(), "yyyy-MM-dd")
                const pastVisitas = visitasLocal.filter(v => String(v.fecha).split(/[ T]/)[0] < hoyStr)

                const newFutureVisitas: VisitaItem[] = []
                formattedDates.forEach(fechaStr => {
                    const existingOnDate = visitasLocal.filter(v => String(v.fecha).split(/[ T]/)[0] === fechaStr)

                    if (existingOnDate.length === 0) {
                        newFutureVisitas.push({
                            fecha: fechaStr,
                            id_usuario: chosenPersonId,
                            nombre_usuario: chosenPersonName,
                            nota: cleanNota,
                        })
                        return
                    }

                    if (!chosenPersonId && !cleanNota) {
                        newFutureVisitas.push(...existingOnDate)
                        return
                    }

                    const bareIdx = existingOnDate.findIndex(v => !v.id_usuario && !v.nombre_usuario && !v.nota)
                    if (bareIdx !== -1) {
                        existingOnDate.forEach((item, idx) => {
                            if (idx === bareIdx) {
                                newFutureVisitas.push({
                                    fecha: fechaStr,
                                    id_usuario: chosenPersonId,
                                    nombre_usuario: chosenPersonName,
                                    nota: cleanNota,
                                })
                            } else {
                                newFutureVisitas.push(item)
                            }
                        })
                        return
                    }

                    const samePersonIdx = chosenPersonId
                        ? existingOnDate.findIndex(v => v.id_usuario === chosenPersonId)
                        : -1

                    if (samePersonIdx !== -1) {
                        existingOnDate.forEach((item, idx) => {
                            if (idx === samePersonIdx) {
                                newFutureVisitas.push({
                                    ...item,
                                    nota: cleanNota || item.nota || null,
                                })
                            } else {
                                newFutureVisitas.push(item)
                            }
                        })
                    } else {
                        newFutureVisitas.push(...existingOnDate)
                        if (chosenPersonId || cleanNota) {
                            newFutureVisitas.push({
                                fecha: fechaStr,
                                id_usuario: chosenPersonId,
                                nombre_usuario: chosenPersonName,
                                nota: cleanNota,
                            })
                        }
                    }
                })

                res = await saveVisitasTareaAction({
                    id_tarea: selectedTaskId,
                    visitas: [...pastVisitas, ...newFutureVisitas]
                })
            }

            if (!res.ok) {
                toast.error(res.error || "no se pudieron guardar las visitas")
                return
            }

            toast.success(`${formattedDates.length} visita${formattedDates.length === 1 ? "" : "s"} agendada${formattedDates.length === 1 ? "" : "s"}`)
            router.refresh()
            if (onSuccess) onSuccess()
        } catch (e: any) {
            toast.error(e?.message || "error al guardar visitas")
        } finally {
            setIsSaving(false)
        }
    }

    const necesitaElegirTarea = !initialTareaId && availableTasks.length > 0

    return (
        <div
            data-vaul-no-drag
            className={cn(
                "flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100",
                embedded ? "w-full" : "h-full max-h-[88vh]"
            )}
        >
            {/* Header Platinum */}
            <div className={cn(
                "p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 sticky top-0 z-10",
                !embedded && "pr-10"
            )}>
                <div className="flex items-center gap-3">
                    <div className="bg-violet-600/10 dark:bg-violet-500/20 p-2 rounded-xl text-violet-600 dark:text-violet-400 shrink-0">
                        <CalendarPlus className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="font-black text-base leading-tight lowercase">programar visitas</h3>
                        <p className="text-zinc-500 dark:text-zinc-400 text-[11px] font-medium truncate">
                            {selectedTaskId ? `#${selectedTaskId} · ${effectiveTitulo}` : "elegi tarea y dias en 1 paso"}
                        </p>
                    </div>
                </div>
            </div>

            <div className={cn("space-y-4", embedded ? "p-3 sm:p-4" : "flex-1 overflow-y-auto p-4")}>
                {/* Selector de Tarea (solo cuando viene desde Agenda sin tarea fija) */}
                {necesitaElegirTarea && (
                    <section className="space-y-2">
                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            tarea / edificio
                        </label>
                        <div className="relative">
                            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                value={taskSearch}
                                onChange={e => setTaskSearch(e.target.value)}
                                placeholder="filtrar tarea o edificio..."
                                className="h-9 pl-8 text-xs rounded-xl bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 mb-2"
                            />
                        </div>
                        <Select
                            value={selectedTaskId ? selectedTaskId.toString() : ""}
                            onValueChange={(v) => setSelectedTaskId(Number(v))}
                        >
                            <SelectTrigger className="h-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-xs font-bold">
                                <SelectValue placeholder="seleccionar tarea..." />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800">
                                {filteredTasks.length === 0 ? (
                                    <div className="p-3 text-center text-xs text-zinc-400">sin tareas disponibles</div>
                                ) : (
                                    filteredTasks.map(t => (
                                        <SelectItem key={t.id} value={t.id.toString()} className="text-xs">
                                            <span className="font-bold">{t.titulo}</span>
                                            {t.nombre_edificio ? <span className="text-zinc-400 ml-1.5">({t.nombre_edificio})</span> : null}
                                        </SelectItem>
                                    ))
                                )}
                            </SelectContent>
                        </Select>
                    </section>
                )}

                {/* Visitas ya cargadas (modo replace: visibles y removibles por persona) */}
                {saveMode === 'replace' && futureVisitasLocal.length > 0 && (
                    <section className="space-y-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500 block">
                            visitas programadas ({futureVisitasLocal.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                            {futureVisitasLocal.map(({ v, idx, fechaClean }) => {
                                const fechaCorta = format(parseISO(`${fechaClean}T12:00:00`), "d MMM", { locale: es })
                                return (
                                    <span
                                        key={`${fechaClean}-${v.id_usuario || "none"}-${idx}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200 border border-violet-200 dark:border-violet-800/70"
                                    >
                                        <span className="font-bold">{fechaCorta}</span>
                                        {v.nombre_usuario && (
                                            <span className="text-zinc-600 dark:text-zinc-300 truncate max-w-[100px]">· {v.nombre_usuario}</span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveVisitaChip(idx, fechaClean)}
                                            className="ml-0.5 text-zinc-400 hover:text-rose-600 transition-colors"
                                            title="quitar esta visita"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </span>
                                )
                            })}
                        </div>
                    </section>
                )}

                {/* Calendario Multi-Dia */}
                <section className="space-y-2">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-zinc-500">
                            <CalendarIcon className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            <span>dias de visita (podes marcar varios)</span>
                        </div>
                        {selectedDays.length > 0 && (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] h-5 rounded-full px-2">
                                {selectedDays.length} {selectedDays.length === 1 ? "dia" : "dias"}
                            </Badge>
                        )}
                    </div>

                    <div className="bg-zinc-50 dark:bg-zinc-900/60 rounded-2xl p-2 border border-zinc-200 dark:border-zinc-800">
                        <Calendar
                            mode="multiple"
                            selected={selectedDays}
                            onSelect={(days) => setSelectedDays(days || [])}
                            locale={es}
                            fromDate={startOfToday()}
                            className="bg-transparent border-none w-full p-1 sm:p-2"
                            classNames={{
                                months: "w-full",
                                month: "w-full space-y-2",
                                table: "w-full border-collapse",
                                head_row: "flex w-full",
                                head_cell: "text-zinc-500 font-bold text-[10px] uppercase flex-1 text-center py-1",
                                row: "flex w-full mt-1",
                                cell: "flex-1 flex items-center justify-center p-0.5 text-center text-sm relative focus-within:relative focus-within:z-20",
                                day: "h-9 w-9 sm:h-10 sm:w-10 p-0 font-normal aria-selected:opacity-100 hover:bg-violet-100 dark:hover:bg-violet-900/40 rounded-full transition-colors flex items-center justify-center",
                                day_selected: "bg-violet-600 text-white hover:bg-violet-700 hover:text-white focus:bg-violet-600 focus:text-white rounded-full shadow font-bold",
                                day_today: "bg-zinc-200 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 font-bold border border-violet-400/50",
                                day_outside: "text-zinc-400 opacity-40",
                                day_disabled: "text-zinc-400 opacity-30",
                                day_hidden: "invisible",
                            }}
                        />
                    </div>
                </section>

                {/* Quien va (opcional, sin obligar a tener cuadrilla) */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            quien va (opcional)
                        </label>
                        <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                            <SelectTrigger className="h-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-xs font-medium">
                                <SelectValue placeholder="sin asignar (solo fecha)" />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800">
                                <SelectItem value="_ninguno_" className="text-xs font-medium text-zinc-500">
                                    sin asignar (solo fecha)
                                </SelectItem>
                                {listaPersonas.map(u => (
                                    <SelectItem key={u.id} value={u.id} className="text-xs">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="w-2 h-2 rounded-full shrink-0"
                                                style={{ backgroundColor: u.color_perfil || "#6366f1" }}
                                            />
                                            <span className="font-semibold">{getUserDisplayName(u)}</span>
                                            {u.rol && (
                                                <span className="text-[10px] text-zinc-400 uppercase">({u.rol})</span>
                                            )}
                                        </div>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-[11px] font-black uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                            <StickyNote className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                            nota corta (opcional)
                        </label>
                        <Input
                            value={nota}
                            onChange={e => setNota(e.target.value)}
                            placeholder="ej: mañana / lleva escalera"
                            className="h-10 rounded-xl bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-xs"
                        />
                    </div>
                </section>
            </div>

            {/* Acciones */}
            <div className="p-3 sm:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 sticky bottom-0 z-10 flex gap-2">
                {onCancel && (
                    <Button
                        variant="ghost"
                        onClick={onCancel}
                        disabled={isSaving}
                        className="flex-1 h-11 rounded-xl font-bold text-zinc-600 dark:text-zinc-300"
                    >
                        cancelar
                    </Button>
                )}
                <Button
                    onClick={handleSave}
                    disabled={isSaving || selectedDays.length === 0 || !selectedTaskId}
                    className={cn(
                        "flex-[2] h-11 rounded-xl font-black transition-all",
                        selectedDays.length > 0 && selectedTaskId
                            ? "bg-violet-600 hover:bg-violet-700 text-white shadow-md"
                            : ""
                    )}
                >
                    {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                        <CheckCircle2 className="w-4 h-4 mr-2" />
                    )}
                    {isSaving
                        ? "guardando..."
                        : !selectedTaskId
                            ? "elegi una tarea"
                            : selectedDays.length === 0
                                ? "selecciona al menos 1 dia"
                                : `guardar ${selectedDays.length} ${selectedDays.length === 1 ? "visita" : "visitas"}`}
                </Button>
            </div>
        </div>
    )
}
