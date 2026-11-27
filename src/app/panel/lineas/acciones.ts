"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { entero, type EstadoForm, mensajeError, numero, texto } from "@/lib/maestros/campos";

/** Validaciones de lineas_creditos_nuevo.js / _edicion.js, ahora en el servidor. */
function leer(form: FormData) {
  const d = {
    nombre: texto(form, "nombre", 256),
    interes: numero(form, "interes"),
    fianza: numero(form, "fianza"),
    corretaje: numero(form, "corretaje"),
    seguro: numero(form, "seguro"),
    cobro: entero(form, "cobro_seguro"),
    minimo: numero(form, "minimo_prestamo"),
    maximo: numero(form, "maximo_prestamo"),
    plazoMin: entero(form, "plazo_minimo"),
    plazoMax: entero(form, "plazo_maximo"),
    periodicidad: entero(form, "periodicidad"),
    directo: entero(form, "directo"),
    corretajeAnual: entero(form, "corretaje_anual"),
  };
  let error: string | null = null;
  if (!d.nombre) error = "Debes escribir el nombre de la línea de crédito";
  else if (!(d.plazoMin > 0)) error = "El plazo mínimo es obligatorio y debe ser mayor a 0";
  else if (!(d.plazoMax > 0)) error = "El plazo máximo es obligatorio y debe ser mayor a 0";
  else if (d.plazoMin > d.plazoMax) error = "El plazo mínimo no puede ser mayor que el plazo máximo";
  else if (!(d.minimo > 0)) error = "El mínimo préstamo es obligatorio y debe ser mayor a 0";
  else if (!(d.maximo > 0)) error = "El máximo préstamo es obligatorio y debe ser mayor a 0";
  else if (d.maximo < d.minimo) error = "El máximo préstamo no puede ser menor que el mínimo préstamo";
  else if (!Number.isFinite(d.interes)) error = "El interés es obligatorio";
  else if (!Number.isFinite(d.fianza)) error = "La fianza es obligatoria";
  else if (!Number.isFinite(d.corretaje)) error = "El corretaje es obligatorio";
  else if (!Number.isFinite(d.seguro)) error = "El seguro es obligatorio";
  else if (d.interes < 0) error = "El interés no puede ser negativo";
  else if (d.fianza < 0) error = "La fianza no puede ser negativa";
  else if (d.corretaje < 0) error = "El corretaje no puede ser negativo";
  else if (d.seguro < 0) error = "El seguro no puede ser negativo";
  else if (d.fianza >= 100) error = "La fianza debe ser menor al 100 %";
  else if (![0, 1, 2].includes(d.cobro)) error = "Seleccione cómo se cobra el seguro";
  else if (![0, 1].includes(d.periodicidad)) error = "Seleccione la periodicidad";
  else if (![0, 1].includes(d.directo)) error = "Seleccione el tipo de pago";
  else if (![0, 1].includes(d.corretajeAnual)) error = "Indique si el corretaje es anual";
  return { d, error };
}

async function guardar(id: number | null, form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario(id === null ? "linea_credito_nuevo" : "linea_credito_edicion");
  const { d, error } = leer(form);
  if (error) return { error };

  const { data, error: e } = await db().rpc("guardar_linea", {
    p_id: id,
    p_nombre: d.nombre,
    p_fianza: d.fianza,
    p_corretaje: d.corretaje,
    p_interes: d.interes,
    p_seguro: d.seguro,
    p_cobro_seguro: d.cobro,
    p_minimo: d.minimo,
    p_maximo: d.maximo,
    p_plazo_min: d.plazoMin,
    p_plazo_max: d.plazoMax,
    p_periodicidad: d.periodicidad,
    p_directo: d.directo,
    p_corretaje_anual: d.corretajeAnual,
    p_usuario: u.usuario,
  });
  if (e) return { error: mensajeError(e) };

  revalidatePath("/panel/lineas");
  if (id === null) redirect(`/panel/lineas/${data}?ok=1`);
  return { ok: true, mensaje: `La línea de crédito ${d.nombre} ha sido modificada exitosamente` };
}

export async function crearLinea(_prev: EstadoForm, form: FormData) {
  return guardar(null, form);
}

export async function modificarLinea(id: number, _prev: EstadoForm, form: FormData) {
  return guardar(id, form);
}

export async function eliminarLinea(id: number, _prev: EstadoForm, _form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario("linea_credito_eliminacion");
  const { error } = await db().rpc("eliminar_linea", { p_id: id, p_usuario: u.usuario });
  if (error) return { error: mensajeError(error) };
  revalidatePath("/panel/lineas");
  redirect(`/panel/lineas?ok=${encodeURIComponent(`La línea de crédito ${id} ha sido eliminada exitosamente`)}`);
}
