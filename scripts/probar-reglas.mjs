// Prueba de firestore.rules contra el emulador de Firestore (requiere Java).
// Uso: npm run test:reglas
// Habla con el emulador por REST y usa tokens sin firma, que solo el emulador acepta.
const P = 'demo-liga';
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const BASE = `http://${HOST}/v1/projects/${P}/databases/(default)/documents`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (uid) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, iss: `https://securetoken.google.com/${P}`, aud: P, iat: 1, exp: 9999999999, firebase: { sign_in_provider: 'anonymous', identities: {} } })}.`;
const cab = (quien) => ({ 'Content-Type': 'application/json', ...(quien === 'owner' ? { Authorization: 'Bearer owner' } : quien ? { Authorization: `Bearer ${token(quien)}` } : {}) });
const val = (v) => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : typeof v === 'object' ? { mapValue: { fields: campos(v) } } : { stringValue: v };
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const nombre = (ruta) => `projects/${P}/databases/(default)/documents/${ruta}`;
const T = '__T__';
// escritura: { set: ruta, datos } | { upd: ruta, datos } | { del: ruta }
function aWrite(w) {
  if (w.del) return { delete: nombre(w.del) };
  const ruta = w.set || w.upd;
  const tiempos = Object.entries(w.datos).filter(([, v]) => v === T).map(([k]) => k);
  const resto = Object.fromEntries(Object.entries(w.datos).filter(([, v]) => v !== T));
  const out = { update: { name: nombre(ruta), fields: campos(resto) }, updateTransforms: tiempos.map((k) => ({ fieldPath: k, setToServerValue: 'REQUEST_TIME' })) };
  if (w.upd) { out.updateMask = { fieldPaths: Object.keys(resto) }; out.currentDocument = { exists: true }; }
  return out;
}
async function commit(quien, ...ws) {
  const r = await fetch(`${BASE}:commit`, { method: 'POST', headers: cab(quien), body: JSON.stringify({ writes: ws.map(aWrite) }) });
  return r.status;
}
async function leer(quien, ruta) { return (await fetch(`${BASE}/${ruta}`, { headers: cab(quien) })).status; }

let fallos = 0, n = 0;
async function espera(desc, promesa, ok) {
  const st = await promesa; n++;
  const paso = ok ? st === 200 : st === 403;
  if (!paso) fallos++;
  console.log(`${paso ? 'ok  ' : 'FALLA'} ${ok ? 'permite' : 'rechaza'}: ${desc}${paso ? '' : ` (HTTP ${st})`}`);
}
const H = (c) => c.repeat(64);
const hA = H('a'), hA2 = H('b'), hB = H('c'), hMal = H('d');
const accPin = (uid, pin) => ({ set: `accesosJugador/${uid}`, datos: { pin, jugadorId: '', claveHash: '', creadoEn: T } });
const accClave = (uid, j, h) => ({ set: `accesosJugador/${uid}`, datos: { pin: '', jugadorId: j, claveHash: h, creadoEn: T } });
const clave = (j, h) => ({ set: `clavesJugador/${j}`, datos: { hash: h, creadoEn: T } });
const perfil = (j, extra = {}) => ({ set: `perfiles/${j}`, datos: { foto: null, conClave: true, actualizadoEn: T, ...extra } });
const desafio = (id, uid, creador, extra = {}) => ({ set: `desafios/${id}`, datos: { tipo: 'abierto', creadorId: creador, creadoPorUid: uid, rivalId: null, fecha: '2026-12-05', hora: '', horaFlexible: false, lugarId: 'convenir', canchaReservada: false, nota: '', estado: 'abierto', creadoEn: T, ...extra } });
const propuesta = (id, uid, como, j1, j2, extra = {}) => ({ set: `propuestas/${id}`, datos: { fase: 'liga', jugador1: j1, jugador2: j2, fecha: '2026-12-01', formatoPartido: 'bo3', sets: [], estado: 'wo', ganador: j1, estadoPropuesta: 'pendiente', enviadoPorUid: uid, enviadoComo: como, creadoEn: T, ...extra } });

// Datos base (como propietario, sin pasar por reglas)
await commit('owner', { set: 'privado/acceso', datos: { pin: '2026' } }, { set: 'jugadores/j_a', datos: { nombre: 'Ana' } }, { set: 'jugadores/j_b', datos: { nombre: 'Beto' } }, { set: 'jugadores/j_c', datos: { nombre: 'Carla' } }, { set: 'admins/adm', datos: { email: 'x@y.z' } });

console.log('— Crear la clave');
await espera('entrar como Ana sin que exista clave', commit('u1', accClave('u1', 'j_a', hA)), false);
await espera('crear clave de Ana sin haber validado el PIN', commit('u1', clave('j_a', hA)), false);
await espera('validar un PIN incorrecto', commit('u1', accPin('u1', '0000')), false);
await espera('validar un PIN vacío', commit('u1', accPin('u1', '')), false);
await espera('validar el PIN correcto', commit('u1', accPin('u1', '2026')), true);
await espera('crear clave de un jugador inexistente', commit('u1', clave('j_zzz', hA)), false);
await espera('crear clave con huella mal formada', commit('u1', clave('j_a', 'abc')), false);
await espera('crear la clave de Ana con el PIN validado', commit('u1', clave('j_a', hA)), true);
await espera('entrar como Ana con su clave', commit('u1', accClave('u1', 'j_a', hA)), true);
await commit('u2', accPin('u2', '2026'));
await espera('otro con el PIN pisa la clave de Ana', commit('u2', clave('j_a', hMal)), false);
await espera('segundo dispositivo con clave equivocada', commit('u2', accClave('u2', 'j_a', hMal)), false);
await espera('segundo dispositivo con la clave correcta (sin PIN)', commit('u2', accClave('u2', 'j_a', hA)), true);
await espera('sin sesión no se puede entrar', commit(null, accClave('u9', 'j_a', hA)), false);
await espera('escribir el acceso de otro navegador', commit('u2', accClave('u1', 'j_a', hA)), false);

console.log('— Perfil y correo');
await espera('Ana guarda su foto', commit('u1', perfil('j_a')), true);
await espera('Ana guarda foto y correo en lote', commit('u1', perfil('j_a'), { set: 'contactos/j_a', datos: { email: 'ana@x.cl', actualizadoEn: T } }), true);
await espera('Ana cambia la foto de Beto', commit('u1', perfil('j_b')), false);
await espera('Ana quita su marca de clave', commit('u1', perfil('j_a', { conClave: false })), false);
await espera('Ana escribe el correo de Beto', commit('u1', { set: 'contactos/j_b', datos: { email: 'x@x.cl', actualizadoEn: T } }), false);
await espera('Ana lee su correo', leer('u1', 'contactos/j_a'), true);
await commit('u3', accPin('u3', '2026'));
await espera('otro con PIN lee el correo de Ana', leer('u3', 'contactos/j_a'), false);
await espera('cualquiera lee los perfiles', leer(null, 'perfiles/j_a'), true);
await espera('Ana lee la huella de su clave', leer('u1', 'clavesJugador/j_a'), false);
await espera('otro lee el acceso de Ana', leer('u3', 'accesosJugador/u1'), false);

console.log('— Partidos a convenir');
await commit('u3', clave('j_b', hB)); await commit('u3', accClave('u3', 'j_b', hB));
await espera('Ana propone a su nombre', commit('u1', desafio('d1', 'u1', 'j_a')), true);
await espera('Ana propone a nombre de Beto', commit('u1', desafio('d2', 'u1', 'j_b')), false);
await espera('alguien solo con PIN propone', commit('u4', accPin('u4', '2026')).then(() => commit('u4', desafio('d3', 'u4', 'j_c'))), false);
const aceptar = (uid, j) => ({ upd: 'desafios/d1', datos: { estado: 'acordado', aceptadoPorId: j, aceptadoPorUid: uid, aceptadoEn: T } });
await espera('Ana acepta su propio partido', commit('u2', aceptar('u2', 'j_a')), false);
await espera('Beto acepta a nombre de Carla', commit('u3', aceptar('u3', 'j_c')), false);
await espera('Beto acepta el partido de Ana', commit('u3', aceptar('u3', 'j_b')), true);
const cancelar = (id, por) => ({ upd: `desafios/${id}`, datos: { estado: 'cancelado', canceladoPor: por, canceladoEn: T, motivoCancel: '' } });
await espera('Beto cancela diciendo que es el creador', commit('u3', cancelar('d1', 'creador')), false);
await espera('alguien solo con PIN cancela', commit('u4', cancelar('d1', 'creador')), false);
await espera('Ana cancela desde su segundo dispositivo', commit('u2', cancelar('d1', 'creador')), true);
await commit('u1', desafio('d4', 'u1', 'j_a')); await commit('u3', { upd: 'desafios/d4', datos: { estado: 'acordado', aceptadoPorId: 'j_b', aceptadoPorUid: 'u3', aceptadoEn: T } });
await espera('Beto, como rival, cancela el partido acordado', commit('u3', cancelar('d4', 'rival')), true);
await espera('cualquiera lee los desafíos', leer(null, 'desafios/d1'), true);

console.log('— Resultados');
await espera('Ana carga un resultado suyo', commit('u1', propuesta('p1', 'u1', 'j_a', 'j_a', 'j_b')), true);
await espera('Ana carga uno suyo figurando como jugador 2', commit('u1', propuesta('p2', 'u1', 'j_a', 'j_b', 'j_a')), true);
await espera('Ana carga un partido de Beto contra Carla', commit('u1', propuesta('p3', 'u1', 'j_a', 'j_b', 'j_c')), false);
await espera('Ana carga a nombre de Beto', commit('u1', propuesta('p4', 'u1', 'j_b', 'j_a', 'j_b')), false);
await espera('alguien solo con PIN carga un resultado', commit('u4', propuesta('p5', 'u4', 'j_c', 'j_c', 'j_a', { pin: '2026' })), false);
await espera('Ana lee su propio envío', leer('u1', 'propuestas/p1'), true);
await espera('Beto lee el envío de Ana', leer('u3', 'propuestas/p1'), false);

console.log('— Inscripción (sigue con PIN)');
const insc = (uid, pin) => ({ set: `inscripciones/i_${uid}_${pin}`, datos: { nombre: 'Nuevo Jugador', contacto: '', mensaje: '', estado: 'pendiente', enviadoPorUid: uid, pin, creadoEn: T } });
await espera('inscribirse con el PIN', commit('u5', insc('u5', '2026')), true);
await espera('inscribirse con PIN errado', commit('u5', insc('u5', '1111')), false);

console.log('— Cambiar y reiniciar la clave');
await espera('Beto cambia la clave de Ana', commit('u3', clave('j_a', hMal)), false);
await espera('Ana cambia su clave', commit('u1', clave('j_a', hA2)), true);
await espera('el otro dispositivo de Ana (clave vieja) guarda la foto', commit('u2', perfil('j_a')), false);
await espera('ese dispositivo renueva el acceso con la clave vieja', commit('u2', accClave('u2', 'j_a', hA)), false);
await espera('Ana, antes de renovar su acceso, guarda la foto', commit('u1', perfil('j_a')), false);
await espera('Ana renueva su acceso con la clave nueva', commit('u1', accClave('u1', 'j_a', hA2)), true);
await espera('Ana guarda la foto con la clave nueva', commit('u1', perfil('j_a')), true);
await espera('Ana borra la clave de Beto', commit('u1', { del: 'clavesJugador/j_b' }), false);
await espera('Ana sale de su dispositivo (borra su acceso)', commit('u2', { del: 'accesosJugador/u2' }), true);
await commit('owner', { del: 'clavesJugador/j_a' });
await espera('tras el reinicio, Ana guarda la foto', commit('u1', perfil('j_a')), false);
await espera('tras el reinicio, Ana propone', commit('u1', desafio('d9', 'u1', 'j_a')), false);
await espera('tras el reinicio, se crea una clave nueva con el PIN', commit('u4', clave('j_a', hA)), true);

console.log('— Cambios de PIN');
await commit('owner', { set: 'privado/acceso', datos: { pin: '7777' } });
await espera('con el PIN de la liga cambiado, Beto sigue proponiendo', commit('u3', desafio('d10', 'u3', 'j_b')), true);
await espera('el PIN antiguo ya no sirve para crear claves', commit('u6', accPin('u6', '2026')), false);
await commit('owner', { set: 'privado/acceso', datos: { pin: '' } });
await espera('sin PIN definido nadie valida un PIN vacío', commit('u6', accPin('u6', '')), false);

console.log(`\n${n - fallos}/${n} casos correctos`);
process.exit(fallos ? 1 : 0);
