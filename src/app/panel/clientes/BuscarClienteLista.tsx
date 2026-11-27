"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BuscadorClientes } from "@/components/BuscadorClientes";

/**
 * Buscador del listado de clientes: sugiere mientras se escribe y, al elegir,
 * abre la ficha del cliente. Si se pulsa "Buscar", filtra el listado (name="q").
 */
export function BuscarClienteLista({ inicial }: { inicial: string }) {
  const [valor, setValor] = useState(inicial);
  const router = useRouter();
  return (
    <BuscadorClientes
      nombre="q"
      etiqueta="Buscar"
      placeholder="Nombre, cédula, pagaduría o cargo"
      valor={valor}
      alCambiar={setValor}
      alElegir={(c) => router.push(`/panel/clientes/${encodeURIComponent(c.tipo)}/${encodeURIComponent(c.id)}`)}
    />
  );
}
