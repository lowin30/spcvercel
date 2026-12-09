"use client"

import React, { useState, useMemo, useEffect } from "react"
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerDescription
} from "@/components/ui/drawer"
import { format } from "date-fns"
import { es } from "date-fns/locale"
import {
    X,
    CalendarRange,
    Briefcase,
    ChevronRight,
    Plus,
    Building2,
    CalendarPlus,
    Trash2,
    Loader2
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { AgendaData, AgendaEvento } from "@/lib/tools/partes/types"
import QuickTaskPlanner from "@/components/tasks/quick-task-planner"
import { removeVisitaTareaAction } from "@/app/dashboard/tareas/visitas-actions"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useRouter } from "next/navigation"

interface SpcDayDrawerProps {
    isOpen: boolean
    onClose: () => void
    date: Date | null
    eventos: AgendaEvento[]
    catalogos: AgendaData['catalogos']
    userRole: string
}

export default function SpcDayDrawer({ isOpen, onClose, date, eventos, catalogos, userRole }: SpcDayDrawerProps) {
    const canEdit = userRole === 'admin' || userRole === 'supervisor'
    const [showWizard, setShowWizard] = useState(false)
    const [selectedTaskId, setSelectedTaskId] = useState<number | undefined>(undefined)
    const [selectedTaskTitle, setSelectedTaskTitle] = useState("")
    const [deletingKey, setDeletingKey] = useState<string | null>(null)
    const router = useRouter()

    // Resetear vista al cambiar de dia o cerrar drawer para evitar estados pegados
    useEffect(() => {
        setShowWizard(false)
        setSelectedTaskId(undefined)
        setSelectedTaskTitle("")
    }, [date, isOpen])

    // Focus Guard
    useEffect(() => {
        if (isOpen) {
            setTimeout(() => {
                const titleElement = document.getElementById('day-drawer-title')
                if (titleElement) titleElement.focus()
            }, 100)
        }
    }, [isOpen])

    const handleOpenWizard = (taskId?: number, title?: string) => {
        setSelectedTaskId(taskId)
        setSelectedTaskTitle(title || "")
        setShowWizard(true)
    }

    const handleDeleteVisita = async (idTarea: number, fecha: string, idUsuario?: string, key?: string) => {
        try {
            setDeletingKey(key || `${idTarea}-${fecha}`)
            const res = await removeVisitaTareaAction({
                id_tarea: idTarea,
                fecha,
                id_usuario: idUsuario || null
            })
            if (res.ok) {
                toast.success("visita quitada del dia")
                router.refresh()
            } else {
                toast.error(res.error || "no se pudo quitar")
            }
        } catch {
            toast.error("error al quitar visita")
        } finally {
            setDeletingKey(null)
        }
    }

    const eventosPorTarea = useMemo(() => {
        const groups: { [key: number]: any } = {}
        const evs = eventos || []
        evs.forEach(e => {
            const taskId = e.id_tarea
            if (taskId === undefined) return

            if (!groups[taskId]) {
                groups[taskId] = {
                    id_tarea: taskId,
                    titulo: e.titulo,
                    nombre_edificio: e.nombre_edificio,
                    visitas: []
                }
            }
            groups[taskId].visitas.push({
                id: e.id,
                fecha: e.fecha,
                id_usuario: e.id_usuario,
                nombre: e.nombre_usuario,
                nota: e.nota,
                tipo: e.tipo
            })
        })
        return Object.values(groups)
    }, [eventos])

    if (!date) return null

    const dateStr = format(date, 'yyyy-MM-dd')

    return (
        <Drawer open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DrawerContent className="bg-white dark:bg-zinc-950 flex flex-col rounded-t-[28px] h-fit max-h-[92vh] sm:h-[85vh] fixed bottom-0 left-0 right-0 z-[101] outline-none max-w-4xl mx-auto border border-zinc-200 dark:border-zinc-800">
                <div className="mx-auto w-12 h-1.5 flex-shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-700 my-3" />

                <div className="flex-1 p-4 sm:p-5 overflow-y-auto custom-scrollbar">
                    <div className={cn("hidden", showWizard && "sr-only")}>
                        <DrawerTitle id="day-drawer-title">
                            {format(date, 'EEEE d', { locale: es })}
                        </DrawerTitle>
                    </div>

                    {!showWizard ? (
                        <>
                            <DrawerHeader className="px-0 mb-5 flex items-center justify-between flex-row">
                                <div className="text-left">
                                    <DrawerTitle
                                        id="day-drawer-title"
                                        className="text-2xl sm:text-3xl font-black lowercase tracking-tight m-0 outline-none text-zinc-950 dark:text-zinc-100"
                                        tabIndex={-1}
                                    >
                                        {format(date, 'EEEE d', { locale: es })}
                                    </DrawerTitle>
                                    <DrawerDescription className="text-zinc-500 font-medium lowercase mt-0.5 text-left">
                                        {format(date, 'MMMM, yyyy', { locale: es })}
                                    </DrawerDescription>
                                </div>
                                <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full bg-zinc-100 dark:bg-zinc-900">
                                    <X className="w-5 h-5" />
                                </Button>
                            </DrawerHeader>

                            {/* Lista de Visitas / Hoja de Ruta */}
                            <div className="space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <h4 className="text-xs font-black uppercase tracking-widest text-zinc-500">
                                        visitas del dia ({eventosPorTarea.length})
                                    </h4>
                                    {canEdit && (
                                        <Button
                                            size="sm"
                                            onClick={() => handleOpenWizard()}
                                            className="rounded-full bg-violet-600 hover:bg-violet-700 text-white font-bold h-8 px-3 text-xs"
                                        >
                                            <CalendarPlus className="w-3.5 h-3.5 mr-1.5" />
                                            agendar visita
                                        </Button>
                                    )}
                                </div>

                                {eventosPorTarea.length === 0 ? (
                                    <div className="py-10 px-4 flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 space-y-3">
                                        <CalendarRange className="w-10 h-10 text-zinc-400" />
                                        <p className="text-sm font-medium text-zinc-500">sin visitas programadas para este dia</p>
                                        {canEdit && (
                                            <Button
                                                onClick={() => handleOpenWizard()}
                                                className="rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs h-10 px-4"
                                            >
                                                <CalendarPlus className="w-4 h-4 mr-2" />
                                                + agendar tarea para el {format(date, 'd MMM', { locale: es })}
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {eventosPorTarea.map((grupo) => (
                                            <div
                                                key={grupo.id_tarea}
                                                className="p-4 rounded-2xl bg-zinc-50/70 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3"
                                            >
                                                <div className="flex justify-between items-start gap-3">
                                                    <div className="flex gap-3 min-w-0">
                                                        <div className="p-2.5 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 shrink-0 h-fit">
                                                            <Building2 className="w-5 h-5" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <h5 className="font-bold text-base text-zinc-900 dark:text-zinc-100 leading-tight">
                                                                {grupo.titulo}
                                                            </h5>
                                                            {grupo.nombre_edificio && (
                                                                <div className="flex items-center text-xs text-zinc-500 font-medium mt-1">
                                                                    <Briefcase className="w-3 h-3 mr-1 shrink-0" />
                                                                    <span className="truncate">{grupo.nombre_edificio}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap gap-2">
                                                    {grupo.visitas.map((v: any, idx: number) => {
                                                        const itemKey = `${grupo.id_tarea}-${dateStr}-${v.id_usuario || idx}`
                                                        const chipLabel = [v.nombre, v.nota].filter(Boolean).join(" · ") || "visita programada"
                                                        return (
                                                            <div
                                                                key={itemKey}
                                                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                                                            >
                                                                <div className={`w-1.5 h-1.5 rounded-full ${v.tipo === 'visita' ? 'bg-blue-500' : 'bg-emerald-500'}`} />
                                                                <span className="font-semibold text-zinc-700 dark:text-zinc-300">{chipLabel}</span>
                                                                {canEdit && v.tipo === 'visita' && (
                                                                    <button
                                                                        onClick={() => handleDeleteVisita(grupo.id_tarea, dateStr, v.id_usuario, itemKey)}
                                                                        disabled={deletingKey === itemKey}
                                                                        className="ml-1 text-zinc-400 hover:text-rose-600 transition-colors"
                                                                        title="quitar visita"
                                                                    >
                                                                        {deletingKey === itemKey ? (
                                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                                        ) : (
                                                                            <Trash2 className="w-3 h-3" />
                                                                        )}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )
                                                    })}

                                                    {canEdit && (
                                                        <button
                                                            onClick={() => handleOpenWizard(grupo.id_tarea, grupo.titulo)}
                                                            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-600/10 text-violet-600 dark:text-violet-400 border border-violet-600/20 hover:bg-violet-600 hover:text-white transition-colors text-xs font-bold"
                                                        >
                                                            <Plus className="w-3 h-3" />
                                                            sumar dia / persona
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="pt-2 flex flex-wrap gap-2 border-t border-zinc-200/70 dark:border-zinc-800">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => router.push(`/dashboard/tareas/${grupo.id_tarea}`)}
                                                        className="flex-1 rounded-xl text-xs font-bold hover:bg-violet-600/10 text-violet-600 dark:text-violet-400"
                                                    >
                                                        ver tarea #{grupo.id_tarea}
                                                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => router.push(`/dashboard/trabajadores/registro-dias?id_tarea=${grupo.id_tarea}`)}
                                                        className="flex-1 rounded-xl text-xs font-bold hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                                                    >
                                                        ir a mis dias
                                                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800" data-vaul-no-drag>
                            <QuickTaskPlanner
                                embedded
                                tareaId={selectedTaskId}
                                tareaTitulo={selectedTaskTitle}
                                availableTasks={catalogos.tareas}
                                usuariosDisponibles={catalogos.usuarios}
                                initialDates={[date]}
                                saveMode="append"
                                onCancel={() => setShowWizard(false)}
                                onSuccess={() => {
                                    setShowWizard(false)
                                    onClose()
                                    router.refresh()
                                }}
                            />
                        </div>
                    )}
                </div>
            </DrawerContent>
        </Drawer>
    )
}
