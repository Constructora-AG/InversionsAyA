"use client";

import { useActionState, useState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import type { EstadoSistema } from "@/lib/bloqueo";
import { guardarSistema } from "./acciones";

export function FormularioSistema({ e }: { e: EstadoSistema }) {
  const [estado, enviar, enviando] = useActionState<EstadoAccion, FormData>(guardarSistema, {});
  const [bloqueado, setBloqueado] = useState(e.bloqueado);
  const [aviso, setAviso] = useState(e.aviso_activo);
  const [confirmar, setConfirmar] = useState(false);
  const cambiaBloqueo = bloqueado !== e.bloqueado;
  const guardar = (fd: FormData) => { setConfirmar(false); enviar(fd); };

  return (
    <form
      action={guardar}
      onSubmit={enviarSinReiniciar(guardar)}
      className="max-w-2xl space-y-10"
      noValidate
    >
      <section className="space-y-4">
        <h2 className="cifra text-xl">Bloqueo del sistema</h2>
        <p className="text-sm text-tinta-2">
          Con el sistema bloqueado, ningún usuario salvo el superadmin puede usar el panel ni la API (responde 503). El ingreso queda disponible para que el superadmin pueda entrar.
        </p>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" name="bloqueado" value="1" checked={bloqueado} onChange={(x) => setBloqueado(x.target.checked)} className="accent-terracota" />
          Sistema bloqueado
        </label>
        <label className="block"><span className="rotulo">Título del mensaje</span><input name="titulo_bloqueo" defaultValue={e.titulo_bloqueo} maxLength={200} className="campo mt-1" /></label>
        <label className="block"><span className="rotulo">Mensaje</span><textarea name="mensaje_bloqueo" defaultValue={e.mensaje_bloqueo} maxLength={2000} rows={3} className="campo mt-1" /></label>
      </section>

      <section className="space-y-4">
        <h2 className="cifra text-xl">Aviso global</h2>
        <p className="text-sm text-tinta-2">Una franja visible para todos los usuarios en la parte superior del panel.</p>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" name="aviso_activo" value="1" checked={aviso} onChange={(x) => setAviso(x.target.checked)} className="accent-verde" />
          Mostrar aviso
        </label>
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <label><span className="rotulo">Tipo</span>
            <select name="aviso_tipo" defaultValue={e.aviso_tipo} className="campo mt-1">
              <option value="info">Información</option>
              <option value="success">Éxito</option>
              <option value="warning">Advertencia</option>
              <option value="danger">Crítico</option>
            </select>
          </label>
          <label><span className="rotulo">Texto del aviso</span><input name="aviso_mensaje" defaultValue={e.aviso_mensaje} maxLength={500} className="campo mt-1" /></label>
        </div>
      </section>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}

      <div className="border-t-[1.5px] border-tinta pt-5">
        {cambiaBloqueo && bloqueado && confirmar ? (
          <div role="alertdialog" className="border-l-[3px] border-terracota bg-terracota-claro/60 p-3">
            <p className="text-sm">Todos los usuarios, excepto el superadmin, perderán el acceso de inmediato. ¿Continuar?</p>
            <div className="mt-3 flex gap-2">
              <button className="boton !bg-terracota" disabled={enviando}>Sí, bloquear</button>
              <button type="button" className="boton-sec" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          </div>
        ) : cambiaBloqueo && bloqueado ? (
          <button type="button" className="boton !bg-terracota" onClick={() => setConfirmar(true)}>Guardar y bloquear</button>
        ) : (
          <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar"}</button>
        )}
      </div>
    </form>
  );
}
