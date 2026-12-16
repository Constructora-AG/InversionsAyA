---
description: "Cómo revisar cambios: prioridades, lista de verificación y formato."
applyTo: "**"
---

# Revisión de código

Responde en español. Verifica cada hallazgo siguiendo el código completo e intenta refutarlo antes de reportarlo.

## Prioridades

1. **Crítico, impide integrar:** fallos de seguridad, cálculos de dinero errados, pérdida o duplicación de datos, secretos o
   datos personales expuestos.
2. **Importante:** errores ignorados, falta de pruebas en una regla de negocio, consultas que truncan o no escalan, migración
   sin aplicar o sin guardar.
3. **Sugerencia:** claridad, duplicación, documentación.

## Qué comprobar

- ¿Cada acción, página y ruta nueva verifica el permiso en el servidor?
- ¿Qué pasa con doble clic, dos usuarios a la vez, un reintento o un fallo a la mitad?
- ¿Se revisa el `error` de cada consulta? ¿Puede superar 1.000 filas?
- ¿Las fechas usan la hora de Bogotá? ¿Los números aceptan el formato colombiano?
- ¿Los abonos extraordinarios, los residuos y los créditos saldados se tratan igual que en el resto de la aplicación?
- ¿La pantalla y el servidor calculan con la misma función?
- ¿La migración conserva las correcciones de la versión anterior de la función, y sus permisos?
- ¿Se actualizaron las pruebas y la documentación?

## Formato

Por hallazgo: prioridad, `archivo:línea`, qué pasa, un escenario concreto y el arreglo propuesto. Separa lo confirmado de lo
probable. Agrupa los repetidos y no comentes estilo que ya cubre ESLint.

Si encuentras un fallo de seguridad, repórtalo en la conversación, no en un issue, commit o comentario: el repositorio es público.

---

_Adaptado de `code-review-generic`, de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
