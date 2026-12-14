import { exigirUsuario } from "@/lib/auth/usuario";
import { estadoSistema } from "@/lib/bloqueo";
import { salir } from "@/app/login/actions";
import { EnlaceNav } from "./EnlaceNav";
import { cumple, SECCIONES } from "./navegacion";
import { asistenteConfigurado } from "@/lib/asistente/motor";
import { Burbuja } from "./asistente/Burbuja";

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const u = await exigirUsuario();
  const sistema = await estadoSistema();

  // Sistema bloqueado: solo el superadmin (proveedor) entra; es quien desbloquea.
  if (sistema.bloqueado && !u.esSuperadmin) {
    return (
      <main className="grid min-h-dvh place-items-center bg-papel p-8">
        <div className="max-w-lg border-t-[3px] border-terracota pt-6 text-center">
          <p className="rotulo mb-3">Inversiones y Soluciones A&amp;A</p>
          <h1 className="cifra text-3xl">{sistema.titulo_bloqueo}</h1>
          {sistema.mensaje_bloqueo && <p className="mt-4 whitespace-pre-line text-tinta-2">{sistema.mensaje_bloqueo}</p>}
          <form action={salir} className="mt-8">
            <button className="boton-sec">Cerrar sesión</button>
          </form>
        </div>
      </main>
    );
  }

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

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
      <aside className="bg-tinta text-papel lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-baseline justify-between px-5 pt-6 pb-5 lg:block">
          <p className="cifra text-[1.6rem] leading-none">
            A<span className="text-verde-claro">&amp;</span>A
          </p>
          <p className="rotulo mt-1.5 !text-papel/50">Inversiones · Créditos</p>
        </div>

        <nav aria-label="Principal" className="flex-1 overflow-y-auto px-2 pb-4">
          {secciones.map((s) => (
            <div key={s.titulo} className="mb-4">
              <p className="rotulo mb-1 px-3 !text-papel/40">{s.titulo}</p>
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
          <form action={salir} className="mt-3">
            <button className="text-xs text-papel/70 underline underline-offset-4 hover:text-papel">Cerrar sesión</button>
          </form>
        </div>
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
        <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">{children}</main>
      </div>
      {u.esSuperadmin && asistenteConfigurado() && <Burbuja />}
    </div>
  );
}
