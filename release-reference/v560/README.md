# Interfaz V560: flujo de prestaciones en cheque

Conserva los 30 estilos de la interfaz aprobada V558, sus controles, navegación y todos los formularios.
Las modificaciones se limitan al recorrido de la solicitud de prestaciones y a su tabla desde la segunda página del PDF.

Recursos Humanos **o Administración** solicita; Contabilidad revisa y valida; Administración prepara y entrega los cheques; Caja confirma recepción y registra el pago con referencia.

`node scripts/build-v560-benefits-workflow.mjs` reconstruye esta referencia desde V558 mediante cambios acotados en los módulos administrativos. Usa el mismo React de la interfaz aprobada. El backend aplica cada transición bajo bloqueo transaccional y conserva el expediente y los actores en su historial.

El código de la interfaz está compilado. Para trabajar en ella, modificar primero las fuentes en `src` y el constructor acotado; no sustituir la interfaz original por una compilación general de desarrollo.
