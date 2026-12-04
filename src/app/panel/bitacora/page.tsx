import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { fechaHoraBogota } from "@/lib/admin/comun";
import { Encabezado, Paginacion, Vacio } from "@/components/ui";
import { consultaBitacora, leerFiltros, type FilaLog } from "./consulta";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Bitácora" };
const POR_PAGINA = 100;

export default async function Bitacora({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirUsuario("admin");
  const sp = await searchParams;
  const f = leerFiltros(sp);
  const pagina = Math.max(1, Number(sp.pagina) || 1);

  const [{ data, count, error }, usuariosR] = await Promise.all([
    consultaBitacora(f, true).range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    db().from("usuarios").select("usuario").order("usuario"),
  ]);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as FilaLog[];
  const usuarios = (ok(usuariosR) as { usuario: string }[]).map((u) => u.usuario);
  const modulos = ["Clientes", "configuración", "Créditos", "Lineas de Credito", "Pagadurias", "Pagos", "Respaldos", "Roles", "Sistema", "Solicitudes", "Terceros", "usuarios", "Usuarios"];
  const base = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <Encabezado
        rotulo="Administración"
        titulo="Bitácora"
        acciones={
          <>
            <a href={`/panel/bitacora/exportar?${new URLSearchParams({ ...Object.fromEntries(base), formato: "xlsx" })}`} className="boton-sec">Excel</a>
            <a href={`/panel/bitacora/exportar?${new URLSearchParams({ ...Object.fromEntries(base), formato: "pdf" })}`} className="boton-sec" target="_blank" rel="noreferrer">PDF</a>
          </>
        }
      >
        Registro de las acciones realizadas en el sistema (hora de Colombia).
      </Encabezado>

      <Form action="/panel/bitacora" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <label><span className="rotulo">Usuario</span>
          <select name="usuario" defaultValue={f.usuario ?? ""} className="campo mt-1"><option value="">Todos</option>{usuarios.map((u) => <option key={u}>{u}</option>)}</select>
        </label>
        <label><span className="rotulo">Módulo</span>
          <select name="modulo" defaultValue={f.modulo ?? ""} className="campo mt-1"><option value="">Todos</option>{modulos.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <label><span className="rotulo">Desde</span><input type="date" name="desde" defaultValue={f.desde} className="campo mt-1" /></label>
        <label><span className="rotulo">Hasta</span><input type="date" name="hasta" defaultValue={f.hasta} className="campo mt-1" /></label>
        <BotonFiltrar>Filtrar</BotonFiltrar>
      </Form>

      {filas.length === 0 ? (
        <Vacio>No hay registros con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Módulo</th><th>Acción</th><th>Detalle</th></tr></thead>
            <tbody>
              {filas.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-xs">{fechaHoraBogota(l.fecha)}</td>
                  <td className="text-sm">{l.usuario}</td>
                  <td className="text-sm">{l.modulo}</td>
                  <td className="text-sm">{l.accion}</td>
                  <td className="text-xs text-tinta-2">{l.extra}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={pagina} total={count ?? 0} porPagina={POR_PAGINA} base={base} />
    </>
  );
}
