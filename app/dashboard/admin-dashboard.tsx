"use client"

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { TaskStatusBadge } from "./tasks-badge"
import { formatDate } from "@/lib/date-utils"
import {
  FileBarChart,
  CreditCard,
  TrendingUp,
  AlertTriangle,
  AlertCircle,
  FileText,
  Zap
} from "lucide-react"

// Definición de tipos
interface FinancialStats {
  presupuestos_activos?: number;
  presupuestos_monto_total?: number;
  facturas_pendientes?: number;
  liquidaciones_pendientes?: number;
  gastos_no_liquidados_semana?: number;
  monto_jornales_pendientes_semana?: number;
  ingresos_mes_actual?: number;
  facturas_por_cobrar_total?: number;
  saldos_pendientes_total?: number;
  jornales_pendientes_mayor_7d?: number;
  monto_jornales_pendientes_mayor_7d?: number;
  visitas_hoy_total?: number;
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

interface Building {
  id: string | number;
  nombre?: string;
  direccion?: string;
}

interface Stats {
  total_edificios?: number;
  total_contactos?: number;
  total_administradores?: number;
  tareas_activas?: number;
}

interface AdminDashboardProps {
  stats?: Stats;
  financialStats?: FinancialStats;
  recentTasks?: Task[];
  recentBuildings?: Building[];
}

// Componente específico para Admin
export function AdminDashboard({ stats, financialStats, recentTasks, recentBuildings }: AdminDashboardProps) {
  const fmtMoney = (val?: number) =>
    Math.round(val || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })

  return (
    <div className="space-y-4 min-w-0 w-full max-w-full">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 min-w-0">
        {/* Panel Financiero */}
        <Card className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-sm min-w-0 overflow-hidden">
          <CardHeader className="bg-amber-50 dark:bg-amber-400/10 border-b border-zinc-200 dark:border-zinc-800 p-3 sm:p-4">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-zinc-900 dark:text-zinc-100">
              <CreditCard className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" /> Panel Financiero
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Presupuestos Activos</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{financialStats?.presupuestos_activos || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Monto Total</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-zinc-900 dark:text-zinc-100">${fmtMoney(financialStats?.presupuestos_monto_total)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Facturas Pendientes</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{financialStats?.facturas_pendientes || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Liquidaciones Pend.</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{financialStats?.liquidaciones_pendientes || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Gastos Semana</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-zinc-900 dark:text-zinc-100">${fmtMoney(financialStats?.gastos_no_liquidados_semana)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Jornales Semana</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-zinc-900 dark:text-zinc-100">${fmtMoney(financialStats?.monto_jornales_pendientes_semana)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Ingresos Mes</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-zinc-900 dark:text-zinc-100">${fmtMoney(financialStats?.ingresos_mes_actual)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Saldos Pendientes</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-red-600 dark:text-red-400">${fmtMoney(financialStats?.saldos_pendientes_total)}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Jornales 7d+</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{financialStats?.jornales_pendientes_mayor_7d || 0}</p>
              </div>
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 min-w-0">
                <p className="text-[11px] sm:text-xs text-muted-foreground truncate">Monto Jornales 7d+</p>
                <p className="text-base sm:text-xl font-bold tabular-nums truncate text-amber-600 dark:text-amber-400">${fmtMoney(financialStats?.monto_jornales_pendientes_mayor_7d)}</p>
              </div>
              <div className="col-span-2 rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-2.5 flex items-center justify-between min-w-0">
                <p className="text-xs text-muted-foreground">Visitas Hoy</p>
                <p className="text-base sm:text-xl font-bold tabular-nums text-sky-600 dark:text-sky-400">{financialStats?.visitas_hoy_total || 0}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button variant="outline" size="sm" asChild className="w-full text-xs sm:text-sm">
                <Link href="/dashboard/presupuestos-finales">
                  <FileBarChart className="h-4 w-4 mr-1.5 shrink-0" /> Ver Presupuestos
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild className="w-full text-xs sm:text-sm">
                <Link href="/dashboard/facturas">
                  <FileText className="h-4 w-4 mr-1.5 shrink-0" /> Ver Facturas
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Acciones Rápidas */}
        <Card className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-sm min-w-0 overflow-hidden">
          <CardHeader className="bg-blue-50 dark:bg-blue-400/10 border-b border-zinc-200 dark:border-zinc-800 p-3 sm:p-4">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-zinc-900 dark:text-zinc-100">
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" /> Acciones Rápidas
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 sm:p-4">
            <div className="grid gap-2">
              <Button asChild size="sm" className="w-full justify-start sm:justify-center">
                <Link href="/dashboard/presupuestos-finales?estado=pendientes">
                  Ver Presupuestos Pendientes
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full justify-start sm:justify-center">
                <Link href="/dashboard/facturas/nuevo">
                  Generar Factura
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full justify-start sm:justify-center">
                <Link href="/dashboard/liquidaciones/nueva">
                  Crear Liquidación
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full justify-start sm:justify-center border-violet-500/50 text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40">
                <Link href="/dashboard?action=microtareas">
                  <Zap className="h-4 w-4 mr-1.5 fill-current shrink-0" /> Ver Microtareas
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full justify-start sm:justify-center">
                <Link href="/dashboard/pagos/nuevo">
                  Registrar Pago
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Alertas y Notificaciones */}
      {(Number(financialStats?.facturas_pendientes) > 0 || Number(financialStats?.liquidaciones_pendientes) > 0) && (
        <div className="space-y-2.5">
          <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100">Alertas y Notificaciones</h2>
          {financialStats?.facturas_pendientes && financialStats.facturas_pendientes > 0 ? (
            <Alert variant="destructive" className="p-3">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="text-sm">Facturas pendientes</AlertTitle>
              <AlertDescription className="text-xs sm:text-sm">
                Hay {financialStats.facturas_pendientes} facturas pendientes que requieren atención.
                <Link href="/dashboard/facturas" className="ml-1.5 underline font-medium">Ver facturas</Link>
              </AlertDescription>
            </Alert>
          ) : null}
          {financialStats?.liquidaciones_pendientes && financialStats.liquidaciones_pendientes > 0 ? (
            <Alert className="p-3">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle className="text-sm">Liquidaciones por procesar</AlertTitle>
              <AlertDescription className="text-xs sm:text-sm">
                Hay {financialStats.liquidaciones_pendientes} liquidaciones pendientes que requieren revisión.
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      )}

      {/* Tareas recientes */}
      <div className="min-w-0">
        <div className="flex justify-between items-center gap-2 mb-2.5">
          <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">Tareas Recientes</h2>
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
                    {formatDate(task.created_at || "")}
                  </span>
                </div>
              </Link>
            ))
          ) : (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3 text-center text-xs text-muted-foreground">
              No hay tareas recientes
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
                <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">Fecha</th>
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
                    <td className="px-4 py-2 text-sm text-muted-foreground">{formatDate(task.created_at || "")}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-center text-sm text-muted-foreground">
                    No hay tareas recientes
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
