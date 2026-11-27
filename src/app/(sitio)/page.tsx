import Image from "next/image";
import Link from "next/link";
import { BotonEmpresa } from "@/components/sitio/BotonEmpresa";
import { Simulador } from "@/components/sitio/Simulador";
import { estadoSistema } from "@/lib/bloqueo";
import { catalogoPortal, contactoPortal } from "@/lib/portal/datos";

export const dynamic = "force-dynamic";

const PASOS = [
  { t: "Simula y solicita", d: "Elige tu empresa, el monto y las cuotas. Envíanos tu solicitud con tus documentos." },
  { t: "Revisamos tu caso", d: "Estudiamos tu solicitud y confirmamos con tu empresa la capacidad de descuento." },
  { t: "Firmas el pagaré", d: "Te indicamos los documentos del crédito para que los firmes." },
  { t: "Recibes tu dinero", d: "Lo consignamos en tu cuenta. La cuota se descuenta de tu nómina cada quincena o mes." },
];

const DOCUMENTOS = [
  "Cédula de ciudadanía",
  "Paz y salvo",
  "Tus dos últimos volantes de pago",
  "Certificación de tu cuenta bancaria",
];

export default async function Inicio() {
  const [pagadurias, contacto, sistema] = await Promise.all([catalogoPortal(), contactoPortal(), estadoSistema()]);
  const correo = contacto.email || "info@ayainversiones.com.co";

  return (
    <>
      {sistema.aviso_activo && sistema.aviso_mensaje && (
        <div className="bg-[var(--oro-claro)] px-4 py-2 text-center text-[0.95rem] text-[var(--carbon)]" role="status">
          {sistema.aviso_mensaje}
        </div>
      )}

      <header className="s-cabecera">
        <div className="s-contenedor flex items-center justify-between gap-4 py-4">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/logo.png" alt="" width={44} height={44} priority className="rounded-full bg-white p-0.5" />
            <span className="leading-tight">
              <span className="s-display block text-[1.6rem] font-extrabold">A&amp;A</span>
              <span className="block text-[0.78rem] text-[#bdb6a8]">Inversiones y Soluciones</span>
            </span>
          </Link>
          <nav aria-label="Secciones" className="hidden gap-7 text-[0.95rem] sm:flex">
            <a href="#simulador">Simulador</a>
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#requisitos">Requisitos</a>
            <a href="#contacto">Contacto</a>
          </nav>
        </div>
      </header>

      <main>
        <section className="s-hero">
          <div className="s-contenedor">
            <div>
              <Simulador
                encabezado={
                  <header className="s-hero-cab">
                <p className="s-rotulo !text-[var(--oro)]">Créditos por libranza</p>
                <h1 className="s-display mt-3">
                  Tu crédito,
                  <br />
                  <em>descontado</em> de tu nómina.
                </h1>
                <p className="s-bajada mt-6">
                  Si trabajas en una empresa con convenio con A&amp;A, simula tu crédito y envía tu solicitud. La cuota se descuenta
                  directamente de tu pago.
                </p>
                  </header>
                }
                pagadurias={pagadurias}
                bloqueado={sistema.bloqueado}
                mensajeBloqueo={sistema.mensaje_bloqueo}
                enLinea={process.env.PORTAL_SOLICITUD_EN_LINEA !== "0"}
                correoContacto={correo}
              />
            </div>
          </div>
        </section>

        <section id="como-funciona" className="s-seccion bg-white">
          <div className="s-contenedor">
            <h2 className="s-titulo s-display s-revela">Cómo funciona</h2>
            <ol className="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
              {PASOS.map((p, i) => (
                <li key={p.t} className="s-revela border-t-2 border-[var(--carbon)] pt-4">
                  <span className="s-paso-num" aria-hidden>{i + 1}</span>
                  <h3 className="mt-3 text-xl font-bold">{p.t}</h3>
                  <p className="mt-2 text-[var(--humo)]">{p.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="requisitos" className="s-seccion">
          <div className="s-contenedor grid gap-12 lg:grid-cols-2">
            <div>
              <h2 className="s-titulo s-display s-revela">Qué necesitas</h2>
              <p className="mt-4 max-w-md text-[var(--humo)]">Ten estos documentos a mano en PDF. Puedes escanearlos con el celular.</p>
              <ul className="mt-8 space-y-3">
                {DOCUMENTOS.map((d) => (
                  <li key={d} className="s-revela flex items-center gap-3 text-lg">
                    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rotate-45 bg-[var(--rojo)]" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
            {pagadurias.length > 0 && (
              <div>
                <h2 className="s-titulo s-display s-revela">Empresas con convenio</h2>
                <p className="mt-4 max-w-md text-[var(--humo)]">Toca tu empresa para simular con sus condiciones. Si no aparece, pregunta en tu área de nómina.</p>
                <ul className="mt-8 divide-y divide-[var(--linea)] border-y border-[var(--linea)]">
                  {pagadurias.map((p) => (
                    <li key={p.clave}>
                      <BotonEmpresa clave={p.clave} nombre={p.nombre} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer id="contacto" className="s-pie">
        <div className="s-contenedor grid gap-10 py-14 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="s-display text-[2.6rem] font-extrabold text-white">Inversiones y Soluciones A&amp;A</p>
            {contacto.nit && <p className="mt-2 text-sm">NIT {contacto.nit}</p>}
          </div>
          <dl className="grid gap-4 text-[0.98rem]">
            {contacto.direccion && (
              <div><dt className="s-rotulo">Dirección</dt><dd>{contacto.direccion}</dd></div>
            )}
            <div><dt className="s-rotulo">Correo</dt><dd><a href={`mailto:${correo}`}>{correo}</a></dd></div>
            {contacto.telefono && (
              <div><dt className="s-rotulo">Teléfono</dt><dd><a href={`tel:${contacto.telefono.replace(/\s/g, "")}`}>{contacto.telefono}</a></dd></div>
            )}
            <div><dt className="s-rotulo">Horario</dt><dd>Lunes a viernes, 8:00 a. m. a 6:00 p. m.</dd></div>
          </dl>
        </div>
        <div className="border-t border-white/10">
          <div className="s-contenedor flex flex-wrap justify-between gap-3 py-5 text-sm text-[#8f8a80]">
            <p>© {new Date().getFullYear()} Inversiones y Soluciones A&amp;A S.A.S.</p>
            <Link href="/login" className="hover:text-[var(--oro)]">Ingreso del personal</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
