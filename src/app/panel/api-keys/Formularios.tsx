"use client";

import { useActionState, useState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import { RECURSOS_API } from "@/lib/admin/recursos-api";
import { crearApiKey, guardarScopes, type EstadoNuevaKey } from "./acciones";

const GRUPOS = [...new Set(RECURSOS_API.map((r) => r.grupo))];

function SelectorScopes({ inicial }: { inicial: string }) {
  const [todos, setTodos] = useState(inicial === "*");
  const marcados = inicial === "*" ? [] : inicial.split(",");
  return (
    <fieldset className="space-y-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="todos" value="1" checked={todos} onChange={(e) => setTodos(e.target.checked)} className="accent-verde" />
        Acceso a todos los recursos
      </label>
      {!todos && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GRUPOS.map((g) => (
            <div key={g}>
              <p className="rotulo mb-1">{g}</p>
              {RECURSOS_API.filter((r) => r.grupo === g).map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="scopes" value={r.id} defaultChecked={marcados.includes(r.id)} className="accent-verde" />
                  {r.etiqueta}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function FormularioNuevaKey() {
  const [estado, enviar, enviando] = useActionState<EstadoNuevaKey, FormData>(crearApiKey, {});
  const [copiada, setCopiada] = useState(false);

  if (estado.ok && estado.llave) {
    return (
      <div className="space-y-3 border-[1.5px] border-verde bg-verde-claro/50 p-5">
        <p className="font-semibold">{estado.mensaje}</p>
        <p className="text-sm">Copie la llave ahora: <strong>no se volverá a mostrar</strong>.</p>
        <code className="block break-all bg-hoja px-3 py-2 font-mono text-sm">{estado.llave}</code>
        <div className="flex gap-2">
          <button
            type="button"
            className="boton-sec"
            onClick={async () => {
              await navigator.clipboard.writeText(estado.llave!);
              setCopiada(true);
            }}
          >
            {copiada ? "Copiada" : "Copiar"}
          </button>
          <button type="button" className="boton-sec" onClick={() => window.location.reload()}>Listo</button>
        </div>
      </div>
    );
  }

  return (
    <form action={enviar} className="space-y-5 border-[1.5px] border-tinta bg-hoja p-5" noValidate>
      <h2 className="cifra text-xl">Nueva API key</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="rotulo">Nombre</span><input name="nombre" required className="campo mt-1" placeholder="p. ej. Asistente IA de gerencia" /></label>
        <label><span className="rotulo">Descripción</span><input name="descripcion" className="campo mt-1" /></label>
      </div>
      <SelectorScopes inicial="*" />
      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      <button className="boton" disabled={enviando}>{enviando ? "Creando…" : "Crear API key"}</button>
    </form>
  );
}

export function EditorScopes({ id, scopes }: { id: number; scopes: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(guardarScopes.bind(null, id), {});
  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="mt-3 space-y-3">
      <SelectorScopes inicial={scopes} />
      {estado.error && <p role="alert" className="text-xs text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-xs text-verde">{estado.mensaje}</p>}
      <button className="boton-sec !py-1" disabled={enviando}>Guardar acceso</button>
    </form>
  );
}
