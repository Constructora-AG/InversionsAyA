/** Catálogo de informes (equivale a las pestañas de vistas/informes.php). */

export type Filtro = "rango" | "pagaduria" | "meses" | "mes" | "dias";

export interface DefInforme {
  slug: string;
  nombre: string;
  descripcion: string;
  grupo: "Cartera" | "Mora" | "Proyección" | "Resultados";
  filtros: Filtro[];
}

export const INFORMES: DefInforme[] = [
  { slug: "kpis", nombre: "Indicadores clave", grupo: "Cartera", filtros: [],
    descripcion: "Cartera activa, mora, mora por rangos, próximos a vencer y recuperación del mes." },
  { slug: "cartera", nombre: "Resumen de cartera", grupo: "Cartera", filtros: [],
    descripcion: "Cantidad de créditos y monto desembolsado por estado." },
  { slug: "saldo-cartera", nombre: "Saldo de cartera", grupo: "Cartera", filtros: [],
    descripcion: "Créditos activos con saldo, corretaje pendiente, cuotas y próxima cuota." },
  { slug: "mora", nombre: "Cartera en mora", grupo: "Mora", filtros: [],
    descripcion: "Créditos cuyo último pago superó el plazo de mora: 15 días (quincenal), 31 días (mensual) o el plazo propio de su pagaduría." },
  { slug: "mora-rangos", nombre: "Mora por rangos", grupo: "Mora", filtros: [],
    descripcion: "Cartera en mora agrupada en 1–30, 31–60, 61–90 y más de 90 días." },
  { slug: "proximos-vencer", nombre: "Próximos a vencer", grupo: "Mora", filtros: ["dias"],
    descripcion: "Créditos cuya siguiente cuota vence en los próximos días." },
  { slug: "proyeccion", nombre: "Proyección de cobros", grupo: "Proyección", filtros: ["meses", "rango"],
    descripcion: "Simulación cuota a cuota del recaudo futuro, mes a mes." },
  { slug: "cierre-mes", nombre: "Informe final de mes", grupo: "Proyección", filtros: ["rango", "pagaduria"],
    descripcion: "Recaudo proyectado según el plan de pagos, por mes y por pagaduría." },
  { slug: "contable", nombre: "Informe contable", grupo: "Resultados", filtros: ["rango", "pagaduria"],
    descripcion: "Pagos del período por pagaduría: capital, intereses, seguro y corretaje." },
  { slug: "rentabilidad", nombre: "Rentabilidad por línea", grupo: "Resultados", filtros: [],
    descripcion: "Intereses y seguros cobrados por línea de crédito." },
  { slug: "recuperacion", nombre: "Tasa de recuperación", grupo: "Resultados", filtros: ["mes"],
    descripcion: "Capital recuperado en el mes frente a la cartera activa al inicio." },
];

export const buscarInforme = (slug: string) => INFORMES.find((i) => i.slug === slug);
