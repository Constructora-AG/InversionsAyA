import { usuarioActual } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { obtenerEmpresa } from "@/lib/empresa";
import { responderPdf } from "@/lib/pdf/base";
import { ComprobantePago } from "@/lib/documentos/pdfs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u || !(u.puede("pago_ver") || u.puede("credito_ver"))) return new Response("Sin permisos.", { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Pago no válido.", { status: 400 });
  const p = ok(await db().from("v_pagos").select("*").eq("id", id).maybeSingle());
  if (!p || p.periodo < 1) return new Response("Pago no encontrado.", { status: 404 });
  const c = ok(await db().from("v_creditos").select("linea").eq("consecutivo", p.credito).maybeSingle());
  const empresa = await obtenerEmpresa();
  return responderPdf(<ComprobantePago empresa={empresa} usuario={u.nombre || u.usuario} d={{ ...p, linea: c?.linea ?? "" }} />, `Comprobante_Pago_${id}.pdf`);
}
