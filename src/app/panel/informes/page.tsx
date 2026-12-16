import type { Metadata } from "next";
import Link from "next/link";
import { exigirInformes } from "@/lib/informes/datos";
import { INFORMES } from "@/lib/informes/catalogo";
import { Encabezado } from "@/components/ui";

export const metadata: Metadata = { title: "Informes" };

export default async function Informes() {
  await exigirInformes();
  const grupos = [...new Set(INFORMES.map((i) => i.grupo))];
  return (
    <>
      <Encabezado rotulo="Cartera" titulo="Informes">
        Cada informe se puede descargar en PDF o Excel.
      </Encabezado>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
        {grupos.map((g) => (
          <section key={g}>
            <h2 className="rotulo mb-3">{g}</h2>
            <ul className="border-t-[1.5px] border-tinta">
              {INFORMES.filter((i) => i.grupo === g).map((i) => (
                <li key={i.slug} className="border-b border-filete">
                  <Link href={`/panel/informes/${i.slug}`} className="block py-3 hover:bg-papel-2/50">
                    <span className="cifra text-lg">{i.nombre}</span>
                    <span className="block text-sm text-tinta-3">{i.descripcion}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
