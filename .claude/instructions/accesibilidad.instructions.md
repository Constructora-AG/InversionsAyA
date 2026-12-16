---
description: "Accesibilidad (WCAG 2.2 AA) e interfaz del panel y del sitio público."
applyTo: "src/**/*.tsx, src/**/*.css"
---

# Accesibilidad e interfaz

## Estructura

- HTML nativo antes que ARIA: `<button>` para acciones y `<a>`/`Link` para navegar; nunca un `<div onClick>`.
- Un `<h1>` por página y títulos sin saltos de nivel.
- Tablas de datos con `<thead>` y `<th>`.
- Enlaces que se entiendan por sí solos: «Ver crédito 123», no «ver».

## Formularios

- Todo campo tiene `<label>`; el `placeholder` no lo reemplaza.
- Los errores van con `role="alert"`, en texto, y dicen qué corregir. Si son de un campo, enlázalos con `aria-describedby`.
- Los avisos de éxito van con `role="status"`.
- Usa `inputMode` y `autoComplete` adecuados, y deja pegar en las contraseñas.

## Teclado y foco

- Todo se puede usar con teclado y el foco siempre se ve (`:focus-visible` ya está definido en `globals.css`).
- Los paneles de confirmación reciben el foco, se cierran con Escape y lo devuelven al botón que los abrió.
- Los botones de solo icono llevan `aria-label`.

## Color y movimiento

- Contraste mínimo de 4,5:1 en texto normal y 3:1 en texto grande.
- El color no es la única señal: mora, estado y error llevan también texto.
- Respeta `prefers-reduced-motion` en toda animación.

## Consistencia

- Reutiliza `src/components/ui.tsx`, `BotonAccion.tsx` y las clases de `globals.css` (`boton`, `boton-sec`, `campo`, `tabla`,
  `rotulo`). No inventes colores: usa los del tema.
- Pesos, números, porcentajes y fechas con `cop`, `num`, `pct` y `fecha` de `src/lib/formato.ts`.
- Textos en español de Colombia y trato de «usted», como el resto de la aplicación.

---

_Adaptado de `a11y`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
