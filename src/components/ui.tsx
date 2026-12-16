import Link from "next/link";
import type { Tono } from "@/lib/formato";

export function Encabezado({
  rotulo,
  titulo,
  children,
  acciones,
}: {
  rotulo?: string;
  titulo: React.ReactNode;
  children?: React.ReactNode;
  acciones?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-tinta pb-5">
      <div className="min-w-0">
        {rotulo && <p className="rotulo mb-2">{rotulo}</p>}
        <h1 className="cifra text-[clamp(1.75rem,3vw,2.5rem)] leading-tight">{titulo}</h1>
        {children && <div className="mt-2 text-sm text-tinta-2">{children}</div>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </header>
  );
}

const TONOS: Record<Tono, string> = {
  verde: "bg-verde-claro text-verde",
  ocre: "bg-ocre-claro text-ocre",
  terracota: "bg-terracota-claro text-terracota",
  tinta: "bg-tinta text-papel",
  gris: "bg-papel-2 text-tinta-3",
};

export function Sello({ tono, children }: { tono: Tono; children: React.ReactNode }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-[2px] px-2 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wider ${TONOS[tono]}`}>
      {children}
    </span>
  );
}

export function Dato({ rotulo, children, nota }: { rotulo: string; children: React.ReactNode; nota?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="rotulo">{rotulo}</dt>
      <dd className="mt-1 text-[0.9375rem] wrap-anywhere">{children}</dd>
      {nota && <dd className="mt-0.5 text-xs text-tinta-3">{nota}</dd>}
    </div>
  );
}

export function Cifra({
  rotulo,
  valor,
  nota,
  tono,
}: {
  rotulo: string;
  valor: React.ReactNode;
  nota?: React.ReactNode;
  tono?: "terracota" | "verde";
}) {
  return (
    <div className="min-w-0 border-t-[1.5px] border-tinta pt-3">
      <p className="rotulo">{rotulo}</p>
      <p className={`cifra mt-1.5 text-[clamp(1.2rem,6vw,1.5rem)] sm:text-[clamp(1.5rem,2.4vw,2.1rem)] leading-none ${tono === "terracota" ? "text-terracota" : tono === "verde" ? "text-verde" : ""}`}>
        {valor}
      </p>
      {nota && <p className="mt-1.5 text-xs text-tinta-3">{nota}</p>}
    </div>
  );
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="border border-dashed border-filete px-4 py-10 text-center text-sm text-tinta-3">{children}</p>;
}

export function Aviso({ tono = "ocre", children }: { tono?: "ocre" | "terracota" | "verde"; children: React.ReactNode }) {
  const c = tono === "terracota" ? "border-terracota bg-terracota-claro/60" : tono === "verde" ? "border-verde bg-verde-claro/60" : "border-ocre bg-ocre-claro/60";
  return <div role="status" className={`border-l-[3px] px-4 py-3 text-sm ${c}`}>{children}</div>;
}

/** Paginación por query string (?pagina=N). */
export function Paginacion({ pagina, total, porPagina, base }: { pagina: number; total: number; porPagina: number; base: URLSearchParams }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas <= 1) return <p className="mt-4 text-xs text-tinta-3">{total} registro(s)</p>;
  const url = (p: number) => {
    const q = new URLSearchParams(base);
    q.set("pagina", String(p));
    return `?${q.toString()}`;
  };
  return (
    <nav aria-label="Paginación" className="mt-5 flex items-center justify-between text-sm">
      <p className="text-xs text-tinta-3">
        {total} registro(s) · página {pagina} de {paginas}
      </p>
      <div className="flex gap-2">
        {pagina > 1 ? <Link className="boton-sec !py-1" href={url(pagina - 1)}>← Anterior</Link> : <span className="boton-sec !py-1 opacity-40">← Anterior</span>}
        {pagina < paginas ? <Link className="boton-sec !py-1" href={url(pagina + 1)}>Siguiente →</Link> : <span className="boton-sec !py-1 opacity-40">Siguiente →</span>}
      </div>
    </nav>
  );
}
