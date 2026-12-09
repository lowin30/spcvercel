"use client"

import React, { useState, useEffect, useMemo } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgendaFilters } from "@/components/agenda-filters"
import { AgendaList } from "@/components/agenda-list"
import SpcCalendarGrid from "@/components/spc-calendar-grid"
import SpcDayDrawer from "@/components/spc-day-drawer"
import { AgendaData, AgendaEvento } from "@/lib/tools/partes/types"
import { format } from "date-fns"
import {
    ListFilter,
    LayoutGrid,
    Users,
    Hammer,
    Clock,
    CheckCircle2,
    Zap
} from "lucide-react"
import { Button } from "@/components/ui/button"

interface AgendaPageClientProps {
    userDetails: { id: string; email: string; rol: string }
    data: AgendaData
}

export default function AgendaPageClient({
    userDetails,
    data
}: AgendaPageClientProps) {
    const [selectedDate, setSelectedDate] = useState<Date | null>(null)
    const [isDrawerOpen, setIsDrawerOpen] = useState(false)
    const [isMounted, setIsMounted] = useState(false)
    const [activeTab, setActiveTab] = useState("calendar")

    useEffect(() => {
        setIsMounted(true)
    }, [])

    const eventsForSelectedDay = useMemo(() => {
        if (!selectedDate) return []
        const dayStr = format(selectedDate, 'yyyy-MM-dd')
        return data.eventos.filter(e => e.fecha === dayStr)
    }, [selectedDate, data.eventos])

    const handleDayClick = (date: Date) => {
        setSelectedDate(date)
        setIsDrawerOpen(true)
    }

    const openMicrotasks = () => {
        const params = new URLSearchParams(window.location.search)
        params.set('action', 'microtareas')
        window.history.pushState({}, '', `?${params.toString()}`)
        window.dispatchEvent(new PopStateEvent('popstate'))
    }

    if (!isMounted) return null

    return (
        <div className="space-y-4 pb-20">
            {/* Header Platinum con KPIs */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 p-1">
                <div className="flex flex-col gap-2">
                    <h1 className="text-3xl font-black tracking-tighter text-foreground sm:text-5xl lowercase">
                        agenda <span className="text-violet-600">platinum</span>
                    </h1>
                    <div className="flex items-center gap-2">
                        <p className="text-xs sm:text-sm text-muted-foreground font-medium">
                            recordatorio operativo de visitas y tareas por dia.
                        </p>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 rounded-full bg-violet-600/10 border-violet-600/20 text-violet-600 font-black text-[10px] hover:bg-violet-600 hover:text-white transition-all shadow-sm"
                            onClick={openMicrotasks}
                        >
                            <Zap className="w-3 h-3 mr-1 fill-current" /> microtareas
                        </Button>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2">
                    <KPICard
                        label="visitas"
                        value={data.resumen.total_pendientes}
                        icon={Clock}
                        color="text-violet-500"
                        bg="bg-violet-500/10"
                    />
                    <KPICard
                        label="confirmados"
                        value={data.resumen.total_confirmados}
                        icon={CheckCircle2}
                        color="text-emerald-500"
                        bg="bg-emerald-500/10"
                    />
                    <KPICard
                        label="equipo"
                        value={data.resumen.trabajadores_activos}
                        icon={Users}
                        color="text-blue-500"
                        bg="bg-blue-500/10"
                    />
                    <KPICard
                        label="tareas"
                        value={data.resumen.tareas_con_actividad}
                        icon={Hammer}
                        color="text-amber-500"
                        bg="bg-amber-500/10"
                    />
                </div>
            </div>

            {/* Contenedor Principal de Agenda */}
            <div className="flex flex-col space-y-4">
                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
                        <TabsList className="grid w-fit grid-cols-2 bg-muted/30 p-1 rounded-full h-10 border border-border/50">
                            <TabsTrigger value="calendar" className="rounded-full px-3 sm:px-6 text-xs data-[state=active]:bg-violet-600 data-[state=active]:text-white">
                                <LayoutGrid className="w-3.5 h-3.5 mr-1" /> calendario
                            </TabsTrigger>
                            <TabsTrigger value="list" className="rounded-full px-3 sm:px-6 text-xs data-[state=active]:bg-violet-600 data-[state=active]:text-white">
                                <ListFilter className="w-3.5 h-3.5 mr-1" /> listado
                            </TabsTrigger>
                        </TabsList>

                        <AgendaFilters
                            edificios={data.catalogos.edificios}
                            usuarios={data.catalogos.usuarios}
                            userRole={userDetails.rol}
                        />
                    </div>

                    <AnimatePresence mode="popLayout">
                        <TabsContent value="calendar" key="calendar-content" className="mt-0 focus-visible:outline-none">
                            <motion.div
                                initial={{ opacity: 0, scale: 0.98 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.98 }}
                                transition={{ duration: 0.2 }}
                            >
                                <SpcCalendarGrid
                                    eventos={data.eventos}
                                    onDayClick={handleDayClick}
                                />
                            </motion.div>
                        </TabsContent>

                        <TabsContent value="list" key="list-content" className="mt-0 focus-visible:outline-none">
                            <motion.div
                                initial={{ opacity: 0, scale: 0.98 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.98 }}
                                transition={{ duration: 0.2 }}
                            >
                                <Card className="border border-zinc-200 dark:border-zinc-800 shadow-xl bg-white dark:bg-zinc-950 overflow-hidden">
                                    <CardContent className="p-0 sm:p-4">
                                        <AgendaList
                                            tareas={adaptEventosToTareas(data.eventos)}
                                            userRole={userDetails.rol}
                                        />
                                    </CardContent>
                                </Card>
                            </motion.div>
                        </TabsContent>
                    </AnimatePresence>
                </Tabs>
            </div>

            {/* Drawer de Detalle del Día */}
            <SpcDayDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                date={selectedDate}
                eventos={eventsForSelectedDay}
                catalogos={data.catalogos}
                userRole={userDetails.rol}
            />
        </div>
    )
}

function KPICard({ label, value, icon: Icon, color, bg }: { label: string, value: number, icon: any, color: string, bg: string }) {
    return (
        <div className="p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-2 sm:gap-3">
            <div className={`p-1.5 sm:p-2 rounded-lg ${bg} ${color}`}>
                <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
            <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
                <p className="text-xs sm:text-xl font-black">{value}</p>
            </div>
        </div>
    )
}

function adaptEventosToTareas(eventos: AgendaEvento[]): any[] {
    return eventos.map(e => ({
        id: e.id_tarea || e.id,
        id_tarea: e.id_tarea,
        code: e.tipo === 'visita' ? 'VISITA' : (e.tipo === 'gasto' ? 'GASTO' : 'JOB'),
        titulo: e.titulo,
        descripcion: [e.nombre_usuario ? `para: ${e.nombre_usuario}` : '', e.nota || ''].filter(Boolean).join(' · '),
        prioridad: e.prioridad || 'media',
        id_estado_nuevo: e.id_estado_tarea,
        estado_tarea: e.estado_tarea,
        fecha_visita: e.fecha,
        nombre_edificio: e.nombre_edificio,
        trabajadores_emails: e.nombre_usuario
    }))
}
