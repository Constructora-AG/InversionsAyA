---
description: "Rendimiento del panel, los informes y el sitio público."
applyTo: "src/**/*.ts, src/**/*.tsx, src/**/*.css"
---

# Rendimiento

Mide antes de optimizar, y no cambies legibilidad por mejoras que nadie nota.

## Servidor y datos

- Consultas independientes en paralelo con `Promise.all`; en serie solo si una depende de la otra.
- Filtra, suma y agrupa en SQL. No traigas miles de filas para sumarlas en TypeScript.
- Pagina las listas.
- Si agregas un filtro u orden frecuente, revisa que exista un índice.
- Excel y PDF: las tablas largas en PDF crecen en tiempo y memoria más que linealmente. Limita las filas o remite a Excel.
- Los ciclos que dependen de fechas o parámetros del usuario llevan un tope.

## Navegador

- Carga los datos en el servidor, no con `useEffect` y `fetch`.
- Las librerías pesadas (3D, Excel, PDF) no entran en el paquete del panel: se usan en el servidor o con carga diferida.
- Importa el módulo concreto, no un índice que arrastre todo.
- Limpia `setInterval`, `addEventListener` y suscripciones al desmontar.
- Los cálculos pesados mientras se escribe van con `useMemo` o `useDeferredValue`.

## Sitio público

- Objetivos: LCP menor de 2,5 s, INP menor de 200 ms y CLS menor de 0,1.
- Imágenes con `next/image`, con dimensiones; la principal con carga prioritaria y sin carga diferida.
- Fuentes con `next/font`.
- Anima solo `transform` y `opacity`.

---

_Adaptado de `performance-optimization` y `nextjs`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
