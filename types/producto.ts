export interface Categoria {
  id: string
  nombre: string
  descripcion: string | null
  created_at: string
  updated_at: string
}

export type OrigenPrecio = 'ventas' | 'inflacion' | 'manual'

export interface HistorialPrecioEntry {
  fecha: string
  anterior: number | null
  nuevo: number
  origen: OrigenPrecio | string
  usuario: string | null
}

export interface Producto {
  id: string
  code: number
  nombre: string
  descripcion: string | null
  precio: number
  categoria_id: string
  activo: boolean
  origen_precio?: OrigenPrecio
  historial_precios?: HistorialPrecioEntry[]
  palabras_clave?: string | null
  created_at: string
  updated_at: string
  categorias_productos?: Categoria | { id?: string; nombre: string } | null
}
