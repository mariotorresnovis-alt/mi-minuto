// Cafelillo: puente privado entre la app y tu Google Calendar.
// Se ejecuta en tu cuenta. Sin la clave que crea instalar(), no responde nada.
var APP = 'https://mariotorresnovis-alt.github.io/mi-minuto/';

function instalar() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('CLAVE')) p.setProperty('CLAVE', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  calendarios_();
  var a = new Date(), b = new Date(a.getTime() + 15 * 60000);
  Calendar.Events.insert({
    summary: 'Cafelillo: abre tu enlace',
    description: 'Abre este enlace en cada aparato para conectar la app. Es solo para ti: no lo compartas. Después puedes borrar este evento.\n\n' + APP + '#' + p.getProperty('CLAVE'),
    start: { dateTime: a.toISOString() }, end: { dateTime: b.toISOString() }
  }, 'primary');
  console.log('Listo. Busca en tu Google Calendar de hoy el evento "Cafelillo: abre tu enlace".');
}

function doGet() { return ContentService.createTextOutput('Cafelillo'); }

function doPost(e) {
  var r;
  try {
    var q = JSON.parse(e.postData.contents), k = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!k || q.k !== k) r = { e: 'bad_key' };
    else if (!Object.prototype.hasOwnProperty.call(OPS, q.op)) r = { e: 'bad_request' };
    else r = { d: OPS[q.op](q) };
  } catch (x) { r = { e: 'tool_error', m: String(x && x.message || x).slice(0, 200) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

var OPS = {
  list: function (q) {
    var out = {};
    q.ids.slice(0, 40).forEach(function (id) {
      try {
        var ev = [], t;
        do {
          var r = Calendar.Events.list(id, { timeMin: q.a, timeMax: q.b, singleEvents: true, orderBy: 'startTime', maxResults: 250, pageToken: t });
          (r.items || []).forEach(function (e) { ev.push(corto_(e)); });
          t = r.nextPageToken;
        } while (t && ev.length < 1500);
        out[id] = { events: ev };
      } catch (x) { out[id] = { e: 'tool_error' }; }
    });
    return out;
  },
  create: function (q) { return corto_(Calendar.Events.insert(q.ev, q.cal, { sendUpdates: 'none' })); },
  update: function (q) { return corto_(Calendar.Events.patch(q.ev, q.cal, q.id, { sendUpdates: 'none' })); },
  move: function (q) { return corto_(Calendar.Events.move(q.cal, q.id, q.to, { sendUpdates: 'none' })); },
  remove: function (q) { Calendar.Events.remove(q.cal, q.id, { sendUpdates: 'none' }); return {}; },
  all: function () {
    var p = PropertiesService.getUserProperties().getProperties(), o = {};
    Object.keys(p).forEach(function (k) { if (RUTA.test(k)) o[k] = JSON.parse(p[k]); });
    return o;
  },
  set: function (q) { return guardar_(q.path, function () { return q.v; }); },
  merge: function (q) { return guardar_(q.path, function (v) { if (!v) throw new Error('no existe'); return unir_(v, q.v); }); },
  del: function (q) { ruta_(q.path); PropertiesService.getUserProperties().deleteProperty(q.path); return {}; },
  cals: function () { return { nuevo: calendarios_(), v: 2 }; }
};

var RUTA = /^(days|someday|config)\/[\w-]{1,60}$/;
function ruta_(p) { if (!RUTA.test(p)) throw new Error('ruta'); }
function guardar_(path, f) {
  ruta_(path);
  var l = LockService.getUserLock(); l.waitLock(15000);
  try {
    var p = PropertiesService.getUserProperties(), v = p.getProperty(path), n = JSON.stringify(f(v ? JSON.parse(v) : null));
    if (n.length > 8500) throw new Error('demasiado grande');
    p.setProperty(path, n); return {};
  } finally { l.releaseLock(); }
}
function unir_(a, b) {
  var o = {}; Object.keys(a || {}).forEach(function (k) { o[k] = a[k]; });
  Object.keys(b).forEach(function (k) { var x = b[k]; o[k] = x && typeof x === 'object' && !Array.isArray(x) ? unir_(o[k] && typeof o[k] === 'object' ? o[k] : {}, x) : x; });
  return o;
}
function corto_(e) {
  var m = /Área: [a-z]+/.exec(e.description || '');
  return { id: e.id, status: e.status, summary: e.summary, start: e.start, end: e.end, recurringEventId: e.recurringEventId, description: m ? m[0] : undefined,
    attendees: (e.attendees || []).map(function (a) { return { self: !!a.self, responseStatus: a.responseStatus }; }) };
}
// Elige solo los calendarios tuyos que usas y añade los nuevos de cada cuatrimestre.
function calendarios_() {
  var p = PropertiesService.getUserProperties(), c = JSON.parse(p.getProperty('config/main') || '{}'), cals = c.cals || [{ id: 'primary', name: 'Principal', area: 'vida' }], n = 0, t, now = Date.now();
  var h = p.getProperty('vistos'), vistos = h ? JSON.parse(h) : null, todos = [];
  do {
    var r = Calendar.CalendarList.list({ pageToken: t, maxResults: 250 });
    (r.items || []).forEach(function (x) {
      if (x.primary || x.accessRole !== 'owner' || /classroom|#holiday|#contacts|birthday/i.test(x.id) || cals.some(function (y) { return y.id === x.id; })) return;
      var hu = x.id.slice(0, 10), nuevo = vistos && vistos.indexOf(hu) < 0; todos.push(hu);
      try {
        var v = Calendar.Events.list(x.id, { timeMin: new Date(now - 45 * 864e5).toISOString(), timeMax: new Date(now + 60 * 864e5).toISOString(), maxResults: 1, singleEvents: true });
        if (!nuevo && !(v.items || []).length) return;
      } catch (z) { return; }
      var s = String(x.summary || '').trim();
      cals.push({ id: x.id, name: s, area: /gym|gimnasio|deporte|entren/i.test(s) ? 'cuerpo' : /free|libre|ocio/i.test(s) ? 'libre' : /famil|amig|gente|pareja/i.test(s) ? 'gente' : /proyect|project|^20\s?s$|app|startup|negocio|trabajo/i.test(s) ? 'proyectos' : 'estudio' }); n++;
    });
    t = r.nextPageToken;
  } while (t);
  p.setProperty('vistos', JSON.stringify(todos));
  c.cals = cals; p.setProperty('config/main', JSON.stringify(c)); return n;
}
