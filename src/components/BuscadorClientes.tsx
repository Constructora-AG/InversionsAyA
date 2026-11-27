"use client";

import { useId, useRef, useState } from "react";
import { sugerirClientes, type SugerenciaCliente } from "@/lib/sugerencias";

/**
 * Campo con autocompletado de clientes: mientras se escribe la cédula o el nombre
 * aparece una lista de coincidencias. Navegable con flechas, Enter y Escape.
 */
export function BuscadorClientes({
  valor,
  alCambiar,
  alElegir,
  nombre,
  placeholder = "Cédula o nombre del cliente",
  autoFocus,
  etiqueta = "Identificación o nombre",
}: {
  valor: string;
  alCambiar: (v: string) => void;
  alElegir: (c: SugerenciaCliente) => void;
  /** name del input, si va dentro de un formulario GET. */
  nombre?: string;
  placeholder?: string;
  autoFocus?: boolean;
  etiqueta?: string;
}) {
  const [sugerencias, setSugerencias] = useState<SugerenciaCliente[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const [cargando, setCargando] = useState(false);
  const idLista = useId();
  const ultimaConsulta = useRef(0);

  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Consulta con retardo (220 ms) mientras se escribe; descarta respuestas viejas. */
  function cambiar(v: string) {
    alCambiar(v);
    if (temporizador.current) clearTimeout(temporizador.current);
    const texto = v.trim();
    if (texto.length < 2) {
      ultimaConsulta.current++;
      setSugerencias([]);
      setAbierto(false);
      setCargando(false);
      return;
    }
    const n = ++ultimaConsulta.current;
    setCargando(true);
    temporizador.current = setTimeout(async () => {
      const r = await sugerirClientes(texto);
      if (n !== ultimaConsulta.current) return;
      setSugerencias(r);
      setActivo(r.length ? 0 : -1);
      setAbierto(true);
      setCargando(false);
    }, 220);
  }

  function elegir(c: SugerenciaCliente) {
    if (temporizador.current) clearTimeout(temporizador.current);
    ultimaConsulta.current++;
    alCambiar(c.id);
    setAbierto(false);
    setSugerencias([]);
    alElegir(c);
  }

  function teclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!abierto || sugerencias.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActivo((a) => (a + 1) % sugerencias.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((a) => (a - 1 + sugerencias.length) % sugerencias.length);
    } else if (e.key === "Enter" && activo >= 0) {
      e.preventDefault();
      elegir(sugerencias[activo]);
    } else if (e.key === "Escape") {
      setAbierto(false);
    }
  }

  return (
    <div className="relative">
      <label className="block">
        <span className="rotulo">{etiqueta}</span>
        <input
          name={nombre}
          value={valor}
          onChange={(e) => cambiar(e.target.value)}
          onKeyDown={teclado}
          onFocus={() => sugerencias.length && setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={activo >= 0 ? `${idLista}-${activo}` : undefined}
          className="campo mt-1"
        />
      </label>
      {cargando && (
        <span aria-hidden className="absolute right-3 top-[2.15rem] text-xs text-tinta-3">buscando…</span>
      )}

      {abierto && (
        <ul
          id={idLista}
          role="listbox"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-auto border-[1.5px] border-tinta bg-hoja shadow-[0_8px_24px_-12px_rgba(28,26,23,0.35)]"
        >
          {sugerencias.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-tinta-3">Ningún cliente coincide con «{valor.trim()}».</li>
          ) : (
            sugerencias.map((c, i) => (
              <li
                key={`${c.tipo}-${c.id}`}
                id={`${idLista}-${i}`}
                role="option"
                aria-selected={i === activo}
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(c);
                }}
                onMouseEnter={() => setActivo(i)}
                className={`flex cursor-pointer items-baseline justify-between gap-3 border-b border-filete px-3 py-2 last:border-b-0 ${i === activo ? "bg-verde-claro" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{c.nombre}</span>
                  <span className="block truncate text-xs text-tinta-3">{c.pagaduria}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-xs">{c.tipo} {c.id}</span>
                  <span className="block text-[0.6875rem]">
                    {Number(c.retirado) === 1 && <span className="text-tinta-3">retirado </span>}
                    {Number(c.moroso) === 1 && <span className="text-terracota">moroso </span>}
                    {Number(c.con_credito) === 1 && <span className="text-ocre">con crédito</span>}
                  </span>
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
