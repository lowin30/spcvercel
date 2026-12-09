"use client"

import React, { useState } from "react"
import { format, parseISO, isAfter, startOfDay } from "date-fns"
import { es } from "date-fns/locale"
import {
    X,
    Calendar as CalendarIcon,
    Loader2,
    CalendarPlus
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger
} from "@/components/ui/tooltip"
import {
    Dialog,
    DialogContent
} from "@/components/ui/dialog"
import { toast } from "sonner"
import { removeVisitaTareaAction, VisitaItem } from "@/app/dashboard/tareas/visitas-actions"
import { useRouter } from "next/navigation"
import QuickTaskPlanner, { UsuarioSimple } from "@/components/tasks/quick-task-planner"

interface MultiVisitaInteractivaProps {
    tareaId: number
    tareaTitulo: string
    userRole?: string
    proyectados: VisitaItem[]
    trabajadoresAsignados: any[]
    trabajadoresDisponibles: any[]
    usuariosDisponibles?: UsuarioSimple[]
}

export function MultiVisitaInteractiva({
    tareaId,
    tareaTitulo,
    userRole = "trabajador",
    proyectados = [],
    trabajadoresAsignados = [],
    trabajadoresDisponibles = [],
    usuariosDisponibles = []
}: MultiVisitaInteractivaProps) {
    const [isAdding, setIsAdding] = useState(false)
    const [deletingKey, setDeletingKey] = useState<string | null>(null)
    const router = useRouter()

    const canEdit = userRole === "admin" || userRole === "supervisor"

    const handleRemove = async (visita: VisitaItem, key: string) => {
        try {
            setDeletingKey(key)
            const res = await removeVisitaTareaAction({
                id_tarea: tareaId,
                fecha: visita.fecha,
                id_usuario: visita.id_usuario || null
            })
            if (res.ok) {
                toast.success("visita eliminada")
                router.refresh()
            } else {
                toast.error(res.error || "no se pudo eliminar")
            }
        } catch {
            toast.error("error al eliminar visita")
        } finally {
            setDeletingKey(null)
        }
    }

    const hoy = startOfDay(new Date())
    const hoyStr = format(new Date(), "yyyy-MM-dd")

    const proximasVisitas = (proyectados || [])
        .filter(p => {
            if (!p?.fecha) return false
            const clean = String(p.fecha).split(/[ T]/)[0]
            if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false
            const d = parseISO(clean)
            return isAfter(d, hoy) || clean === hoyStr
        })
        .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))

    const cuadrillaMapeada: UsuarioSimple[] = (trabajadoresAsignados || [])
        .filter(t => t?.usuarios?.id)
        .map(t => ({
            id: t.usuarios.id,
            nombre: t.usuarios.nombre || t.usuarios.email?.split("@")[0] || "trabajador",
            email: t.usuarios.email,
            rol: "trabajador",
            color_perfil: t.usuarios.color_perfil
        }))

    const poolUsuarios: UsuarioSimple[] = usuariosDisponibles.length > 0
        ? usuariosDisponibles
        : (trabajadoresDisponibles || []).map(t => ({
            id: t.id,
            nombre: t.nombre || t.email?.split("@")[0],
            email: t.email,
            rol: "trabajador",
            color_perfil: t.color_perfil
        }))

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2 items-center">
                {proximasVisitas.length === 0 ? (
                    <span className="text-muted-foreground text-xs italic">sin visitas programadas</span>
                ) : (
                    proximasVisitas.map((p, idx) => {
                        const cleanFecha = String(p.fecha).split(/[ T]/)[0]
                        const key = `${cleanFecha}-${p.id_usuario || idx}`
                        const labelPersona = p.nombre_usuario || (p as any).usuarios?.nombre || (p as any).usuarios?.email?.split("@")[0]

                        return (
                            <div
                                key={key}
                                className="group flex items-center gap-2 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-full pl-2.5 pr-1.5 py-1 transition-all"
                            >
                                <CalendarIcon className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />
                                <div className="flex flex-col leading-none pr-1">
                                    <span className="text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                                        {format(parseISO(cleanFecha), "eee d MMM", { locale: es })}
                                    </span>
                                    {(labelPersona || p.nota) && (
                                        <span className="text-[9px] text-zinc-500 dark:text-zinc-400 truncate max-w-[110px]">
                                            {[labelPersona, p.nota].filter(Boolean).join(" · ")}
                                        </span>
                                    )}
                                </div>

                                {canEdit && (
                                    <TooltipProvider>
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    onClick={() => handleRemove(p, key)}
                                                    disabled={deletingKey === key}
                                                    className="h-5 w-5 rounded-full flex items-center justify-center text-zinc-400 hover:bg-rose-600 hover:text-white transition-colors"
                                                >
                                                    {deletingKey === key ? (
                                                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                                    ) : (
                                                        <X className="w-2.5 h-2.5" />
                                                    )}
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent>eliminar visita</TooltipContent>
                                        </Tooltip>
                                    </TooltipProvider>
                                )}
                            </div>
                        )
                    })
                )}

                {canEdit && (
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsAdding(true)}
                        className="h-8 rounded-full border-dashed border-violet-500/50 hover:border-violet-500 hover:bg-violet-500/10 text-violet-600 dark:text-violet-400 gap-1 px-3"
                    >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span className="text-xs font-medium">programar</span>
                    </Button>
                )}
            </div>

            {canEdit && (
                <Dialog open={isAdding} onOpenChange={setIsAdding}>
                    <DialogContent className="w-[95vw] sm:max-w-[460px] p-0 overflow-hidden border-none bg-transparent shadow-none">
                        <div className="bg-white dark:bg-zinc-950 rounded-3xl overflow-hidden shadow-2xl border border-zinc-200 dark:border-zinc-800">
                            <QuickTaskPlanner
                                tareaId={tareaId}
                                tareaTitulo={tareaTitulo}
                                existingVisitas={proyectados}
                                trabajadoresAsignados={cuadrillaMapeada}
                                usuariosDisponibles={poolUsuarios}
                                saveMode="replace"
                                onSuccess={() => {
                                    setIsAdding(false)
                                    router.refresh()
                                }}
                                onCancel={() => setIsAdding(false)}
                            />
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    )
}
