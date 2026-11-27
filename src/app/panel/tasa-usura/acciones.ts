"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/auth/usuario";
import { guardarLog } from "@/lib/empresa";
import { capearLineas, guardarUsura, obtenerInfoUsura, obtenerUsuraDeWeb, tasaTexto } from "@/lib/usura";
import type { EstadoAccion } from "@/components/BotonAccion";

const aTasa = (v: FormDataEntryValue | null) => Number(String(v ?? "").trim().replace(",", "."));

export async function actualizarDesdeWeb(_prev: EstadoAccion, _form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  const tasa = await obtenerUsuraDeWeb();
  if (tasa <= 0) return { error: "No se pudo obtener la tasa de la web. Se mantiene la última conocida." };
  await guardarUsura(tasa, "web");
  await guardarLog(u.usuario, "Tasa de usura", `Tasa de usura actualizada desde la web: ${tasaTexto(tasa)}`);
  revalidatePath("/panel/tasa-usura");
  return { ok: true, mensaje: `Tasa de usura actualizada: ${tasaTexto(tasa)}` };
}

export async function guardarManual(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  const tasa = aTasa(form.get("tasa"));
  if (!Number.isFinite(tasa) || tasa <= 0 || tasa > 100) return { error: "La tasa debe ser un valor entre 0 y 100" };
  await guardarUsura(tasa, "manual");
  await guardarLog(u.usuario, "Tasa de usura", `Tasa de usura guardada manualmente: ${tasaTexto(tasa)}`);
  revalidatePath("/panel/tasa-usura");
  return { ok: true, mensaje: `Tasa guardada: ${tasaTexto(tasa)}` };
}

export async function capear(_prev: EstadoAccion, form: FormData): Promise<EstadoAccion> {
  const u = await exigirUsuario("admin");
  let tasa = aTasa(form.get("tasa"));
  if (!Number.isFinite(tasa) || tasa <= 0) tasa = (await obtenerInfoUsura()).tasa;
  if (tasa <= 0 || tasa > 100) return { error: "Ingrese una tasa válida entre 0.01 y 100 (o guárdela primero)." };
  const r = await capearLineas(tasa);
  await guardarLog(u.usuario, "Tasa de usura", `Interés de las líneas de crédito fijado en ${tasaTexto(tasa)} (${r.actualizadas} de ${r.total})`);
  revalidatePath("/panel/tasa-usura");
  const mensaje =
    r.total === 0 ? "No hay líneas de crédito registradas."
    : r.actualizadas === 0 ? `Las ${r.total} línea(s) de crédito ya estaban en ${tasaTexto(tasa)}. No hubo cambios.`
    : `${r.actualizadas} de ${r.total} línea(s) de crédito quedaron en ${tasaTexto(tasa)}.`;
  return { ok: true, mensaje };
}
