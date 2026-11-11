# Seguimiento Leads — registro persistente

Automatización: leads-seguimiento-y-consultas.
Última ejecución: 2026-11-04, 13:01 America/Mexico_City.
Estado: implementado y probado localmente; pendiente de revisión y publicación.

## Alcance y entorno
- Únicamente aionsite-leads; rama main, base 91c505fa2c430bf4a34abd260f7a24ed5b425987.
- Instrucciones AGENTS.md recibidas en conversación; no se encontraron archivos AGENTS.md en el repositorio ni sus ancestros inspeccionados.
- Entorno de prueba identificado: Vitest Node, cliente de datos completamente simulado, prospectos sintéticos a/b. No se abrieron conexiones a bases de datos ni se leyeron secretos.
- Sin Jobs, outreach, SMTP, WhatsApp, mensajes, migraciones, push ni despliegues.
- Sin servidor local abierto. No se cambió la interfaz visual.
- Concurrencia: sin procesos de Next/Vitest asociados a este proyecto detectados; hash de dashboard.ts estable entre inspecciones. Bloqueo local .git/leads-seguimiento.lock adquirido para esta ejecución y liberado al cerrar. Otros procesos de Codex existen; no se puede descartar actividad externa que ignore el bloqueo.
- Cambios anteriores en investigación y resúmenes de envío conservados sin alteración.

## Mejora acotada: eliminar COUNT redundante en cargas completas del CRM
- Oportunidad reproducida: getAllDashboardProspects delegaba en getProspectsByStatuses sin paginación, que ejecutaba findMany y count aunque devolvía todos los resultados.
- Antes del cambio, tres pruebas nuevas fallaron: contador redundante en CRM, total no derivado del resultado y caso vacío.
- Ahora las solicitudes sin paginación calculan totalCount con items.length; las paginadas conservan COUNT completo, filtros y offset.
- No se modificaron filtros, selección de campos, orden, puntos de acceso ni autenticación. proxy.ts conserva sesión obligatoria para /dashboard. El modelo inspeccionado es de credencial única; esta ejecución no demuestra aislamiento multiusuario/organización ni introduce tal capacidad.

## Evidencia y límites
- before.json: 100 cargas sintéticas, 200 llamadas simuladas, 4.781 ms.
- after.json: 100 cargas sintéticas, 100 llamadas simuladas, 7.576 ms en ejecución final de suite completa.
- Reducción de llamadas en esta ruta: 50%. Los tiempos de simulación son ruidosos y no prueban aceleración real; la medición final fue mayor. Sin benchmark PostgreSQL ni afirmación de mejora de latencia en producción.
- tests.txt: 20 archivos, 86 pruebas aprobadas; incluye seis pruebas nuevas de consultas, paginación, filtros, orden y casos vacíos.
- build.txt: npm.cmd run build terminó con código 0; compilación, TypeScript y generación completados.
- git diff --check sin errores de contenido; avisos existentes de normalización CRLF.
- Archivos: lib/dashboard.ts; lib/__tests__/dashboard-query-count.test.ts. dashboard.patch conserva el cambio del módulo. Los demás archivos de esta carpeta son evidencia.
- Intentos: reproducción previa y una implementación, sin bloqueo. No se probó el servicio real por no contar con entorno de base de datos de prueba identificado.

## Pendientes priorizados y siguiente paso
1. Revisar campos nextAction, owner y nextFollowupAt: serializeProspect devuelve valores vacíos; contrastar con esquema y consumidores antes de cambiar. No implementado en esta ejecución.
2. Verificar búsqueda/filtros y selección al cambiar de página con datos sintéticos, sin modificar contactos reales.
3. Evaluar orden estable para fechas empatadas en paginación.
4. Medir consultas y tiempos con PostgreSQL propio de prueba cuando exista un entorno explícitamente identificado; mantener datos y permisos separados de producción.
5. Revisión humana y publicación pendientes. No publicar desde esta automatización.

Retomar leyendo este archivo, git status y los cambios locales antes de editar. Una sola mejora por ejecución; martes solo bugs y seguridad en entorno propio de prueba.

## Ejecución 2026-11-05, 13:04 America/Mexico_City

Estado: implementado y probado localmente, pendiente de publicar. Una mejora acotada: conservar datos de seguimiento ya guardados al serializar prospectos del dashboard.

- Base actual: 82e833832d8513bf023d86e76225c64c977b1a0f; main estaba ahead 1 al empezar. Se conservaron ese commit y todos los cambios locales anteriores.
- Releídas instrucciones de conversación y este registro. Búsqueda de AGENTS.md en repositorio y ancestros sin resultados. Comandos confirmados en package.json: npm.cmd test y npm.cmd run build.
- Concurrencia: bloqueo .git/leads-seguimiento.lock adquirido y liberado al finalizar; hash dashboard.ts estable E0997D8FC4CF753A174FDD08DF5B8FAE06A9C23F26C0D149A9331271A423987D antes de editar. Proceso Next en puerto 2666 identificado mediante proceso hijo como otro proyecto (AionSite); no se tocó. No se detectó proceso activo específico de Leads. El bloqueo solo coordina ejecuciones que lo respeten.
- Fallo reproducido antes del cambio: prueba con nextAction, owner y nextFollowupAt sintéticos recibía cadena vacía, cadena vacía y null. before-tests.txt conserva una prueba fallida y siete aprobadas.
- Causa confirmada: los tres campos existen en prisma/schema.prisma y en el selector de lib/prospects.ts, pero el selector de dashboard los omitía y serializeProspect devolvía valores fijos.
- Cambio: añadir los tres campos a DashboardProspectRecord y DASHBOARD_PROSPECT_SELECT; devolver sus valores guardados y convertir fecha opcional a ISO, manteniendo null.
- Archivos de implementación/pruebas: lib/dashboard.ts; lib/__tests__/dashboard-query-count.test.ts. Dos pruebas nuevas de datos presentes y ausentes; se conservan pruebas de consultas y paginación.
- Entorno: exclusivamente cliente Prisma simulado por Vitest, prospectos sintéticos a/b. Sin consultas ni modificaciones en bases reales. Sin tareas Jobs, SMTP, outreach, WhatsApp ni llamadas externas. Sin push, commit, merge, migración ni despliegue.
- Verificación final: 20 archivos y 88 pruebas aprobadas, exit 0; build completo con TypeScript y generación exit 0. Diff sin errores de espacio, solo avisos CRLF existentes. Una implementación, ningún bloqueo.
- Medición con 100 cargas simuladas: antes 100 llamadas / 2.256 ms; después 100 llamadas / 3.906 ms. Misma cantidad de consultas; no se afirma mejora de latencia. La corrección recupera exactitud y añade tres columnas a la selección, sin N+1. Son tiempos de mocks, no PostgreSQL.
- Revisadas conexiones: getAllDashboardProspects, getProspectsByStatuses y serializer compartido; no cambian filtros, autenticación, WHERE, estados ni alcance de datos. No se acredita aislamiento multiusuario/organización, que sigue fuera de lo verificado con este modelo de credencial única.
- Sin cambios visuales: los componentes inspeccionados todavía no presentan estos campos; no se añadió interfaz ni se afirma mejora visual. Se corrige la pérdida de datos en la capa de lectura.
- Evidencia recuperable: outputs/leads-seguimiento/2026-11-05/{before-tests.txt,before.json,after.json,tests.txt,build.txt,dashboard.patch}. El patch acumulado incluye la optimización local anterior, conservada.

Siguiente paso priorizado: comprobar filtros, búsqueda y selección al paginar con fixtures; luego orden estable con fechas empatadas. La revisión de los tres campos de seguimiento queda resuelta en la serialización; cualquier presentación futura requiere revisión visual propia. Continúa pendiente entorno PostgreSQL de prueba identificado para medición real. Publicación pendiente y prohibida desde esta automatización.

## Ejecución 2026-11-06, 12:58 America/Mexico_City

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: orden estable para paginar contactos con fechas empatadas.

- Inicio limpio, main sincronizada con origin/main, HEAD ad957ce. Cambios previos ya presentes en la base; no se descartó trabajo ni se modificó historial Git.
- Leído registro e instrucciones de conversación. Sin archivos AGENTS.md en repositorio ni ancestros inspeccionados. Scripts confirmados: npm.cmd test y npm.cmd run build.
- Concurrencia: bloqueo .git/leads-seguimiento.lock adquirido y liberado al finalizar; hash dashboard.ts estable entre inspecciones (56A68635094773777758EBB03E07485E139412152A46C7572E9AD0519223029F). Next puerto 2666 pertenece al proyecto AionSite, confirmado en proceso hijo; se conservó. Ningún servidor de Leads se abrió. El bloqueo solo protege frente a ejecuciones que lo respeten.
- Revisión de filtros/búsqueda/selección: el componente aplica búsqueda y filtros a registros recibidos, pagina después de ordenar y borra selección al cambiar de página. No se modificó UI; verificación de interacción en navegador queda pendiente. Se eligió el siguiente riesgo confirmado de la lista: empates de fecha en consultas paginadas.
- Reproducción: fixture de cuatro contactos con la misma fecha y cliente de datos simulado que devuelve dos órdenes legales alternativos sin desempate. Las páginas repetían a/b y omitían c/d. Ocho pruebas nuevas fallaron antes de corregir: dos de páginas completas y seis de orden para las tres fechas admitidas en ambos métodos. No es reproducción sobre PostgreSQL real.
- Implementación: getPaginatedProspects y getProspectsByStatuses mantienen fecha descendente y añaden id ascendente como desempate único. Sin cambios en WHERE, estados, selección de columnas, permisos, conteos ni offsets.
- Alcance: evita inestabilidad por fechas iguales en un conjunto de datos fijo; no promete paginación inmutable frente a altas, bajas o modificaciones entre solicitudes. Se mantiene arquitectura de offset existente.
- Archivos: lib/dashboard.ts y lib/__tests__/dashboard-query-count.test.ts.
- Pruebas finales: 20 archivos, 96 pruebas aprobadas, exit 0. Build completo y TypeScript exit 0. git diff --check sin errores, solo avisos CRLF.
- Medición: 100 cargas sintéticas de CRM antes y después; 100 llamadas simuladas en ambos casos. Antes 1.906 ms, después 2.161 ms. Tiempos de mocks ruidosos, sin evidencia de mejora de latencia ni comparación PostgreSQL. En las pruebas de dos páginas se conservan dos lecturas y dos conteos; el cambio corrige exactitud, no reduce consultas.
- Entorno exclusivamente Vitest con cliente de datos simulado; sin datos reales, consultas externas, tareas Jobs, outreach, SMTP, WhatsApp, comunicaciones ni migraciones. Sin commit, push, merge o despliegue en esta ejecución. No se cambian autenticación ni alcance de usuario/organización; aislamiento multiusuario sigue sin acreditarse en este entorno.
- Evidencias: outputs/leads-seguimiento/2026-11-06/before-tests.txt, before.json, after.json, tests.txt, build.txt y dashboard.patch. Una implementación, sin bloqueos ni reintentos.

Siguiente paso: prueba de interacción de búsqueda/filtros/selección con datos sintéticos en entorno local propio, sin conectar producción. PostgreSQL de prueba identificado sigue pendiente para mediciones reales. Orden estable por fechas empatadas resuelto en ambos métodos de lectura. Publicación pendiente.

## Ejecución manual 2026-11-07

Estado: implementado y probado localmente; pendiente de publicar. Mejora acotada: las acciones de tabla solo operan sobre contactos seleccionables de la página visible.

- Inicio: main ahead 1, árbol limpio; conservado commit anterior. Sin AGENTS.md en repositorio ni ancestros inspeccionados; instrucciones de conversación vigentes. Bloqueo .git/leads-seguimiento.lock adquirido y liberado al finalizar. No se detectaron procesos de trabajo específicos de Leads. No se tocó ninguna automatización.
- Reproducción en componente real: seleccionar Alpha, ordenar Negocio ascendente y después descendente deja Alpha fuera de la primera página. Antes, Acción de prueba seguía habilitada sin filas visibles seleccionadas. before.json conserva una comprobación fallida de cuatro.
- Corrección: la selección efectiva se deriva de la página visible y elegibilidad del canal; el efecto elimina selecciones ocultas del estado almacenado y las acciones rechazan listas vacías. Se conservan selección de página y restricciones de envíos programados.
- Archivos: components/dashboard/prospect-table.tsx y scripts/test-prospect-selection.mjs. Prueba reproducible: node scripts/test-prospect-selection.mjs (Edge instalado; configurable mediante LEADS_TEST_BROWSER).
- Entorno propio de prueba: componente empaquetado en memoria con esbuild, React real en navegador Edge sin interfaz, cuatro contactos ficticios, navegación de Next simulada, fetch simulado y bloqueo de todas las peticiones del navegador. Sin servidor ni puertos abiertos, sin datos reales ni conexiones de base de datos. El navegador se cierra en finally.
- Preparación: Chromium de Playwright ausente, se usó Edge instalado. Primer render requirió sustituir process.env por un objeto vacío en el paquete de pruebas. No se cargaron secretos ni archivos de entorno. Estos ajustes pertenecen solo al arnés de pruebas.
- Cuatro comprobaciones finales aprobadas: deshabilitar acción tras ocultar selección al ordenar; acción masiva contiene únicamente Delta/Charlie visibles; búsqueda descarta selección oculta; cero peticiones externas.
- Medición antes/después: escenario completo 480.267 / 568.762 ms; cero consultas de base y cero peticiones externas en ambos. No se afirma aceleración: se corrige exactitud de selección. Esperas cortas de estabilización incluidas en los tiempos.
- Suite final: 20 archivos y 96 pruebas aprobadas. Compilación completa con TypeScript exit 0. git diff --check sin errores, solo aviso CRLF. Captura after.png inspeccionada: búsqueda Alpha y acción deshabilitada, estilos existentes conservados.
- Evidencias en outputs/leads-seguimiento/2026-11-07: before.json/png, after.json/png, tests.txt, build.txt y selection.patch. Sin commit, push, despliegue, migraciones ni contactos reales modificados.
- Permisos: sin cambios en rutas ni autenticación; el arnés no acredita aislamiento entre organizaciones ni reemplaza pruebas de autorización.

Siguiente paso: ampliar interacciones de cambio de página y filtro de etapa; revisar búsqueda limitada a la página recibida en listados paginados por servidor. Mantener entorno PostgreSQL de prueba como requisito para medir consultas reales. Publicación pendiente.

## Automatización 2026-11-07, 13:01 America/Mexico_City

Estado: ampliada y probada la cobertura de regresión; sin nuevo cambio funcional del producto. Continúa pendiente publicar la corrección manual del día.

- Retomado registro y conservados cambios manuales existentes en tabla, script y evidencia. main ahead 1 al iniciar. Sin archivos AGENTS.md en repositorio/ancestros inspeccionados; se siguen instrucciones recibidas. No se detectaron procesos específicos de Leads. Bloqueo local adquirido y liberado al finalizar; solo coordina ejecuciones que lo respeten.
- Oportunidad demostrada por inspección: el arnés anterior cubría orden, búsqueda y contenido de la acción, pero no navegación entre páginas ni filtro por etapa, pendientes explícitos del registro.
- Mejora única: scripts/test-prospect-selection.mjs añade opciones de etapa solo a los fixtures y tres comprobaciones: limpiar selección al pasar de página, no restaurarla al regresar y no restaurarla tras filtrar una etapa vacía y volver a todas.
- Referencia antes: cuatro comprobaciones de navegador aprobadas. Después: siete aprobadas. Prueba final adicional: 20 archivos / 96 pruebas Vitest aprobadas, exit 0. No se repitió compilación del producto porque solo cambió el arnés JavaScript externo; la implementación de producto no se editó en esta ejecución.
- Mediciones conservadas en automation/before.json y after.json: cero consultas de base de datos y cero peticiones externas en ambos casos. After: 738.831 ms para siete comprobaciones. Los escenarios tienen diferente cantidad de interacciones y no son comparables como benchmark; no se afirma mejora de latencia.
- Entorno: Edge sin interfaz, componente real con datos sintéticos, fetch/navegación simulados y tráfico de navegador bloqueado; no se cargaron datos reales ni secretos. Sin servidor o puertos abiertos; navegador cerrado por finally. Sin Jobs, outreach, SMTP, WhatsApp, mensajes ni migraciones.
- Sin cambios de permisos, autenticación, esquema ni UI del producto. No se verificó aislamiento multiusuario/organización ni base PostgreSQL real. No hubo fallos, bloqueos o reintentos; no se modificó ninguna automatización, no hubo commit ni publicación.
- Archivos: scripts/test-prospect-selection.mjs; este registro; outputs/leads-seguimiento/2026-11-07/automation/{before.json,before.png,after.json,after.png,tests.txt,selection-test.patch}.

Siguiente paso: reproducir con datos sintéticos el alcance de búsqueda en tablas paginadas por servidor antes de decidir un cambio; mantener pendiente entorno PostgreSQL de prueba identificado. No se requiere acción del usuario por esta comprobación saludable.

## Automatización 2026-11-08, 12:57 America/Mexico_City

Estado: implementado y probado localmente, publicación pendiente. Mejora acotada: aclarar alcance y resultado vacío de búsqueda/filtros en tablas paginadas por servidor.

- Retomado registro; conservados todos los cambios manuales y pruebas de 2026-11-07. main ahead 1. Releídas instrucciones de conversación; sin AGENTS.md en repositorio/ancestros. Sin procesos específicos de Leads detectados. Bloqueo local adquirido y liberado; solo coordina ejecuciones que lo respeten. Hash de tabla antes: CC809282252598D44FEDCE1AEA080DA38415C99DD29F0414D66CCEF774031852.
- Reproducción propia: arnés muestra Alpha/Bravo, total cuatro contactos paginados por servidor; Charlie existe en el conjunto sintético completo pero no en la página recibida. Buscar Charlie devolvía el texto genérico de colección vacía y el buscador no aclaraba su alcance. Dos comprobaciones nuevas fallaron antes del cambio; siete anteriores pasaron.
- Corrección en components/dashboard/prospect-table.tsx: placeholder Buscar en esta página cuando serverPaginated; sin coincidencias se indica No hay coincidencias en esta página. Para filtros locales se indica No hay coincidencias con los filtros actuales. Sin búsqueda/filtro se conserva emptyLabel. No se implementa búsqueda global ni se afirma hacerlo.
- scripts/test-prospect-selection.mjs amplía fixtures con modo de paginación del servidor y dos comprobaciones; no modifica rutas reales. Se ajustó la espera anterior de estado vacío a .empty-state porque su texto ahora depende del filtro. Un ajuste de prueba tras el cambio, sin bloqueo pendiente.
- Validación: nueve comprobaciones de navegador aprobadas; 20 archivos / 96 pruebas Vitest aprobadas; build completo y TypeScript exit 0. Captura after.png revisada: buscador acotado y mensaje vacío correctos. Sin cambios en estilos.
- Medición del mismo escenario ampliado: antes 886.307 ms, después 1462.027 ms; cero consultas de base y cero peticiones externas en ambos. Son tiempos de navegador con esperas, no benchmark PostgreSQL; no se afirma mejora de rendimiento. La mejora es exactitud de la información mostrada.
- Entorno propio: Edge sin interfaz con componente real y contactos sintéticos; fetch y navegación simulados, tráfico bloqueado, sin servidor ni puertos. Sin datos reales, migraciones, mensajes, Jobs, SMTP, outreach ni WhatsApp. Navegador cerrado por finally.
- Permisos, WHERE y autenticación sin modificaciones. No se acredita aislamiento entre organizaciones con este arnés. Sin commit, push, merge, despliegue ni cambios en automatizaciones.
- Evidencias en outputs/leads-seguimiento/2026-11-08: before.json/png, after.json/png, tests.txt, build.txt y selection.patch. Archivos cambiados: tabla, arnés y este registro; conservadas modificaciones previas.

Siguiente paso: revisar navegación cuando una búsqueda local no encuentra coincidencias en una página del servidor, antes de plantear búsqueda global. Requiere diseño de consulta y pruebas de acceso; no conectar producción. PostgreSQL propio de prueba continúa pendiente para medición real. Publicación pendiente.

## Automatización 2026-11-09, 13:02 America/Mexico_City

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: conservar navegación cuando una búsqueda deja vacía la página del servidor.

- Retomado registro e instrucciones de conversación. Sin AGENTS.md en repositorio ni ancestros. main ahead 1; cambios manuales y evidencia anteriores conservados. Sin procesos específicos de Leads detectados. Bloqueo .git/leads-seguimiento.lock adquirido y liberado. Los bloqueos solo coordinan ejecuciones que los respetan.
- Fallo reproducido con cuatro contactos sintéticos y página recibida Alpha/Bravo: buscar Charlie muestra cero coincidencias locales, y antes desaparecía Siguiente aunque existían otras páginas. Causa: Table ocultaba todos sus children cuando hasRows era falso, incluyendo paginación.
- Dos comprobaciones nuevas fallaron antes del cambio. Se añadió footer opcional a components/ui/table.tsx, renderizado después de contenido/estado vacío; ProspectTable mueve allí el bloque existente de navegación sin cambiar cálculo de páginas, filtros ni consultas. Consumidores sin footer mantienen su comportamiento.
- Archivos: components/ui/table.tsx, components/dashboard/prospect-table.tsx, scripts/test-prospect-selection.mjs. El arnés verifica que Siguiente se conserva habilitado y que solicita ?page=2 con navegación simulada.
- Después: once comprobaciones del navegador aprobadas; suite Vitest 20 archivos / 96 pruebas aprobadas; build completo y TypeScript exit 0. git diff --check sin errores de contenido; avisos CRLF. Captura after.png inspeccionada: resultado vacío y controles Anterior/Siguiente visibles, con Anterior deshabilitado en página 1.
- Medición del escenario: antes 836.317 ms, después 872.620 ms, cero consultas de base y cero peticiones externas en ambos. No se afirma mejora de latencia ni se midió PostgreSQL. Se corrige navegación disponible y se conservan consultas existentes.
- Entorno propio: Edge sin interfaz, componente real con fixtures, esbuild en memoria, fetch y navegación simulados, tráfico bloqueado. Sin servidor ni puertos abiertos; navegador cerrado en finally. No se tocó producción, contactos reales, Jobs, SMTP, outreach, WhatsApp o migraciones.
- Permisos y autenticación sin cambios; no se acredita aislamiento multiusuario/organización con este arnés. Sin commit, push, merge, despliegue ni modificaciones de automatizaciones. Una implementación y ningún bloqueo.
- Evidencia recuperable: outputs/leads-seguimiento/2026-11-09/{before.json,before.png,after.json,after.png,tests.txt,build.txt,pagination.patch}. El patch incluye cambios de tabla anteriores preservados.

Siguiente paso: martes, revisar bugs/seguridad con pruebas aisladas en fixtures, priorizando validación de selección y autorización en rutas de contactos. Búsqueda global sigue sin implementarse; evaluar su diseño únicamente si procede. PostgreSQL propio de prueba sigue pendiente para métricas reales. Publicación pendiente.

## Automatización 2026-11-10, 13:03 America/Mexico_City — martes bugs y seguridad

Estado: implementado y probado localmente, pendiente de publicar. Mejora única: validar el cuerpo JSON en POST /api/prospects antes de acceder a campos o invocar operaciones de contactos.

- Releído registro e instrucciones reales de conversación; búsqueda de AGENTS.md en repositorio y ancestros sin resultados. main ahead 1; todos los cambios anteriores en tabla, pruebas y evidencia preservados. Sin procesos específicos de Leads detectados. Bloqueo .git/leads-seguimiento.lock adquirido y liberado al finalizar; solo coordina ejecuciones que lo respeten.
- Revisión de código: requireBearer se ejecuta antes de leer el cuerpo; se mantuvo esa protección. El cuerpo null provocaba TypeError fuera del try; JSON inválido se convertía en objeto vacío y otros valores no objeto entraban en lógica de creación. Oportunidad/fallo reproducidos únicamente con pruebas locales.
- Entorno propio identificado: Vitest Node, manejador POST real y autenticación real con clave sintética aislada; configuración de base y todas las operaciones de contactos simuladas. getPrismaClient falla deliberadamente si alguien intenta usarlo. Sin servidor, HTTP externo, base real ni secretos cargados.
- Antes: seis casos de contrato inválido fallaron (null, array, cadena, booleano, número y JSON incompleto). Benchmark de 100 solicitudes null: 100 excepciones sin respuesta controlada; cero consultas y cero operaciones de contactos. before-tests.txt y before.json conservan evidencia.
- Cambio: app/api/prospects/route.ts devuelve 400 INVALID_PAYLOAD para JSON inválido o valor que no sea objeto no nulo ni array; solo después usa CreateProspectPayload. Objetos válidos conservan flujo existente; esquema de campos y acciones quedan sin cambios.
- Pruebas nuevas: lib/__tests__/prospects-payload-route.test.ts contiene seis rechazos, comprobación de 401 antes de parsear/operar, objeto válido con contacto sintético sin generar borrador y medición aislada. Ninguna prueba ejecuta outreach, SMTP, WhatsApp o Jobs; dichas funciones están simuladas y se comprueba que no se llamen.
- Después: 21 archivos / 105 pruebas aprobadas, exit 0; build completo y TypeScript exit 0. Sin cambio visual; no corresponde revisión de UI. git diff --check sin errores de contenido, aviso CRLF únicamente.
- Métricas de 100 solicitudes sintéticas: antes 6.047 ms, 0 rechazos controlados / 100 excepciones; después 5.343 ms, 100 rechazos 400 / 0 excepciones. Cero consultas y cero operaciones de contactos en ambos. Tiempos de mocks no demuestran rendimiento real; mejora acreditada de validación y manejo del error.
- No se acredita aislamiento usuario/organización con estas pruebas; no se cambian autenticación, alcance de datos ni permisos. Se verifica rechazo sin credenciales en este endpoint, no una auditoría completa. Una implementación, sin bloqueos/reintentos.
- Sin producción, contactos reales, comunicaciones, migraciones, commit, push, merge o despliegue. Ninguna automatización modificada.
- Archivos: app/api/prospects/route.ts; lib/__tests__/prospects-payload-route.test.ts; este registro; outputs/leads-seguimiento/2026-11-10/{before-tests.txt,before.json,after.json,tests.txt,build.txt,payload.patch}.

Siguiente paso: revisar validación de ids y acciones masivas con fixtures, manteniendo controles de autenticación y sin ejecutar efectos reales. Búsqueda global y métricas PostgreSQL propias siguen pendientes. Publicación pendiente.

## Automatización 2026-11-11, 13:02 America/Mexico_City

Estado: implementado y probado localmente, pendiente de publicar. Mejora única: validar y deduplicar identificadores de acciones masivas seleccionadas.

- Se retomó el registro e instrucciones de conversación. Sin AGENTS.md en repositorio ni ancestros inspeccionados. Inicio limpio, main sincronizada; cambios previos ya presentes tras commit/push solicitado directamente por el usuario. No se realizó publicación en esta ejecución.
- Sin procesos específicos de Leads detectados. Bloqueo local .git/leads-seguimiento.lock adquirido y liberado; solo coordina ejecuciones que lo respeten. Ningún trabajo ajeno descartado.
- Reproducción propia: ids ausente, vacío, cadena, elementos null/número/vacíos entraban en acceso al cliente de datos. IDs repetidos se transmitían repetidos al servicio. Ocho comprobaciones nuevas fallaron antes del cambio, diez existentes pasaron.
- Cambio en app/api/prospects/route.ts: las seis acciones por selección requieren array no vacío de cadenas no vacías; devuelven 400 INVALID_IDS antes de getPrismaClient. Set elimina duplicados preservando orden. Acciones globales y creación manual no requieren selección y conservan su contrato.
- Pruebas en lib/__tests__/prospects-payload-route.test.ts: siete selecciones inválidas, deduplicación p2/p1/p2 a p2/p1 y medición de 100 solicitudes inválidas. Se conserva autenticación antes de lectura del cuerpo. No se ejecutaron acciones reales: transiciones y operaciones de datos están simuladas.
- Entorno propio: Vitest Node, manejador y autenticación reales con clave sintética, cliente de base y servicios de contactos simulados. Sin secretos, conexiones externas, datos reales, servidor ni puertos abiertos. Sin Jobs, SMTP, outreach, WhatsApp, comunicaciones o migraciones.
- Antes: 100 solicitudes inválidas, 0 rechazos 400, 100 accesos simulados al cliente y 100 transiciones simuladas, 6.140 ms. Después: 100 rechazos 400, 0 accesos y 0 transiciones simuladas, 6.226 ms. Consultas reales a base: cero en ambos. Estos tiempos no prueban rendimiento PostgreSQL; se acredita rechazo previo y eliminación del trabajo simulado innecesario.
- Validación final: 21 archivos / 114 pruebas aprobadas; build completo y TypeScript exit 0. git diff --check sin errores de contenido, solo avisos CRLF. Sin cambio visual, no corresponde revisión de UI. Una implementación, sin bloqueos/reintentos.
- Permisos y alcance de usuario/organización sin cambios. El entorno no acredita aislamiento multiorganización; las comprobaciones no sustituyen auditoría completa de autorización.
- Archivos: app/api/prospects/route.ts; lib/__tests__/prospects-payload-route.test.ts; este registro. Evidencias: outputs/leads-seguimiento/2026-11-11/{before-tests.txt,before.json,after.json,tests.txt,build.txt,ids.patch}.
- Sin commit, push, merge o despliegue. No se modificaron automatizaciones.

Siguiente paso: comprobar límites y selección ante cambios concurrentes de estado con fixtures, antes de añadir nuevas reglas. Búsqueda global y PostgreSQL propio de prueba permanecen pendientes. Publicación pendiente.
