# El Tramo To-Go · Portal compartido de clientes

Aplicación separada de la calculadora para que los clientes creen listas y El Tramo marque las compras.

**Estado actual:** preparación para Cloudflare lista, con 14 pruebas locales aprobadas. La cuenta Cloudflare todavía no está conectada desde esta conversación; el Worker y la base remota no se han creado ni verificado. La calculadora existente sigue publicada en GitHub Pages.

## Iniciar el entorno de pruebas

Consultar [CLOUDFLARE_SETUP.md](CLOUDFLARE_SETUP.md) para los ajustes exactos, protección del panel y validación entre dispositivos.

[Preparar despliegue en Cloudflare](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fjuanv-thenoober-code%2Fcalculadora-el-tramo%2Ftree%2Ffeat%2Fportal-clientes%2Fportal-clientes)

El asistente puede crear una copia del proyecto en un repositorio independiente. Para conservar el repositorio actual, usar la conexión manual descrita en la guía.

## Lo que incluye

- Página de clientes con nombre, producto, cantidad, talla/color, enlace y notas.
- Enlace firmado por lista para continuar desde otros dispositivos, sin directorio público de clientes.
- Panel /admin con todas las listas, búsqueda, filtros y check Comprado / Por comprar.
- Solo el administrador puede modificar el estado de compra. Los clientes pueden editar o retirar artículos pendientes.
- Los artículos retirados se conservan como historial administrativo.
- Escrituras confirmadas por el servidor y revisiones para evitar sobrescribir una compra reciente.
- Actualización de novedades cada 20 segundos mientras la página está visible.

## Acceso y almacenamiento

La base es D1, con binding DB. El entorno de pruebas se llama el-tramo-clientes-pruebas. Los enlaces recientes se guardan localmente como comodidad; los artículos se guardan en la base compartida.

El administrador se autentica con Cloudflare Access. El Worker exige un contexto verificado, el AUD configurado y el correo autorizado. No confía en encabezados de identidad proporcionados por el navegador.

No hay credenciales ni registros reales de clientes en el código. La configuración de Sites conservada en .openai corresponde al intento anterior y no interviene en el despliegue directo con Wrangler.

## Comprobar localmente

Node.js 24 o posterior:

    node scripts/build.mjs
    node --test tests/*.test.mjs

Las pruebas usan SQLite en memoria y peticiones al Worker. La publicación necesita conectar la cuenta Cloudflare, establecer los secretos y configurar Access. Ninguna comprobación local acredita que exista ya un ambiente remoto.

## Alcance

El portal gestiona solicitudes y seguimiento de compras. No migra automáticamente listas locales de la calculadora ni Google Sheets, y no calcula saldos, abonos o utilidades.
