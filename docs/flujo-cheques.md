# Solicitud de prestaciones en cheque

Recursos Humanos crea normalmente la solicitud y la envía a Contabilidad. Para iniciar, demostrar o regularizar el proceso, una cuenta de Administración o un administrador global también puede crear cualquiera de los tres documentos desde la pestaña **Flujo de cheques**: solicitud de prestaciones, entrega de cheques en blanco y entrega de cheques firmados. Esta facultad no permite saltar aprobaciones: cada transición continúa reservada al departamento responsable.

El expediente se muestra únicamente a Recursos Humanos, Contabilidad, Administrativo y Caja según la etapa y el acceso al expediente. Las solicitudes históricas conservan su origen y solicitante.

| Estado | Departamento responsable | Acción siguiente |
| --- | --- | --- |
| Enviada a Contabilidad | Contabilidad | Iniciar revisión contable |
| En revisión de Contabilidad | Contabilidad | Validar y enviar a Administrativo, o devolver con motivo |
| Devuelta para corrección | Solicitante original | Editar y reenviar a Contabilidad |
| Pendiente de Administrativo | Administración | Recibir e iniciar preparación |
| Cheques en preparación | Administración | Registrar números de cheques y detalle |
| Cheques listos para entrega | Administración | Autorizar los cheques para Caja |
| Cheques autorizados para Caja | Administración | Enviar los cheques autorizados y registrar al responsable de la entrega |
| Cheques enviados a Caja | Caja | Confirmar recepción de los cheques |
| Recibidos en Caja, pendiente de pago | Caja | Registrar referencia y confirmar pago completado |
| Pago completado | Consulta | Fin del recorrido |

El registro de pago documenta una operación realizada; no ejecuta transferencias bancarias. Solo se confirma después de completar el pago de la solicitud.

Cada paso se valida en el servidor bajo una transacción con bloqueo de la solicitud. Un intento duplicado o desde un departamento incorrecto se rechaza. Los permisos habituales de recepción y decisión documental siguen aplicándose. Los departamentos anteriores conservan consulta y el historial mantiene actor, fecha, estado previo y observaciones. Los otros formularios conservan su comportamiento.

La tabla «Prestaciones solicitadas» comienza en la segunda página, tanto al crear como al consultar o descargar solicitudes históricas con datos estructurados. Las relaciones extensas continúan en las páginas necesarias. Los archivos originales almacenados se conservan.

## Comprobación

```powershell
dotnet build tests/benefits-workflow/benefits-workflow.csproj -c Release --verbosity quiet -clp:ErrorsOnly
dotnet run --project tests/benefits-workflow/benefits-workflow.csproj -c Release --no-build
npx vitest run tests/labor-benefits-pdf.test.ts tests/administrative-forms.test.ts tests/administrative-requests-saving.test.ts
node scripts/build-v560-benefits-workflow.mjs
$env:QA_RESULT='release-reference/v560/qa.json'
$env:QA_PREFIX='v560'
$env:QA_BENEFITS='1'
node scripts/qa-v558-visual.mjs
```

La prueba de SQL usa una base local temporal con autenticación integrada; requiere permiso de creación y la elimina al terminar. La prueba de navegador usa Playwright, una API simulada y la interfaz compilada original.

## Empaquetado para Monster

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package-monster-optimized.ps1 -ReferencePath release-reference/v560 -PackageVersion V560 -Release V560-FLUJO-CHEQUES-DISENO-V558-20261121
```

Incluye el backend actualizado y ambas rutas de publicación, conserva los 30 estilos originales de V558 y excluye configuración y datos del servidor. No requiere ejecutar una migración SQL.
