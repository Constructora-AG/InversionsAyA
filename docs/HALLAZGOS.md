# Hallazgos de la migración

Revisión del sistema PHP original (`ayainversiones-main`) y de su base de datos `financiera`
durante la migración, 27-nov-2026. Ninguno se "corrigió" en silencio: donde el sistema nuevo
se comporta distinto, se indica aquí.

## Motor financiero

Validación automática: `tests/validacion-bd.test.ts` recalcula con `src/lib/finanzas/motor.ts`
cada plan y cada pago de producción y lo compara con lo guardado.

| Qué | Resultado |
|---|---|
| Planes de pago (tablas de amortización) | **280 / 282 idénticos al centavo** |
| Desglose de pagos (intereses, capital, seguro, saldo) | **1.885 / 2.099 idénticos al peso** |

Las diferencias tienen explicación y **no se recalcula el historial**: se migra tal como está.

1. **Pagos del 17-dic-2025 al 12-feb-2026 (75 créditos, 199 pagos)** se cobraron a una tasa
   efectiva de **24,36 % EA**, aunque la solicitud registra 24,5 %. Corresponde a una versión anterior
   del código. Desde el 13-feb-2026 todos los pagos coinciden con el motor actual.
2. **Un pago del 15-mar-2026** se cobró a 33,93 % EA. Anomalía aislada: conviene revisarla con el cliente.
3. **15 pagos (p. ej. crédito #59)** usan la tasa periódica fija en lugar de los días transcurridos:
   son créditos que pasaron por *Recalcular*, que reescribe el desglose así.
4. **Solicitudes #63 y #90**: su plan no coincide con los parámetros actuales; fueron modificadas
   después de creadas (Recalcular).

## Comportamientos del original que se replicaron tal cual

- **Corretaje anual solo en el primer aniversario.** En `solicitudes_nuevo.js → calcularCuotaA()` la
  variable `corretaje_anual` se usa como bandera (1) y dentro del ciclo se sobrescribe con el monto de la
  recarga, así que en los aniversarios siguientes la condición ya no se cumple. En cambio
  `CreditosModelo::recalcularCredito()` sí cobra todos los años. Se replica la generación original para no
  alterar lo existente. **Decisión pendiente del cliente**: ¿el corretaje anual debe cobrarse cada año?
  Mientras tanto (10-dic-2026), las cuotas extraordinarias y los abonos se permiten en estas líneas con
  una regla provisional: recargo solo en el primer aniversario, sobre el saldo después de las
  extraordinarias (`simularPlanConExtraordinarias` y `proyectarTrasAbono`).
- **Interés de cada pago por días reales**: `(1 + EA)^(días/365) − 1` sobre el saldo anterior.
- **Seguro quincenal**: la cuota usa la mitad de la tasa de seguro, pero cada fila del plan calcula el
  seguro con la tasa completa (igual que el original).
- **Mora**: más de 15 días (quincenal) o 30 (mensual) desde el último pago.

## Diferencias deliberadas del sistema nuevo

- **Saldo inicial al desembolsar** = saldo del período 0 del plan (pagaré de apertura). El PHP usaba
  `(monto + corretaje) / (1 − fianza)`, que **deja por fuera el seguro** en los modos 1 y 2. En los 265
  créditos desembolsados ambos valores son idénticos (todos usan seguro modo 2 con valor 0).
- **Consecutivos** de solicitudes y créditos con secuencias de Postgres (antes `MAX()+1`, con riesgo de
  duplicados con dos usuarios a la vez).
- **Aprobación, pagos y desembolso en una sola transacción** (antes varias consultas sueltas).
- **Alcances de una API key**: una lista vacía no da acceso (antes equivalía a todos los recursos).
- **Crear un tercero que ya existe**: se conservan su nombre y contacto, y solo se completan los vacíos
  (antes se sobrescribían, aunque fuera un cliente).
- **Bloqueo por intentos**: se frena la conexión que falla, no la cuenta; la cuenta solo a los 20 intentos en 15 minutos.
  Antes, cualquiera podía dejar a un usuario por fuera con 5 intentos.
- **Pagos repetidos**: no se registra dos veces el mismo crédito, fecha y valor sin confirmarlo (antes,
  repetir el envío o el archivo de Excel creaba otra cuota).
- **Valor sugerido del pago**: la cuota o, si es menor, el total para cancelar a la fecha, con intereses.
- **Pago con fecha futura**: se rechaza (antes se permitía y cobraba interés anticipado).
- **Mora en el tablero** se calcula al día; la bandera `clientes.moroso` solo se actualizaba al registrar pagos.

## Datos

- **Mora al 27-nov-2026: 108 créditos.** De ellos, 66 pagaron por última vez en noviembre (lote de
  nómina del 5-nov) y son quincenales: **falta registrar el lote de la segunda quincena**. La mora de
  fondo son ~30 créditos sin pagos desde febrero a octubre (≈ $187 millones).
- **12 créditos con saldos residuales menores a $10.000** (total $25.651) siguen activos y "en mora":
  son créditos pagados que no se cerraron por centavos de redondeo. Conviene definir una regla de cierre.
- `tinyint(1)` pasó a `boolean` en Postgres (`usuarios.mfa_enabled`, `roles.informe_ver`,
  `api_keys.activo`, `sistema_bloqueo.*`).
- `solicitudes.banco` no tiene clave foránea (0 = no aplica). Tipo de cuenta: 0 no aplica · 1 ahorros · 2 corriente.

## Seguridad (heredados, a resolver en el sistema viejo mientras siga activo)

- phpMyAdmin expuesto públicamente en `ayainversiones.com.co/phpmyadmin`.
- Contraseña SMTP en texto plano en `configuracion.password_email`, legible por la API del panel viejo.
- El usuario `admin_financiera` de MySQL tiene acceso a `financiera` y `beta`: rotar su clave.
