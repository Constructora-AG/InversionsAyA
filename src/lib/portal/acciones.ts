"use server";

import { randomUUID } from "node:crypto";
import { db, ok } from "@/lib/db";
import { enviarCorreo, esc, configSmtp } from "@/lib/correo";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { estadoSistema } from "@/lib/bloqueo";
import { catalogoPortal } from "./datos";
import { cedulaValida, claveDe, dentroDelLimite, nombreCoincide, registrarIntento } from "./seguridad";

const BUCKET = "solicitudes-portal";
const MAX_ARCHIVOS = 5;
const MAX_BYTES = 1.5 * 1024 * 1024;
const CARPETA_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** El mismo para cualquier dato que no coincida: no dice si la cédula es de un cliente. */
const MSJ_NO_ENCONTRADO =
  "No pudimos confirmar tus datos. Revisa la cédula, la empresa, y tu primer nombre y primer apellido; si el problema sigue, escríbenos.";
const MSJ_LIMITE = "Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.";

/** Cliente de la empresa con esa cédula Y ese nombre; null si algo no coincide. */
async function clienteEnPagaduria(clave: string, cedula: string, nombre: string) {
  const [tipo, id] = clave.split("|");
  if (!tipo || !id || !cedulaValida(cedula)) return null;
  // Además del límite por conexión: desde muchas conexiones tampoco se puede adivinar el nombre de una cédula.
  if ((await registrarIntento(claveDe(cedula), "cedula", 15, 60 * 60)) === false) return null;
  const c = ok(
    await db()
      .from("clientes")
      .select("id, terceros(nombre)")
      .eq("tipo", "CC")
      .eq("id", cedula)
      .eq("tipo_pagaduria", tipo)
      .eq("id_pagaduria", id)
      .maybeSingle(),
  ) as { id: string; terceros: { nombre: string } | null } | null;
  return c && nombreCoincide(nombre, c.terceros?.nombre ?? "") ? { id: c.id, nombre: c.terceros?.nombre ?? "" } : null;
}

export type ResultadoVerificacion = { ok: true } | { ok: false; mensaje: string };

/** Paso "Verificar datos": confirma que la cédula y el nombre son de alguien de la empresa elegida. No devuelve datos. */
export async function verificarCliente(clavePagaduria: string, cedula: string, nombre: string): Promise<ResultadoVerificacion> {
  const c = String(cedula ?? "").replace(/\D/g, "");
  const n = String(nombre ?? "").trim().slice(0, 120);
  if (!cedulaValida(c)) return { ok: false, mensaje: "Escribe tu número de cédula, solo dígitos." };
  if (n.split(/\s+/).length < 2) return { ok: false, mensaje: "Escribe tu nombre y tu apellido." };
  if (!(await dentroDelLimite("verificar", 12, 15 * 60))) return { ok: false, mensaje: MSJ_LIMITE };
  const cliente = await clienteEnPagaduria(String(clavePagaduria ?? ""), c, n);
  return cliente ? { ok: true } : { ok: false, mensaje: MSJ_NO_ENCONTRADO };
}

export type ResultadoSubida =
  | { ok: true; carpeta: string; destinos: { ruta: string; url: string }[] }
  | { ok: false; mensaje: string };

/**
 * Prepara URLs firmadas para que el navegador suba los PDF directamente al
 * almacenamiento privado (evita el límite de tamaño de las funciones del servidor).
 */
export async function prepararSubida(tamanos: number[]): Promise<ResultadoSubida> {
  if (tamanos.length === 0) return { ok: false, mensaje: "Adjunta al menos un documento en PDF." };
  if (tamanos.length > MAX_ARCHIVOS) return { ok: false, mensaje: `Puedes adjuntar hasta ${MAX_ARCHIVOS} archivos.` };
  if (tamanos.some((t) => !(t > 0) || t > MAX_BYTES)) return { ok: false, mensaje: "Cada PDF debe pesar máximo 1,5 MB." };
  if (!(await dentroDelLimite("subida", 10, 60 * 60))) return { ok: false, mensaje: MSJ_LIMITE };

  await limpiarSubidasViejas();

  const carpeta = randomUUID();
  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  const destinos: { ruta: string; url: string }[] = [];
  for (let i = 0; i < tamanos.length; i++) {
    const ruta = `${carpeta}/${i + 1}.pdf`;
    const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(ruta);
    if (error || !data) return { ok: false, mensaje: "No pudimos preparar la subida de archivos. Intenta de nuevo." };
    destinos.push({ ruta, url: `${base}/storage/v1/object/upload/sign/${BUCKET}/${ruta}?token=${encodeURIComponent(data.token)}` });
  }
  return { ok: true, carpeta, destinos };
}

async function limpiarSubidasViejas() {
  try {
    const { data } = await db().rpc("portal_subidas_viejas");
    const nombres = (data as { name: string }[] | null)?.map((r) => r.name) ?? [];
    if (nombres.length) await db().storage.from(BUCKET).remove(nombres);
  } catch {
    /* limpieza oportunista: no bloquea */
  }
}

export interface DatosSolicitud {
  pagaduria: string;
  linea: number;
  cedula: string;
  /** Nombre y apellido que escribió la persona. */
  nombre: string;
  monto: number;
  plazo: number;
  carpeta: string;
  archivos: string[];
  /** Campo trampa: debe llegar vacío. */
  sitio_web?: string;
}

export type ResultadoSolicitud = { ok: true; mensaje: string } | { ok: false; mensaje: string };

export async function enviarSolicitud(d: DatosSolicitud): Promise<ResultadoSolicitud> {
  const sistema = await estadoSistema();
  if (sistema.bloqueado) {
    return { ok: false, mensaje: sistema.mensaje_bloqueo || "Por ahora no estamos recibiendo solicitudes en línea. Intenta más tarde." };
  }
  // Bot: responde como si todo hubiera salido bien, sin enviar nada.
  if (d.sitio_web) return { ok: true, mensaje: "Recibimos tu solicitud." };
  const cedula = String(d.cedula ?? "").replace(/\D/g, "");
  const monto = Math.round(Number(d.monto));
  const plazo = Number(d.plazo);

  const catalogo = await catalogoPortal();
  const pag = catalogo.find((p) => p.clave === d.pagaduria);
  const linea = pag?.lineas.find((l) => l.id === Number(d.linea));
  if (!pag || !linea) return { ok: false, mensaje: "Elige una empresa y una línea de crédito válidas." };
  if (!Number.isFinite(monto) || monto < linea.minimo_prestamo || monto > linea.maximo_prestamo) {
    return { ok: false, mensaje: `El monto debe estar entre $${linea.minimo_prestamo.toLocaleString("es-CO")} y $${linea.maximo_prestamo.toLocaleString("es-CO")}.` };
  }
  const unidad = linea.periodicidad === 0 ? "quincenas" : "meses";
  if (!Number.isInteger(plazo) || plazo < linea.plazo_minimo || plazo > linea.plazo_maximo) {
    return { ok: false, mensaje: `El plazo debe estar entre ${linea.plazo_minimo} y ${linea.plazo_maximo} ${unidad}.` };
  }

  // El límite de intentos va después de las validaciones simples (un formulario desactualizado no
  // gasta intentos) y antes de consultar la cédula (que no sirva para averiguar clientes).
  if (!(await dentroDelLimite("solicitar", 5, 60 * 60))) return { ok: false, mensaje: MSJ_LIMITE };

  const cliente = await clienteEnPagaduria(pag.clave, cedula, String(d.nombre ?? "").slice(0, 120));
  if (!cliente) return { ok: false, mensaje: MSJ_NO_ENCONTRADO };

  // Archivos: deben venir de la carpeta preparada para esta solicitud.
  if (!CARPETA_RE.test(d.carpeta ?? "")) return { ok: false, mensaje: "Adjunta tus documentos en PDF." };
  const rutas = [...new Set(d.archivos ?? [])];
  if (rutas.length === 0 || rutas.length > MAX_ARCHIVOS || rutas.some((r) => !new RegExp(`^${d.carpeta}/[1-5]\\.pdf$`).test(r))) {
    return { ok: false, mensaje: "Adjunta entre 1 y 5 documentos en PDF." };
  }

  const adjuntos: { nombre: string; contenido: Uint8Array; tipo: string }[] = [];
  for (const [i, ruta] of rutas.entries()) {
    const { data, error } = await db().storage.from(BUCKET).download(ruta);
    if (error || !data) {
      await db().storage.from(BUCKET).remove(rutas);
      return { ok: false, mensaje: "No pudimos leer uno de tus archivos. Vuelve a adjuntarlo." };
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    const esPdf = bytes.length > 4 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
    if (!esPdf || bytes.length > MAX_BYTES) {
      await db().storage.from(BUCKET).remove(rutas);
      return { ok: false, mensaje: `El archivo ${i + 1} no es un PDF válido de máximo 1,5 MB.` };
    }
    adjuntos.push({ nombre: `Solicitud_${cedula}_${i + 1}.pdf`, contenido: bytes, tipo: "application/pdf" });
  }

  const plan = generarPlan({
    monto, plazo, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza, seguro: linea.seguro,
    cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0, corretajeAnual: linea.corretaje_anual === 1,
  });

  const cop = (v: number) => `$${Math.round(v).toLocaleString("es-CO")}`;
  const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "long", timeStyle: "short" }).format(new Date());
  const filas: [string, string][] = [
    ["Identificación", `CC ${cedula}`],
    ["Nombre del cliente", cliente.nombre],
    ["Empresa (pagaduría)", pag.nombre],
    ["Línea de crédito", `${linea.nombre} (#${linea.id})`],
    ["Monto solicitado", cop(monto)],
    [`Plazo (${unidad})`, String(plazo)],
    ["Periodicidad", linea.periodicidad === 0 ? "Quincenal" : "Mensual"],
    ["Cuota estimada", cop(plan.valorCuota)],
    ["Valor estimado del pagaré", cop(plan.valorPagare)],
    ["Tasa efectiva anual", `${linea.interes.toLocaleString("es-CO")} %`],
    ["Documentos adjuntos", String(adjuntos.length)],
    ["Fecha de solicitud", fecha],
  ];
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#24221f;margin:0;padding:24px">
<h2 style="margin:0 0 4px">Nueva solicitud de crédito</h2>
<p style="margin:0 0 16px;color:#6b665c">Recibida desde el sitio web. Regístrala en el panel en <b>Solicitudes → Nueva solicitud</b>.</p>
<table cellpadding="8" style="border-collapse:collapse;min-width:420px">${filas
    .map(([k, v]) => `<tr><td style="border-bottom:1px solid #e3ddd0;color:#6b665c">${esc(k)}</td><td style="border-bottom:1px solid #e3ddd0"><b>${esc(v)}</b></td></tr>`)
    .join("")}</table>
<p style="margin-top:16px;font-size:12px;color:#8a8478">Valores estimados con las condiciones vigentes de la línea; la solicitud queda sujeta a estudio.</p>
</body></html>`;

  try {
    const smtp = await configSmtp();
    await enviarCorreo({ para: smtp.enviar_a || smtp.email, asunto: `Nueva solicitud de crédito · CC ${cedula}`, html, adjuntos });
  } catch (e) {
    console.error("portal enviarSolicitud correo", e instanceof Error ? e.message : e);
    return { ok: false, mensaje: "No pudimos enviar tu solicitud en este momento. Intenta de nuevo en unos minutos." };
  } finally {
    await db().storage.from(BUCKET).remove(rutas);
  }

  return { ok: true, mensaje: "Recibimos tu solicitud. Un asesor revisará tus documentos y te contactará." };
}
