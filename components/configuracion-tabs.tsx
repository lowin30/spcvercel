"use client"

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Settings, Database, Shield, Palette, UserCheck, Users, Package, Tag, Users2, ActivitySquare, Cloud, Cpu } from "lucide-react"
import { UserRoleManager } from "@/components/user-role-manager"
import { ConfigurarTrabajadorForm } from "@/components/configurar-trabajador-form"
import { EditarTrabajadorForm } from "@/components/editar-trabajador-form"
import { SystemSettings } from "@/components/system-settings"
import { TrabajadoresList } from "@/components/trabajadores-list"
import { ProductosTab } from "@/components/productos-tab"
import { CategoriasTab } from "@/components/categorias-tab"
import { AdministradoresTab } from "@/components/administradores-tab"
import { EstadosTab } from "@/components/estados-tab"
import { CloudinaryDashboard } from "@/components/cloudinary-dashboard-simple"
import { PromptsManager } from "@/components/admin/prompts-manager"
import { AgentesIAManager } from "@/components/admin/agentes-ia-manager"

interface ConfiguracionTabsProps {
  user: any
  trabajadores: any[]
  combinedUsers: any[]
  productos?: any[]
  categorias?: any[]
  administradores?: any[]
  estadosTareas?: any[]
  estadosPresupuestos?: any[]
  estadosFacturas?: any[]
}

export default function ConfiguracionTabs({
  user,
  trabajadores,
  combinedUsers,
  productos = [],
  categorias = [],
  administradores = [],
  estadosTareas = [],
  estadosPresupuestos = [],
  estadosFacturas = []
}: ConfiguracionTabsProps) {
  const searchParams = useSearchParams()
  const [editMode, setEditMode] = useState(false)
  const [editTrabajadorId, setEditTrabajadorId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState("usuarios")

  useEffect(() => {
    // Detectar si venimos de una edición exitosa para forzar recarga
    const refresh = searchParams.get('refresh')
    if (refresh === 'true') {
      // Eliminar el parámetro refresh y recargar para obtener datos frescos
      const tabParam = searchParams.get('tab') || 'trabajadores'
      window.location.href = `/dashboard/configuracion?tab=${tabParam}`
      return
    }

    // Leer el tab de los parámetros de búsqueda
    const tabParam = searchParams.get('tab')
    if (tabParam) {
      setActiveTab(tabParam)
    }

    // Verificar si estamos en modo edición o vista
    const editId = searchParams.get('edit')
    const viewId = searchParams.get('view')
    const liquidacionesId = searchParams.get('liquidaciones')

    if (editId) {
      setEditMode(true)
      setEditTrabajadorId(editId)
      setActiveTab('trabajadores')
    } else if (viewId || liquidacionesId) {
      setEditMode(false)
      setEditTrabajadorId(null)
      setActiveTab('trabajadores')
    } else {
      setEditMode(false)
      setEditTrabajadorId(null)
    }
  }, [searchParams])

  // Sincronizar el estado del tab con el valor del tab activo
  const handleTabChange = (value: string) => {
    setActiveTab(value);
  };

  return (
    <Tabs defaultValue="usuarios" className="w-full pb-16 md:pb-0" value={activeTab} onValueChange={handleTabChange}>
      {/* Menú desplegable para móviles en la parte inferior */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t shadow-lg p-3 block md:hidden">
        <Select value={activeTab} onValueChange={handleTabChange}>
          <SelectTrigger className="w-full bg-primary text-primary-foreground">
            <SelectValue placeholder="Seleccionar sección" />
          </SelectTrigger>
          <SelectContent className="max-h-[300px]">
            <SelectItem value="usuarios" className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              <span>Usuarios y Roles</span>
            </SelectItem>

            <SelectItem value="trabajadores" className="flex items-center gap-2">
              <UserCheck className="h-4 w-4" />
              <span>Trabajadores</span>
            </SelectItem>

            <SelectItem value="sistema" className="flex items-center gap-2">
              <Database className="h-4 w-4" />
              <span>Sistema</span>
            </SelectItem>


            <SelectItem value="productos" className="flex items-center gap-2">
              <Package className="h-4 w-4" />
              <span>Productos</span>
            </SelectItem>

            <SelectItem value="categorias" className="flex items-center gap-2">
              <Tag className="h-4 w-4" />
              <span>Categorías</span>
            </SelectItem>

            <SelectItem value="administradores" className="flex items-center gap-2">
              <Users2 className="h-4 w-4" />
              <span>Administradores</span>
            </SelectItem>

            <SelectItem value="estados" className="flex items-center gap-2">
              <ActivitySquare className="h-4 w-4" />
              <span>Estados</span>
            </SelectItem>

            <SelectItem value="cloudinary" className="flex items-center gap-2">
              <Cloud className="h-4 w-4" />
              <span>Cloudinary</span>
            </SelectItem>

            <SelectItem value="ia" className="flex items-center gap-2">
              <Cpu className="h-4 w-4" />
              <span>Inteligencia Artificial</span>
            </SelectItem>
            <SelectItem value="agentes-ia" className="flex items-center gap-2">
              <Cpu className="h-4 w-4" />
              <span>Agentes IA</span>
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabs para escritorio - flex wrap adaptativo */}
      <div className="hidden md:block">
        <TabsList className="h-auto flex flex-wrap gap-1 p-1 w-full bg-muted/60 dark:bg-zinc-900/60 rounded-lg border border-border/40 justify-start">
          <TabsTrigger value="usuarios" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Shield className="h-3.5 w-3.5 flex-shrink-0" />
            <span>usuarios</span>
          </TabsTrigger>
          <TabsTrigger value="trabajadores" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <UserCheck className="h-3.5 w-3.5 flex-shrink-0" />
            <span>trabajadores</span>
          </TabsTrigger>
          <TabsTrigger value="sistema" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Database className="h-3.5 w-3.5 flex-shrink-0" />
            <span>sistema</span>
          </TabsTrigger>
          <TabsTrigger value="productos" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Package className="h-3.5 w-3.5 flex-shrink-0" />
            <span>productos</span>
          </TabsTrigger>
          <TabsTrigger value="categorias" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Tag className="h-3.5 w-3.5 flex-shrink-0" />
            <span>categorias</span>
          </TabsTrigger>
          <TabsTrigger value="administradores" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Users2 className="h-3.5 w-3.5 flex-shrink-0" />
            <span>administradores</span>
          </TabsTrigger>
          <TabsTrigger value="estados" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <ActivitySquare className="h-3.5 w-3.5 flex-shrink-0" />
            <span>estados</span>
          </TabsTrigger>
          <TabsTrigger value="cloudinary" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Cloud className="h-3.5 w-3.5 flex-shrink-0" />
            <span>cloudinary</span>
          </TabsTrigger>
          <TabsTrigger value="ia" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Cpu className="h-3.5 w-3.5 flex-shrink-0" />
            <span>ia</span>
          </TabsTrigger>
          <TabsTrigger value="agentes-ia" className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm">
            <Cpu className="h-3.5 w-3.5 flex-shrink-0" />
            <span>agentes ia</span>
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="usuarios" className="space-y-4 mt-4 mb-4">
        <Card>
          <CardHeader className="md:block hidden">
            <CardTitle className="text-foreground">Usuarios y Roles</CardTitle>
            <CardDescription>Gestión de roles de usuario</CardDescription>
          </CardHeader>
          <CardContent>
            <h3 className="text-lg font-semibold mb-4 md:hidden">Usuarios</h3>
            <UserRoleManager users={combinedUsers || []} />
          </CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="trabajadores" className="space-y-4 mt-4 mb-4">
        {editMode && editTrabajadorId ? (
          <EditarTrabajadorForm trabajadorId={editTrabajadorId} />
        ) : (
          <>
            {/* Sección de Estadísticas */}
            <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Trabajadores</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{trabajadores?.length || 0}</div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Trabajadores Activos</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    {trabajadores?.filter((t) => t.configuracion_trabajadores?.activo)?.length || 0}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Formulario de configuración */}
            <Card>
              <CardHeader>
                <CardTitle className="text-foreground">Configuración de Trabajadores</CardTitle>
                <CardDescription>Configura salarios y estado de actividad de los trabajadores</CardDescription>
              </CardHeader>
              <CardContent>
                <ConfigurarTrabajadorForm trabajadores={trabajadores || []} />
              </CardContent>
            </Card>

            {/* Lista de trabajadores */}
            <Card>
              <CardHeader>
                <CardTitle className="text-foreground">Lista de Trabajadores</CardTitle>
                <CardDescription>Todos los trabajadores registrados en el sistema</CardDescription>
              </CardHeader>
              <CardContent>
                <TrabajadoresList trabajadores={trabajadores || []} />
              </CardContent>
            </Card>
          </>
        )}
      </TabsContent>
      <TabsContent value="sistema" className="space-y-4 mt-4 mb-4">
        <SystemSettings user={user} />
      </TabsContent>

      <TabsContent value="productos" className="space-y-4 mt-4 mb-4">
        <ProductosTab productos={productos || []} categorias={categorias || []} />
      </TabsContent>

      <TabsContent value="categorias" className="space-y-4 mt-4 mb-4">
        <CategoriasTab categorias={categorias || []} />
      </TabsContent>

      <TabsContent value="administradores" className="space-y-4 mt-4 mb-4">
        <AdministradoresTab administradores={administradores || []} />
      </TabsContent>

      <TabsContent value="estados" className="space-y-4 mt-4 mb-4">
        <EstadosTab
          estadosTareas={estadosTareas || []}
          estadosPresupuestos={estadosPresupuestos || []}
          estadosFacturas={estadosFacturas || []}
        />
      </TabsContent>

      <TabsContent value="cloudinary" className="space-y-4 mt-4 mb-4">
        <CloudinaryDashboard />
      </TabsContent>

      <TabsContent value="ia" className="space-y-4 mt-4 mb-4">
        <PromptsManager />
      </TabsContent>

      <TabsContent value="agentes-ia" className="space-y-4 mt-4 mb-4">
        <AgentesIAManager />
      </TabsContent>
    </Tabs>
  )
}
