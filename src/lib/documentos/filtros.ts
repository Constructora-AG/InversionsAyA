import { hoyBogota } from "@/lib/formato";

export interface FiltrosReporte {
  tipoPagaduria: string | null;
  idPagaduria: string | null;
  desde: string;
  hasta: string;
}

const esFecha = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** ?pagaduria=TIPO|ID&desde=YYYY-MM-DD&hasta=YYYY-MM-DD (pagaduría vacía = todas). */
export function leerFiltros(url: string): FiltrosReporte {
  const q = new URL(url).searchParams;
  const [tipo, id] = (q.get("pagaduria") ?? "").split("|");
  return {
    tipoPagaduria: tipo && id ? tipo : null,
    idPagaduria: tipo && id ? id : null,
    desde: esFecha(q.get("desde")) ? q.get("desde")! : "2000-01-01",
    hasta: esFecha(q.get("hasta")) ? q.get("hasta")! : hoyBogota(),
  };
}

export function describirFiltros(f: FiltrosReporte, nombrePagaduria?: string | null): string {
  return `${nombrePagaduria ?? "Todas las pagadurías"} · del ${f.desde} al ${f.hasta}`;
}
