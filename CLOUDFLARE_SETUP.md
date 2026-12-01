# Preparar el entorno de pruebas en Cloudflare

Estado: código preparado y probado localmente. Todavía no se ha creado ningún recurso en la cuenta Cloudflare del usuario ni se ha conectado su GitHub a Cloudflare desde esta conversación: no hay una conexión de navegador ni credencial Cloudflare disponible.

## Opción A: conectar el repositorio existente

En Cloudflare: Workers & Pages → Create application → conectar GitHub. Autorizar solo el repositorio requerido.

| Campo | Valor |
|---|---|
| Repositorio | juanv-thenoober-code/calculadora-el-tramo |
| Rama del entorno de pruebas | feat/portal-clientes |
| Directorio raíz | portal-clientes |
| Nombre del Worker | el-tramo-clientes-pruebas |
| Comando de build | npm run build && npm test |
| Comando de deploy | npm run deploy |
| Base D1 de pruebas | el-tramo-clientes-pruebas |
| Binding | DB |

El archivo wrangler.jsonc define el Worker y la base requerida. Para una conexión manual, crear la base D1 de pruebas si el asistente no la provisiona y usar su UUID real en database_id. No usar un ID inventado ni una base de producción.

## Opción B: asistente Deploy to Cloudflare

[Preparar despliegue en Cloudflare](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fjuanv-thenoober-code%2Fcalculadora-el-tramo%2Ftree%2Ffeat%2Fportal-clientes%2Fportal-clientes)

El asistente oficial puede copiar esta subcarpeta a un repositorio independiente y provisionar su Worker y D1. Antes de confirmar, revisar la cuenta, los nombres y los permisos de GitHub. Los valores de secretos se completan exclusivamente en Cloudflare.

## Valores necesarios

| Nombre | Dónde configurarlo |
|---|---|
| ENVIRONMENT | staging, incluido en wrangler.jsonc |
| ADMIN_EMAIL | Correo exacto del administrador en Cloudflare |
| ACCESS_AUD | AUD de la aplicación Cloudflare Access que protege el panel |
| CUSTOMER_LINK_SECRET | Secreto aleatorio de 32 bytes o más, distinto del de producción |

Los tres últimos valores se solicitan mediante .dev.vars.example en el asistente o se configuran como secretos en el Worker. No pegarlos en un chat, commit o archivo de configuración público. Una forma local de generar CUSTOMER_LINK_SECRET es ejecutar openssl rand -hex 32 y guardar el resultado solo como secreto de Cloudflare. No rotarlo después de compartir listas: los enlaces dependen de él.

## Proteger el panel

Crear una aplicación self-hosted de Cloudflare Access para el hostname real del Worker, con dos rutas en la MISMA aplicación:

- /admin
- /api/admin/*

Permitir únicamente el correo indicado en ADMIN_EMAIL. Configurar el AUD de esa aplicación como ACCESS_AUD. Mantener públicas la página inicial y las rutas de clientes; sus listas requieren además la firma individual del enlace.

El código valida ctx.access, el AUD y la identidad verificada del administrador. No acepta como autenticación los encabezados del cliente ni los antiguos encabezados de ChatGPT. Mientras falte la configuración de Access, no acepta listas nuevas.

El Worker sirve sus recursos directamente y no utiliza el binding Static Assets: el contexto Access debe llegar a la invocación del Worker.

## Base y migraciones

El script npm run deploy aplica las migraciones D1 con el binding DB antes del deploy. Las tablas están definidas en drizzle/0000_portal.sql. No crear las tablas dentro de las peticiones y no editar migraciones ya aplicadas.

La base de pruebas debe ser independiente de una futura base de producción. Este repositorio no contiene datos reales ni precarga registros de clientes.

## Comprobar el entorno realmente publicado

1. Consultar /api/health: debe responder ready:true y environment:staging.
2. Crear una lista llamada Cliente de prueba, guardar su enlace y agregar un producto.
3. Abrir el mismo enlace desde otro dispositivo: debe mostrar ese producto.
4. Ingresar a /admin mediante Access y marcarlo como comprado.
5. Volver al enlace del cliente: el estado debe cambiar a Comprado.
6. Verificar que un enlace de otro cliente y una sesión no autorizada no puedan acceder al panel ni a esa lista.

Las pruebas locales ya cubren las rutas, SQL, separación de listas, revisiones y autenticación. No sustituyen estas comprobaciones remotas. No comunicar una URL de pruebas como activa hasta verificar la publicación y estos resultados.

## Documentación oficial

- https://developers.cloudflare.com/workers/platform/deploy-buttons/
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
