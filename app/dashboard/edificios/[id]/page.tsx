"use client"

import { useState, useEffect } from "react"
import { useRouter, useParams } from "next/navigation"
import { createClient } from '@/lib/supabase-client'
import { cleanPhoneNumber } from "@/lib/utils"
import { formatDate, formatCuit, getEstadoEdificioColor } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/use-toast"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import Link from "next/link"
import {
  Building, MapPin, User, Calendar, ExternalLink, AlertTriangle, Loader2,
  ArrowLeft, Plus, Phone, Star, Pencil, MessageCircle, Search, X
} from "lucide-react"
import { DepartamentosDialog } from "@/components/departamentos-dialog"
import { UnifiedDeptContactForm } from "@/components/unified-dept-contact-form"

// interfaces internas
interface Telefono {
  id: number
  departamento_id: number
  numero: string
  nombre_contacto: string
  es_principal: boolean
  relacion: string
  notas: string
}

interface Departamento {
  id: number
  edificio_id: number
  codigo: string
  propietario: string
  notas: string
  telefonos?: Telefono[]
}

export default function EdificioPage() {
  const params = useParams()
  const edificioId = params.id as string

  const [edificio, setEdificio] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [departamentosDialogOpen, setDepartamentosDialogOpen] = useState(false)
  const [deptoEditandoId, setDeptoEditandoId] = useState<number | null>(null)
  const [busqueda, setBusqueda] = useState("")
  const [agregandoContactoDeptoId, setAgregandoContactoDeptoId] = useState<number | null>(null)
  const router = useRouter()

  // permisos derivados del jwt
  const [permissions, setPermissions] = useState({ canEditBuilding: false, canManageDepartments: false })

  const cargarEdificio = async () => {
    try {
      setLoading(true)
      const supabase = createClient()

      if (!supabase) {
        setError("no se pudo inicializar el cliente de supabase")
        return
      }

      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        router.push("/login")
        return
      }

      const { data: edificioData, error: edificioError } = await supabase
        .from("vista_edificios_completa")
        .select('*')
        .eq("id", edificioId)
        .single()

      if (edificioError) {
        console.error("error cargando el edificio:", edificioError.message)
        setError("no se pudo cargar el edificio. por favor, intente nuevamente.")
        setLoading(false)
        return
      }

      const { data: departamentosData, error: departamentosError } = await supabase
        .from("departamentos")
        .select('id, codigo, propietario, notas, edificio_id')
        .eq("edificio_id", edificioId)

      if (departamentosError) {
        console.error("error cargando departamentos:", departamentosError.message)
        toast({
          title: "advertencia",
          description: "se cargo el edificio pero hubo un problema al cargar los departamentos.",
          variant: "destructive"
        })
      }

      let departamentosConTelefonos = departamentosData || []

      if (departamentosData && departamentosData.length > 0) {
        const idsDepartamentos = departamentosData.map((d: any) => d.id)

        const { data: contactosData, error: contactosError } = await supabase
          .from("contactos")
          .select("*")
          .in("departamento_id", idsDepartamentos)

        if (contactosError) {
          console.error("error cargando contactos:", contactosError.message)
          toast({
            title: "advertencia",
            description: "se cargaron los departamentos pero hubo un problema al cargar los contactos.",
            variant: "destructive"
          })
        } else {
          departamentosConTelefonos = departamentosData.map((depto: any) => ({
            ...depto,
            telefonos: contactosData?.filter((c: any) => c.departamento_id === depto.id).map((c: any) => ({
              id: c.id,
              departamento_id: c.departamento_id,
              numero: c.telefono,
              relacion: c.relacion,
              nombre_contacto: c.nombreReal,
              es_principal: c.es_principal,
              notas: c.notas
            })) || []
          }))
        }
      }

      const data = {
        ...edificioData,
        departamentos: departamentosConTelefonos
      }

      if (!data) {
        setError("edificio no encontrado")
        setLoading(false)
        return
      }

      setEdificio(data)
      setLoading(false)
    } catch (err) {
      console.error("error:", err)
      setError("ocurrio un error. por favor, intente nuevamente.")
      setLoading(false)
    }
  }

  // ordenar deptos: porterias > pb > numericos
  const ordenarDepartamentos = (departamentos: any[]) => {
    if (!departamentos) return []
    return [...departamentos].sort((a, b) => {
      const codigoA = a.codigo.toLowerCase()
      const codigoB = b.codigo.toLowerCase()
      if (codigoA.startsWith('port') && !codigoB.startsWith('port')) return -1
      if (!codigoA.startsWith('port') && codigoB.startsWith('port')) return 1
      const esPBA = codigoA.startsWith('pb')
      const esPBB = codigoB.startsWith('pb')
      if (esPBA && !esPBB) return -1
      if (!esPBA && esPBB) return 1
      if (esPBA && esPBB) return codigoA.localeCompare(codigoB)
      const matchA = codigoA.match(/^(\d+)([a-z]*)$/)
      const matchB = codigoB.match(/^(\d+)([a-z]*)$/)
      if (matchA && matchB) {
        const numA = parseInt(matchA[1])
        const numB = parseInt(matchB[1])
        if (numA !== numB) return numA - numB
        return (matchA[2] || '').localeCompare(matchB[2] || '')
      }
      return codigoA.localeCompare(codigoB)
    })
  }

  useEffect(() => {
    cargarEdificio()
  }, [edificioId, router])

  useEffect(() => {
    const fetchRole = async () => {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        const payload = JSON.parse(atob(session.access_token.split('.')[1]))
        const rol = payload.app_metadata?.rol || payload.user_metadata?.rol || 'trabajador'
        setPermissions({
          canEditBuilding: rol === 'admin',
          canManageDepartments: rol === 'admin' || rol === 'supervisor'
        })
      }
    }
    fetchRole()
  }, [])

  // filtro client-side por codigo o propietario/contacto
  const deptosFiltrados = (() => {
    if (!edificio?.departamentos) return []
    const ordenados = ordenarDepartamentos(edificio.departamentos)
    if (!busqueda.trim()) return ordenados
    const q = busqueda.toLowerCase().trim()
    return ordenados.filter((d: any) => {
      if (d.codigo?.toLowerCase().includes(q)) return true
      if (d.propietario?.toLowerCase().includes(q)) return true
      if (d.telefonos?.some((t: any) => t.nombre_contacto?.toLowerCase().includes(q))) return true
      return false
    })
  })()

  // abrir dialog de edicion de depto
  const handleEditarDepartamento = (deptoId: number) => {
    setDeptoEditandoId(deptoId)
    setDepartamentosDialogOpen(true)
  }

  const handleDialogOpenChange = (open: boolean) => {
    setDepartamentosDialogOpen(open)
    if (!open) setDeptoEditandoId(null)
  }

  // estados de carga / error
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-4">
        <Loader2 className="h-12 w-12 text-primary mb-4 animate-spin" />
        <h1 className="text-2xl font-bold mb-4 text-zinc-900 dark:text-zinc-100">cargando edificio</h1>
        <p className="text-muted-foreground mb-6 text-center">espera un momento...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-4">
        <AlertTriangle className="h-12 w-12 text-yellow-500 mb-4" />
        <h1 className="text-2xl font-bold mb-4 text-zinc-900 dark:text-zinc-100">error</h1>
        <p className="text-muted-foreground mb-6 text-center">{error}</p>
        <Button asChild>
          <Link href="/dashboard/edificios">volver a edificios</Link>
        </Button>
      </div>
    )
  }

  if (!edificio) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-4">
        <h1 className="text-2xl font-bold mb-4 text-zinc-900 dark:text-zinc-100">edificio no encontrado</h1>
        <p className="text-muted-foreground mb-6">el edificio que buscas no existe o fue eliminado.</p>
        <Button asChild>
          <Link href="/dashboard/edificios">
            <ArrowLeft className="mr-2 h-4 w-4" />
            volver a la lista
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="container mx-auto p-3 sm:p-4">
      {/* header */}
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">{edificio.nombre}</h1>
        <div className="flex items-center gap-2">
          <Badge className={getEstadoEdificioColor(edificio.estado)}>
            {edificio.estado === "en_obra"
              ? "En Obra"
              : edificio.estado.charAt(0).toUpperCase() + edificio.estado.slice(1)}
          </Badge>
          {permissions.canEditBuilding && (
            <Link href={`/dashboard/edificios/${edificioId}/editar`}>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs gap-1.5">
                <Pencil className="h-3.5 w-3.5" />
                <span>editar</span>
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* banner de notas */}
      {edificio.notas && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 shadow-sm dark:shadow-none mb-4 animate-in fade-in zoom-in slide-in-from-top-4 duration-500">
          <div className="flex items-start gap-2">
            <div className="p-1 bg-red-100 dark:bg-red-900/50 rounded-md flex-shrink-0 mt-0.5">
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-xs font-bold text-red-700 dark:text-red-300 uppercase tracking-wider mb-1">
                notas de advertencia del edificio
              </h3>
              <p className="text-xs text-red-800/80 dark:text-red-200/80 whitespace-pre-line leading-relaxed pl-0.5">
                {edificio.notas}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* info general */}
      <Card className="mb-4 bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
        <CardHeader className="p-4 pb-3">
          <CardTitle className="text-base sm:text-lg text-zinc-900 dark:text-zinc-100">informacion general</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">direccion</p>
                <p className="text-sm text-zinc-900 dark:text-zinc-100">{edificio.direccion}</p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <User className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">administrador</p>
                <p className="text-sm truncate text-zinc-900 dark:text-zinc-100">
                  {edificio.nombre_administrador || "sin administrador"}
                </p>
              </div>
            </div>

            {edificio.cuit && (
              <div className="flex items-start gap-2">
                <Building className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">CUIT</p>
                  <p className="text-sm font-mono text-zinc-900 dark:text-zinc-100">{formatCuit(edificio.cuit)}</p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2">
              <Calendar className="h-4 w-4 mt-0.5 text-muted-foreground flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">creacion</p>
                <p className="text-sm text-zinc-900 dark:text-zinc-100">{formatDate(edificio.created_at)}</p>
              </div>
            </div>
          </div>

          {edificio.mapa_url && (
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <a
                href={edificio.mapa_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center text-sm text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                ver ubicacion en mapa
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {/* card de departamentos con accordion */}
      <Card className="mb-4 bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800">
        <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base sm:text-lg text-zinc-900 dark:text-zinc-100">
            deptos ({edificio.departamentos?.length || 0})
          </CardTitle>
          {permissions.canManageDepartments && (
            <Button
              size="sm"
              onClick={() => setDepartamentosDialogOpen(true)}
              className="h-8 text-xs gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>nuevo depto</span>
            </Button>
          )}
        </CardHeader>

        {/* buscador */}
        <div className="px-4 pb-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="buscar por codigo o propietario..."
              className="pl-8 h-8 text-xs bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
            {busqueda && (
              <button
                onClick={() => setBusqueda("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <CardContent className="p-4 pt-0">
          {deptosFiltrados.length > 0 ? (
            <Accordion type="multiple" className="space-y-1">
              {deptosFiltrados.map((depto: any) => {
                const telPrincipal = depto.telefonos?.find((t: any) => t.es_principal)
                const tieneTelPrincipal = !!telPrincipal
                const cantContactos = depto.telefonos?.length || 0

                return (
                  <AccordionItem
                    key={depto.id}
                    value={String(depto.id)}
                    className="border border-zinc-200 dark:border-zinc-800 rounded-md overflow-hidden"
                  >
                    <AccordionTrigger className="px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900 hover:no-underline [&>svg]:ml-2 [&>svg]:flex-shrink-0">
                      <div className="flex flex-1 items-center gap-2 min-w-0 text-left">
                        {/* codigo */}
                        <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex-shrink-0">
                          {depto.codigo}
                        </span>

                        {/* propietario truncado */}
                        <span className="text-xs text-muted-foreground truncate max-w-[100px] sm:max-w-[180px]">
                          {depto.propietario || "sin propietario"}
                        </span>

                        {/* badges */}
                        <div className="flex items-center gap-1 flex-shrink-0 ml-auto mr-2">
                          {tieneTelPrincipal && (
                            <Badge className="bg-green-500 text-white text-[10px] h-5 px-1.5 gap-0.5">
                              <Star className="h-2.5 w-2.5" />
                              principal
                            </Badge>
                          )}
                          {cantContactos > 0 && (
                            <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-0.5 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                              <Phone className="h-2.5 w-2.5" />
                              {cantContactos}
                            </Badge>
                          )}

                          {/* acciones rapidas: solo si tiene tel principal */}
                          {tieneTelPrincipal && (
                            <>
                              <a
                                href={`tel:${cleanPhoneNumber(telPrincipal.numero)}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                              >
                                <Phone className="h-3 w-3" />
                              </a>
                              <a
                                href={`https://wa.me/${cleanPhoneNumber(telPrincipal.numero)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-green-600 dark:text-green-400"
                              >
                                <MessageCircle className="h-3 w-3" />
                              </a>
                            </>
                          )}

                          {/* boton editar depto */}
                          {permissions.canManageDepartments && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleEditarDepartamento(depto.id)
                              }}
                              className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </AccordionTrigger>

                    <AccordionContent className="px-3 pb-3 pt-1 bg-zinc-50 dark:bg-zinc-900/50">
                      {/* lista de contactos */}
                      {depto.telefonos && depto.telefonos.length > 0 ? (
                        <div className="space-y-1.5 mb-2">
                          {depto.telefonos.map((c: any) => (
                            <div
                              key={c.id}
                              className="flex items-center justify-between gap-2 p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                            >
                              <div className="flex flex-col min-w-0">
                                <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                  {c.nombre_contacto || "sin nombre"}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {c.relacion || "contacto"} · {c.numero}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {c.numero && (
                                  <>
                                    <a
                                      href={`tel:${cleanPhoneNumber(c.numero)}`}
                                      className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                                    >
                                      <Phone className="h-3 w-3" />
                                    </a>
                                    <a
                                      href={`https://wa.me/${cleanPhoneNumber(c.numero)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-green-600 dark:text-green-400"
                                    >
                                      <MessageCircle className="h-3 w-3" />
                                    </a>
                                  </>
                                )}
                                <Link href={`/dashboard/contactos/${c.id}/editar`}>
                                  <button className="inline-flex items-center justify-center h-6 w-6 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                </Link>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground mb-2 py-1">sin contactos</p>
                      )}

                      {/* form inline para agregar contacto */}
                      {agregandoContactoDeptoId === depto.id ? (
                        <div className="mt-2 p-2 rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                          <UnifiedDeptContactForm
                            edificioId={edificio.id}
                            departamentoId={depto.id}
                            onSuccess={() => {
                              setAgregandoContactoDeptoId(null)
                              cargarEdificio()
                            }}
                            onCancel={() => setAgregandoContactoDeptoId(null)}
                          />
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                          onClick={() => setAgregandoContactoDeptoId(depto.id)}
                        >
                          <Plus className="h-3 w-3" />
                          agregar contacto
                        </Button>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                )
              })}
            </Accordion>
          ) : (
            <div className="text-center py-6">
              <Building className="h-10 w-10 mx-auto mb-2 text-muted-foreground opacity-50" />
              <p className="text-xs text-muted-foreground mb-1">
                {busqueda ? "sin resultados para la busqueda" : "no hay departamentos"}
              </p>
              {!busqueda && (
                <p className="text-[10px] text-muted-foreground">
                  usa el boton &quot;nuevo depto&quot; para agregar
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* dialog de departamentos (creacion y edicion) */}
      <DepartamentosDialog
        edificioId={edificio.id}
        edificioNombre={edificio.nombre}
        open={departamentosDialogOpen}
        onOpenChange={handleDialogOpenChange}
        onDepartamentosUpdated={cargarEdificio}
        readonly={!permissions.canManageDepartments}
      />

      {/* boton volver */}
      <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3">
        <Link href="/dashboard/edificios">
          <Button variant="secondary" size="sm" className="w-full sm:w-auto">
            volver a lista
          </Button>
        </Link>
      </div>
    </div>
  )
}
