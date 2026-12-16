import { exigirUsuario } from "@/lib/auth/usuario";
import { estadoSistema } from "@/lib/bloqueo";
import { salir } from "@/app/login/actions";
import { EnlaceNav } from "./EnlaceNav";
import { MenuMovil } from "./MenuMovil";
import { cumple, SECCIONES } from "./navegacion";
import { asistenteConfigurado } from "@/lib/asistente/motor";
import { Burbuja } from "./asistente/Burbuja";

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const u = await exigirUsuario();
  const sistema = await estadoSistema();

  const tonoAviso = {
    info: "border-verde bg-verde-claro text-tinta",
    success: "border-verde bg-verde-claro text-tinta",
    warning: "border-ocre bg-ocre-claro text-tinta",
    danger: "border-terracota bg-terracota-claro text-tinta",
  }[sistema.aviso_tipo];

  const secciones = SECCIONES.map((s) => ({
    ...s,
    items: s.items.filter((i) => cumple(u, i.permiso)),
  })).filter((s) => s.items.length > 0);

  // La misma navegación va en la barra lateral (escritorio) y en el menú desplegable (celular y tablet vertical).
  const menu = (
    <>
      <nav aria-label="Principal" className="flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        {secciones.map((s) => (
          <div key={s.titulo} className="mb-4">
            <p className="rotulo mb-1 px-3 !text-papel/60">{s.titulo}</p>
            {s.items.map((i) => (
              <EnlaceNav key={i.href} href={i.href} nombre={i.nombre} pronto={i.pronto} />
            ))}
          </div>
        ))}
      </nav>

      <div className="border-t border-papel/10 px-5 py-4 text-sm">
        <a href="/panel/perfil" className="block truncate font-semibold hover:underline">{u.nombre || u.usuario}</a>
        <p className="truncate text-xs text-papel/50">
          {u.usuario}
          {u.esSuperadmin ? " · superadmin" : u.esAdmin ? " · administrador" : ""}
        </p>
        <form action={salir} className="mt-3 max-lg:mt-1">
          <button className="text-xs text-papel/70 underline underline-offset-4 max-lg:min-h-11 hover:text-papel">Cerrar sesión</button>
        </form>
      </div>
    </>
  );

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
      {/* En un celular acostado la altura es escasa: ahí la barra se va con la página. */}
      <header className="barra-movil sticky top-0 z-40 flex items-center justify-between bg-tinta px-5 py-1.5 text-papel sm:px-8 lg:hidden [@media(max-height:30rem)]:static">
        <div className="flex items-baseline gap-3">
          <p className="cifra text-[1.4rem] leading-none">
            A<span className="text-verde-claro">&amp;</span>A
          </p>
          <p className="rotulo !text-papel/70">Inversiones</p>
        </div>
        <MenuMovil>{menu}</MenuMovil>
      </header>

      <aside className="hidden bg-tinta text-papel lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="px-5 pt-6 pb-5">
          <p className="cifra text-[1.6rem] leading-none">
            A<span className="text-verde-claro">&amp;</span>A
          </p>
          <p className="rotulo mt-1.5 !text-papel/50">Inversiones · Créditos</p>
        </div>

        {menu}
      </aside>

      <div className="min-w-0">
        {sistema.aviso_activo && sistema.aviso_mensaje && (
          <div role="status" className={`border-b-2 px-5 py-2 text-center text-sm font-semibold ${tonoAviso}`}>
            {sistema.aviso_mensaje}
          </div>
        )}
        {sistema.bloqueado && u.esSuperadmin && (
          <div role="status" className="border-b-2 border-terracota bg-terracota-claro px-5 py-2 text-center text-sm font-semibold">
            Sistema bloqueado para los demás usuarios. <a href="/panel/sistema" className="underline">Gestionar</a>
          </div>
        )}
        <main className="min-w-0 px-5 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-10">{children}</main>
      </div>
      {u.esSuperadmin && asistenteConfigurado() && <Burbuja />}
    </div>
  );
}
