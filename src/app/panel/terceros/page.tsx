import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { esRolTercero, ROLES_TERCERO, type RolTercero } from "@/lib/maestros/terceros";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Terceros" };

interface Tercero {
  tipo: string; id: string; activo: number;
  terceros: { nombre: string; direccion: string; telefono: string; email: string } | null;
}

export default async function Terceros({ searchParams }: { searchParams: Promise<{ rol?: string; q?: string; ok?: string }> }) {
  const u = await exigirUsuario("tercero_ver");
  const sp = await searchParams;
  const rol: RolTercero = esRolTercero(sp.rol) ? sp.rol : "corretaje";
  const q = (sp.q ?? "").trim().toLowerCase();
  const info = ROLES_TERCERO[rol];

  const todos = ok(await db().from(`terceros_${rol}`).select("tipo, id, activo, terceros(nombre, direccion, telefono, email)")) as Tercero[];
  const filas = todos
    .filter((t) => !q || t.id.toLowerCase().includes(q) || (t.terceros?.nombre ?? "").toLowerCase().includes(q))
    .sort((a, b) => (a.terceros?.nombre ?? "").localeCompare(b.terceros?.nombre ?? "", "es"));

  return (
    <>
      <Encabezado
        rotulo="Maestros"
        titulo="Terceros"
        acciones={
          <>
            <a href={`/panel/terceros/exportar?rol=${rol}&formato=xlsx`} download className="boton-sec">Excel</a>
            <a href={`/panel/terceros/exportar?rol=${rol}&formato=pdf`} target="_blank" rel="noopener" className="boton-sec">PDF</a>
            {u.puede("tercero_nuevo") && <Link href={`/panel/terceros/nuevo?rol=${rol}`} className="boton">Nuevo tercero</Link>}
          </>
        }
      >
        Corredores, fiadores y aseguradoras que participan en las solicitudes.
      </Encabezado>

      {sp.ok && <div className="mb-6"><Aviso tono="verde">{sp.ok}</Aviso></div>}

      <nav aria-label="Tipo de tercero" className="mb-6 flex flex-wrap gap-1 border-b border-filete">
        {(Object.keys(ROLES_TERCERO) as RolTercero[]).map((r) => (
          <Link
            key={r}
            href={`?rol=${r}`}
            aria-current={r === rol ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${r === rol ? "border-verde font-semibold" : "border-transparent text-tinta-3 hover:text-tinta"}`}
          >
            {ROLES_TERCERO[r].nombre}
          </Link>
        ))}
      </nav>

      <Form action="/panel/terceros" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <input type="hidden" name="rol" value={rol} />
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar en {info.plural.toLowerCase()}</span>
          <input name="q" defaultValue={sp.q} placeholder="Nombre o identificación" className="campo mt-1" />
        </label>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      <p className="mb-4 text-xs text-tinta-3">{info.descripcion}</p>

      {filas.length === 0 ? (
        <Vacio>No hay terceros de {info.nombre.toLowerCase()} con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Tercero</th>
                <th>Teléfono</th>
                <th>Correo</th>
                <th>Dirección</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((t) => (
                <tr key={`${t.tipo}-${t.id}`}>
                  <td>
                    <Link href={`/panel/terceros/${rol}/${encodeURIComponent(t.tipo)}/${encodeURIComponent(t.id)}`} className="hover:underline">
                      {t.terceros?.nombre ?? t.id}
                    </Link>
                    <span className="block text-xs text-tinta-3">{t.tipo} {t.id}</span>
                  </td>
                  <td className="text-sm">{t.terceros?.telefono && t.terceros.telefono !== "0" ? t.terceros.telefono : "—"}</td>
                  <td className="text-sm">{t.terceros?.email || "—"}</td>
                  <td className="text-sm">{t.terceros?.direccion || "—"}</td>
                  <td>{Number(t.activo) === 1 ? <Sello tono="verde">Activo</Sello> : <Sello tono="gris">Inactivo</Sello>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
