import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { activa, CLAVES_PERMISOS } from "@/lib/admin/permisos-ui";
import { Aviso, Encabezado } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { FormularioRol } from "../FormularioRol";
import { eliminarRol } from "../acciones";

export const metadata: Metadata = { title: "Rol" };

export default async function EditarRol({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ creado?: string }> }) {
  await exigirUsuario("admin");
  const id = Number((await params).id);
  const { creado } = await searchParams;
  if (!Number.isInteger(id)) notFound();

  const [rolR, usoR] = await Promise.all([
    db().from("roles").select("*").eq("id", id).maybeSingle(),
    db().from("usuarios_roles").select("usuario").eq("rol", id),
  ]);
  const rol = ok(rolR) as Record<string, unknown> | null;
  if (!rol) notFound();
  const usuarios = (ok(usoR) as { usuario: string }[]).map((u) => u.usuario);
  const marcados = CLAVES_PERMISOS.filter((c) => activa(rol[c]));

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/roles" className="enlace">← Roles</Link></p>
      <Encabezado rotulo="Administración · Rol" titulo={String(rol.nombre)}>
        {usuarios.length ? `Asignado a: ${usuarios.join(", ")}` : "Sin usuarios asignados"}
      </Encabezado>
      {creado && <div className="mb-8"><Aviso tono="verde">Rol insertado correctamente.</Aviso></div>}
      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_18rem]">
        <FormularioRol id={id} nombre={String(rol.nombre)} marcados={marcados} />
        {id !== 9 && usuarios.length === 0 && (
          <aside className="border border-filete p-5 xl:self-start">
            <p className="mb-3 text-xs text-tinta-3">Solo se eliminan roles que no tienen usuarios asignados.</p>
            <BotonAccion accion={eliminarRol.bind(null, id)} etiqueta="Eliminar rol" variante="peligro" confirmar={`¿Eliminar el rol «${String(rol.nombre)}»?`} />
          </aside>
        )}
      </div>
    </>
  );
}
