"use client";

import { Component, useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import type { FilaAmortizacion } from "@/lib/finanzas/motor";
import type { CuotaAnillo } from "./AnilloCuotas";

// Three.js solo se descarga en el navegador y después del contenido.
const AnilloCuotas = dynamic(() => import("./AnilloCuotas"), { ssr: false, loading: () => null });

const pesos = (v: number) => `$${Math.round(v).toLocaleString("es-CO")}`;

/* Preferencias del dispositivo, leídas sin efectos (seguro en SSR). */
function useMedia(consulta: string, porDefecto: boolean) {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => porDefecto,
  );
}

let soporteWebgl: boolean | null = null;
function webglDisponible() {
  if (soporteWebgl === null) {
    try {
      const c = document.createElement("canvas");
      soporteWebgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      soporteWebgl = false;
    }
  }
  return soporteWebgl;
}
const sinSuscripcion = () => () => {};

/** Si el 3D falla en un equipo, la página sigue funcionando sin él. */
class SinFallos extends Component<{ children: React.ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    return this.state.fallo ? null : this.props.children;
  }
}

export function EscenarioAnillo({
  tabla,
  cuotaReferencia,
  quincenal,
}: {
  tabla: FilaAmortizacion[];
  cuotaReferencia: number;
  quincenal: boolean;
}) {
  const [activa, setActiva] = useState<number | null>(null);
  const reducido = useMedia("(prefers-reduced-motion: reduce)", false);
  const tactil = useMedia("(hover: none), (pointer: coarse)", false);
  const webgl = useSyncExternalStore(sinSuscripcion, webglDisponible, () => false);

  const cuotas: CuotaAnillo[] = useMemo(
    () =>
      tabla
        .filter((f) => f.periodo > 0)
        .map((f) => ({ periodo: f.periodo, cuota: f.cuota, intereses: f.intereses, seguro: f.seguro, capital: f.capital, saldo: f.saldo })),
    [tabla],
  );
  const total = cuotas.length;
  const sel = activa ? cuotas[activa - 1] : null;
  const unidad = quincenal ? "quincena" : "mes";
  const primera = cuotas[0];
  const ultima = cuotas[total - 1];
  const pct = (c: CuotaAnillo) => (c.cuota > 0 ? Math.round(((c.intereses + c.seguro) / c.cuota) * 100) : 0);

  return (
    <figure className="s-escenario" aria-label="Visualización de las cuotas del crédito">
      {webgl && (
        <SinFallos>
          <AnilloCuotas
            cuotas={cuotas}
            cuotaReferencia={cuotaReferencia}
            activa={activa && activa <= total ? activa : null}
            alActivar={setActiva}
            reducido={reducido}
            tactil={tactil}
          />
        </SinFallos>
      )}

      {/* Ficha de la cuota señalada, o el resumen del anillo */}
      <figcaption className="s-ficha" aria-live="polite">
        {sel ? (
          <>
            <p className="s-ficha-cab">
              Cuota <strong>{sel.periodo}</strong> de {total}
            </p>
            <p className="s-ficha-valor s-display">{pesos(sel.cuota)}</p>
            <dl>
              <div><dt><i className="s-punto" data-c="oro" />Abono a capital</dt><dd>{pesos(sel.capital)}</dd></div>
              <div><dt><i className="s-punto" data-c="rojo" />Intereses{sel.seguro > 0 ? " y seguro" : ""}</dt><dd>{pesos(sel.intereses + sel.seguro)}</dd></div>
              <div><dt>Saldo después</dt><dd>{pesos(sel.saldo)}</dd></div>
            </dl>
          </>
        ) : (
          <>
            <p className="s-ficha-cab">
              {total} {total === 1 ? "cuota" : `cuotas, una por ${unidad}`}
            </p>
            {primera && ultima && total > 1 ? (
              <p className="s-ficha-texto">
                En la primera cuota el <span className="text-[var(--rojo-vivo)]">{pct(primera)} %</span> son intereses; en la última, solo el{" "}
                <span className="text-[var(--rojo-vivo)]">{pct(ultima)} %</span>.
              </p>
            ) : (
              <p className="s-ficha-texto">Pagas el crédito en una sola cuota.</p>
            )}
            <p className="s-ficha-leyenda">
              <span><i className="s-punto" data-c="oro" />Abono a capital</span>
              <span><i className="s-punto" data-c="rojo" />Intereses</span>
            </p>
            <p className="s-ficha-ayuda">{webgl ? (tactil ? "Toca una columna para ver esa cuota." : "Pasa el cursor por una columna · arrastra para girar.") : "Abre «Ver las cuotas» en el volante para el detalle."}</p>
          </>
        )}
      </figcaption>

    </figure>
  );
}
