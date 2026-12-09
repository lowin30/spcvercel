"use client"

import React, { useState, useMemo, useEffect } from "react"
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    isSameMonth,
    addMonths,
    subMonths,
    isToday,
    parseISO
} from "date-fns"
import { es } from "date-fns/locale"
import { motion, AnimatePresence } from "framer-motion"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import { AgendaEvento } from "@/lib/tools/partes/types"

interface SpcCalendarGridProps {
    eventos: AgendaEvento[]
    onDayClick: (date: Date, events: AgendaEvento[]) => void
}

export default function SpcCalendarGrid({ eventos, onDayClick }: SpcCalendarGridProps) {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()

    const initialMonth = useMemo(() => {
        const desdeParam = searchParams.get('desde')
        if (desdeParam && /^\d{4}-\d{2}-\d{2}$/.test(desdeParam)) {
            return parseISO(`${desdeParam}T12:00:00`)
        }
        return new Date()
    }, [searchParams])

    const [currentMonth, setCurrentMonth] = useState(initialMonth)

    useEffect(() => {
        setCurrentMonth(initialMonth)
    }, [initialMonth])

    const days = useMemo(() => {
        const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 })
        const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 })
        return eachDayOfInterval({ start, end })
    }, [currentMonth])

    const getEventsForDay = (day: Date) => {
        const dayStr = format(day, 'yyyy-MM-dd')
        return eventos.filter(e => e.fecha === dayStr)
    }

    const navigateMonth = (targetMonth: Date) => {
        setCurrentMonth(targetMonth)
        const params = new URLSearchParams(searchParams.toString())
        params.set('desde', format(startOfMonth(targetMonth), 'yyyy-MM-dd'))
        params.set('hasta', format(endOfMonth(targetMonth), 'yyyy-MM-dd'))
        router.push(`${pathname}?${params.toString()}`)
    }

    const nextMonth = () => navigateMonth(addMonths(currentMonth, 1))
    const prevMonth = () => navigateMonth(subMonths(currentMonth, 1))
    const goToToday = () => navigateMonth(new Date())

    return (
        <div className="max-w-5xl mx-auto bg-white dark:bg-zinc-950 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden">
            {/* Header del Calendario - Compacto */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 sm:p-5 bg-zinc-50/70 dark:bg-zinc-900/50 border-b border-zinc-200 dark:border-zinc-800 gap-3">
                <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
                    <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-100 lowercase">
                        {format(currentMonth, 'MMMM', { locale: es })}
                    </h2>
                    <p className="text-[11px] sm:text-xs text-zinc-500 font-bold">
                        {format(currentMonth, 'yyyy')}
                    </p>
                </div>

                <div className="flex items-center justify-center gap-1 sm:gap-2">
                    <Button variant="outline" size="icon" onClick={prevMonth} className="rounded-full hover:bg-violet-500/10 hover:text-violet-600 border-zinc-200 dark:border-zinc-800">
                        <ChevronLeft className="w-5 h-5" />
                    </Button>
                    <Button variant="outline" size="sm" onClick={goToToday} className="rounded-full px-4 border-zinc-200 dark:border-zinc-800 font-bold lowercase">
                        hoy
                    </Button>
                    <Button variant="outline" size="icon" onClick={nextMonth} className="rounded-full hover:bg-violet-500/10 hover:text-violet-600 border-zinc-200 dark:border-zinc-800">
                        <ChevronRight className="w-5 h-5" />
                    </Button>
                </div>
            </div>

            {/* Grid de Dias de la Semana */}
            <div className="grid grid-cols-7 border-b border-zinc-200 dark:border-zinc-800">
                {['lu', 'ma', 'mi', 'ju', 'vi', 'sa', 'do'].map(day => (
                    <div key={day} className="py-2 text-center text-[10px] font-black uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                        {day}
                    </div>
                ))}
            </div>

            {/* Grid de Celdas */}
            <div className="grid grid-cols-7">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={currentMonth.toISOString()}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.2 }}
                        className="contents"
                    >
                        {days.map((day, idx) => {
                            const dayEvents = getEventsForDay(day)
                            const isCurrentMonth = isSameMonth(day, currentMonth)
                            const isHeute = isToday(day)

                            return (
                                <button
                                    key={day.toISOString()}
                                    onClick={() => onDayClick(day, dayEvents)}
                                    className={`
                                        relative group min-h-[48px] sm:min-h-[68px] p-1 sm:p-2 border-r border-b border-zinc-100 dark:border-zinc-900
                                        transition-all duration-200 hover:bg-violet-500/5
                                        ${!isCurrentMonth ? 'bg-zinc-50/60 dark:bg-zinc-900/30 opacity-40' : ''}
                                        ${idx % 7 === 6 ? 'border-r-0' : ''}
                                    `}
                                >
                                    <div className="flex flex-col items-center justify-center w-full h-full gap-1">
                                        <span className={`
                                            text-xs sm:text-sm font-semibold w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-full transition-all
                                            ${isHeute ? 'bg-violet-600 text-white shadow-md ring-2 ring-violet-600/20' : 'text-zinc-800 dark:text-zinc-200'}
                                            ${!isCurrentMonth ? 'font-normal' : ''}
                                        `}>
                                            {format(day, 'd')}
                                        </span>

                                        {/* Indicadores de Actividad */}
                                        <div className="flex flex-wrap justify-center gap-0.5 sm:gap-1 max-w-full">
                                            {dayEvents.slice(0, 4).map((event, i) => (
                                                <Indicator key={i} tipo={event.tipo} />
                                            ))}
                                            {dayEvents.length > 4 && (
                                                <span className="text-[9px] font-bold text-zinc-500">
                                                    +{dayEvents.length - 4}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            )
                        })}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    )
}

function Indicator({ tipo }: { tipo: AgendaEvento['tipo'] }) {
    const colors = {
        visita: 'bg-blue-500 shadow-blue-500/50',
        proyectado: 'bg-violet-500 shadow-violet-500/50',
        confirmado: 'bg-emerald-500 shadow-emerald-500/50',
        gasto: 'bg-amber-500 shadow-amber-500/50'
    }

    return (
        <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shadow-sm ${colors[tipo]}`} />
    )
}
