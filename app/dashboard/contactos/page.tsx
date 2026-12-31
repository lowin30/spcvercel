"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select"
import Link from "next/link"
import { Plus, Loader2, Phone, Trash2, Pencil } from "lucide-react"
import { createClient } from "@/lib/supabase-client"
import { useToast } from "@/components/ui/use-toast"
import { BatchGoogleSync } from "@/components/batch-google-sync"
import { useDebouncedCallback } from "use-debounce"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

// Definir interfaces
interface Edificio {
  id: number | string
  nombre: string
}

interface Departamento {
  id: number | string
  codigo: string
  edificio_id: number | string
  propietario?: string
  edificios?: {
    id?: number | string
    nombre?: string
  }
}

interface Telefono {
  id: number | string
  telefono: string
  relacion: string
  nombreReal: string
  nombre: string // Slug o nombre consolidado
  es_principal: boolean
  departamento_id: number | string
  notas?: string
  departamentos?: {
    id?: number | string
    codigo?: string
    edificio_id?: number | string
    edificios?: {
      id?: number | string
      nombre?: string
      administradores?: {
        id?: number | string
        nombre?: string
      }
    }
  }
  _totalContactos?: number
}

export default function ContactosPage() {
  const [userDetails, setUserDetails] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const { toast } = useToast()

  // Estados para los datos
  const [edificios, setEdificios] = useState<Edificio[]>([])
  const [departamentos, setDepartamentos] = useState<Departamento[]>([])
  const [telefonos, setTelefonos] = useState<Telefono[]>([])
  const [telefonosPorDepartamento, setTelefonosPorDepartamento] = useState<{ [key: string]: Telefono[] }>({})
  const [edificioSeleccionado, setEdificioSeleccionado] = useState<string>("todos")
  const [departamentoSeleccionado, setDepartamentoSeleccionado] = useState<string>("todos")
  const [busqueda, setBusqueda] = useState<string>("")
  const [inputVal, setInputVal] = useState<string>("")

  const debounceBusqueda = useDebouncedCallback((val: string) => {
    setBusqueda(val)
  }, 350)

  // Datos filtrados
  const [departamentosFiltrados, setDepartamentosFiltrados] = useState<Departamento[]>([])
  const [telefonosFiltrados, setTelefonosFiltrados] = useState<Telefono[]>([])

  // Determinar si el usuario puede crear/editar contactos (admin y supervisor)
  const canCreateContact = userDetails?.rol === "admin" || userDetails?.rol === "supervisor"
  const canEditContact = userDetails?.rol === "admin" || userDetails?.rol === "supervisor"
  const canDeleteContact = userDetails?.rol === "admin"

  useEffect(() => {
    async function cargarDatos() {
      try {
        setLoading(true)
        const supabase = createClient()

        if (!supabase) {
          setError("No se pudo inicializar el cliente de Supabase")
          return
        }

        // Verificar sesión de usuario
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
          console.log("No se encontró sesión de usuario, redirigiendo al login")
          router.push("/login")
          return
        }

        // Obtener detalles del usuario
        const { data: userData, error: userError } = await supabase
          .from("usuarios")
          .select("*")
          .eq("id", user.id)
          .single()

        if (userError) {
          console.error("Error al obtener detalles del usuario:", userError)
          setError("Error al obtener detalles del usuario")
          return
        }

        setUserDetails(userData)

        // Verificar si el usuario puede ver contactos (admin o supervisor)
        const canViewContacts = userData?.rol === "admin" || userData?.rol === "supervisor"

        if (!canViewContacts) {
          router.push("/dashboard/esperando-rol")
          return
        }

        // Obtener datos de edificios
        const { data: edificiosData, error: edificiosError } = await supabase
          .from("edificios")
          .select("id, nombre")
          .order("nombre")

        if (edificiosError) {
          console.error("Error al obtener edificios:", edificiosError)
        } else {
          setEdificios(edificiosData || [])
        }

        // Obtener datos de departamentos
        const { data: departamentosData, error: deptosError } = await supabase
          .from("departamentos")
          .select(`
            id, 
            codigo,
            edificio_id,
            propietario,
            edificios(nombre)
          `)
          .order("codigo")

        if (deptosError) {
          if (deptosError.code === "42P01") {
            console.warn("La tabla departamentos no existe. Por favor, crea las tablas primero.")
          } else {
            console.error("Error al obtener departamentos:", deptosError)
          }
        } else {
          setDepartamentos((departamentosData || []) as unknown as Departamento[])
          setDepartamentosFiltrados((departamentosData || []) as unknown as Departamento[])
        }

        // Obtener datos de teléfonos (Desde tabla 'contactos')
        const { data: telefonosData, error: telefonosError } = await supabase
          .from("contactos")
          .select(`
            id,
            telefono,
            relacion,
            nombreReal,
            nombre,
            es_principal,
            notas,
            departamento_id,
            departamentos(
              id,
              codigo,
              edificio_id,
              edificios(
                id, 
                nombre,
                administradores(id, nombre)
              )
            )
          `)
          .not('departamento_id', 'is', null) // Solo traer los vinculados a dptos
          .order("es_principal", { ascending: false })
          .order("created_at", { ascending: false })

        if (telefonosError) {
          console.error("Error al obtener contactos:", telefonosError)
        } else {
          setTelefonos((telefonosData || []) as unknown as Telefono[])
          setTelefonosFiltrados((telefonosData || []) as unknown as Telefono[])
        }

      } catch (err) {
        console.error("Error inesperado:", err)
        setError("Ocurrió un error inesperado")
      } finally {
        setLoading(false)
      }
    }

    cargarDatos()
  }, [router])

  // Efecto para filtrar departamentos cuando se selecciona un edificio
  useEffect(() => {
    if (edificioSeleccionado && edificioSeleccionado !== "todos") {
      const filtrados = departamentos.filter(
        (depto) => depto.edificio_id.toString() === edificioSeleccionado
      )
      setDepartamentosFiltrados(filtrados)
    } else {
      setDepartamentosFiltrados(departamentos)
    }

    // Resetear el departamento seleccionado
    setDepartamentoSeleccionado("todos")
  }, [edificioSeleccionado, departamentos])

  // Efecto para filtrar teléfonos cuando se selecciona un departamento o cambia la búsqueda
  useEffect(() => {
    let filtrados = [...telefonos]

    // Filtrar por edificio si hay uno seleccionado
    if (edificioSeleccionado && edificioSeleccionado !== "todos") {
      filtrados = filtrados.filter(
        tel => tel.departamentos?.edificio_id?.toString() === edificioSeleccionado
      )
    }

    // Filtrar por departamento si hay uno seleccionado
    if (departamentoSeleccionado && departamentoSeleccionado !== "todos") {
      filtrados = filtrados.filter(
        tel => tel.departamento_id.toString() === departamentoSeleccionado
      )
    }

    // Filtrar por búsqueda
    if (busqueda) {
      const busquedaLower = busqueda.toLowerCase()
      filtrados = filtrados.filter(
        tel =>
          (tel.nombreReal && tel.nombreReal.toLowerCase().includes(busquedaLower)) ||
          (tel.nombre && tel.nombre.toLowerCase().includes(busquedaLower)) ||
          (tel.telefono && tel.telefono.toLowerCase().includes(busquedaLower)) ||
          (tel.relacion && tel.relacion.toLowerCase().includes(busquedaLower))
      )
    }

    // Agrupar teléfonos por departamento
    const telefonosByDepartamento: { [key: string]: Telefono[] } = {}

    filtrados.forEach(tel => {
      const deptId = String(tel.departamento_id)
      if (!telefonosByDepartamento[deptId]) {
        telefonosByDepartamento[deptId] = []
      }
      // Evitar duplicados inteligentes en el renderizado
      const telNormalizado = tel.telefono?.replace(/\D/g, '')
      const isDuplicate = telNormalizado && telefonosByDepartamento[deptId].some(
        existing => existing.telefono?.replace(/\D/g, '') === telNormalizado
      )
      
      if (!isDuplicate) {
        telefonosByDepartamento[deptId].push(tel)
      }
    })

    setTelefonosPorDepartamento(telefonosByDepartamento)

    // Priorizamos los teléfonos principales para cada departamento
    const telefonosPrincipalesPorDepartamento = Object.values(telefonosByDepartamento).map(telGroup => {
      const principal = telGroup.find(tel => tel.es_principal)
      if (principal) {
        return { ...principal, _totalContactos: telGroup.length }
      }
      return { ...telGroup[0], _totalContactos: telGroup.length }
    })

    setTelefonosFiltrados(telefonosPrincipalesPorDepartamento)
  }, [edificioSeleccionado, departamentoSeleccionado, busqueda, telefonos])

  // Función para eliminar un teléfono
  const eliminarTelefono = async (id: string | number) => {
    if (!canDeleteContact) return

    if (!confirm("¿Está seguro que desea eliminar este contacto?")) {
      return
    }

    try {
      setLoading(true)
      const supabase = createClient()

      if (!supabase) {
        toast({
          title: "Error",
          description: "No se pudo inicializar el cliente de Supabase",
          variant: "destructive",
        })
        return
      }

      const { error } = await supabase
        .from("contactos")
        .delete()
        .eq("id", id)

      if (error) {
        throw new Error(error.message)
      }

      // Actualizar la lista sin recargar
      setTelefonos(telefonos.filter(tel => tel.id !== id))
      setTelefonosFiltrados(telefonosFiltrados.filter(tel => tel.id !== id))

      toast({
        title: "Contacto eliminado",
        description: "El contacto ha sido eliminado correctamente",
      })
    } catch (error: any) {
      console.error("Error al eliminar:", error)
      toast({
        title: "Error",
        description: "No se pudo eliminar el contacto: " + error.message,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex-1 min-w-0 w-full max-w-full space-y-3 sm:space-y-4 p-2 sm:p-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Contactos</h2>
          <p className="text-xs sm:text-sm text-muted-foreground">Gestiona los teléfonos de contacto por departamento.</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
          {canCreateContact && <BatchGoogleSync />}
          {canCreateContact ? (
            <Link href="/dashboard/contactos/nuevo" className="flex-1 sm:flex-initial">
              <Button size="sm" className="w-full sm:w-auto text-xs sm:text-sm">
                <Plus className="mr-1 h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                Nuevo Contacto
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
        <div className="space-y-1 min-w-0">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Edificio</label>
          <Select value={edificioSeleccionado} onValueChange={setEdificioSeleccionado}>
            <SelectTrigger className="w-full min-w-0 h-8 sm:h-9 text-xs sm:text-sm [&>span]:truncate">
              <SelectValue placeholder="Todos los edificios" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs sm:text-sm">Todos los edificios</SelectItem>
              {edificios.map((edificio) => (
                <SelectItem key={edificio.id} value={edificio.id.toString()} className="text-xs sm:text-sm">
                  {edificio.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Departamento</label>
          <Select value={departamentoSeleccionado} onValueChange={setDepartamentoSeleccionado} disabled={departamentosFiltrados.length === 0}>
            <SelectTrigger className="w-full min-w-0 h-8 sm:h-9 text-xs sm:text-sm [&>span]:truncate">
              <SelectValue placeholder="Todos los departamentos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs sm:text-sm">Todos los departamentos</SelectItem>
              {departamentosFiltrados.map((depto) => (
                <SelectItem key={depto.id} value={depto.id.toString()} className="text-xs sm:text-sm">
                  {depto.codigo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1 min-w-0">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Buscar</label>
          <Input
            placeholder="Buscar contacto o teléfono..."
            value={inputVal}
            onChange={(e) => {
              setInputVal(e.target.value)
              debounceBusqueda(e.target.value)
            }}
            className="w-full min-w-0 h-8 sm:h-9 text-xs sm:text-sm"
          />
        </div>
      </div>

      {/* Vista móvil (tarjetas compactas para celulares angostos) */}
      <div className="sm:hidden space-y-2 w-full min-w-0">
        {telefonosFiltrados.length > 0 ? (
          telefonosFiltrados.map((telefono) => {
            const todosTelefonos = telefonosPorDepartamento[telefono.departamento_id.toString()] || []
            const edificioNombre = telefono.departamentos?.edificios?.nombre || "—"
            const deptoCodigo = telefono.departamentos?.codigo || "—"
            const adminNombre = (telefono.departamentos?.edificios as any)?.administradores?.nombre

            return (
              <div
                key={telefono.id}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-2.5 space-y-2 min-w-0"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                        {telefono.nombre || telefono.nombreReal || "—"}
                      </span>
                      {telefono.es_principal && (
                        <span className="shrink-0 rounded px-1 py-0.5 text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          PRI
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {edificioNombre} · {deptoCodigo}
                      {telefono.relacion ? ` · ${telefono.relacion}` : ""}
                    </p>
                    {adminNombre && (
                      <p className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                        Admin: {adminNombre}
                      </p>
                    )}
                  </div>

                  {(canEditContact || canDeleteContact) && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {canEditContact && (
                        <Link href={`/dashboard/contactos/${telefono.departamento_id}/editar`}>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-zinc-600 dark:text-zinc-400">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {canDeleteContact && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-600 dark:text-red-400"
                          onClick={() => eliminarTelefono(telefono.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {todosTelefonos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-zinc-100 dark:border-zinc-900">
                    {todosTelefonos.map((tel) => {
                      const cleanTel = tel.telefono?.replace(/[-\s]/g, "") || ""
                      if (!cleanTel) return null
                      return (
                        <a
                          key={tel.id}
                          href={`tel:${cleanTel}`}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 px-2 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 tabular-nums max-w-full truncate"
                        >
                          <Phone className="h-3 w-3 shrink-0" />
                          <span className="truncate">{cleanTel}</span>
                        </a>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })
        ) : (
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 text-center text-xs text-muted-foreground">
            No se encontraron contactos con los filtros aplicados.
          </div>
        )}
      </div>

      {/* Vista desktop (tabla) */}
      <div className="hidden sm:block rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 w-full max-w-full overflow-x-auto">
        <Table>
          <TableCaption>Lista de contactos disponibles.</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>administrador</TableHead>
              <TableHead>edificio</TableHead>
              <TableHead>depto</TableHead>
              <TableHead>contacto</TableHead>
              <TableHead>telefonos</TableHead>
              <TableHead className="w-[90px] text-right">acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {telefonosFiltrados.length > 0 ? (
              telefonosFiltrados.map((telefono) => {
                const todosTelefonos = telefonosPorDepartamento[telefono.departamento_id.toString()] || []

                return (
                  <TableRow key={telefono.id}>
                    <TableCell className="text-muted-foreground text-xs">
                      {(telefono.departamentos?.edificios as any)?.administradores?.nombre || "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {telefono.departamentos?.edificios?.nombre || "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {telefono.departamentos?.codigo || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col min-w-0">
                        <div className="font-semibold text-sm truncate leading-tight text-zinc-900 dark:text-zinc-100">
                          {telefono.nombre || telefono.nombreReal || "—"}
                        </div>
                        <div className="flex items-center gap-1.5 overflow-hidden">
                          {telefono.es_principal && (
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">
                              PRI
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground truncate italic">
                            {telefono.relacion || (telefono.nombreReal !== telefono.nombre ? telefono.nombreReal : "contacto")}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        {todosTelefonos.map((tel) => {
                          const cleanTel = tel.telefono?.replace(/[-\s]/g, "") || ""
                          return (
                            <a key={tel.id} href={`tel:${cleanTel}`} className="text-sm text-blue-600 dark:text-blue-400 hover:underline tabular-nums">
                              {cleanTel}
                            </a>
                          )
                        })}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1 items-center">
                        {canEditContact && (
                          <Link href={`/dashboard/contactos/${telefono.departamento_id}/editar`}>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </Link>
                        )}
                        {canDeleteContact && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => eliminarTelefono(telefono.id)}
                          >
                            <Trash2 className="h-4 w-4 text-red-500 dark:text-red-400" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <p className="text-muted-foreground">No se encontraron contactos con los filtros aplicados.</p>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}