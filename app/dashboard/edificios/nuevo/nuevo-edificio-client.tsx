"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BuildingSmartCreate } from "@/components/buildings/building-smart-create"

interface NuevoEdificioClientProps {
    administradores: any[]
}

export default function NuevoEdificioClient({ administradores }: NuevoEdificioClientProps) {
    return (
        <div className="space-y-3 pb-24 p-2 sm:p-4">
            <div className="flex items-center gap-2 max-w-2xl mx-auto">
                <Button variant="ghost" size="sm" asChild className="h-8 px-2">
                    <Link href="/dashboard/edificios">
                        <ArrowLeft className="h-4 w-4 mr-1" /> volver
                    </Link>
                </Button>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight lowercase">nuevo edificio</h1>
            </div>

            <BuildingSmartCreate administradores={administradores} />
        </div>
    )
}
