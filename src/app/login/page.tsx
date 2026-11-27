import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/lib/auth/usuario";
import { FormularioLogin } from "./FormularioLogin";

export const metadata: Metadata = { title: "Ingreso" };

export default async function PaginaLogin() {
  if (await usuarioActual()) redirect("/panel");

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-tinta text-papel lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div className="rotulo !text-papel/60">Inversiones y Soluciones A&amp;A S.A.S.</div>
        <div>
          <p className="cifra text-[clamp(3rem,6vw,5.5rem)] leading-[0.95] font-light">
            Libro de
            <br />
            <em className="font-normal text-verde-claro">créditos</em>
          </p>
          <p className="mt-6 max-w-sm text-papel/70">
            Originación, cartera y recaudo de créditos por libranza, en un solo registro.
          </p>
        </div>
        {/* Filetes de libro mayor */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-14 flex gap-6 opacity-[0.12]">
          <span className="w-px bg-papel" />
          <span className="w-px bg-papel" />
          <span className="w-[3px] border-x border-papel" />
        </div>
        <p className="text-xs text-papel/45">NIT 901.152.322 · Acceso restringido al personal autorizado</p>
      </section>

      <section className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <h1 className="cifra mb-1 text-3xl">Ingreso al panel</h1>
          <p className="mb-8 text-sm text-tinta-3">Use su usuario del sistema de créditos.</p>
          <FormularioLogin />
        </div>
      </section>
    </main>
  );
}
