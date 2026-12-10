import "server-only";
import { db, ok } from "@/lib/db";

/** Línea de crédito con lo necesario para simular (mismos campos que usa el motor). */
export interface LineaPortal {
  id: number;
  nombre: string;
  interes: number;
  corretaje: number;
  fianza: number;
  seguro: number;
  cobro_seguro: number;
  minimo_prestamo: number;
  maximo_prestamo: number;
  plazo_minimo: number;
  plazo_maximo: number;
  periodicidad: number;
  corretaje_anual: number;
}

export interface PagaduriaPortal {
  /** "tipo|id", igual que el valor del select del portal original. */
  clave: string;
  nombre: string;
  lineas: LineaPortal[];
}

const CAMPOS =
  "id,nombre,interes,corretaje,fianza,seguro,cobro_seguro,minimo_prestamo,maximo_prestamo,plazo_minimo,plazo_maximo,periodicidad,corretaje_anual";

const aLinea = (l: Record<string, unknown>): LineaPortal =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, k === "nombre" ? String(v) : Number(v)])) as unknown as LineaPortal;

/**
 * Política de la empresa para el sitio público (simulador y solicitud en línea): plazo máximo de
 * 24 quincenas, es decir un año (12 meses en las líneas mensuales). En el panel cada línea
 * conserva su propio plazo máximo.
 */
export const PLAZO_MAXIMO_PUBLICO = { quincenas: 24, meses: 12 } as const;

/** Tope de plazo del sitio público según la periodicidad (0 = quincenal). */
export const topeDePlazoPublico = (periodicidad: number) => (periodicidad === 0 ? PLAZO_MAXIMO_PUBLICO.quincenas : PLAZO_MAXIMO_PUBLICO.meses);

/**
 * Aplica el tope del sitio público. null si la línea no admite ningún plazo válido dentro del
 * tope: su plazo mínimo lo supera, o sus plazos están vacíos o invertidos en la base.
 */
export function conTopeDePlazo(l: LineaPortal): LineaPortal | null {
  const tope = topeDePlazoPublico(l.periodicidad);
  const maximo = Math.min(l.plazo_maximo, tope);
  if (!Number.isFinite(l.plazo_minimo) || !Number.isFinite(maximo) || l.plazo_minimo < 1 || maximo < l.plazo_minimo) return null;
  return { ...l, plazo_maximo: maximo };
}

/**
 * Pagadurías activas con sus líneas habilitadas (pagaduría → líneas, como el portal original),
 * con el plazo limitado por la política del sitio público. Lo usan el simulador y la validación
 * de la solicitud en línea, así que el tope también se aplica en el servidor.
 */
export async function catalogoPortal(): Promise<PagaduriaPortal[]> {
  const [pags, rel, lineas] = await Promise.all([
    db().from("pagadurias").select("tipo, id, nombre").eq("activo", 1).order("nombre"),
    db().from("pagadurias_lineas_credito").select("tipo_pagaduria, id_pagaduria, linea_credito"),
    db().from("lineas_creditos").select(CAMPOS).order("nombre"),
  ]);
  const ps = ok(pags) as { tipo: string; id: string; nombre: string }[];
  const rs = ok(rel) as { tipo_pagaduria: string; id_pagaduria: string; linea_credito: number }[];
  const ls = (ok(lineas) as Record<string, unknown>[]).map(aLinea).map(conTopeDePlazo).filter((l): l is LineaPortal => l !== null);
  const porId = new Map(ls.map((l) => [l.id, l]));

  return ps
    .map((p) => ({
      clave: `${p.tipo}|${p.id}`,
      nombre: p.nombre,
      lineas: rs
        .filter((r) => r.tipo_pagaduria === p.tipo && r.id_pagaduria === p.id)
        .map((r) => porId.get(Number(r.linea_credito)))
        .filter((l): l is LineaPortal => !!l)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .filter((p) => p.lineas.length > 0);
}

export interface ContactoPortal {
  nombre: string;
  nit: string;
  direccion: string;
  email: string;
  /** null si el teléfono configurado es un relleno (p. ej. 999999990000). */
  telefono: string | null;
}

export async function contactoPortal(): Promise<ContactoPortal> {
  const c = ok(await db().from("configuracion").select("nombre, nit, direccion, telefono, email").limit(1).maybeSingle()) as
    | { nombre: string; nit: string; direccion: string; telefono: string; email: string }
    | null;
  const tel = c?.telefono?.replace(/\D/g, "") ?? "";
  return {
    nombre: c?.nombre ?? "INVERSIONES Y SOLUCIONES A&A SAS",
    nit: c?.nit ?? "",
    direccion: c?.direccion ?? "",
    email: c?.email ?? "",
    telefono: tel && !/^(9+0*|0+)$/.test(tel) && tel.length >= 7 ? c!.telefono : null,
  };
}
