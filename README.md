# Liga de Tenis en Arcilla

Sitio público para llevar una liga de tenis: tabla de posiciones, resultados, calendario por jornadas, llave de playoffs y fichas de jugadores. Los jugadores cargan sus resultados desde la página y el administrador los aprueba antes de que cuenten.

- **Sitio**: alojado en GitHub Pages (archivos estáticos, sin servidor propio).
- **Datos**: Cloud Firestore (Firebase). La tabla se calcula en el navegador a partir de los partidos aprobados.
- **Acceso**: administradores con correo y contraseña (Firebase Authentication); jugadores con sesión anónima, el PIN de la liga para inscribirse y una clave personal para todo lo demás.

## Estructura

```
index.html            Página pública
admin.html            Administración (requiere cuenta de administrador)
css/                  Estilos (tokens de color, base, componentes, administración)
js/core/              Lógica pura sin dependencias: formatos, validación de marcadores, estadísticas, tabla, calendario, playoffs, desafíos, modelo
js/db.js              Conexión a Firestore y suscripciones en tiempo real
js/auth.js            Sesión de administradores y jugadores
js/store.js           Escrituras en Firestore (resultados, propuestas, jugadores, configuración, historial)
js/ui/                Vistas de la página pública y de la administración
js/demo-data.js       Datos de ejemplo para previsualizar sin Firebase
firestore.rules       Reglas de seguridad
tests/                Pruebas del núcleo (node --test)
```

## Cómo funciona

1. El administrador configura la liga en `admin.html` → Configuración: nombre, formato de liga (todos contra todos a 1 o 2 vueltas, liga libre, con o sin playoffs), formato de partido (2 sets + super tiebreak, mejor de 3, 1 set, mejor de 5, libre), puntos por victoria y derrota, criterios de desempate (presets USTA/ATP, ITF, universitario o un orden propio) y el PIN para los jugadores.
2. Agrega jugadores y genera el calendario (método del círculo; con número impar hay un "libre" por jornada). Los jugadores también pueden pulsar **Inscribirme** en la página pública (nombre, contacto opcional y PIN); la inscripción queda pendiente y el administrador la aprueba, la aprueba con otro nombre o la rechaza desde **Pendientes**. Funciona incluso antes de configurar la liga, para reunir a los jugadores.
3. Un jugador entra con su perfil (ver **Clave personal**), pulsa **Cargar resultado**, elige rival y marcador. Solo puede cargar partidos propios. El envío queda **pendiente**.
4. El administrador lo ve en **Pendientes** y lo aprueba, lo edita y aprueba, o lo rechaza con un motivo. Solo entonces el partido se publica y la tabla cambia, al instante para todos. La pestaña del navegador muestra entre paréntesis cuántas inscripciones y resultados esperan revisión.
5. Todo cambio queda en **Historial**. El botón **Exportar respaldo** descarga la liga completa en JSON.

Los administradores adicionales crean su cuenta en `admin.html`, verifican su correo y pulsan **Solicitar acceso**; el propietario aprueba desde **Administradores**.

## Partidos a convenir (sin jornadas)

Si la liga no se juega por fechas sino "cuando se pueda", en Configuración → **Organización de los partidos** se elige **Partidos a convenir entre jugadores**. El formato de liga sigue mandando quién juega con quién y cuántas veces; solo cambia la coordinación:

1. El administrador carga los **Lugares de juego** (canchas habituales). Los jugadores siempre tienen además la opción "A convenir".
2. En la página pública aparece la sección **Partidos por jugar**. Un jugador pulsa **Proponer partido** (si aún no entró con su perfil, se le pide en ese momento): elige día, hora (opcional, puede marcarla como aproximada), lugar y nota, y si el partido es **abierto a cualquiera** o un **desafío a un rival** concreto.
3. Otro jugador pulsa **Aceptar** (en un desafío directo, solo el rival elegido). El partido pasa a **Acordado** y ambos lo ven con botones para **Cargar resultado**, **Compartir** (WhatsApp) y **Cancelar**.
4. Al cargar el resultado desde la tarjeta, el formulario viene prellenado y el envío queda pendiente como siempre. Cuando el administrador lo aprueba, el partido acordado pasa a **Jugado**.
5. Cada jugador ve **Te falta jugar con…** con los rivales que le quedan según el formato, y puede desafiarlos desde ahí. El administrador ve todo en la pestaña **Por jugar** y puede cancelar o ingresar el resultado él mismo.
6. Al proponer se puede marcar **Ya reservé la cancha**, para que los demás sepan qué horarios ya tienen cancha. Al aceptar, aparece la animación de **¡Match!** con las raquetas.
7. En **Mi perfil** cada jugador sube su **foto** (se recorta y reduce en el navegador; la ven todos) y su **correo** (privado) para recibir los avisos: cuando lo desafían y cuando se acuerda un partido. Los tres primeros de la tabla llevan **corona de oro, plata y bronce** sobre la foto, y cambia sola cuando la tabla cambia.

Activar este modo no borra nada: los partidos aprobados siguen contando igual y el calendario por jornadas, si existía, se conserva oculto por si se vuelve al modo anterior. Los desafíos abiertos cuya fecha pasó se muestran como vencidos y no bloquean nada.

Colecciones nuevas: `desafios` (lectura pública, sin PIN), `accesosJugador/{uid}` (la identidad de cada navegador), `clavesJugador/{jugadorId}` (huella de la clave personal, solo administradores), `perfiles/{jugadorId}` (foto y marca de clave creada, pública) y `contactos/{jugadorId}` (correo, solo administradores). Tras actualizar hay que desplegar reglas e índices con `npm run rules`.

## Clave personal

Cada jugador tiene una clave propia, para que nadie pueda proponer, aceptar, cancelar, cargar resultados o cambiar la foto a nombre de otro:

1. La primera vez pulsa **Entrar** (arriba en la página pública), elige su nombre, escribe el **PIN de la liga** y crea su clave (mínimo 4 caracteres). El PIN no se vuelve a pedir.
2. Ese dispositivo lo recuerda: arriba aparece su foto y su nombre, y los formularios ya no preguntan quién es. En otro dispositivo basta con elegir su nombre y escribir la clave.
3. En **Mi perfil** puede subir su foto, guardar el correo para los avisos, cambiar la clave o salir del dispositivo. El correo no sirve para entrar.
4. Si alguien olvida su clave, o reclamó un perfil que no era el suyo, el administrador pulsa **Reiniciar clave** en Administración → Jugadores y el jugador crea una nueva con el PIN.

De la clave solo se guarda una huella (SHA-256) que las reglas comparan en cada operación; ni el administrador puede verla. Cambiar el PIN de la liga no saca a los jugadores que ya crearon su clave.

## Desarrollo

```bash
npm test                      # pruebas del núcleo
npm run check                 # sintaxis de los módulos del navegador
python3 -m http.server 8080   # servir en local
```

Las reglas de seguridad se prueban en el emulador con `npm run test:reglas` (necesita Java).

Vista previa sin Firebase: `http://localhost:8080/index.html?demo=1` y `http://localhost:8080/admin.html?demo=1&tab=config`.

## Puesta en marcha de Firebase

1. `npx firebase-tools login`
2. Crear el proyecto y la app web; copiar la configuración en `js/firebase-config.js` (`npx firebase-tools apps:sdkconfig web`).
3. Crear la base de datos Firestore (modo producción) y desplegar reglas e índices: `npx firebase-tools deploy --only firestore`.
4. En la consola de Firebase → Authentication: habilitar **Correo electrónico/contraseña** y **Anónimo**; en *Dominios autorizados* agregar el dominio de GitHub Pages.
5. El correo del propietario está fijado en `firestore.rules` (`emailPropietario`). Al crear esa cuenta en `admin.html` y verificar el correo, queda como primer administrador automáticamente.
6. Recomendado: en Google Cloud Console restringir la clave de API web a los dominios del sitio.

## Avisos por correo

El sitio no tiene servidor, así que los avisos se envían desde Google Apps Script con la cuenta del propietario del proyecto Firebase. El script `scripts/notificador-correo.gs` revisa cada 10 minutos las inscripciones y los resultados pendientes que aún no se han avisado, manda un correo a todos los administradores registrados (colección `admins`) con el resumen y marca cada documento con `avisado: true`. No expone ningún punto de entrada público.

1. Entrar a [script.google.com](https://script.google.com) con la misma cuenta de Google que es propietaria del proyecto Firebase y crear un proyecto nuevo.
2. En **Configuración del proyecto** (ícono de engranaje) marcar *Mostrar el archivo de manifiesto "appsscript.json" en el editor*.
3. Reemplazar el contenido de `appsscript.json` por el de `scripts/appsscript.json` y el de `Código.gs` por el de `scripts/notificador-correo.gs`. Revisar las variables `PROYECTO`, `CORREO_RESPALDO` y `URL_ADMIN` al inicio del script.
4. Seleccionar la función `instalar` en la barra superior y pulsar **Ejecutar**. Google pedirá autorizar el acceso a Firestore y al envío de correo; aceptar. Esa ejecución crea el disparador cada 10 minutos y hace la primera revisión.
5. Para probarlo, enviar una inscripción desde la página pública y esperar el correo. En **Activadores** se ve el historial de ejecuciones y los errores.

Si cambia el PIN o se agregan administradores no hay que tocar el script. Para dejar de recibir avisos, borrar el disparador en **Activadores**.

El mismo script avisa de los **partidos a convenir**: a los administradores cuando alguien propone un partido o se acuerda uno; al jugador desafiado cuando le llega un desafío directo; y a los dos jugadores cuando el partido queda acordado. Usa el correo que cada jugador guardó en **Mi perfil** o, si no, el contacto de su inscripción cuando es un correo.

## Licencia

Todos los derechos reservados. Ver `LICENSE`.
