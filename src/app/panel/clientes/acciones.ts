"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db } from "@/lib/db";
import { celdaAFecha, celdaANumero, leerExcel } from "@/lib/excel";
import { correoValido, type EstadoForm, fechaOpcional, mensajeError, numero, texto } from "@/lib/maestros/campos";
import { partirClave } from "@/lib/maestros/consultas";

function datosCliente(form: FormData) {
  const pagaduria = partirClave(texto(form, "pagaduria", 120));
  return {
    id: texto(form, "id", 50).replace(/[^\dA-Za-z-]/g, ""),
    nombre: texto(form, "nombre", 500).toUpperCase(),
    direccion: texto(form, "direccion", 500),
    telefono: texto(form, "telefono", 50),
    email: texto(form, "email", 120),
    pagaduria,
    cargo: texto(form, "cargo", 250),
    ingreso: numero(form, "ingreso_promedio"),
    fecha: fechaOpcional(form, "fecha_ingreso"),
    retirado: texto(form, "retirado") === "1" ? 1 : 0,
  };
}

function validar(d: ReturnType<typeof datosCliente>): string | null {
  if (!d.id) return "Escriba la cédula del cliente.";
  if (!d.nombre) return "Escriba el nombre del cliente.";
  if (!d.pagaduria) return "Seleccione la pagaduría.";
  if (!d.cargo) return "Escriba el cargo.";
  if (!Number.isFinite(d.ingreso) || d.ingreso < 0) return "El ingreso promedio debe ser un número mayor o igual a cero.";
  if (!correoValido(d.email)) return "El correo electrónico no es válido.";
  return null;
}

async function guardar(nuevo: boolean, form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario(nuevo ? "cliente_nuevo" : "cliente_edicion");
  let d: ReturnType<typeof datosCliente>;
  try {
    d = datosCliente(form);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const invalido = validar(d);
  if (invalido) return { error: invalido };

  const { error } = await db().rpc("guardar_cliente", {
    p_nuevo: nuevo,
    p_tipo: "CC",
    p_id: d.id,
    p_nombre: d.nombre,
    p_direccion: d.direccion,
    p_telefono: d.telefono,
    p_email: d.email,
    p_tipo_pagaduria: d.pagaduria!.tipo,
    p_id_pagaduria: d.pagaduria!.id,
    p_cargo: d.cargo,
    p_ingreso: d.ingreso,
    p_fecha_ingreso: d.fecha,
    p_retirado: d.retirado,
    p_usuario: u.usuario,
  });
  if (error) return { error: mensajeError(error) };

  revalidatePath("/panel/clientes");
  if (nuevo) redirect(`/panel/clientes?ok=${encodeURIComponent("El cliente ha sido insertado exitosamente")}`);
  return { ok: true, mensaje: "El cliente ha sido modificado exitosamente" };
}

export async function crearCliente(_prev: EstadoForm, form: FormData) {
  return guardar(true, form);
}

export async function modificarCliente(_prev: EstadoForm, form: FormData) {
  return guardar(false, form);
}

export async function eliminarCliente(tipo: string, id: string, _prev: EstadoForm, _form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario("cliente_eliminacion");
  const { error } = await db().rpc("eliminar_cliente", { p_tipo: tipo, p_id: id, p_usuario: u.usuario });
  if (error) return { error: mensajeError(error) };
  revalidatePath("/panel/clientes");
  redirect(`/panel/clientes?ok=${encodeURIComponent("El cliente ha sido eliminado exitosamente")}`);
}

export interface EstadoImportacion extends EstadoForm {
  total?: number;
  importados?: number;
  errores?: { fila: number; mensaje: string }[];
}

/** Columnas exactas de la plantilla clientes.xlsx del sistema original. */
const COLUMNAS = ["CEDULA", "NOMBRE", "CARGO", "INGRESO PROMEDIO", "FECHA INGRESO", "RETIRADO (SI/NO)"] as const;

/**
 * Importación masiva (ClientesModelo::importar): crea o actualiza tercero y cliente
 * para la pagaduría elegida. Cada fila se valida por separado; las inválidas se reportan.
 */
export async function importarClientes(_prev: EstadoImportacion, form: FormData): Promise<EstadoImportacion> {
  const u = await exigirUsuario("cliente_nuevo");
  const pagaduria = partirClave(texto(form, "pagaduria", 120));
  if (!pagaduria) return { error: "Seleccione la pagaduría a la que pertenecen los clientes." };

  let hoja: Awaited<ReturnType<typeof leerExcel>>;
  try {
    hoja = await leerExcel(form.get("archivo") as File, 3.5 * 1024 * 1024); // Vercel: 4,5 MB por petición
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (hoja.filas.length === 0) return { error: "El libro de excel no tiene datos" };

  const enc = hoja.encabezados.map((h) => h.toUpperCase().trim());
  const pos: Record<string, number> = {};
  for (const c of COLUMNAS) {
    const i = enc.indexOf(c);
    if (i < 0) {
      const nombre = c === "CEDULA" ? "Cédula" : c === "RETIRADO (SI/NO)" ? "Retirado" : c[0] + c.slice(1).toLowerCase();
      return { error: `La columna ${nombre} no está en el libro de Excel` };
    }
    pos[c] = i;
  }

  const errores: { fila: number; mensaje: string }[] = [];
  const filas: Record<string, string | number>[] = [];
  hoja.filas.forEach((f, i) => {
    const fila = i + 2;
    const t = (c: (typeof COLUMNAS)[number]) => {
      const v = f[pos[c]];
      return v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
    };
    const cedula = t("CEDULA").replace(/\.0$/, "").replace(/[^\dA-Za-z-]/g, "");
    if (!cedula) return errores.push({ fila, mensaje: "Falta la Cédula" });
    const nombre = t("NOMBRE").toUpperCase();
    if (!nombre) return errores.push({ fila, mensaje: "Falta el Nombre" });
    const cargo = t("CARGO");
    if (!cargo) return errores.push({ fila, mensaje: "Falta el Cargo" });
    const ingreso = celdaANumero(f[pos["INGRESO PROMEDIO"]]);
    if (!Number.isFinite(ingreso)) return errores.push({ fila, mensaje: "Falta el Ingreso Promedio" });
    const retiradoTxt = t("RETIRADO (SI/NO)").toUpperCase();
    if (!retiradoTxt) return errores.push({ fila, mensaje: "Falta el Retirado" });
    const crudaFecha = f[pos["FECHA INGRESO"]];
    const fecha = crudaFecha === null || crudaFecha === "" ? "" : celdaAFecha(crudaFecha);
    if (fecha === null) return errores.push({ fila, mensaje: "Falta la Fecha de ingreso" });
    filas.push({ fila, cedula, nombre, cargo, ingreso, fecha, retirado: retiradoTxt === "SI" || retiradoTxt === "1" ? 1 : 0 });
  });

  let importados = 0;
  if (filas.length > 0) {
    const { data, error } = await db().rpc("importar_clientes", {
      p_tipo_pagaduria: pagaduria.tipo,
      p_id_pagaduria: pagaduria.id,
      p_filas: filas,
      p_usuario: u.usuario,
    });
    if (error) return { error: mensajeError(error) };
    const r = data as { importados: number; errores: { fila: number; mensaje: string }[] };
    importados = r.importados;
    errores.push(...r.errores);
  }
  errores.sort((a, b) => a.fila - b.fila);
  revalidatePath("/panel/clientes");

  const total = hoja.filas.length;
  return {
    ok: errores.length === 0,
    total,
    importados,
    errores,
    mensaje: `Se importaron ${importados} de ${total} a la base de datos${errores.length ? " con errores" : ""}`,
  };
}
