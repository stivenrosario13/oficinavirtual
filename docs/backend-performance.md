# Optimización del backend — 21 de noviembre de 2026

Los cambios conservan la interfaz compilada V558 y todos sus formularios. No requieren migraciones de datos.

## Cambios

- **Conexión SQL:** se recuerda la ruta que abrió correctamente. Después de usar la alternativa pública, las peticiones siguientes evitan volver a esperar los tres intentos fallidos de la ruta interna. Si la ruta preferida falla, se siguen probando las alternativas. Las conexiones se liberan también al cancelar una petición.
- **Edición de usuarios:** la comprobación anterior al guardado y la lectura posterior consultan exclusivamente la cuenta solicitada y sus grupos. Antes cargaban todo el directorio en ambas ocasiones. Los parámetros conservan el tipo `char(36)` de las claves para permitir búsquedas por índice. Se incluyen cuentas inactivas para permitir reactivarlas; la validación de sesiones sigue rechazándolas.
- **Catálogo de departamentos:** cinco comandos de inicialización se ejecutan una vez por instancia del servidor, con exclusión entre peticiones concurrentes. Las lecturas posteriores consultan SQL directamente, por lo que muestran los cambios administrativos sin esperar una caché.

## Verificación reproducible

```powershell
dotnet build tests/backend-performance/backend-performance.csproj -c Release --verbosity quiet -clp:ErrorsOnly
dotnet run --project tests/backend-performance/backend-performance.csproj -c Release --no-build
npx vitest run tests/inactive-user-reactivation.test.ts tests/api-fetch.test.ts
node scripts/verify-stable-reference.mjs
```

La prueba SQL requiere SQL Server en `localhost` con autenticación integrada de Windows y permiso para crear una base temporal. Crea una base exclusiva con nombre `Codex_BackendPerformance_QA_*` y la elimina al terminar. No lee credenciales del despliegue ni accede a sus datos.

La medición compara cargar el directorio completo (comportamiento anterior al editar una cuenta) con la consulta individual sobre 2,000 usuarios y 5,000 agencias. Usa la mediana de siete lecturas tras calentamiento y guarda los resultados en `outputs/backend-performance.json`. Es una medición local de consultas, no del tiempo completo de guardar ni de Monster.

Las pruebas cubren equivalencia de campos, permisos, grupos y cantidades; cuentas activas, inactivas e inexistentes; rechazo de sesiones inactivas; cancelación y recuperación de conexiones; inicialización concurrente del catálogo y visibilidad inmediata de cambios administrativos. La comprobación de referencia valida los hashes de los 131 archivos originales de la interfaz.

## Aplicación

Estos cambios requieren compilar y actualizar el backend ASP.NET Core. El ZIP generado por `package:monster:stable` actualiza solamente la interfaz y no incluye estas optimizaciones del servidor. Conservar la interfaz estable al preparar una publicación; `npm run build` reconstruye el frontend de desarrollo.
