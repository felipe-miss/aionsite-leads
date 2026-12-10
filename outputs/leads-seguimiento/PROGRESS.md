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

## Automatización continuada 2026-11-12

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: proteger transiciones de contactos frente a cambios concurrentes de estado.

- Leído registro e instrucciones recibidas; no se encontraron AGENTS.md en repositorio/ancestros inspeccionados. Inicio limpio en main sincronizada; base observada 79e4e53. Cambios previos ya integrados por trabajo externo, conservados. Bloqueo .git/leads-seguimiento.lock adquirido y liberado; no se detuvieron procesos ajenos. La inspección de procesos no identifica por sí sola todas las sesiones de editores.
- Fallo reproducido únicamente con fixture: se lee contacto approved; antes del update su estado simulado pasa a replied. La escritura anterior condicionada solo por id podía sobrescribir el nuevo estado y registrar una transición desde un estado obsoleto.
- Cambio mínimo: lib/prospects.ts, transitionProspects, update condicionado por id y status leído. Un cambio concurrente de estado produce conflicto P2025 y no se crea el evento de ese registro. Se mantiene transacción existente; no se cambia arquitectura ni contrato de permisos.
- Pruebas: lib/__tests__/prospect-transition-concurrency.test.ts. Dos pruebas fallaron antes (conflicto y condición de escritura), dos pasaron. Después se comprueba conflicto sin evento, transición válida con historial y rechazo de estado inicial no permitido.
- Entorno propio identificado: Vitest Node con cliente, transacción, registros e historial completamente simulados. El mock de transacción ejecuta callback pero no simula rollback: no se afirma haber probado atomicidad PostgreSQL de un lote con escrituras previas. No se ejecutaron consultas reales ni tareas Jobs, outreach, SMTP o WhatsApp.
- Medición de 100 conflictos sintéticos: antes 0 conflictos detectados, 300 operaciones simuladas y 100 eventos simulados, 0.457 ms; después 100 conflictos detectados, 200 operaciones simuladas y 0 eventos, 1.320 ms. Consultas reales cero en ambos. No se afirma mejora de latencia: la corrección evita sobrescrituras y eventos incorrectos; falta medir con PostgreSQL propio.
- Validación final: 23 archivos / 122 pruebas aprobadas, exit 0; build completo con TypeScript exit 0. Primer build señaló tipo demasiado amplio en config del fixture; corregido con Parameters<typeof transitionProspects>[1] y segundo build aprobado. No hubo segundo cambio funcional ni bloqueo pendiente.
- Sin cambios visuales. git diff --check sin errores de contenido, solo aviso CRLF. No se modifica autenticación ni alcance por usuario/organización; aislamiento multiorganización sigue sin acreditarse con mocks.
- Alcance: detecta cambios de estado entre lectura y escritura; no detecta un estado que cambie y vuelva al valor anterior, ni protege otros campos frente a cambios concurrentes. Esos casos requieren análisis independiente.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-transition-concurrency.test.ts; este registro. Evidencia recuperable: outputs/leads-seguimiento/2026-11-12/{before-tests.txt,before.json,after.json,tests.txt,build.txt,transition.patch}.
- Sin datos reales alterados, comunicaciones, migraciones, commit, push, merge, despliegue o cambios en automatizaciones. Sin servidor/puerto abierto.

Siguiente paso: revisar cómo se presenta el conflicto de transición en la respuesta API, con fixtures y sin ejecutar operaciones reales. Prueba de rollback y rendimiento real pendiente de PostgreSQL propio identificado. Publicación pendiente.

## Automatización 2026-11-13

Estado: implementado y probado localmente, pendiente de publicar. Mejora única: respuesta de conflicto controlada para acciones de contactos que encuentran P2025.

- Retomado registro e instrucciones de conversación. No se encontraron AGENTS.md en repositorio ni ancestros. Conservados cambios pendientes de concurrencia del día anterior. Sin procesos Node específicos de Leads detectados; bloqueo local adquirido y liberado al finalizar, válido solo entre ejecuciones que lo respeten.
- Fallo reproducido: transición simulada rechaza con P2025 y mensaje interno; ruta devolvía 500 LEGACY_ACTION_FAILED con detalles del error. La prueba nueva esperaba 409 y falló antes de editar. No se ejecutó ninguna transición real.
- Cambio: app/api/prospects/route.ts, catch de acciones legacy, mapea P2025 a 409 PROSPECT_CONFLICT y mensaje español para actualizar página/revisar selección. No expone el mensaje interno para este caso. Otros errores conservan tratamiento existente.
- Pruebas añadidas a lib/__tests__/prospects-payload-route.test.ts: conflicto seguro y medición de 100 respuestas simuladas. Se mantienen pruebas de autenticación y validación anteriores.
- Antes: 100 solicitudes, 0 respuestas 409, 100 operaciones simuladas, 0 consultas reales, 6.610 ms. Después: 100 respuestas 409, mismas 100 operaciones simuladas, 0 consultas reales, 8.080 ms. No se afirma aceleración: mejora de manejo de conflictos y confidencialidad del mensaje.
- Validación: 23 archivos / 124 pruebas aprobadas, exit 0. Primer build compiló y pasó TypeScript pero falló al leer un módulo interno de Next con UNKNOWN read; se conservó build-attempt-1.txt. Un reintento del mismo build sin editar código terminó exit 0. Máximo dos intentos cumplido.
- Entorno propio: Vitest Node, ruta y auth reales con clave sintética; base y servicios simulados. Sin base real, secretos, tráfico externo, producción, Jobs, SMTP, outreach, WhatsApp, comunicaciones ni migraciones. Sin servidor/puertos abiertos.
- Sin cambio visual, no corresponde inspección de UI. Permisos y alcance usuario/organización sin cambios; aislamiento multiorganización y rollback PostgreSQL siguen sin acreditarse. git diff --check sin errores de contenido, aviso CRLF únicamente.
- Archivos: app/api/prospects/route.ts; lib/__tests__/prospects-payload-route.test.ts; este registro. Evidencias en outputs/leads-seguimiento/2026-11-13: before-tests.txt, before.json, after.json, tests.txt, build-attempt-1.txt, build.txt, conflict.patch.
- Sin commit, push, merge, despliegue ni cambios en automatizaciones. Se conserva implementación pendiente de 2026-11-12.

Siguiente paso: revisar otras rutas de transición para tratamiento consistente de conflictos, usando solo fixtures. Pendiente PostgreSQL propio de prueba para atomicidad y rendimiento real. Publicación pendiente.

## Automatización 2026-11-17 — martes bugs y seguridad

Estado: implementado y probado localmente, pendiente de publicar. Mejora única: manejar conflicto concurrente en rechazo individual de prospectos sin exponer detalles internos.

- Retomado registro e instrucciones de conversación. Sin AGENTS.md en repositorio/ancestros inspeccionados. Conservados todos los cambios locales de 2026-11-12/13. Sin procesos Node específicos de Leads detectados. Bloqueo local adquirido y liberado; solo coordina ejecuciones que lo respetan.
- Reproducción únicamente en entorno propio Vitest: POST /api/prospects/fixture/reject con autenticación sintética válida, servicio rejectProspect simulado rechazando con P2025 y mensaje privado. Antes devolvía 400 con detalles internos; prueba esperaba 409 seguro y falló. Cuatro pruebas restantes pasaron.
- Implementación: app/api/prospects/[id]/reject/route.ts mapea P2025 a 409 PROSPECT_CONFLICT, indicando actualizar página/revisar estado. Otros errores mantienen contrato previo. No se alteran datos, permisos ni lógica de transición.
- Pruebas nuevas en lib/__tests__/prospect-reject-conflict.test.ts: 401 antes de operar, 409 sin detalles internos, éxito 200, validación 400 existente y medición aislada de 100 conflictos.
- Métricas antes/después: 100 solicitudes, respuestas 409 de 0 a 100; 100 operaciones simuladas en ambos, cero consultas reales; 4.756 / 6.883 ms. No se afirma mejora de latencia ni rendimiento PostgreSQL; mejora de clasificación del error y confidencialidad.
- Validación final: 24 archivos / 129 pruebas aprobadas, exit 0; build completo y TypeScript exit 0. Sin cambio visual, no corresponde inspección de UI. Revisión del cambio limitada al catch y preservación de autenticación previa a operación. Una implementación, sin bloqueos ni reintentos.
- Entorno propio: Vitest Node, ruta y requireBearer reales con clave sintética, configuración y servicio de contactos simulados. Sin servidor/puertos, datos reales, base de datos, comunicaciones, Jobs, SMTP, outreach, WhatsApp, migraciones ni pruebas sobre terceros/producción.
- No se acredita aislamiento usuario/organización ni atomicidad PostgreSQL con este arnés. Sin commit, push, merge, despliegue ni modificación de automatizaciones.
- Archivos: ruta de rechazo; test nuevo; este registro. Evidencias: outputs/leads-seguimiento/2026-11-17/{before-tests.txt,before.json,after.json,tests.txt,build.txt,reject-conflict.patch}.

Siguiente paso: comprobar respuestas de conflicto en otras rutas que consumen transitionProspect, sin ampliar a acciones reales. Pendiente PostgreSQL propio identificado para transacciones y métricas reales. Publicación pendiente.

## Automatización 2026-11-19

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: respuesta segura de conflicto en aprobación individual, coherente con rechazo y acciones masivas.

- Retomado registro e instrucciones de conversación; sin AGENTS.md en repositorio/ancestros inspeccionados. main sincronizada al iniciar; conservados cambios locales y archivos de crítica existentes. No se detectaron procesos Node específicos de Leads. Bloqueo local adquirido y liberado; solo coordina ejecuciones que lo respeten.
- Fallo reproducido en POST /api/prospects/fixture/approve: servicio simulado rechaza con P2025 y mensaje interno; antes devolvía 400 PROSPECT_APPROVE_FAILED con ese mensaje. Prueba nueva de 409 seguro falló antes del cambio; cuatro restantes pasaron.
- Cambio en app/api/prospects/[id]/approve/route.ts: mapea P2025 a 409 PROSPECT_CONFLICT con indicación de actualizar página/revisar estado, sin devolver detalles internos. No cambia aprobación, permisos, autenticación ni alcance de datos. Otros errores mantienen comportamiento previo.
- lib/__tests__/prospect-approve-conflict.test.ts reutiliza patrón de rechazo: 401 previo a operación, 409 seguro, éxito 200, error existente 400 y medición de 100 respuestas simuladas.
- Referencia antes/después: 100 solicitudes, respuestas 409 de 0 a 100, mismas 100 operaciones simuladas y cero consultas reales. Tiempos 4.411 / 13.235 ms, sin afirmación de aceleración: son mediciones de mocks y manejo de errores.
- Validación final: 25 archivos / 134 pruebas aprobadas, exit 0; build completo y TypeScript exit 0. git diff --check del archivo sin errores. Sin cambio visual ni necesidad de revisión UI. Una implementación; sin bloqueos/reintentos.
- Entorno propio: Vitest Node, ruta y autenticación reales con clave sintética, configuración y servicio de contactos simulados. No se ejecutaron aprobaciones, Jobs, outreach, SMTP, WhatsApp o comunicaciones reales. Sin datos reales, secretos, base de datos, servidor, puertos o migraciones.
- No se acredita aislamiento multiorganización ni rollback PostgreSQL con estas pruebas. Sin commit, push, merge, despliegue o modificación de automatizaciones.
- Archivos: ruta de aprobación; test nuevo; este registro. Evidencias outputs/leads-seguimiento/2026-11-19/{before-tests.txt,before.json,after.json,tests.txt,build.txt,approve-conflict.patch}.

Siguiente paso: revisar contrato y validación del siguiente seguimiento (nextFollowupAt) con datos sintéticos, sin añadir nuevas reglas comerciales. PostgreSQL propio sigue pendiente para atomicidad y métricas reales. Correcciones de la crítica visual siguen pendientes de elección de alcance; no se implementaron desde esta automatización. Publicación pendiente.

## Automatización 2026-11-20

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: rechazar fechas de próximo seguimiento no interpretables antes de acceder a datos.

- Leído registro e instrucciones de conversación; sin AGENTS.md en repositorio/ancestros inspeccionados. Conservados cambios pendientes de días anteriores y crítica visual. No se detectaron procesos Node específicos de Leads. Bloqueo local adquirido y liberado; solo coordina ejecuciones que lo respetan.
- Oportunidad demostrada en updateProspect: nextFollowupAt se convertía con new Date sin validar, después de leer el prospecto. Tres fixtures no interpretables llegaban al límite de base simulado en vez de recibir error de fecha claro. Tres pruebas nuevas fallaron antes de editar; cinco pasaron.
- Cambio en lib/prospects.ts: guarda inicial para nextFollowupAt no vacío cuya conversión produce fecha no finita; lanza La fecha de seguimiento no es válida. antes de getPrismaClient. null, cadena vacía, undefined y fechas interpretables conservan contrato previo.
- No se impone formato ISO estricto, zona horaria nueva, límite de fecha pasada ni validación de calendario con rollover; tales reglas no se inventaron. Otros campos de fecha permanecen fuera del cambio acotado.
- Pruebas en lib/__tests__/prospect-followup-validation.test.ts: tres inválidas, cuatro valores admitidos que alcanzan el límite simulado y medición de 100 inválidas. Los casos admitidos prueban pasar esta validación, no persistencia real.
- Métricas antes/después: 100 intentos inválidos, errores específicos de validación de 0 a 100; accesos al cliente simulado de 100 a 0; consultas reales cero. Tiempos 1.659 / 0.666 ms. No es benchmark PostgreSQL ni prueba de mejora de latencia en producción; se acredita eliminación de acceso innecesario para entradas inválidas.
- Verificación final: 26 archivos / 142 pruebas aprobadas, exit 0; build completo y TypeScript exit 0. git diff --check sin errores de contenido, solo aviso CRLF. Una implementación, sin bloqueos/reintentos.
- Entorno propio Vitest Node, servicio real y acceso a base simulado que lanza error deliberadamente; sin conexiones ni consultas reales, secretos, contactos reales, Jobs, SMTP, outreach, WhatsApp, comunicaciones o migraciones. Sin servidor/puertos abiertos.
- Sin cambio visual, no corresponde inspección UI. Permisos y alcance usuario/organización sin cambios; aislamiento multiorganización y atomicidad PostgreSQL no acreditados.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-followup-validation.test.ts; este registro. Evidencia recuperable outputs/leads-seguimiento/2026-11-20/{before-tests.txt,before.json,after.json,tests.txt,build.txt,followup.patch}.
- Sin commit, push, merge, despliegue ni cambios en automatizaciones.

Siguiente paso: revisar semántica de campos omitidos frente a null en PATCH de contactos mediante fixtures, antes de cambiar contrato. PostgreSQL propio identificado y alcance de correcciones visuales siguen pendientes. Publicación pendiente.

## Automatización 2026-11-21

Estado: implementado y probado localmente; pendiente de publicar. Mejora única: conservar semántica de campos omitidos en PATCH de contactos.

- Leído registro e instrucciones de conversación. Sin AGENTS.md en repositorio/ancestros inspeccionados. Conservados cambios pendientes y crítica existentes. Sin procesos Node específicos de Leads detectados; bloqueo local adquirido y liberado, solo coordina ejecuciones que lo respeten.
- Fallo demostrado: PATCH con solo nextAction construía un objeto con 35 claves, 34 undefined. updateProspect distingue presencia mediante operadores in, por lo que una clave omitida por el cliente se trataba como presente y podía activar validación de nombre/ciudad o limpieza de campos. Se reprodujo el contrato incorrecto en la frontera ruta-servicio, sin datos reales.
- La primera comparación flexible del mock ignoraba claves undefined; se ajustó a toStrictEqual y la prueba falló antes de modificar producto. No se aceptó ese falso positivo como evidencia. Cuatro pruebas restantes pasaron.
- Cambio mínimo en app/api/prospects/[id]/route.ts: filtrar únicamente undefined del objeto normalizado antes de updateProspect. null y cadenas vacías explícitas conservan significado; no se eliminan esos valores. No se modificó contrato de campos, permisos ni servicio de persistencia.
- lib/__tests__/prospect-patch-omission.test.ts verifica edición parcial exacta, null explícito, valores vacíos, autenticación previa y medición de 100 PATCH sintéticos. El servicio de actualización está simulado: no se afirma persistencia PostgreSQL verificada.
- Métricas antes/después: 100 solicitudes, claves por actualización de 35 a 1; mismas 100 operaciones de servicio simuladas y cero consultas reales. Tiempos 5.635 / 7.545 ms; no se afirma aceleración ni reducción de consultas reales. Se acredita exactitud de la información enviada al servicio.
- Validación final: 27 archivos / 147 pruebas aprobadas, exit 0; build completo y TypeScript exit 0. git diff --check sin errores de contenido, aviso CRLF únicamente. Una implementación funcional, sin bloqueos/reintentos de build.
- Entorno propio: Vitest Node, ruta y auth reales con clave sintética, configuración y servicio simulados. Sin base de datos, secretos, producción, contactos reales, comunicaciones, Jobs, outreach, SMTP, WhatsApp, migraciones, servidor o puertos abiertos.
- Sin cambio visual. No se acredita aislamiento multiorganización o atomicidad PostgreSQL. Sin commit, push, merge, despliegue o modificación de automatizaciones.
- Archivos: ruta PATCH; test nuevo; este registro. Evidencias outputs/leads-seguimiento/2026-11-21/{before-tests.txt,before.json,after.json,tests.txt,build.txt,patch-omission.patch}.

Siguiente paso: probar integración de edición parcial con updateProspect y base simulada para verificar que fechas y responsable persistidos se conservan, sin ampliar a datos reales. PostgreSQL propio identificado sigue pendiente para métricas reales. Publicación pendiente.

## Automatización 2026-11-22

Estado: cobertura de integración ampliada y probada; sin nuevo cambio funcional del producto. Correcciones locales anteriores siguen pendientes de publicar.

- Leídos registro e instrucciones; sin AGENTS.md en repositorio/ancestros inspeccionados. Conservados cambios y crítica existentes. Sin procesos Node específicos de Leads detectados. Bloqueo local adquirido y liberado; solo coordina ejecuciones que lo respeten.
- Oportunidad demostrada: la prueba de 2026-11-21 simulaba updateProspect y no acreditaba que la ruta y el servicio reales conservaran responsable/seguimiento. Se añadió lib/__tests__/prospect-partial-edit-integration.test.ts con PATCH, autenticación y updateProspect reales, sustituyendo únicamente acceso de datos por memoria.
- Tres pruebas integradas aprobadas: modificar nextAction conserva owner, nextFollowupAt, name y contactName y registra historial; null explícito permite borrar seguimiento sin borrar responsable; 100 ediciones conservan campos persistidos en el fixture.
- No se inventó un fallo ni se modificó lógica de producción: la mejora acotada es cubrir la conexión que antes no se probaba. Primera referencia y verificación final aprobaron, sin bloqueos ni reintentos.
- Medición de referencia/verificación: 100 ediciones sintéticas, 400 operaciones simuladas (lectura, comparación de duplicados, escritura e historial) en ambas; cero consultas reales. Tiempos 12.728 / 14.216 ms, sin afirmación de mejora de rendimiento. No existe cambio de algoritmo antes/después en esta ejecución.
- Suite final: 28 archivos / 150 pruebas aprobadas, exit 0; build completo con TypeScript exit 0. Sin cambio visual, no corresponde revisar UI.
- Entorno propio: Vitest Node, clave y URL de base sintéticas; getPrismaClient completamente sustituido, sin conexión. Registros e historial solo en memoria. No se cargaron secretos ni datos reales. Sin Jobs, SMTP, outreach, WhatsApp, comunicaciones, migraciones, servidor o puertos.
- El mock transaccional no implementa rollback ni comprueba aislamiento PostgreSQL o entre organizaciones; esas garantías siguen fuera de lo verificado.
- Archivos: test nuevo; este registro; outputs/leads-seguimiento/2026-11-22/{reference-tests.txt,reference.json,verification.json,tests.txt,build.txt}.
- Sin commit, push, merge, despliegue ni cambios en automatizaciones. No se requiere acción del usuario por esta verificación saludable.

Siguiente paso: revisar el coste de búsqueda de duplicados en ediciones parciales con datos sintéticos; demostrar oportunidad y preservar criterios de coincidencia antes de optimizar. PostgreSQL propio de prueba y publicación siguen pendientes.

## 2026-11-23 — comparación de nombres duplicados
- Exclusión: bloqueo cooperativo adquirido con CreateNew; sin procesos identificados de este repositorio; cambios anteriores conservados. Sin AGENTS.md físico encontrado en repositorio y ancestros comprobados; aplicadas instrucciones del chat.
- Oportunidad demostrada: Dice buscaba y eliminaba cada bigrama en un arreglo; coste cuadrático con nombres largos sin coincidencias. No se omite la comprobación de duplicados al editar parcialmente: cambiaría las reglas existentes.
- Implementado: lib/dedupe.ts cuenta frecuencias con Map y consume cada coincidencia una sola vez. Conserva multiplicidad, umbrales, orden de registros y prioridad de razones. No cambia consultas, permisos ni interfaz.
- Referencia sintética: 300 comparaciones de nombres largos, 546.532 ms; después 35.920 ms (93.4% menos en esta muestra). Consultas reales antes/después: 0/0; no es medición de PostgreSQL ni latencia de producción. Un resultado por fase, sin afirmar mejora para nombres habituales.
- Probado: equivalencia con algoritmo anterior en 8100 pares deterministas, acentos, vacíos, bigramas repetidos y selección del primer registro. Suite completa: 29 archivos, 153 pruebas aprobadas. Build aprobado; git diff --check aprobado. Sin pruebas activas externas ni contactos reales.
- Archivos: lib/dedupe.ts; lib/__tests__/dedupe-equivalence.test.ts; este registro; outputs/leads-seguimiento/2026-11-23/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Intentos: uno; ningún bloqueo nuevo. Sin commit, push, despliegue, migraciones, comunicaciones ni ejecución de Jobs/outreach/SMTP/WhatsApp.
- Pendiente de publicar. PostgreSQL propio de prueba sigue pendiente; no se verificó aislamiento por usuario/organización en base real.

Siguiente paso: martes, revisar bugs y seguridad del flujo de edición/duplicados mediante código y fixtures locales; preservar criterios y no consultar datos reales.

## 2026-11-24 — martes: validación de edición y seguridad
- Retomado registro. Sin AGENTS.md físico en repositorio ni ancestros comprobados; aplicadas instrucciones del chat. Sin procesos identificados de este repositorio/vitest; bloqueo cooperativo adquirido con CreateNew. Conservados todos los cambios previos.
- Reproducido en entorno propio local: NextRequest y ruta PATCH reales, autenticación real con clave ficticia, servicio de actualización simulado, sin red/base real. Arrays y JSON malformado llegaban a updateProspect con objeto vacío; el servicio puede recalcular datos derivados y registrar una edición. Null devolvía 400 por excepción incidental. Referencia: 6 pruebas fallidas, 7 aprobadas.
- Implementado: PATCH rechaza cuerpos no objeto, arrays y JSON malformado con INVALID_PAYLOAD/400 antes de actualizar, reutilizando patrón POST existente. Autenticación sigue antes del procesamiento; campos omitidos y null explícito conservan comportamiento probado.
- Evidencia de 100 solicitudes sintéticas con array: antes 100 llamadas al servicio simulado en 5.179 ms; después 0 llamadas en 8.326 ms. Consultas reales 0/0. No se afirma mejora de latencia; evita operaciones inválidas. No se midió PostgreSQL ni aislamiento real por organización/usuario.
- Probado: 29 archivos/161 pruebas aprobadas; build aprobado (exit 0); git diff --check aprobado. Sin interfaz modificada. Revisión de conexiones: auth, omisiones, null, actualización parcial y conflictos cubiertos por suite local.
- Archivos: app/api/prospects/[id]/route.ts; lib/__tests__/prospect-patch-omission.test.ts; este registro; outputs/leads-seguimiento/2026-11-24/{reference-tests.txt,before.json,after.json,tests.txt,build.txt,change.patch}.
- Un intento de corrección. Sin commit/push, despliegue, migraciones, datos reales, Jobs, outreach, SMTP, WhatsApp ni mensajes.
- Implementado y probado localmente; pendiente de publicar.

Siguiente paso prioritario: reproducir y corregir PATCH con objeto vacío o sin campos editables; actualmente puede recalcular derivados. PostgreSQL propio de prueba sigue pendiente.

## 2026-11-25 — rechazo de ediciones vacías
- Retomado pendiente prioritario. Sin AGENTS.md físico en repositorio ni ancestros comprobados; aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido y cambios previos conservados.
- Reproducido con ruta real, autenticación ficticia local y servicio simulado: objetos vacíos, desconocidos o con tipos ignorados llegaban como {} al servicio. Cuatro casos fallaban antes de corregir (15 pasaban).
- Implementado: después de seleccionar campos válidos, PATCH rechaza colección vacía con INVALID_PAYLOAD/400 antes de invocar updateProspect. Conserva null explícito permitido, cadenas vacías y ediciones parciales con campos desconocidos adicionales.
- Medición local sintética, 100 objetos vacíos: antes 100 llamadas al servicio simulado/4.887 ms; después 0/9.447 ms. Consultas reales 0/0. Evita actualizaciones innecesarias; no demuestra menor latencia ni consultas PostgreSQL. No se verificó aislamiento real por organización/usuario.
- Probado: 29 archivos/167 pruebas aprobadas; build exit 0; git diff --check aprobado. Suite cubre autenticación, omisiones, null, duplicados, conflictos y edición parcial. Sin cambio visual.
- Archivos: app/api/prospects/[id]/route.ts; lib/__tests__/prospect-patch-omission.test.ts; este registro; outputs/leads-seguimiento/2026-11-25/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento de corrección. Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, comunicaciones ni tareas Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: reproducir la validación de campos de fecha meetingAt/proposalAt/closedAt con fixtures locales; revisar rechazo antes de acceder a persistencia. PostgreSQL propio de prueba sigue pendiente.

## 2026-11-26 — fechas de reunión, propuesta y cierre
- Retomado registro; revisadas instrucciones del chat y búsqueda AGENTS.md en repositorio/ancestros sin archivos encontrados. Sin procesos identificados del proyecto/vitest; bloqueo cooperativo CreateNew adquirido. Conservados cambios previos y .data/ ajeno sin abrirlo.
- Reproducción propia local: updateProspect real con acceso a cliente de base sustituido por un límite que siempre lanza error; nueve casos de fechas inválidas llegaban a ese límite. Referencia 9 pruebas fallidas/21 aprobadas en archivo enfocado.
- Implementado: valida meetingAt, proposalAt y closedAt antes de obtener cliente; error claro en español por fecha inválida. Mantiene contrato existente para undefined, null, cadena vacía y fecha válida. No cambia autorización, consultas ni criterios de duplicados.
- Medición sintética de 100 fechas inválidas: antes 100 accesos al cliente simulado, 0 errores de validación, 1.198 ms; después 0 accesos, 100 errores correctos, 1.403 ms. Consultas reales 0/0; no se afirma mejora de latencia ni medición PostgreSQL.
- Probado: suite completa 29 archivos/189 pruebas aprobadas; build exit 0; git diff --check aprobado. Revisados guardado de fechas y contrato opcional; sin cambios visuales. Aislamiento real por usuario/organización y persistencia PostgreSQL no verificados.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-followup-validation.test.ts; este registro; outputs/leads-seguimiento/2026-11-26/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento de corrección. Implementado y probado localmente; publicación pendiente. Sin commit/push, despliegue, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: integrar fechas inválidas con PATCH real y persistencia simulada, comprobando respuesta 400 y ausencia de cambios/historial; revisar mensajes sin exponer detalles internos. PostgreSQL propio de prueba pendiente.

## 2026-11-27 — integración de fechas con edición e historial
- Retomado pendiente. Sin AGENTS.md físico en repositorio/ancestros comprobados; aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo cooperativo CreateNew adquirido. Conservados cambios y .data/ ajeno sin abrirlo.
- Oportunidad: la validación reciente tenía pruebas de servicio; faltaba comprobar su integración con PATCH real y ausencia de escrituras/eventos cuando la petición combina fecha inválida y siguiente acción.
- Implementado: nueve casos nuevos en prospect-partial-edit-integration.test.ts. Seis casos verifican 400, cuerpo exacto seguro, registro sin cambios y cero lecturas/búsquedas/escrituras/eventos; tres casos verifican persistir fecha válida, limpiar con null y mantener responsable/historial. Ruta, servicio y autenticación reales con credenciales ficticias; persistencia en memoria simulada. Ningún cambio de producto necesario.
- Referencia 100 ediciones sintéticas: 400 operaciones simuladas/16.130 ms; verificación 400/14.883 ms. Consultas reales 0/0. No constituye mejora de rendimiento; variación de ejecución local. Fechas inválidas no acceden a persistencia simulada.
- Probado: suite completa 29 archivos/198 pruebas aprobadas; tras fortalecer cuerpo exacto, archivo enfocado 12 pruebas aprobadas; git diff --check aprobado. No se repitió build porque solo cambió cobertura de pruebas; build anterior aprobado el 26. Sin cambios visuales.
- Limitaciones: mock transaccional no verifica rollback, PostgreSQL ni aislamiento real por usuario/organización. No se contactó producción ni terceros.
- Archivos: lib/__tests__/prospect-partial-edit-integration.test.ts; este registro; outputs/leads-seguimiento/2026-11-27/{before.json,after.json,reference-tests.txt,tests.txt,focused-tests.txt}. Archivos locales recuperables.
- Sin bloqueos nuevos, un intento. Pruebas implementadas y aprobadas; publicación pendiente. Sin commit/push, despliegue, datos reales, mensajes, migraciones ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: revisar duplicados al borrar explícitamente email/teléfono; reproducir si el candidato usa el valor anterior en vez del valor vacío y comprobar criterios con fixtures locales. PostgreSQL propio de prueba pendiente.

## 2026-11-28 — duplicados al limpiar email/teléfono
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados. Aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Conservados cambios ajenos y .data/ sin leer.
- Reproducido en PATCH y servicio reales con autenticación ficticia y persistencia simulada: al limpiar email/teléfono, || reutilizaba el valor antiguo para buscar duplicados y rechazaba la corrección. Dos casos fallaban antes del cambio; 16 aprobados.
- Implementado: candidato de duplicados usa valor nuevo cuando es string, incluida cadena vacía; campo omitido conserva valor anterior. Sin cambiar algoritmo, umbrales, consultas ni autorización.
- Pruebas nuevas: limpiar email/teléfono duplicado se acepta; omitirlos sigue detectando duplicados; coincidencia por nombre sigue bloqueando. Medición 100 solicitudes: antes 0 aceptadas, 200 lecturas/0 escrituras simuladas, 10.769 ms; después 100 aceptadas, 200 lecturas/200 escrituras simuladas, 15.330 ms. Escrituras incluyen actualización y evento. Consultas reales 0/0; no es mejora de velocidad, es corrección funcional.
- Probado: suite 29 archivos/204 pruebas aprobadas; build exit 0; git diff --check aprobado. Sin cambios visuales. No se verificó PostgreSQL, rollback ni aislamiento real por usuario/organización.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-partial-edit-integration.test.ts; este registro; outputs/leads-seguimiento/2026-11-28/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento, sin bloqueos nuevos. Implementado y probado localmente; pendiente de publicar. Sin commit/push, despliegue, migraciones, datos reales, comunicaciones ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: revisar duplicados cuando se sustituye email/teléfono por otro valor y normalizaciones equivalentes; comprobar que no se crean falsos negativos con fixtures. PostgreSQL propio de prueba pendiente.

## 2026-11-29 — regresión de sustitución y normalización de duplicados
- Retomado pendiente; sin AGENTS.md físico en repositorio/ancestros comprobados. Aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Conservados todos los cambios ajenos y .data/ sin abrir.
- Oportunidad de cobertura: corrección anterior cubría borrado/omisión; faltaba sustitución por nuevo valor y equivalencia por normalización. Referencia enfocada aprobada antes de agregar pruebas; no se reprodujo un nuevo fallo de producto.
- Implementado: cuatro pruebas de integración adicionales con PATCH/servicio/auth reales y persistencia simulada. Sustitución por email con mayúsculas/espacios o teléfono con formato bloquea duplicado normalizado sin escribir ni crear historial; sustitución única se guarda normalizada aunque el valor anterior esté duplicado, conservando responsable y seguimiento.
- Medición sintética de regresión existente (100 borrados): antes 100 aceptados, 200 lecturas/200 escrituras simuladas, 11.081 ms; después mismos conteos, 10.706 ms. Consultas reales 0/0. Sin cambio de algoritmo ni afirmación de mejora de rendimiento.
- Probado: suite completa 29 archivos/208 pruebas aprobadas; git diff --check aprobado. Solo cobertura modificada; no se repitió build, último aprobado el 28. Sin cambio visual. PostgreSQL, rollback y aislamiento real por usuario/organización siguen sin verificar.
- Archivos: lib/__tests__/prospect-partial-edit-integration.test.ts; este registro; outputs/leads-seguimiento/2026-11-29/{before.json,after.json,reference-tests.txt,tests.txt}. Trabajo local recuperable.
- Un intento; sin bloqueos nuevos. Pruebas implementadas y aprobadas; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: retomar filtros y paginación; inspeccionar validación de límites/páginas y reproducir con datos sintéticos antes de modificar. PostgreSQL propio de prueba pendiente.

## 2026-11-30 — límites de consulta estrictos
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados. Aplicadas instrucciones del chat. Sin procesos del proyecto/vitest identificados; bloqueo CreateNew adquirido; trabajo ajeno preservado.
- Reproducción: parseLimit aceptaba prefijos de enteros (2.5, 10junk, 1e2) y números fuera de precisión segura. Cuatro casos fallaban, once pasaban. Prueba GET real, auth ficticia y cliente simulado. Primer intento de fixture falló por mock incompleto de env; segundo con mock parcial funcionó. Un intento de corrección de producto.
- Implementado: exige dígitos decimales completos tras trim y entero seguro positivo; conserva fallback, ceros iniciales, espacios externos y máximo 100. No cambia permisos ni consultas válidas.
- 100 solicitudes limit=10junk: antes 0 rechazadas/100 consultas simuladas/4.964 ms; después 100 rechazadas/0 consultas simuladas/4.236 ms. Consultas reales 0/0; no representa medición PostgreSQL ni latencia de producción.
- Probado: 30 archivos/223 pruebas aprobadas; build exit 0; git diff --check aprobado. Sin cambio visual. Aislamiento real por usuario/organización no verificado.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-limit-validation.test.ts; este registro; outputs/leads-seguimiento/2026-11-30/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: martes revisar bugs/seguridad en límites y filtros, ampliar contrato GET (auth/estado inválido) con fixtures; PostgreSQL propio de prueba sigue pendiente.

## 2026-12-01 — martes: contrato seguro de filtros GET
- Retomado pendiente. Sin AGENTS.md físico en repositorio/ancestros comprobados; aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Conservados cambios ajenos; .data/ sin abrir.
- Oportunidad de cobertura demostrada: pruebas previas cubrían límites, faltaba validar autenticación antes de filtros y consulta exacta por estado. Revisión de código confirma requireBearer antes de procesar filtros y estados restringidos al conjunto existente. No se reprodujo fallo nuevo.
- Implementado: ocho casos de integración local con GET/listProspects/auth reales y findMany simulado. Sin autenticación o con clave incorrecta: 401 sin consulta ni respuesta de validación de filtros. Estado inválido: 400 sin consulta. Cuatro estados válidos conservan where exacto y take=100; petición sin filtros limita a 20.
- Medición sintética de 100 límites inválidos: antes 100 rechazados/0 consultas simuladas/5.322 ms; después 100/0/6.497 ms. Consultas reales 0/0. Sin cambio de producto ni afirmación de mejora de velocidad.
- Probado: 30 archivos/231 pruebas aprobadas; git diff --check aprobado. Solo pruebas modificadas, no se repitió build; último build aprobado el 30. Sin cambios visuales. Aislamiento por usuario/organización en base real no verificado; esta prueba solo comprueba frontera de autenticación existente.
- Archivos: lib/__tests__/prospect-limit-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-01/{before.json,after.json,reference-tests.txt,tests.txt}. Local recuperable.
- Un intento, sin bloqueos nuevos. Cobertura implementada y probada; publicación pendiente. Sin commit/push, producción, datos reales, migraciones, mensajes ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: inspeccionar paginación de dashboard en lib/data.ts y reproducir páginas fuera de rango/valores no finitos con fixtures, conservando filtros y orden estable. PostgreSQL propio de prueba pendiente.

## 2026-12-02 — paginación inválida del dashboard
- Retomado registro; ruta real localizada en lib/dashboard.ts (lib/data.ts del pendiente no existe). Sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Cambios ajenos preservados.
- Reproducción propia local: ambos cargadores enviaban Infinity, NaN, negativos, fracciones o tamaño cero a consultas, o desactivaban paginación por falsy. 18 casos fallaban/4 pasaban. Cliente simulado; ninguna base real.
- Implementado: helper compartido exige página/tamaño enteros positivos seguros y desplazamiento seguro antes de obtener cliente. Paginación opcional exige par válido si se suministra algún parámetro. Lectura intencionada sin ambos parámetros conserva contrato y evita count. Filtros/orden estable/página válida se conservan.
- Medición 100 páginas Infinity: antes 200 consultas simuladas/0.321 ms; después 0/0.854 ms. Consultas reales 0/0. Corrección preventiva, no mejora de latencia demostrada.
- Probado: 31 archivos/253 pruebas aprobadas; build exit 0; git diff --check aprobado. Sin cambio visual. No se verificó PostgreSQL, páginas válidas fuera del total ni aislamiento real usuario/organización.
- Archivos: lib/dashboard.ts; lib/__tests__/dashboard-pagination-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-02/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento, sin bloqueos nuevos. Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: comprobar llamadas con paginación parcial y rangos grandes con fixtures, más filtros scheduledOnly/unscheduledOnly; revisar límites de desplazamiento admitidos por persistencia en entorno propio antes de definir política. PostgreSQL propio de prueba pendiente.

## 2026-12-03 — filtros y paginación parcial
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido; trabajo ajeno preservado.
- Oportunidad de cobertura: faltaban llamadas con parámetros parciales y coherencia de filtros entre filas y total tras la validación anterior. No se reprodujo fallo nuevo.
- Implementado: cinco pruebas adicionales. Parámetros parciales rechazan antes del cliente; filtros scheduledOnly/unscheduledOnly mantienen where idéntico en listado/count y orden estable; página válida fuera del total conserva items vacío y total correcto. Persistencia simulada, ningún contacto real.
- Referencia/verificación de 100 solicitudes inválidas: 0/0 consultas simuladas, 0/0 reales, 0.393/0.612 ms. Sin cambio de producto ni mejora de rendimiento afirmada. Rangos grandes que exceden capacidad real del proveedor no se verificaron: falta PostgreSQL propio de prueba; no se inventó política de límites.
- Probado: 31 archivos/258 pruebas aprobadas; git diff --check aprobado. Solo pruebas; no se repitió build, último aprobado el 2. Sin cambio visual. No verifica aislamiento real usuario/organización ni permisos adicionales.
- Archivos: lib/__tests__/dashboard-pagination-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-03/{before.json,after.json,reference-tests.txt,tests.txt}. Recuperables localmente.
- Un intento; sin bloqueos nuevos. Cobertura implementada y probada; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: revisar historial de contactos (orden estable y límite de eventos) con fixtures locales; demostrar oportunidad antes de modificar. PostgreSQL propio de prueba pendiente.

## 2026-12-04 — orden estable del historial
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Cambios ajenos preservados.
- Oportunidad reproducida con fixture propio: doce eventos con igual createdAt y dos órdenes físicos legales producían subconjuntos distintos al limitar a diez. Una prueba fallaba/una pasaba. Simulación de almacenamiento, no prueba PostgreSQL.
- Implementado: historial de getProspectDetail ordena por createdAt descendente y desempata por id ascendente. Conserva límite diez, campos seleccionados y where por prospecto. Sin alterar eventos ni contactos.
- Medición de 100 lecturas sintéticas: antes 100 consultas simuladas/1.421 ms; después 100/1.751 ms. Consultas reales 0/0; corrección de determinismo, sin mejora de rendimiento afirmada.
- Probado: 32 archivos/260 pruebas aprobadas; build exit 0; git diff --check aprobado. Prueba confirma selección estable de diez eventos y serialización de fecha. Sin modificación visual; no se abrió interfaz porque el cambio es orden de datos y se validó contrato. PostgreSQL/aislamiento real por usuario/organización no verificados.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-history-order.test.ts; este registro; outputs/leads-seguimiento/2026-12-04/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento; sin bloqueos nuevos. Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: ampliar historial con fechas distintas y contacto inexistente/autenticación de GET detalle usando fixtures; comprobar aislamiento por id en contrato simulado. PostgreSQL propio de prueba pendiente.

## 2026-12-05 — acceso y serialización del historial
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados, aplicadas instrucciones del chat. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Trabajo ajeno preservado.
- Oportunidad: historial estable cubierto por servicio, faltaba frontera GET detalle y fechas diferentes. Implementadas cuatro pruebas adicionales con GET/servicio/auth reales, credenciales ficticias y persistencia simulada. Sin auth o con clave errónea: 401 sin lecturas; contacto inexistente: 404 y where exacto por id; fechas diferentes conservan serialización y contrato de orden/límite diez.
- No se reprodujo fallo nuevo ni se cambió producto. El mock proporciona eventos ya ordenados para fechas diferentes: se comprueba contrato de consulta/serialización, no ordenamiento real PostgreSQL ni aislamiento multiusuario.
- Referencia/verificación 100 lecturas sintéticas: 100/100 consultas simuladas, 0/0 reales, 1.686/1.784 ms. Sin mejora de rendimiento afirmada.
- Probado: 32 archivos/264 pruebas aprobadas; archivo enfocado repetido tras anotación de tipos; git diff --check aprobado. Solo pruebas, no se repitió build; último aprobado el 4. Sin cambios visuales.
- Archivos: lib/__tests__/prospect-history-order.test.ts; este registro; outputs/leads-seguimiento/2026-12-05/{before.json,after.json,reference-tests.txt,tests.txt,focused-tests.txt}. Local recuperable.
- Un intento, sin bloqueos nuevos. Cobertura implementada y probada; publicación pendiente. Sin commit/push, producción, datos reales, migraciones, mensajes ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: revisar seguimiento de contactos sin próximo paso en filtros existentes, localizar oportunidad concreta y reproducir con fixtures antes de editar. PostgreSQL propio de prueba pendiente.

## 2026-12-06 — datos de seguimiento sin próximo paso
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido. Cambios ajenos preservados.
- Inspección: búsqueda de tabla incluye identidad, origen y estado; no existe filtro específico de próximo paso. No se añadió requisito nuevo ni interfaz. Cargadores ya seleccionan nextAction/owner/nextFollowupAt; oportunidad concreta de cobertura para no perder la diferencia entre seguimiento pendiente y asignado.
- Implementado: dos pruebas sobre ambos cargadores reales con cliente simulado, filas sintéticas sin próximo paso/responsable/fecha y otra asignada. Verifican selección de campos, valores vacíos conservados, fecha serializada y estado/total intactos. No se reprodujo fallo nuevo ni se cambió producto.
- Medición de regresión existente, 100 páginas inválidas: antes/después 0/0 consultas simuladas y 0/0 reales, 0.429/0.540 ms. No mide búsqueda de seguimiento ni demuestra mejora de rendimiento.
- Probado: 32 archivos/266 pruebas aprobadas; git diff --check aprobado. Solo pruebas, no se repitió build; último aprobado el 4. Sin cambios visuales. PostgreSQL y aislamiento real usuario/organización no verificados.
- Archivos: lib/__tests__/dashboard-pagination-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-06/{before.json,after.json,reference-tests.txt,tests.txt}. Local recuperable.
- Un intento; sin bloqueos nuevos. Cobertura implementada y probada; publicación pendiente. Sin commit/push, producción, datos reales, migraciones, mensajes ni Jobs/outreach/SMTP/WhatsApp. Verificación saludable sin acción requerida.

Siguiente paso: revisar orden estable en listProspects (API GET) frente al dashboard y demostrar empates con fixtures, conservando filtros y límite. PostgreSQL propio de prueba pendiente.

## 2026-12-07 — orden estable en listado API
- Retomado registro; sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido; cambios ajenos preservados.
- Reproducción sintética: GET/listProspects reales con cliente simulado; tres contactos de igual createdAt y límite dos cambian de subconjunto al alternar orden físico permitido. Una prueba fallaba/23 pasaban antes del cambio. No es reproducción PostgreSQL.
- Implementado: listProspects usa createdAt desc + id asc, patrón existente del dashboard. Conserva filtros, límite, campos seleccionados y autenticación. Una consulta por listado antes/después; no hay nuevas lecturas.
- Referencia/verificación de regresión (100 límites inválidos): 100 rechazados, 0 consultas simuladas/reales en ambas fases, 3.485/4.335 ms. Esta medición corresponde al rechazo de límites, no al coste del orden en base; no se afirma mejora de rendimiento del listado. Empates verifican mismo subconjunto después.
- Probado: 32 archivos/267 pruebas aprobadas; git diff --check aprobado. Build registrado por separado. Sin cambio visual. Aislamiento real usuario/organización y coste PostgreSQL no verificados.
- Archivos: lib/prospects.ts; lib/__tests__/prospect-limit-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-07/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento, sin bloqueos nuevos. Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: martes revisar exposición de errores de GET listado/detalle con fallos de persistencia simulados; demostrar respuesta actual antes de corregir. PostgreSQL propio de prueba pendiente.
- Validación adicional: build aprobado (exit 0).

## 2026-12-08 — martes: errores seguros del listado
- Retomado pendiente. Sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido; cambios ajenos preservados.
- Reproducido en entorno propio local: GET listado/servicio/auth reales y persistencia simulada. Error de base ficticio se devolvía literalmente en respuesta 500. Una prueba fallaba/25 pasaban; ningún acceso a producción o tercero.
- Implementado: GET listado devuelve mensaje genérico existente y conserva código PROSPECT_LIST_FAILED/500; ya no expone error.message de persistencia. No cambia consultas, filtros, límites ni autorización. Alcance acotado al listado; GET detalle conserva pendiente separado.
- 100 fallos sintéticos: antes 100 respuestas exponían detalle ficticio, 100 consultas simuladas/5.868 ms; después 0 exposiciones, 100 consultas simuladas/8.526 ms. Consultas reales 0/0; no es mejora de rendimiento ni medición de producción.
- Probado: 32 archivos/269 pruebas aprobadas; build exit 0; git diff --check aprobado. Regresiones de auth, filtros, límites y orden cubiertas en suite. Sin cambio visual. No se verificó aislamiento real usuario/organización ni PostgreSQL.
- Archivos: app/api/prospects/route.ts; lib/__tests__/prospect-limit-validation.test.ts; este registro; outputs/leads-seguimiento/2026-12-08/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento, sin bloqueos nuevos. Implementado y probado localmente; publicación pendiente. Sin commit/push, despliegue, datos reales, migraciones, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: revisar GET detalle para errores de persistencia sin confundir contacto inexistente con fallo interno; reproducir y conservar 404 legítimo. PostgreSQL propio de prueba pendiente.

## 2026-12-09 — errores seguros de detalle
- Retomado pendiente; sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido; trabajo ajeno preservado.
- Reproducción propia local: GET detalle/servicio/auth reales y cliente simulado. Error ficticio de persistencia exponía detalles y respondía 404. Una prueba fallaba/siete pasaban; ningún acceso externo.
- Implementado: error de dominio ProspectNotFoundError solo para ausencia en getProspectDetail; ruta conserva 404 legítimo y responde mensaje genérico/500 para otros errores. No cambia autenticación, selección, consultas ni historial.
- 100 fallos sintéticos: antes 100 exposiciones, 0 respuestas 500, 100 consultas simuladas/5.482 ms; después 0 exposiciones, 100 respuestas 500, 100 consultas simuladas/6.047 ms. Consultas reales 0/0; sin afirmación de mejora de rendimiento.
- Probado: 32 archivos/271 pruebas aprobadas; git diff --check aprobado. Suite conserva 404 legítimo, acceso autorizado/no autorizado y serialización del historial. Build registrado al terminar. Sin cambio visual; PostgreSQL/aislamiento real usuario/organización no verificados.
- Archivos: lib/prospect-errors.ts; lib/prospects.ts; app/api/prospects/[id]/route.ts; lib/__tests__/prospect-history-order.test.ts; este registro; outputs/leads-seguimiento/2026-12-09/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento, sin bloqueos nuevos. Implementado y probado localmente; publicación pendiente. Sin commit/push, producción, migraciones, datos reales, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: revisar consumidores de getProspectDetail y respuesta de error tipada ante ausencia; ampliar regresión sin tocar otros flujos. PostgreSQL propio de prueba pendiente.
- Validación adicional: build aprobado (exit 0).

## 2026-12-10 — errores de detalle en dashboard
- Nuevas instrucciones aplicadas: rama agentes, fetch origin agentes y comparación HEAD...origin/agentes 0/0 antes de editar (77ba34a). Checkout inicialmente limpio; cambios previos ya presentes en esta base. Sin worktrees duplicados. Sin AGENTS.md físico en repositorio/ancestros comprobados; instrucciones del chat aplicadas. Sin procesos identificados del proyecto/vitest; bloqueo CreateNew adquirido.
- Revisados consumidores de getProspectDetail: API y página/metadata. Reproducido con página real, servicio y navegación simulados: fallo de persistencia se convertía en notFound. Una prueba fallaba/dos pasaban.
- Implementado: página usa notFound solo para ProspectNotFoundError; otros errores se propagan al manejo existente. Metadata conserva título genérico. No se añade diseño ni interfaz nueva; verificación de navegación por prueba de función, sin navegador.
- 100 fallos sintéticos: antes 100 falsos notFound/100 lecturas simuladas/1.298 ms; después 0/100/0.485 ms. Consultas reales 0/0. No es medición de rendimiento PostgreSQL ni certificación de error visual en navegador.
- Probado: 37 archivos/298 pruebas aprobadas (base actual incluye pruebas externas previas); build exit 0; git diff --check aprobado. Ausencia legítima conserva notFound y fallo interno conserva identidad del error. No verifica aislamiento real usuario/organización.
- Archivos: app/dashboard/prospects/[id]/page.tsx; lib/__tests__/prospect-detail-page-errors.test.ts; este registro; outputs/leads-seguimiento/2026-12-10/{before.json,after.json,reference-tests.txt,tests.txt,build.txt,change.patch}.
- Un intento; sin bloqueos nuevos. Implementado y probado localmente en agentes; publicación pendiente por límite de automatización. Sin commit/push, merge, producción, datos reales, migraciones, mensajes ni Jobs/outreach/SMTP/WhatsApp.

Siguiente paso: revisar pruebas de error con rechazos no Error y confirmar ausencia legítima en consumidores, sin ampliar alcance visual. PostgreSQL propio de prueba pendiente.
