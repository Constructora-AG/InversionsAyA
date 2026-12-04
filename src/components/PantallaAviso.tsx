/**
 * Pantalla de error / no encontrado, común a error.tsx, not-found.tsx y global-error.tsx.
 * Sin hooks: sirve en Server y Client Components.
 */
export function PantallaAviso({
  rotulo,
  titulo,
  children,
  acciones,
  referencia,
  pantallaCompleta = false,
}: {
  rotulo: string;
  titulo: string;
  children: React.ReactNode;
  acciones: React.ReactNode;
  /** error.digest: identifica el error en los registros del servidor. */
  referencia?: string;
  /** Fuera del panel (sin menú) la pantalla ocupa todo el alto. */
  pantallaCompleta?: boolean;
}) {
  // Dentro del panel ya hay un <main> en el layout.
  const Contenedor = pantallaCompleta ? "main" : "div";
  return (
    <Contenedor className={pantallaCompleta ? "grid min-h-dvh place-items-center bg-papel p-8" : "py-10"}>
      <div className="max-w-xl border-t-[3px] border-terracota pt-6">
        <p className="rotulo mb-3">{rotulo}</p>
        <h1 className="cifra text-[clamp(1.75rem,3vw,2.5rem)] leading-tight">{titulo}</h1>
        <div className="mt-4 space-y-2 text-tinta-2">{children}</div>
        <div className="mt-8 flex flex-wrap items-center gap-3">{acciones}</div>
        {referencia && (
          <p className="mt-6 text-xs text-tinta-3">
            Código de referencia para soporte: <span className="font-mono">{referencia}</span>
          </p>
        )}
      </div>
    </Contenedor>
  );
}
