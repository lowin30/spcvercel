"use client"

import { DepartamentosInteractivos } from "@/components/departamentos-interactivos"
import { useState, useEffect } from "react"
import React from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { CommentList } from "@/components/comment-list"
import { CommentForm } from "@/components/comment-form"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/use-toast"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { ArrowLeft, CalendarDays, MapPin, AlertTriangle, Loader2, X, UserRound, UserPlus, Pencil, Receipt, Clock, Check, Building2 } from "lucide-react";
import { PhoneActions } from "@/components/phone-actions"
import { NotasDepartamentoDialog } from "@/components/notas-departamento-dialog"
import { DatePickerDiaSimple } from "@/components/date-picker-dia-simple"
import { EstadoInteractivo } from "@/components/estado-interactivo"
import { PrioridadInteractiva } from "@/components/prioridad-interactiva"
import { SupervisorInteractivo } from "@/components/supervisor-interactivo"
import { TrabajadoresInteractivos } from "@/components/trabajadores-interactivos"
import { PresupuestosInteractivos } from "@/components/presupuestos-interactivos"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import ErrorBoundary from '@/components/error-boundary'
import { ToolGastoPlatinum } from "../platinum/tools/ToolGastoPlatinum"
import { ToolJornalPlatinum } from "../platinum/tools/ToolJornalPlatinum"
import { FinalizarTareaDialog } from '@/components/finalizar-tarea-dialog'
import { MultiVisitaInteractiva } from "./multi-visita-interactiva"
import { ToolPBWrapper } from "../platinum/tools/pb/ToolPBWrapper"
import { ToolPFWrapper } from "../platinum/tools/pf/ToolPFWrapper"

// Actions
import {
    updateTaskDateAction,
    updateBuildingNotesAction,
    updateSupervisorAction,
    assignWorkerAction,
    removeWorkerAction,
    updateTask
} from "@/app/dashboard/tareas/actions"

interface TaskDetailViewProps {
    initialData: {
        tarea: any
        userDetails: any
        supervisor: any
        trabajadoresAsignados: any[]
        trabajadoresDisponibles: any[]
        supervisoresDisponibles: any[]
        usuariosDisponibles?: any[]
        comentarios: any[]
        presupuestoBase: any
        presupuestoFinal: any
        proyectados: any[]
        gastos: any[]
        total_gastos: number
        estados: any[]
        departamentosDisponibles: any[]
        contactos: any[]
    }
}

export function TaskDetailView({ initialData }: TaskDetailViewProps) {
    const router = useRouter()

    // Initialize state from props
    const [tarea, setTarea] = useState<any>(initialData.tarea)
    const [userDetails] = useState<any>(initialData.userDetails)
    const [supervisor, setSupervisor] = useState<any>(initialData.supervisor)
    const [trabajadoresAsignados, setTrabajadoresAsignados] = useState<any[]>(initialData.trabajadoresAsignados)
    const [comentarios, setComentarios] = useState<any[]>(initialData.comentarios)

    // Catalogs
    const [trabajadoresDisponibles] = useState<any[]>(initialData.trabajadoresDisponibles)
    const [supervisoresDisponibles] = useState<Array<any>>(initialData.supervisoresDisponibles)
    const [estadosCat] = useState<any[]>(initialData.estados || [])

    // Derived state
    const isTaskFinished = (t: any) => {
        if (!t) return false
        const estadoId = t.id_estado_nuevo != null ? Number(t.id_estado_nuevo) : (t.estado != null ? Number(t.estado) : null)
        return Boolean(t.finalizada || t.fecha_finalizacion || (estadoId && [7, 9, 11].includes(estadoId)))
    }

    const [esTareaFinalizada, setEsTareaFinalizada] = useState(isTaskFinished(initialData.tarea))
    const [estadoActualId, setEstadoActualId] = useState<number | null>(
        initialData.tarea.id_estado_nuevo != null ? Number(initialData.tarea.id_estado_nuevo) :
            initialData.tarea.estado != null ? Number(initialData.tarea.estado) : null
    )
    const [prioridadActual, setPrioridadActual] = useState<string>(
        ['baja', 'media', 'alta', 'urgente'].includes(initialData.tarea.prioridad) ? initialData.tarea.prioridad : 'media'
    )

    // UI State
    const [showFinalizarDialog, setShowFinalizarDialog] = useState(false)
    const [notasEdificioDialogOpen, setNotasEdificioDialogOpen] = useState(false)
    const [notasEdificioTemp, setNotasEdificioTemp] = useState("")
    const [guardandoNotasEdificio, setGuardandoNotasEdificio] = useState(false)
    const [departamentosTarea, setDepartamentosTarea] = useState<any[]>(initialData.tarea?.departamentos_json || [])
    const [deptoNotaActivo, setDeptoNotaActivo] = useState<{ id: number; codigo: string; notas?: string | null } | null>(null)
    const [deptoNotaDialogOpen, setDeptoNotaDialogOpen] = useState(false)
    const [isLoading, setIsLoading] = useState(false)

    // Inline Edit State
    const [isEditingTitle, setIsEditingTitle] = useState(false)
    const [tempTitle, setTempTitle] = useState("")
    const [isEditingDesc, setIsEditingDesc] = useState(false)
    const [tempDesc, setTempDesc] = useState("")
    const [isSavingInline, setIsSavingInline] = useState(false)

    // Sync state with props when initialData changes (after router.refresh)
    useEffect(() => {
        if (initialData.tarea) {
            setTarea(initialData.tarea)
            setDepartamentosTarea(initialData.tarea.departamentos_json || [])
            setTempTitle(initialData.tarea.titulo || "")
            setTempDesc(initialData.tarea.descripcion || "")
            setEsTareaFinalizada(isTaskFinished(initialData.tarea))
            const newEstadoId = initialData.tarea.id_estado_nuevo != null ? Number(initialData.tarea.id_estado_nuevo) :
                initialData.tarea.estado != null ? Number(initialData.tarea.estado) : null
            setEstadoActualId(newEstadoId)
            setPrioridadActual(['baja', 'media', 'alta', 'urgente'].includes(initialData.tarea.prioridad) ? initialData.tarea.prioridad : 'media')
        }
        if (initialData.supervisor) setSupervisor(initialData.supervisor)
        if (initialData.trabajadoresAsignados) setTrabajadoresAsignados(initialData.trabajadoresAsignados)
        if (initialData.comentarios) setComentarios(initialData.comentarios)
    }, [initialData])

    // Permissions based on userDetails
    const esAdmin = userDetails?.rol === "admin"
    const esSupervisor = userDetails?.rol === "supervisor"
    const esSupervisorDeTarea = esSupervisor && supervisor && supervisor.usuarios && userDetails && supervisor.usuarios.id === userDetails.id

    // Refresh function (simulated by router.refresh, but we might want local updates)
    const refreshData = () => {
        router.refresh()
    }

    // Mapeo Quirúrgico para Estándar Platinum (Resuelve error de Personal y Contexto)
    const tareaPlatinum = React.useMemo(() => {
        if (!tarea) return null;
        return {
            id: Number(tarea.id),
            titulo: tarea.titulo,
            code: tarea.code || tarea.codigo || "",
            nombre_edificio: tarea.edificios?.nombre || "",
            trabajadores: trabajadoresAsignados.map((t: any) => ({
                id: t.usuarios.id,
                nombre: t.usuarios.email, // Legacy mapping: email is used as name
                email: t.usuarios.email,
                color_perfil: t.usuarios.color_perfil || "#888888"
            }))
        };
    }, [tarea, trabajadoresAsignados]);

    // --- Handlers using ACTIONS ---

    const guardarNotasEdificio = async () => {
        if (!tarea?.edificios?.id) return;
        setGuardandoNotasEdificio(true);
        try {
            const res = await updateBuildingNotesAction(tarea.edificios.id, notasEdificioTemp || null)
            if (!res.success) throw new Error(res.message)

            setTarea({
                ...tarea,
                edificios: {
                    ...tarea.edificios,
                    notas: notasEdificioTemp || null
                }
            });

            toast({ title: "Notas actualizadas", description: "Las notas del edificio se han guardado correctamente" });
            setNotasEdificioDialogOpen(false);
        } catch (error: any) {
            toast({ title: "Error", description: error.message, variant: "destructive" });
        } finally {
            setGuardandoNotasEdificio(false);
        }
    };

    const onDateChange = async (date: Date | null) => {
        try {
            let formattedDate = null;
            if (date) {
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, '0');
                const day = String(date.getDate()).padStart(2, '0');
                const hours = String(date.getHours()).padStart(2, '0');
                const minutes = String(date.getMinutes()).padStart(2, '0');
                const seconds = String(date.getSeconds()).padStart(2, '0');
                formattedDate = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
            }

            toast({ title: "Guardando...", description: "Actualizando la fecha de visita" });

            const res = await updateTaskDateAction(tarea.id, formattedDate)

            if (res.success) {
                setTarea((prev: any) => ({ ...prev, fecha_visita: formattedDate }));
                toast({ title: "Éxito", description: "Fecha de visita actualizada correctamente" });
                refreshData()
            } else {
                throw new Error(res.message)
            }
        } catch (err: any) {
            toast({ title: "Error", description: err.message, variant: "destructive" });
        }
    };

    const handleSaveTitle = async () => {
        if (tempTitle.trim() === tarea.titulo) { setIsEditingTitle(false); return; }
        if (!tempTitle.trim()) { toast({ title: "Error", description: "El título no puede estar vacío" }); return; }
        setIsSavingInline(true);
        setTarea({ ...tarea, titulo: tempTitle }); // Optimistic update
        setIsEditingTitle(false);
        try {
            const res = await updateTask(tarea.id, { ...tarea, titulo: tempTitle });
            if (!res.success) throw new Error(res.message);
            toast({ title: "Guardado", description: "Título actualizado exitosamente" });
            refreshData();
        } catch (err: any) {
            setTarea({ ...tarea, titulo: tarea.titulo }); // Revert
            toast({ title: "Error", description: err.message, variant: "destructive" });
        } finally {
            setIsSavingInline(false);
        }
    };

    const handleSaveDesc = async () => {
        if (tempDesc.trim() === tarea.descripcion) { setIsEditingDesc(false); return; }
        setIsSavingInline(true);
        setTarea({ ...tarea, descripcion: tempDesc }); // Optimistic update
        setIsEditingDesc(false);
        try {
            const res = await updateTask(tarea.id, { ...tarea, descripcion: tempDesc });
            if (!res.success) throw new Error(res.message);
            toast({ title: "Guardado", description: "Descripción actualizada exitosamente" });
            refreshData();
        } catch (err: any) {
            setTarea({ ...tarea, descripcion: tarea.descripcion }); // Revert
            toast({ title: "Error", description: err.message, variant: "destructive" });
        } finally {
            setIsSavingInline(false);
        }
    };

    const contactosList = Array.isArray(initialData.contactos) ? initialData.contactos : []
    const contactosGlobales = contactosList.filter((c: any) => !c.departamento_id && c.numero)

    const renderFichaLlegada = () => (
        <Card className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-sm min-w-0 overflow-hidden">
            <CardContent className="p-3 sm:p-4 space-y-2.5 min-w-0">
                {/* Edificio + Direccion + Lapicito rojo discreto */}
                <div className="flex items-start justify-between gap-2 min-w-0">
                    <Link
                        href={tarea.edificios?.id ? `/dashboard/edificios/${tarea.edificios.id}` : "#"}
                        className="flex items-start gap-2 min-w-0 flex-1 group"
                    >
                        <Building2 className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-primary transition-colors truncate">
                                {tarea.edificios?.nombre || "Edificio no especificado"}
                            </p>
                            {tarea.edificios?.direccion && (
                                <p className="text-xs text-muted-foreground truncate">
                                    {tarea.edificios.direccion}
                                </p>
                            )}
                        </div>
                    </Link>
                    <div className="flex items-center gap-1 shrink-0">
                        {tarea.edificios?.mapa_url && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                asChild
                                className="h-7 px-2 sm:px-2.5 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800/60 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                title="Abrir ubicación en Google Maps"
                            >
                                <a href={tarea.edificios.mapa_url} target="_blank" rel="noopener noreferrer">
                                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                                    <span className="hidden sm:inline ml-1 text-xs font-medium">Mapa</span>
                                </a>
                            </Button>
                        )}
                        {tarea.edificios?.id && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                    setNotasEdificioTemp(tarea.edificios?.notas || "")
                                    setNotasEdificioDialogOpen(true)
                                }}
                                className="h-7 w-7 shrink-0 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                                title={tarea.edificios?.notas ? "Editar nota de atención del edificio" : "Agregar nota de atención del edificio"}
                            >
                                <Pencil className="h-3.5 w-3.5" />
                            </Button>
                        )}
                    </div>
                </div>

                {/* Nota roja de atencion del edificio (solo si existe) */}
                {tarea.edificios?.notas && (
                    <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 p-2.5 space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                            <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
                                Atención edificio
                            </span>
                        </div>
                        <p className="text-xs text-red-800 dark:text-red-200 whitespace-pre-line leading-relaxed">
                            {tarea.edificios.notas}
                        </p>
                    </div>
                )}

                {/* Departamentos vinculados + Contactos + Nota roja de atencion */}
                {departamentosTarea.length > 0 ? (
                    <div className="space-y-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-800 min-w-0">
                        {departamentosTarea.map((dep: any) => {
                            const depId = Number(dep.id_departamento ?? dep.id)
                            const depCodigo = dep.codigo || String(depId)
                            const telsDepto = contactosList.filter(
                                (c: any) =>
                                    c.numero &&
                                    (Number(c.departamento_id) === depId ||
                                        (dep.codigo && String(c.departamento || "").toLowerCase() === String(dep.codigo).toLowerCase()))
                            )

                            return (
                                <div
                                    key={depId}
                                    className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-2.5 space-y-2 min-w-0"
                                >
                                    <div className="flex items-center justify-between gap-2 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                            <Badge variant="secondary" className="shrink-0 font-bold text-xs">
                                                {depCodigo}
                                            </Badge>
                                            {dep.propietario && (
                                                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate">
                                                    {dep.propietario}
                                                </span>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => {
                                                setDeptoNotaActivo({ id: depId, codigo: depCodigo, notas: dep.notas })
                                                setDeptoNotaDialogOpen(true)
                                            }}
                                            className="h-7 w-7 shrink-0 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                                            title={dep.notas ? `Editar nota de atención ${depCodigo}` : `Agregar nota de atención ${depCodigo}`}
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>

                                    {dep.notas && (
                                        <div className="rounded-md border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 p-2 space-y-0.5 min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                                                <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
                                                    Atención {depCodigo}
                                                </span>
                                            </div>
                                            <p className="text-xs text-red-800 dark:text-red-200 whitespace-pre-line leading-relaxed">
                                                {dep.notas}
                                            </p>
                                        </div>
                                    )}

                                    {telsDepto.length > 0 ? (
                                        <div className="space-y-1.5 min-w-0">
                                            {telsDepto.map((tel: any) => (
                                                <div
                                                    key={tel.id}
                                                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 rounded-md bg-white dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800 px-2.5 py-2 min-w-0"
                                                >
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                                            {tel.nombre_contacto || "Contacto"}
                                                        </span>
                                                        {tel.relacion && (
                                                            <span className="text-[11px] text-muted-foreground truncate">
                                                                · {tel.relacion}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <PhoneActions numero={tel.numero} nombre={tel.nombre_contacto} showCallLabel />
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-[11px] text-muted-foreground italic">
                                            Sin teléfonos cargados para {depCodigo}
                                        </p>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 text-xs text-muted-foreground">
                        Sin departamento asignado todavía.
                    </div>
                )}

                {/* Contactos generales del edificio (ej: porteria/admin) */}
                {contactosGlobales.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-200/80 dark:border-zinc-800 min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Contactos del edificio
                        </span>
                        {contactosGlobales.map((tel: any) => (
                            <div
                                key={tel.id}
                                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 rounded-md bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/70 dark:border-zinc-800 px-2.5 py-2 min-w-0"
                            >
                                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                    {tel.nombre_contacto || "Contacto"}
                                </span>
                                <PhoneActions numero={tel.numero} nombre={tel.nombre_contacto} showCallLabel />
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );

    return (
        <div className="w-full max-w-full min-w-0 py-2 sm:py-4 space-y-3 sm:space-y-4">
            <div className="flex justify-between items-center">
                <Button variant="ghost" asChild>
                    <Link href="/dashboard/tareas">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver
                    </Link>
                </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start min-w-0">

                {/* COLUMNA IZQUIERDA: Narrativa, Finanzas y Operación (65%) */}
                <div className="lg:col-span-8 space-y-3 sm:space-y-4 min-w-0">

                    {/* ISLA 1: Cabecera Crítica (Glassmorphism) */}
                    <Card className="border border-zinc-200 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-950 overflow-visible relative z-10 min-w-0">
                        <CardHeader className="p-3 sm:p-4">
                            <div className="flex flex-col sm:flex-row items-start justify-between gap-2.5 relative z-20 min-w-0">
                                <div>
                                    {isEditingTitle && (esAdmin || esSupervisor) ? (
                                        <div className="flex items-center gap-2 mb-2">
                                            <Input
                                                value={tempTitle}
                                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTempTitle(e.target.value)}
                                                onBlur={handleSaveTitle}
                                                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                                                    if (e.key === 'Enter') handleSaveTitle();
                                                    if (e.key === 'Escape') { setIsEditingTitle(false); setTempTitle(tarea.titulo); }
                                                }}
                                                autoFocus
                                                disabled={isSavingInline}
                                                className="text-2xl font-bold h-auto py-1 px-2 -ml-2 border-dashed focus-visible:ring-1"
                                            />
                                        </div>
                                    ) : (
                                        <div
                                            className="group flex items-center gap-2 cursor-pointer transition-colors hover:bg-muted/50 p-1 -ml-1 rounded-md max-w-fit"
                                            onClick={() => { if (esAdmin || esSupervisor) setIsEditingTitle(true) }}
                                        >
                                            <CardTitle className="text-2xl">{tarea.titulo}</CardTitle>
                                            {(esAdmin || esSupervisor) && (
                                                <Pencil className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground" />
                                            )}
                                        </div>
                                    )}
                                    <CardDescription className="mt-2 flex flex-wrap gap-2">
                                        <Badge variant="outline">ID: {tarea.id}</Badge>
                                        {(tarea as any).es_particular && (
                                            <Badge variant="outline" className="border-purple-500/50 text-purple-600 dark:text-purple-400 bg-purple-500/10 font-semibold">particular</Badge>
                                        )}
                                        <PrioridadInteractiva
                                            tareaId={tarea.id}
                                            prioridadActual={prioridadActual as "baja" | "media" | "alta" | "urgente"}
                                            onPrioridadChange={(nuevaPrioridad) => {
                                                setPrioridadActual(nuevaPrioridad);
                                                // The component handles the server update internally? 
                                                // Checking component... PrioridadInteractiva usually handles it.
                                                // If not, we should have an action. Assuming it does or we accept optimistic UI for now.
                                            }}
                                        />
                                        {tarea.edificios && (
                                            <>
                                                <Badge variant="secondary">{tarea.edificios.nombre}</Badge>
                                                {tarea.edificios.cuit && (
                                                    <Badge variant="outline" className="ml-2">{tarea.edificios.cuit}</Badge>
                                                )}
                                            </>
                                        )}
                                    </CardDescription>
                                </div>
                                {(esAdmin || esSupervisorDeTarea) && (
                                    <EstadoInteractivo
                                        tipoEntidad="tarea"
                                        entidadId={tarea.id}
                                        estadoActualId={estadoActualId}
                                        esFinalizada={esTareaFinalizada}
                                        userRol={userDetails?.rol}
                                        estadosInyectados={estadosCat}
                                        onEstadoChange={(nuevoEstadoId: number, finalizada: boolean) => {
                                            setEstadoActualId(nuevoEstadoId);
                                            setEsTareaFinalizada(finalizada);
                                            refreshData()
                                        }}
                                        onShowFinalizarDialog={() => setShowFinalizarDialog(true)}
                                        className="mt-2 sm:mt-0"
                                    />
                                )}
                            </div>
                            <div className="absolute -z-10 bg-indigo-500/5 blur-3xl w-40 h-40 rounded-full top-0 right-10 pointer-events-none"></div>
                        </CardHeader>
                    </Card>

                    {/* Ficha Rapida de Llegada: Edificio, Departamento, Contacto y Notas Rojas */}
                    {renderFichaLlegada()}

                    {/* ISLA 2: Narrativa (Descripción + Bitácora) */}
                    <Card className="border shadow-sm bg-card/60 overflow-hidden">
                        <CardContent className="p-0">
                            <div className="p-3 sm:p-4">
                                <div className="flex flex-col mb-2 group">
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-lg font-semibold">Descripción</h3>
                                        {(esAdmin || esSupervisor) && !isEditingDesc && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setIsEditingDesc(true)}
                                                className="opacity-0 group-hover:opacity-100 h-6 px-2 text-muted-foreground hover:text-foreground"
                                            >
                                                <Pencil className="h-3 w-3 mr-1" /> Editar
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                {isEditingDesc && (esAdmin || esSupervisor) ? (
                                    <div className="space-y-3 animate-in fade-in zoom-in-95 duration-200">
                                        <Textarea
                                            value={tempDesc}
                                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setTempDesc(e.target.value)}
                                            autoFocus
                                            rows={5}
                                            disabled={isSavingInline}
                                            className="w-full resize-none border-dashed focus-visible:ring-1"
                                        />
                                        <div className="flex gap-2">
                                            <Button size="sm" onClick={handleSaveDesc} disabled={isSavingInline}>
                                                {isSavingInline ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Check className="h-3 w-3 mr-1" />}
                                                Guardar
                                            </Button>
                                            <Button size="sm" variant="ghost" onClick={() => { setIsEditingDesc(false); setTempDesc(tarea?.descripcion || ""); }} disabled={isSavingInline}>
                                                <X className="h-3 w-3 mr-1" /> Cancelar
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <div
                                        className="whitespace-pre-line cursor-pointer hover:bg-muted/30 p-3 -ml-3 rounded-xl transition-colors text-sm sm:text-base leading-relaxed"
                                        onClick={() => { if (esAdmin || esSupervisor) setIsEditingDesc(true) }}
                                    >
                                        {tarea.descripcion ? tarea.descripcion : <span className="text-muted-foreground italic">Haz clic para añadir una descripción...</span>}
                                    </div>
                                )}

                                {/* Comentarios adheridos al contexto */}
                                <div className="pt-2">
                                    <h4 className="text-sm font-semibold text-muted-foreground mb-3 flex items-center gap-2">
                                        <Receipt className="h-3.5 w-3.5" /> Bitácora (Comentarios & Updates)
                                    </h4>
                                    <ErrorBoundary fallback={<p>Error al cargar los comentarios</p>}>
                                        <div className="pl-0 sm:pl-4 border-l-2 border-muted/50 space-y-4">
                                            <CommentList comments={comentarios} />
                                            <CommentForm idTarea={tarea.id} onSuccess={() => refreshData()} />
                                        </div>
                                    </ErrorBoundary>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* ISLA 3: Finanzas (Presupuestos Gemelos) */}
                    {(esAdmin || esSupervisor) && (
                        <div className="mt-8">
                            <PresupuestosInteractivos
                                tareaId={tarea.id}
                                userId={userDetails?.id}
                                id_administrador_tarea={tarea?.id_administrador}
                                id_edificio_tarea={tarea?.id_edificio}
                                presupuestoBase={initialData.presupuestoBase}
                                presupuestoFinal={initialData.presupuestoFinal}
                                total_gastos={initialData.total_gastos}
                                userRol={userDetails?.rol || "trabajador"}
                                onPresupuestoChange={() => refreshData()}
                            />
                        </div>
                    )}

                    {/* ISLA 4: Ejecución Técnica (Tabs) */}
                    <Card className="border shadow-none bg-muted/10">
                        <CardContent className="p-3 sm:p-4">
                            <Tabs defaultValue="gastos" className="w-full">
                                <TabsList className="grid w-full grid-cols-2 rounded-xl bg-muted/40 p-1 mb-4 border shadow-sm dark:shadow-none">
                                    <TabsTrigger value="jornales" className="rounded-xl flex items-center gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                                        <Clock className="h-4 w-4" />
                                        <span className="font-semibold">Jornales</span>
                                    </TabsTrigger>
                                    <TabsTrigger value="gastos" className="rounded-xl flex items-center gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                                        <Receipt className="h-4 w-4" />
                                        <span className="font-semibold px-1">Gastos ($ {Math.round(initialData.total_gastos).toLocaleString("es-AR")})</span>
                                    </TabsTrigger>
                                </TabsList>

                                <TabsContent value="jornales" className="focus-visible:outline-none mt-0">
                                    <ErrorBoundary fallback={<p className="text-destructive p-4 flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Error crítico en módulo de Jornales</p>}>
                                        <ToolJornalPlatinum
                                            tareaId={Number(tarea.id)}
                                            userRole={userDetails?.rol}
                                            userId={userDetails?.id}
                                            tareas={tareaPlatinum ? [tareaPlatinum] : []}
                                            onSuccess={() => refreshData()}
                                        />
                                    </ErrorBoundary>
                                </TabsContent>

                                <TabsContent value="gastos" className="focus-visible:outline-none mt-0">
                                    <ErrorBoundary fallback={<p className="text-destructive p-4 flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Error crítico en módulo de Gastos</p>}>
                                        <ToolGastoPlatinum
                                            tareaId={Number(tarea.id)}
                                            userId={userDetails?.id}
                                            userRole={userDetails?.rol}
                                            usuariosDisponibles={initialData.usuariosDisponibles}
                                            initialData={initialData.gastos as any}
                                            onSuccess={() => refreshData()}
                                        />
                                    </ErrorBoundary>
                                </TabsContent>
                            </Tabs>
                        </CardContent>
                    </Card>
                </div>

                {/* COLUMNA DERECHA: Logística y Herramientas (35% - Sticky) */}
                <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24 min-w-0">

                    {/* Notas de Advertencia del Edificio - SOLO DESKTOP (en barra lateral) */}
                    <div className="hidden lg:block">
                        {null}
                    </div>

                    {/* ISLA 5: Panel de Logística (Bento interno) */}
                    <Card className="border border-zinc-200 dark:border-zinc-800 shadow-sm bg-white dark:bg-zinc-950 min-w-0">
                        <CardHeader className="p-3 sm:p-4 border-b border-border/50">
                            <CardTitle className="text-sm font-bold flex items-center gap-2 text-muted-foreground">
                                <MapPin className="h-4 w-4" /> Logística
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-3 sm:p-4 space-y-4 min-w-0">

                            {/* Bento Item: Departamentos */}
                            <div className="min-w-0">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Departamentos</h3>
                                <DepartamentosInteractivos
                                    tareaId={tarea.id}
                                    edificioId={tarea.id_edificio}
                                    userRole={userDetails?.rol}
                                    initialDepartamentos={tarea.departamentos_json}
                                    initialTelefonos={initialData.contactos}
                                    initialDepartamentosDisponibles={initialData.departamentosDisponibles}
                                    hideTelefonos
                                    onDepartamentosChange={(deps) => {
                                        setDepartamentosTarea(deps)
                                    }}
                                />
                            </div>

                            {/* Bento Item: Visitas */}
                            <div className="pt-2 border-t border-border/50">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Planificación V3</h3>
                                <MultiVisitaInteractiva
                                    tareaId={tarea.id}
                                    tareaTitulo={tarea.titulo}
                                    proyectados={initialData.proyectados}
                                    trabajadoresAsignados={trabajadoresAsignados}
                                    userRole={userDetails?.rol}
                                    trabajadoresDisponibles={initialData.trabajadoresDisponibles}
                                    usuariosDisponibles={initialData.usuariosDisponibles}
                                />
                            </div>

                            {/* Bento Item: Supervisor */}
                            <div className="pt-2 border-t border-border/50">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Supervisor Nivel 2</h3>
                                {esAdmin ? (
                                    <SupervisorInteractivo
                                        tareaId={tarea.id}
                                        supervisorActual={supervisor?.usuarios || null}
                                        supervisoresDisponibles={supervisoresDisponibles}
                                        userDetailsId={userDetails?.id}
                                        onSupervisorChange={async (emailSupervisor) => {
                                            const res = await updateSupervisorAction(tarea.id, emailSupervisor)
                                            if (res.success) {
                                                refreshData()
                                                if (emailSupervisor) {
                                                    const newSuper = supervisoresDisponibles.find(s => s.email === emailSupervisor)
                                                    setSupervisor({ usuarios: newSuper })
                                                    toast({ title: "Supervisor asignado" })
                                                } else {
                                                    setSupervisor(null)
                                                    toast({ title: "Supervisor eliminado" })
                                                }
                                            } else {
                                                toast({ title: "Error", description: res.message, variant: "destructive" })
                                            }
                                        }}
                                    />
                                ) : (
                                    <div className="flex items-center mt-1">
                                        {supervisor?.usuarios ? (
                                            <Badge variant="secondary" className="flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800">
                                                <UserRound className="h-3.5 w-3.5" />
                                                {supervisor.usuarios.email}
                                            </Badge>
                                        ) : (
                                            <span className="text-muted-foreground text-sm italic">Pendiente de asignación</span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Bento Item: Personal */}
                            <div className="pt-2 border-t border-border/50">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Personal Táctico / Nivel 1</h3>
                                {(esAdmin || esSupervisor) ? (
                                    <TrabajadoresInteractivos
                                        tareaId={tarea.id}
                                        trabajadoresAsignados={trabajadoresAsignados.filter(t => t.usuarios).map(t => ({ id: t.usuarios.id, email: t.usuarios.email, color_perfil: t.usuarios.color_perfil }))}
                                        trabajadoresDisponibles={trabajadoresDisponibles}
                                        onTrabajadorAdd={async (nuevoTrabajadorId) => {
                                            const worker = trabajadoresDisponibles.find(t => t.id === nuevoTrabajadorId)
                                            if (!worker) return
                                            if (trabajadoresAsignados.some(t => t.usuarios?.id === nuevoTrabajadorId)) {
                                                toast({ title: "Personal ya asignado" })
                                                return
                                            }
                                            const res = await assignWorkerAction(tarea.id, String(nuevoTrabajadorId))
                                            if (res.success) {
                                                setTrabajadoresAsignados([...trabajadoresAsignados, { usuarios: worker }])
                                                toast({ title: "Cuadrilla actualizada" })
                                            } else {
                                                toast({ title: "Error", description: res.message, variant: "destructive" })
                                            }
                                        }}
                                        onTrabajadorRemove={async (trabajadorId) => {
                                            const res = await removeWorkerAction(tarea.id, String(trabajadorId))
                                            if (res.success) {
                                                setTrabajadoresAsignados(trabajadoresAsignados.filter(t => t.usuarios?.id !== trabajadorId))
                                                toast({ title: "Cuadrilla reducida" })
                                            } else {
                                                toast({ title: "Error", description: res.message, variant: "destructive" })
                                            }
                                        }}
                                    />
                                ) : (
                                    <div className="flex flex-wrap gap-2 mt-1">
                                        {trabajadoresAsignados.length > 0 ? trabajadoresAsignados.filter(t => t.usuarios).map(t => (
                                            <Badge key={t.usuarios.id} variant="secondary" className="flex items-center gap-1.5 p-1.5 px-2 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800">
                                                <UserRound className="h-3.5 w-3.5" />
                                                <span className="truncate max-w-[120px]">{t.usuarios.email.split('@')[0]}</span>
                                            </Badge>
                                        )) : <span className="text-muted-foreground text-sm italic">Cuadrilla Vacía</span>}
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>

            <Dialog open={notasEdificioDialogOpen} onOpenChange={setNotasEdificioDialogOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-red-600" />
                            Notas Importantes del Edificio
                        </DialogTitle>
                        <DialogDescription>
                            Estas notas se mostrarán en todas las tareas de este edificio como advertencia urgente
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="space-y-2">
                            <Label htmlFor="notas-edificio">
                                Notas del edificio: {tarea.edificios?.nombre}
                            </Label>
                            <Textarea
                                id="notas-edificio"
                                value={notasEdificioTemp}
                                onChange={(e) => setNotasEdificioTemp(e.target.value)}
                                placeholder="Ej: Timbre roto, acceso por puerta trasera, perro en el patio, etc."
                                rows={5}
                                className="resize-none"
                            />
                            <p className="text-xs text-muted-foreground">
                                💡 Información importante que los trabajadores deben ver al entrar a cualquier tarea de este edificio
                            </p>
                        </div>
                    </div>

                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setNotasEdificioDialogOpen(false)} disabled={guardandoNotasEdificio}>
                            Cancelar
                        </Button>
                        <Button onClick={guardarNotasEdificio} disabled={guardandoNotasEdificio} className="bg-red-600 hover:bg-red-700 text-white">
                            {guardandoNotasEdificio ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Guardando...
                                </>
                            ) : (
                                <>
                                    <AlertTriangle className="mr-2 h-4 w-4" />
                                    Guardar Notas
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <FinalizarTareaDialog
                open={showFinalizarDialog}
                onOpenChange={setShowFinalizarDialog}
                tareaId={tarea.id}
                presupuestoBase={initialData.presupuestoBase}
                onFinalizada={() => {
                    setEsTareaFinalizada(true)
                    setEstadoActualId(7)
                    refreshData()
                }}
                onSuccess={() => refreshData()}
            />

            {deptoNotaActivo && (
                <NotasDepartamentoDialog
                    open={deptoNotaDialogOpen}
                    onOpenChange={setDeptoNotaDialogOpen}
                    departamentoId={deptoNotaActivo.id}
                    departamentoCodigo={deptoNotaActivo.codigo}
                    initialNota={deptoNotaActivo.notas}
                    onNotaGuardada={(nuevaNota) => {
                        setDepartamentosTarea((prev: any[]) =>
                            prev.map((d: any) =>
                                Number(d.id_departamento ?? d.id) === deptoNotaActivo.id
                                    ? { ...d, notas: nuevaNota }
                                    : d
                            )
                        )
                    }}
                />
            )}

            <ToolPBWrapper onPresupuestoCreado={() => refreshData()} />
            {esAdmin && <ToolPFWrapper onPresupuestoChange={() => refreshData()} userRol={userDetails?.rol} />}
        </div>
    )
}
