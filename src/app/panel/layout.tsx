import { exigirUsuario } from "@/lib/auth/usuario";
import { salir } from "@/app/login/actions";
import { EnlaceNav } from "./EnlaceNav";
import { cumple, SECCIONES } from "./navegacion";

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const u = await exigirUsuario();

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

      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">{children}</main>
    </div>
  );
}
