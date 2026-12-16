"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { correoValido, type EstadoForm, mensajeError, texto, TIPOS_DOCUMENTO } from "@/lib/maestros/campos";
import { esRolTercero, type RolTercero } from "@/lib/maestros/terceros";

async function esCliente(tipo: string, id: string): Promise<boolean> {
  return ok(await db().from("clientes").select("id").eq("tipo", tipo).eq("id", id).maybeSingle()) !== null;
}

async function guardar(rol: RolTercero, nuevo: boolean, form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario(nuevo ? "tercero_nuevo" : "tercero_edicion");
  if (!esRolTercero(rol)) return { error: "Tipo de tercero no válido" };
  const tipo = texto(form, "tipo", 50);
  const id = texto(form, "id", 50).replace(/[^\dA-Za-z-]/g, "");
  const nombre = texto(form, "nombre", 500);
  const email = texto(form, "email", 120);
  if (!(tipo in TIPOS_DOCUMENTO)) return { error: "Seleccione el tipo de documento." };
  if (!id) return { error: "Escriba la identificación." };
  if (!nombre) return { error: "Escriba el nombre." };
  if (!correoValido(email)) return { error: "El correo electrónico no es válido." };

  // Los datos de la persona se comparten con los clientes: tocarlos, también al crear, exige ese permiso.
  if (!u.puede("cliente_edicion") && (await esCliente(tipo, id))) {
    return { error: "Esta persona también es cliente. Para registrarla o cambiar sus datos se necesita el permiso de editar clientes." };
  }

  const { error } = await db().rpc("guardar_tercero", {
    p_rol: rol,
    p_nuevo: nuevo,
    p_tipo: tipo,
    p_id: id,
    p_nombre: nombre,
    p_direccion: texto(form, "direccion", 500),
    p_telefono: texto(form, "telefono", 50),
    p_email: email,
    p_activo: texto(form, "activo") === "0" ? 0 : 1,
    p_usuario: u.usuario,
  });
  if (error) return { error: mensajeError(error) };

  revalidatePath("/panel/terceros");
  if (nuevo) redirect(`/panel/terceros?rol=${rol}&ok=${encodeURIComponent("El tercero ha sido insertado exitosamente")}`);
  return { ok: true, mensaje: "El tercero ha sido modificado exitosamente" };
}

export async function crearTercero(rol: RolTercero, _prev: EstadoForm, form: FormData) {
  return guardar(rol, true, form);
}

export async function modificarTercero(rol: RolTercero, _prev: EstadoForm, form: FormData) {
  return guardar(rol, false, form);
}

export async function eliminarTercero(rol: RolTercero, tipo: string, id: string, _prev: EstadoForm, _form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario("tercero_eliminacion");
  if (!esRolTercero(rol)) return { error: "Tipo de tercero no válido" };
  const { error } = await db().rpc("eliminar_tercero", { p_rol: rol, p_tipo: tipo, p_id: id, p_usuario: u.usuario });
  if (error) return { error: mensajeError(error) };
  revalidatePath("/panel/terceros");
  redirect(`/panel/terceros?rol=${rol}&ok=${encodeURIComponent("El tercero ha sido eliminado exitosamente")}`);
}
