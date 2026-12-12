"use client"

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { TaskStatusBadge } from "./tasks-badge"
import { formatDate } from "@/lib/date-utils"
import { MiSemanaWidget } from "@/components/mi-semana-widget"
import { 
  Clock, 
  Receipt,
  CheckCircle,
  AlertCircle,
  Zap
} from "lucide-react"

// Definición de tipos
interface TrabajadorStats {
  mis_tareas?: number;
  dias_registrados_mes?: number;
  gastos_pendientes?: number;
  proximo_pago_estimado?: number;
}

interface Task {
  id: string | number;
  titulo?: string;
  estado_tarea?: string;
  id_estado_nuevo?: string | number;
  fecha_visita?: string;
  created_at?: string;
  estados?: {
    nombre?: string;
    color?: string;
  }
}

interface Stats {
  total_edificios?: number;
  total_contactos?: number;
  total_administradores?: number;
  tareas_activas?: number;
}

interface TrabajadorDashboardProps {
  stats?: Stats;
  trabajadorStats?: TrabajadorStats;
  recentTasks?: Task[];
  userId?: string;
  salarioDiario?: number;
}

// Componente específico para Trabajador
export function TrabajadorDashboard({ stats, trabajadorStats, recentTasks, userId, salarioDiario = 0 }: TrabajadorDashboardProps) {
  const fmtMoney = (val?: number) =>
    Math.round(val || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })

  return (
    <div className="space-y-4 min-w-0 w-full max-w-full">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 min-w-0">
        {/* Panel Personal */}
        <Card className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-sm min-w-0 overflow-hidden">
          <CardHeader className="bg-purple-50 dark:bg-purple-400/10 border-b border-zinc-200 dark:border-zinc-800 p-3 sm:p-4">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-zinc-900 dark:text-zinc-100">
              <Clock className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" /> Panel Personal
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Mis Tareas</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{trabajadorStats?.mis_tareas || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Días Registrados</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{trabajadorStats?.dias_registrados_mes || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Gastos Pendientes</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{trabajadorStats?.gastos_pendientes || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Próximo Pago</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-zinc-900 dark:text-zinc-100">${fmtMoney(trabajadorStats?.proximo_pago_estimado)}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button variant="outline" size="sm" asChild className="w-full text-xs sm:text-sm">
                <Link href="/dashboard/trabajadores/registro-dias">
                  <Clock className="h-4 w-4 mr-1.5 shrink-0" /> Registrar Día
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild className="w-full text-xs sm:text-sm">
                <Link href="/dashboard/trabajadores/gastos">
                  <Receipt className="h-4 w-4 mr-1.5 shrink-0" /> Registrar Gasto
                </Link>
              </Button>
            </div>
            <div className="mt-2 text-center">
              <Button asChild variant="ghost" size="sm" className="w-full text-xs sm:text-sm text-violet-600 dark:text-violet-400 font-bold hover:bg-violet-50 dark:hover:bg-violet-950/40">
                 <Link href="/dashboard?action=microtareas">
                   <Zap className="mr-1.5 h-4 w-4 fill-current shrink-0" /> MICROTUILS / NOTA RAPIDA
                 </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Widget Mi Semana */}
        {userId && (
          <MiSemanaWidget 
            trabajadorId={userId}
            salarioDiario={salarioDiario}
          />
        )}
      </div>

      {/* Alertas y Notificaciones */}
      {trabajadorStats?.gastos_pendientes && trabajadorStats.gastos_pendientes > 0 ? (
        <div className="space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100">Alertas y Notificaciones</h2>
          <Alert className="p-3">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle className="text-sm">Gastos pendientes de aprobación</AlertTitle>
            <AlertDescription className="text-xs sm:text-sm">
              Tienes {trabajadorStats.gastos_pendientes} gastos pendientes de aprobación.
              <Link href="/dashboard/gastos" className="ml-1.5 underline font-medium">Ver gastos</Link>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {/* Mis Tareas Activas */}
      <div className="min-w-0">
        <div className="flex justify-between items-center gap-2 mb-2.5">
          <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">Mis Tareas Activas</h2>
          <Button variant="outline" size="sm" asChild className="shrink-0 text-xs">
            <Link href="/dashboard/tareas">Ver todas</Link>
          </Button>
        </div>

        {/* Vista móvil */}
        <div className="sm:hidden space-y-2">
          {recentTasks && recentTasks.length > 0 ? (
            recentTasks.map((task) => (
              <Link
                key={task.id}
                href={`/dashboard/tareas/${task.id}`}
                className="block rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 space-y-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
              >
                <p className="text-sm font-medium text-blue-600 dark:text-blue-400 line-clamp-2">
                  {task.titulo}
                </p>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <TaskStatusBadge task={task} />
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatDate(task.fecha_visita || "")}
                  </span>
                </div>
              </Link>
            ))
          ) : (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-center text-xs text-muted-foreground">
              No hay tareas asignadas
            </div>
          )}
        </div>

        {/* Vista desktop */}
        <div className="hidden sm:block rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-muted/50">
                <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">Título</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">Estado</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">Fecha de Visita</th>
              </tr>
            </thead>
            <tbody>
              {recentTasks && recentTasks.length > 0 ? (
                recentTasks.map((task) => (
                  <tr key={task.id} className="border-b border-zinc-200 dark:border-zinc-800 last:border-0">
                    <td className="px-4 py-2 text-sm">
                      <Link href={`/dashboard/tareas/${task.id}`} className="hover:underline text-blue-600 dark:text-blue-400">
                        {task.titulo}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <TaskStatusBadge task={task} />
                    </td>
                    <td className="px-4 py-2 text-sm text-muted-foreground">{formatDate(task.fecha_visita || "")}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-center text-sm text-muted-foreground">
                    No hay tareas asignadas
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
