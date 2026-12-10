"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { correoValido, type EstadoForm, mensajeError, texto, TIPOS_DOCUMENTO } from "@/lib/maestros/campos";
import { rutaClave } from "@/lib/maestros/consultas";

async function guardar(nuevo: boolean, form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario(nuevo ? "pagaduria_nuevo" : "pagaduria_edicion");
  const tipo = texto(form, "tipo", 50);
  const id = texto(form, "id", 50).replace(/[^\dA-Za-z-]/g, "");
  const nombre = texto(form, "nombre", 500);
  const email = texto(form, "email", 50);
  const lineas = form.getAll("lineas").map(Number).filter((n) => Number.isInteger(n) && n > 0);

  if (!(tipo in TIPOS_DOCUMENTO)) return { error: "Seleccione el tipo de documento." };
  if (!id) return { error: "Escriba la identificación de la pagaduría." };
  if (!nombre) return { error: "El nombre es obligatorio" };
  if (!correoValido(email)) return { error: "El correo electrónico no es válido" };
  const plazoTexto = texto(form, "dias_gracia_mora", 10);
  const plazo = plazoTexto === "" ? null : Number(plazoTexto);
  if (plazo !== null && !(Number.isInteger(plazo) && plazo >= 1 && plazo <= 365)) {
    return { error: "El plazo de mora debe ser un número entero de días entre 1 y 365, o quedar vacío." };
  }

  const { error } = await db().rpc("guardar_pagaduria", {
    p_nuevo: nuevo,
    p_tipo: tipo,
    p_id: id,
    p_nombre: nombre,
    p_direccion: texto(form, "direccion", 250),
    p_telefono: texto(form, "telefono", 50),
    p_email: email,
    p_ciudad: texto(form, "ciudad", 250),
    p_activo: texto(form, "activo") === "0" ? 0 : 1,
    p_lineas: lineas,
    p_usuario: u.usuario,
    p_dias_gracia_mora: plazo,
  });
  if (error) return { error: mensajeError(error) };

  revalidatePath("/panel/pagadurias");
  if (nuevo) redirect(`${rutaClave("/panel/pagadurias", tipo, id)}?ok=1`);
  return { ok: true, mensaje: "La pagaduría ha sido modificada exitosamente" };
}

export async function crearPagaduria(_prev: EstadoForm, form: FormData) {
  return guardar(true, form);
}

export async function modificarPagaduria(_prev: EstadoForm, form: FormData) {
  return guardar(false, form);
}

export async function eliminarPagaduria(tipo: string, id: string, _prev: EstadoForm, _form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario("pagaduria_eliminacion");
  const { error } = await db().rpc("eliminar_pagaduria", { p_tipo: tipo, p_id: id, p_usuario: u.usuario });
  if (error) return { error: mensajeError(error) };
  revalidatePath("/panel/pagadurias");
  redirect(`/panel/pagadurias?ok=${encodeURIComponent("La pagaduría ha sido eliminada exitosamente")}`);
}
