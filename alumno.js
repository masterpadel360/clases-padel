/* ---------- App del alumno ---------- */
const P = { susp: {}, tab: "inicio", perfil: null, uid: null, a: null, turnos: {}, info: {}, cupos: {}, avisos: [], asis: [], comps: {}, reemp: {}, cargado: false, ocupado: false };
const DIA_MS = 86400000;
const inicioDe = (fecha, hora) => new Date(`${fecha}T${hora}:00-03:00`);
// Turnos suspendidos por Gabriel (lluvia o día sin clases): no se reservan ni se avisan.
const esSusp = (club, fecha, hora) => !!(P.susp || {})[`${club}|${fecha}|${hora}`] || !!(P.susp || {})[`${club}|${fecha}|*`];
const cupoId = (club, fecha, hora) => `${club}_${fecha}_${hhmmDe(hora)}`;
const fechaLarga = f => { const d = isoDate(f); return `${DIAS_LARGO[d.getDay()]} ${d.getDate()}`; };
const fechaRel = f => { const ayer = new Date(now); ayer.setDate(ayer.getDate() - 1); if (f === toISO(ayer)) return "Ayer"; const man = new Date(now); man.setDate(man.getDate() + 1); return f === hoyISO ? "Hoy" : f === toISO(man) ? "Mañana" : fechaLarga(f); };

// Sin notificaciones no se puede usar la app: pantalla completa que no se cierra hasta que las activen.
// Sin excepciones: si el navegador no las soporta (ej. abierto desde WhatsApp o Instagram), se le pide abrirla en Chrome o Safari.
// Excepción: si dio permiso pero el celu falló 2 veces al activarlas (problema del celu), entra con un cartel fijo arriba.
const NK_FALLAS = "notifFallas";
const notifPaseTec = () => { try { return Notification.permission === "granted" && Number(localStorage.getItem(NK_FALLAS) || 0) >= 2; } catch (e) { return false; } };
function cartelNotif(mostrar) {
  let c = document.getElementById("notifBanner");
  if (!mostrar) { if (c) c.remove(); return; }
  if (c) { c.disabled = false; c.innerHTML = "⚠️ No te llegan las notificaciones. <u>Tocá acá para activarlas</u>"; return; }
  c = document.createElement("button"); c.id = "notifBanner"; c.type = "button"; c.dataset.pa = "notif";
  c.style.cssText = "position:sticky;top:0;z-index:40;display:block;width:100%;border:0;margin:0;padding:calc(env(safe-area-inset-top,0px) + 10px) 14px 10px;background:#b3261e;color:#fff;font:700 14px/1.35 system-ui,sans-serif;text-align:center;cursor:pointer";
  c.innerHTML = "⚠️ No te llegan las notificaciones. <u>Tocá acá para activarlas</u>";
  const pt = document.getElementById("portal"); if (pt) pt.prepend(c);
}
function pedirNotifAlEntrar() {
  if (window.MODO_STAFF || !P.perfil) return;
  const st = estadoNotif(); let g = document.getElementById("notifGate");
  const pase = st === "pedir" && notifPaseTec();
  cartelNotif(pase);
  if (pase || !["pedir", "instalar", "bloqueadas", "nosoporta"].includes(st)) { if (g) g.remove(); document.documentElement.style.overflow = ""; return; }
  if (!g) { g = document.createElement("div"); g.id = "notifGate"; document.body.appendChild(g); }
  g.style.cssText = "position:fixed;inset:0;z-index:90;background:var(--s-bg,#d3d8c9);color:var(--s-ink,#1d2419);overflow:auto;display:grid;place-items:center;padding:calc(env(safe-area-inset-top,0px) + 24px) 22px calc(env(safe-area-inset-bottom,0px) + 24px)";
  document.documentElement.style.overflow = "hidden";
  const cab = `<div style="font-size:52px;line-height:1">🔔</div><h2 class="disp" style="margin:0">Activá las notificaciones para entrar</h2>
    <p class="small" style="margin:0">Sin notificaciones <b>no podés usar la app</b>: por ahí te avisamos <b>de tus clases</b>, <b>cuándo tenés que recuperar</b> (y cuándo se libera un lugar) y <b>cuándo vence la cuota</b>.</p>`;
  let cuerpo;
  if (st === "instalar") cuerpo = `<p class="small" style="margin:0"><b>En iPhone primero hay que instalar la app</b> (es gratis y tarda 10 segundos):</p>
    <ol class="small" style="margin:0;padding-left:20px;line-height:1.8;text-align:left"><li>Tocá <b>Compartir</b> <span aria-hidden="true">⎙</span> abajo en Safari</li><li>Elegí <b>Agregar a inicio</b> (si no aparece, deslizá hacia abajo en ese menú)</li><li>Cerrá Safari, abrí la app <b>desde el ícono nuevo</b> e iniciá sesión</li><li>Tocá <b>Activar notificaciones</b> y después <b>Permitir</b></li></ol>`;
  else if (st === "nosoporta") cuerpo = `<p class="small" style="margin:0">Desde acá <b>no se pueden activar</b> (pasa si abriste el link desde WhatsApp, Instagram u otra app).</p>
    <ul class="small" style="margin:0;padding-left:20px;line-height:1.8;text-align:left">${NOTIF.esIOS() ? `<li>Abrí el link en <b>Safari</b> (tocá los <b>⋯</b> o el ícono de brújula → <b>Abrir en Safari</b>)</li><li>Después seguí los pasos para <b>Agregar a inicio</b></li>` : `<li>Abrí el link en <b>Chrome</b> (tocá los <b>⋮</b> → <b>Abrir en Chrome</b> o <b>Abrir en el navegador</b>)</li><li>Si ya estás en Chrome, actualizalo desde Play Store</li>`}</ul>
    <button class="btn pri" data-pa="copiarLink" style="width:100%;font-size:16px;padding:14px">Copiar el link</button>`;
  else if (st === "bloqueadas") cuerpo = `<p class="small" style="margin:0">Las tenés <b>bloqueadas</b> en el celu. Para destrabarlas:</p>
    <ul class="small" style="margin:0;padding-left:20px;line-height:1.8;text-align:left">${NOTIF.esIOS() ? `<li>Entrá a <b>Ajustes</b> del iPhone → <b>Notificaciones</b></li><li>Buscá esta app (Clases de Pádel) y activá <b>Permitir notificaciones</b></li>` : `<li>Tocá el candado o los <b>⋮</b> arriba en el navegador → <b>Configuración del sitio</b> (o <b>Permisos</b>)</li><li>En <b>Notificaciones</b> elegí <b>Permitir</b></li>`}<li>Volvé acá y tocá <b>Ya las activé</b></li></ul>
    <button class="btn pri" onclick="location.reload()" style="width:100%;font-size:16px;padding:14px">Ya las activé</button>`;
  else cuerpo = `<button class="btn pri" data-pa="notif" style="width:100%;font-size:16px;padding:14px">Activar notificaciones</button>
    <p class="small muted" style="margin:0">Cuando el celu pregunte, tocá <b>Permitir</b>.</p>`;
  const err = g.dataset.err ? `<div class="notice" style="display:grid;gap:8px;text-align:left"><span class="small">${g.dataset.err}</span></div>` : "";
  g.innerHTML = `<div style="display:grid;gap:14px;text-align:center;justify-items:center;max-width:380px;width:100%">${cab}<div style="display:grid;gap:12px;width:100%">${cuerpo}</div>${err}<button class="linkish" data-pa="salir" style="font-size:12px;opacity:.6">Cerrar sesión</button></div>`;
}
// Al volver de los ajustes del celu, se revisa solo.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pedirNotifAlEntrar(); });

// Le pide al servidor que le avise a Gabriel ya mismo (si no responde, sale igual en el próximo envío automático).
function avisarAlInstante() { if (!window.AVISOS_URL) return; try { fetch(window.AVISOS_URL, { method: "POST", keepalive: true }).catch(() => {}); } catch (e) {} }

// Cuentas que manejan a más de un alumno (por ejemplo Carla y su hijo Frank): se elige cuál se ve.
const KSEL = uid => "alumnoSel_" + uid;
function datosNotif() { const pr = P.perfil.alumnoPrincipal || P.perfil.alumnoId; return { rol: "alumno", alumnoId: pr, extra: (P.lista || []).filter(x => x !== pr) }; }
function iniciarPortal(perfil, u) {
  P.lista = [...new Set([perfil.alumnoId, ...(perfil.alumnos || [])])].filter(Boolean);
  { let sel = null; try { sel = localStorage.getItem(KSEL(u.uid)); } catch (e) {}
    if (sel && sel !== perfil.alumnoId && P.lista.includes(sel)) perfil = { ...perfil, alumnoPrincipal: perfil.alumnoId, alumnoId: sel }; }
  P.perfil = perfil; P.uid = u.uid;
  if (P.lista.length > 1) setTimeout(() => barraCuentas(u.uid), 0);
  document.getElementById("login").hidden = true; document.getElementById("portal").hidden = false;
  const id = perfil.alumnoId;
  // Abre al instante con lo último que se vio en este celu; después se actualiza solo con lo nuevo.
  const CK = "portal_" + id; let tGuardar = 0;
  try { const c = JSON.parse(localStorage.getItem(CK) || "null"); if (c && c.a) { Object.assign(P, { a: c.a, info: c.info || {}, turnos: c.turnos || {}, avisos: c.avisos || [], comps: c.comps || {}, reemp: c.reemp || {}, asis: c.asis || [], cargado: true }); } } catch (e) {}
  const guardar = () => { clearTimeout(tGuardar); tGuardar = setTimeout(() => { try { localStorage.setItem(CK, JSON.stringify({ a: P.a, info: P.info, turnos: P.turnos, avisos: P.avisos, comps: P.comps, reemp: P.reemp, asis: P.asis })); } catch (e) {} }, 800); };
  let prPend = false; const pr = () => { guardar(); if (prPend) return; prPend = true; requestAnimationFrame(() => { prPend = false; if ($("#overlay").hidden) renderPortal(); }); };
  renderPortal();
  // Si la primera vez tarda mucho (mala señal), ofrecemos reintentar en vez de quedar trabado.
  setTimeout(() => { if (!P.cargado) { const v = $("#pView"); if (v) v.innerHTML = `<div class="notice" style="display:grid;gap:10px">Está tardando en cargar. Revisá la conexión.<button class="btn pri" onclick="location.reload()" style="justify-self:start">Reintentar</button></div>`; } }, 8000);
  fdb.doc("alumnos/" + id).onSnapshot(d => { if (!d.exists && d.metadata && d.metadata.fromCache && !P.a) return; P.a = d.exists ? { id: d.id, ...d.data() } : null; P.cargado = true; pr(); }, e => { console.error(e); P.cargado = true; P.error = true; pr(); });
  refrescarNotif(datosNotif());
  setTimeout(() => registrarIngreso(), 2500);
  pedirNotifAlEntrar();
  if (estadoNotif() === "pedir" && notifPaseTec()) setTimeout(() => activarNotificaciones(datosNotif()).then(() => { try { localStorage.removeItem(NK_FALLAS); } catch (e) {} registrarIngreso(true); pedirNotifAlEntrar(); toast("¡Listo! Ya se activaron las notificaciones."); }).catch(() => {}), 3000);
  fdb.doc("publico/turnos").onSnapshot(d => { P.turnos = (d.exists && d.data().t) || {}; pr(); }, () => {});
  fdb.doc("publico/info").onSnapshot(d => { P.info = d.exists ? d.data() : {}; pr(); }, () => {});
  fdb.doc("publico/suspendidas").onSnapshot(d => { P.susp = (d.exists && d.data().t) || {}; pr(); }, () => {});
  fdb.collection("cupos").where("fecha", ">=", hoyISO).onSnapshot(s => { P.cupos = {}; s.docs.forEach(d => P.cupos[d.id] = d.data()); pr(); }, () => {});
  fdb.collection("reemplazos").where("alumnoId", "==", id).onSnapshot(s => { P.reemp = {}; s.docs.forEach(d => { const r = d.data(); P.reemp[`${r.fecha}|${r.hora}`] = r; }); pr(); }, () => {});
  fdb.collection("comprobantes").where("alumnoId", "==", id).onSnapshot(s => { P.comps = {}; P.compsPaq = {}; s.docs.forEach(d => { const c = d.data(); if (c.paquete) P.compsPaq[d.id] = c; else P.comps[c.mes] = c; }); pr(); }, () => {});
  fdb.collection("avisos").where("alumnoId", "==", id).onSnapshot(s => { P.avisos = s.docs.map(d => ({ id: d.id, ...d.data() })); pr(); }, () => {});
  // Cuenta familiar: también escuchamos a los hermanos, para avisar o recuperar por todos juntos.
  P.fam = {};
  for (const oid of P.lista.filter(x => x !== id)) { P.fam[oid] = { a: null, avisos: [] };
    fdb.doc("alumnos/" + oid).onSnapshot(d => { P.fam[oid].a = d.exists ? { id: d.id, ...d.data() } : null; }, () => {});
    fdb.collection("avisos").where("alumnoId", "==", oid).onSnapshot(s => { P.fam[oid].avisos = s.docs.map(d => ({ id: d.id, ...d.data() })); }, () => {}); }
  fdb.collection("solicitudes").where("alumnoId", "==", id).onSnapshot(s => { P.solic = s.docs.map(d => ({ id: d.id, ...d.data() })); pr(); }, () => {});
  { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    fdb.collection("asistencia").where("fecha", ">=", toISO(d) < "2026-11-01" ? "2026-11-01" : toISO(d)).onSnapshot(s => { P.asis = s.docs.map(d => d.data()); pr(); }, () => {}); }
}

async function barraCuentas(uid) {
  // Va arriba de todo, visible (en el diseño nuevo la barra "top" está oculta).
  const top = document.querySelector("#portal .app"); if (!top || document.getElementById("pCuentas")) return;
  const NK = "nombresCuentas_" + uid; let nombres = {}; try { nombres = JSON.parse(localStorage.getItem(NK) || "{}"); } catch (e) {}
  const bar = document.createElement("div"); bar.id = "pCuentas"; bar.className = "cuentas"; bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", "Ver las clases de");
  const pintar = () => { bar.innerHTML = P.lista.map(id => `<button type="button" role="tab" data-cuenta="${esc(id)}" aria-selected="${id === P.perfil.alumnoId}">${esc((nombres[id] || "…").split(/\s+/)[0])}</button>`).join(""); };
  pintar(); const hd = top.querySelector("header.top"); if (hd && hd.nextSibling) top.insertBefore(bar, hd.nextSibling); else top.prepend(bar);
  bar.addEventListener("click", e => { const b = e.target.closest("[data-cuenta]"); if (!b || b.dataset.cuenta === P.perfil.alumnoId || P.ocupado) return;
    try { localStorage.setItem(KSEL(uid), b.dataset.cuenta); } catch (x) {} bar.querySelectorAll("button").forEach(x => x.setAttribute("aria-selected", x === b)); location.reload(); });
  for (const id of P.lista) { try { const d = await fdb.doc("alumnos/" + id).get(); if (d.exists) nombres[id] = d.data().nombre || ""; } catch (e) {} }
  try { localStorage.setItem(NK, JSON.stringify(nombres)); } catch (e) {} pintar();
}

// Le avisa a Gabriel la primera vez que el alumno entra, y guarda si tiene las notificaciones activas.
let ingresoHecho = false;
async function registrarIngreso(forzar) {
  if ((ingresoHecho && !forzar) || !P.uid || !P.perfil || !P.perfil.alumnoId) return; ingresoHecho = true;
  const ref = fdb.doc("ingresos/" + P.uid); const notif = (() => { try { return estadoNotif() === "activas"; } catch (e) { return false; } })();
  const nombre = (P.a && P.a.nombre) || P.perfil.nombre || "";
  try {
    const d = await ref.get();
    if (!d.exists) { await ref.set({ alumnoId: P.perfil.alumnoPrincipal || P.perfil.alumnoId, nombre, primera: firebase.firestore.FieldValue.serverTimestamp(), ultimo: firebase.firestore.FieldValue.serverTimestamp(), notif, notificado: false }); avisarAlInstante(); }
    else { const v = d.data(); const viejo = !v.ultimo || !v.ultimo.toDate || Date.now() - v.ultimo.toDate().getTime() > 6 * 3600e3; if (forzar || viejo || v.notif !== notif) await ref.update({ ultimo: firebase.firestore.FieldValue.serverTimestamp(), notif, nombre }); }
  } catch (e) { console.error(e); }
}

/* ---- Cálculos ---- */
function rangoMes() {
  // Todo el mes actual; si quedan 7 días o menos, también el mes que viene.
  const fin = new Date(now.getFullYear(), now.getMonth() + 1, 0); const resta = (fin - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / DIA_MS;
  return { desde: new Date(now.getFullYear(), now.getMonth(), 1), hasta: resta <= 7 ? new Date(now.getFullYear(), now.getMonth() + 2, 0) : fin };
}
function misClases(dias = 14, rango = null) {
  const a = P.a; if (!a) return [];
  const out = []; const corte = rango ? 0 : Date.now() - 60 * 60 * 1000;
  const ini = rango ? rango.desde : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const n = rango ? Math.round((rango.hasta - rango.desde) / DIA_MS) + 1 : dias;
  for (let i = 0; i < n; i++) {
    const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i); const f = toISO(d);
    horariosEn(a, f).filter(h => Number(h.dia) === d.getDay() && !P.avisos.some(v => v.tipo === "ausencia" && v.movida && v.fecha === f && v.hora === h.hora)).forEach(h => out.push({ fecha: f, hora: h.hora, club: clubH(a, h), nivel: h.nivel || a.categoria || "", tipo: "fija" }));
  }
  P.avisos.filter(v => v.tipo === "recupera" && v.fecha >= toISO(ini) && !esVuelta(v.fecha, v.hora)).forEach(v => out.push({ fecha: v.fecha, hora: v.hora, club: v.club, nivel: v.nivel || "", tipo: "recupera", extra: v.extra === true, ...(v.movida ? { movida: v.movida } : {}) }));
  return out.filter(c => inicioDe(c.fecha, c.hora).getTime() > corte && (!a.inicio || c.fecha >= a.inicio))
    .map(c => { const vuelve = esVuelta(c.fecha, c.hora); return { ...c, vuelve, susp: esSusp(c.club, c.fecha, c.hora), aus: vuelve ? null : P.avisos.find(v => v.tipo === "ausencia" && v.fecha === c.fecha && v.hora === c.hora) }; })
    .sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
}
// "Al final voy": un aviso de ausencia + una reserva en ese mismo turno. Queda fijo, no se puede volver a cambiar.
function esVuelta(fecha, hora) { const dw = isoDate(fecha).getDay(); if (!((P.a && P.a.horarios) || []).some(x => Number(x.dia) === dw && x.hora === hora)) return false; return P.avisos.some(v => v.tipo === "ausencia" && v.fecha === fecha && v.hora === hora) && P.avisos.some(v => v.tipo === "recupera" && v.fecha === fecha && v.hora === hora); }
function libresDe(club, fecha, hora) {
  const d = isoDate(fecha); const t = P.turnos[`${club}|${d.getDay()}|${hora}`]; if (!t) return 0;
  const c = P.cupos[cupoId(club, fecha, hora)] || {}; const cupo = P.info.cupo || CUPO;
  return cupo - (t.n || 0) + (c.aus || 0) - (c.rec || 0);
}
// Clases para recuperar del alumno, con hasta cuándo valen (incluye las que acaba de avisar).
// Cuenta familiar (ej. Carla y Fran): las clases para recuperar son de todos, cualquiera de los dos las usa.
function recPropias() { return P.a ? recBuckets(P.a) : []; }
function recAl() {
  if (!P.a) return []; const fam = (typeof famLista === "function" ? famLista() : []); if (!fam.length) return recPropias();
  const m = {}; [P.a, ...fam.map(o => o.a)].forEach(a => recBuckets(a).forEach(b => { m[b.vence] = (m[b.vence] || 0) + b.n; }));
  return Object.keys(m).filter(k => k >= hoyISO).sort().map(k => ({ vence: k, n: m[k] }));
}
// De quién sale la clase que se usa: primero la propia; si no tiene, la del familiar que la tenga por vencer antes.
function donanteRec(a = P.a) {
  if (recBuckets(a).reduce((s, x) => s + x.n, 0) > 0) return null;
  const c = [{ a: P.a }, ...famLista()].filter(o => o.a && o.a.id !== a.id).map(o => ({ o, bk: recBuckets(o.a) })).filter(x => x.bk.length).sort((x, y) => x.bk[0].vence.localeCompare(y.bk[0].vence));
  return c.length ? c[0].o : null;
}
// Un turno sin alumnos fijos (vacío en la grilla) se ofrece a cualquier nivel. Cuando alguien reserva ahí,
// el turno queda con el nivel de ese alumno para esa fecha, y solo lo ven los de su mismo nivel.
function nivelCupo(club, fecha, hora) { const c = P.cupos[cupoId(club, fecha, hora)] || {}; return (c.rec || 0) - (c.aus || 0) > 0 ? (c.nivel || "") : ""; }
function nivelOk(t, cats, club, fecha, hora) {
  if (nivelesDe(t.nivel).length) return nivelCoincide(t.nivel, cats);
  if ((t.n || 0) > 0) return false;
  const nv = nivelCupo(club, fecha, hora); return !nv || nivelCoincide(nv, cats);
}
const anticipacionMs = punta => (punta ? 3 * 60 : 10) * 60 * 1000;
function opcionesRec() {
  const a = P.a; if (!a) return [];
  const bk = recAl(); if (!bk.length) return []; const hasta = bk[bk.length - 1].vence;
  const mios = new Set((a.horarios || []).map(h => `${clubH(a, h)}|${h.dia}|${h.hora}`)); const cats = catsDe(a); const cl = lugaresDe(a);
  const out = [];
  for (let i = 0; i < 40; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); const f = toISO(d); if (f > hasta) break;
    Object.entries(P.turnos).forEach(([k, t]) => {
      const [club, dia, hora] = k.split("|");
      if (!cl.has(club) || Number(dia) !== d.getDay() || mios.has(`${club}|${dia}|${hora}`)) return;
      if (cats.size && !nivelOk(t, cats, club, f, hora)) return;
      if (esSusp(club, f, hora)) return;
      if (P.avisos.some(v => v.tipo === "recupera" && v.fecha === f && v.hora === hora)) return;
      // Turno vacío en la punta del día: queda "abierto" para esa fecha si alguien ya reservó ahí (el profe va igual).
      const c = P.cupos[cupoId(club, f, hora)] || {}; const punta = !!t.punta && !((c.rec || 0) - (c.aus || 0) > 0);
      // Hasta cuándo se puede reservar: 10 minutos antes; una punta vacía, 3 horas antes (para que el profe se organice).
      if (inicioDe(f, hora).getTime() - Date.now() < anticipacionMs(punta)) return;
      const libres = libresDe(club, f, hora); if (libres > 0) out.push({ club, fecha: f, hora, nivel: t.nivel, dia: d.getDay(), libres, punta });
    });
  }
  out.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
  // Las puntas vacías se ofrecen solo si no queda ningún otro lugar de su nivel antes de que se le venza la próxima clase.
  const normales = out.filter(o => !o.punta); const v0 = bk[0].vence;
  if (normales.some(o => o.fecha <= v0)) return normales;
  return out.filter(o => !o.punta || o.fecha <= v0);
}
function misAsistencias() {
  const a = P.a; if (!a) return []; const out = [];
  P.asis.filter(v => v.fecha >= "2026-11-01").forEach(v => Object.keys(v.marcas || {}).forEach(k => { const [aid, hora] = k.split("|"); if (aid === a.id) out.push({ fecha: v.fecha, hora, club: v.club, estado: v.marcas[k] }); }));
  return out.sort((x, y) => (y.fecha + y.hora).localeCompare(x.fecha + x.hora));
}
function mesesPago() {
  const a = P.a; if (!a) return [];
  const actual = mesKey(now); const set = new Set([actual]);
  const desde = a.inicio ? a.inicio.slice(0, 7) : "";
  Object.keys(a.pagos || {}).forEach(m => { if (m < actual && m >= desde && !(a.pagos[m] || {}).pagado) set.add(m); });
  for (let k = PAGO_DESDE, i = 0; k < actual && i < 36; k = mesSig(k), i++) if (k >= desde && montoMes(a, k) > 0 && estPago(a, k) !== "pagado") set.add(k);
  return [...set].sort().reverse();
}

// Se paga del 1 al 14 de cada mes. Desde el 15 queda vencido.
const DIA_PAGO = 14; const PAGO_DESDE = "2026-11"; // la regla arranca en noviembre 2026
const conPlazo = m => m >= PAGO_DESDE;
const pagoVence = m => `${DIA_PAGO}/${Number(m.slice(5, 7))}`;
function mesVencido(m) { if (!conPlazo(m)) return false; const act = mesKey(now); return m < act || (m === act && now.getDate() > DIA_PAGO); }
// Estado del pago de un mes: "pagado" (Gabriel lo marcó o el alumno mandó el comprobante), "rechazado", "vencido" o "pendiente".
function estPago(a, m) {
  if (esPaquete(a)) return "pagado"; // con paquete no hay cuota mensual: lo que compró ya está pago
  const p = (a.pagos || {})[m] || {}; const c = P.comps[m];
  if (p.pagado) return "pagado";
  if (a.inicio && m < a.inicio.slice(0, 7)) return "pagado";
  if (c && c.estado === "enviado" && !c.aplicado) return "pagado";
  if (c && c.estado === "rechazado") return mesVencido(m) ? "vencido" : "rechazado";
  return mesVencido(m) ? "vencido" : "pendiente";
}

/* ---- Vista: tres pestañas (Inicio · Ausencias · Pagos) ---- */
const EST_AL = { vino: ["Viniste", "var(--ok)"], falto: ["Faltaste sin avisar", "var(--warn)"], recupera: ["Avisaste · recuperás", "var(--sun)"], recuperando: ["Recuperaste", "var(--jump)"], lluvia: ["Clase suspendida · te queda para recuperar", "var(--jump)"] };
const P_TABS = [
  ["inicio", "Inicio", '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M5 9c4 2 10 2 14 0M5 15c4-2 10-2 14 0"/></svg>'],
  ["ausencias", "Ausencias", '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M10 13l4 4M14 13l-4 4"/></svg>'],
  ["pagos", "Pagos", '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12.5h2M3 9.5h18"/></svg>']];
function renderPTabs() {
  const nav = $("#pTabs"); if (!nav) return; nav.hidden = !P.a;
  nav.innerHTML = P_TABS.map(([k, l, i]) => `<button class="tab" role="tab" data-pa="ptab" data-t="${k}" aria-selected="${P.tab === k}">${i}${l}</button>`).join("");
}
// Alumno dado de baja (Gabriel le sacó "Activo"): no puede usar la app; solo ve un aviso y cómo volver.
function pausaGate() {
  let g = document.getElementById("pausaGate"); const off = P.a && P.a.activo === false;
  if (!off) { if (g) { g.remove(); document.documentElement.style.overflow = ""; } return false; }
  if (!g) { g = document.createElement("div"); g.id = "pausaGate"; document.body.appendChild(g); }
  g.style.cssText = "position:fixed;inset:0;z-index:91;background:var(--s-bg,#d3d8c9);color:var(--s-ink,#1d2419);overflow:auto;display:grid;place-items:center;padding:calc(env(safe-area-inset-top,0px) + 24px) 22px calc(env(safe-area-inset-bottom,0px) + 24px)";
  document.documentElement.style.overflow = "hidden";
  const otros = (P.lista || []).filter(id => id !== P.a.id && P.fam && P.fam[id] && P.fam[id].a && P.fam[id].a.activo !== false);
  const tel = P.info && P.info.telGabriel; const wa = tel ? intentarWA(tel, `Hola Gabi! Soy ${P.a.nombre}. Quiero volver a las clases 🎾`) : "";
  g.innerHTML = `<div style="display:grid;gap:14px;text-align:center;justify-items:center;max-width:380px;width:100%"><div style="font-size:48px;line-height:1">🎾</div>
    <h2 class="disp" style="margin:0">Tus clases están en pausa</h2>
    <p class="small" style="margin:0">${esc(nombreCorto(P.a.nombre))}, por ahora no tenés clases activas. Si querés volver, escribile a Gabriel y te arma el horario.</p>
    ${wa ? `<a class="btn pri" href="${wa}" target="_blank" rel="noopener" style="width:100%;font-size:16px;padding:14px;text-decoration:none">Escribirle a Gabriel</a>` : ""}
    ${otros.map(id => `<button class="btn sec2" data-cuentaPausa="${esc(id)}" style="width:100%">Ver las clases de ${esc(nombreCorto(P.fam[id].a.nombre))}</button>`).join("")}
    <button class="linkish" data-pa="salir" style="font-size:12px;opacity:.6">Cerrar sesión</button></div>`;
  return true;
}
function intentarWA(t, m) { try { return waURL(t, m); } catch (e) { return ""; } }
document.addEventListener("click", e => { const b = e.target.closest("[data-cuentaPausa]"); if (!b) return; try { localStorage.setItem(KSEL(P.uid), b.getAttribute("data-cuentaPausa")); } catch (x) {} location.reload(); });
function renderPortal() {
  pausaGate();
  const v = $("#pView"); if (!v) return;
  const a = P.a;
  $("#pHola").textContent = a ? `Hola, ${nombreCorto(a.nombre)}` : "";
  renderPTabs();
  if (!P.cargado) { v.innerHTML = `<p class="small" style="color:var(--paper);margin:16px 0">Cargando tus clases…</p>`; return; }
  if (!a) { v.innerHTML = `<div class="notice">No encontramos tu ficha de alumno. Escribile a Gabriel.</div>`; return; }
  const tel = P.info.telGabriel; const wa = tel ? waURL(tel, `Hola Gabi! Soy ${a.nombre}.`) : "";
  v.innerHTML = P.tab === "ausencias" ? vAusencias(a, wa) : P.tab === "pagos" ? vPagos(a, wa) : vInicio(a, wa);
}
const clubTxt = c => lugarDe(c) === "ESPACIO" ? "Espacio" : "Jump"; // para el alumno, "Espacio · Esteban" es Espacio

function claseHTML(c, marcas) { const rp = P.reemp[`${c.fecha}|${c.hora}`]; const d = isoDate(c.fecha); const pasada = inicioDe(c.fecha, c.hora).getTime() < Date.now(); const est = marcas[`${c.fecha}|${c.hora}`]; const e = est && EST_AL[est];
  return `<div class="slot" style="grid-template-columns:70px 1fr auto;align-items:center;${pasada ? "opacity:.6" : ""}"><div class="side"><div class="h num" style="font-size:24px">${c.hora}</div></div>
        <div style="display:grid;gap:2px;min-width:0"><span class="name" style="font-weight:700">${fechaRel(c.fecha)}${c.fecha === hoyISO || fechaRel(c.fecha) === "Mañana" ? `<span class="muted" style="font-weight:500"> · ${DIAS_LARGO[d.getDay()]} ${d.getDate()}</span>` : ""}</span>
          <span class="meta small muted">${c.tipo === "recupera" ? '<span class="tag rec">Recuperación</span> ' : ""}${clubTxt(c.club)}</span>
          ${c.aus ? `<span class="small" style="color:var(--sun);font-weight:700">No venís${c.aus.conRecupero ? " · te quedó para recuperar" : ""}</span>` : ""}${c.vuelve ? '<span class="small" style="color:var(--ok);font-weight:700">Confirmaste que venís · ya no se puede cambiar</span>' : ""}${pasada && e ? `<span class="small" style="color:${e[1]};font-weight:700">${e[0]}</span>` : ""}${rp ? `<span class="small" style="color:var(--jump);font-weight:700">Va ${esc(rp.quien)} en tu lugar</span>` : ""}</div>
        ${c.susp && !pasada ? '<span class="small" style="color:var(--jump);font-weight:700">Suspendida · te queda para recuperar</span>' : pasada || c.aus || c.vuelve ? "" : rp ? `<button class="mini" data-pa="reempNo" data-f="${c.fecha}" data-h="${c.hora}">Cancelar</button>`
          : `<span style="display:grid;gap:6px;justify-items:end"><button class="mini" data-pa="novoy" data-f="${c.fecha}" data-h="${c.hora}" data-t="${c.tipo}">No voy</button></span>`}</div>`; }
function marcasAl(a) { const m = {}; P.asis.forEach(x => Object.keys(x.marcas || {}).forEach(k => { const [aid, hora] = k.split("|"); if (aid === a.id) m[`${x.fecha}|${hora}`] = x.marcas[k]; })); return m; }

function vInicio(a, wa) {
  const rg = rangoMes(); const cl = misClases(0, rg); const prox = misClases(70).find(c => !c.aus && inicioDe(c.fecha, c.hora).getTime() > Date.now());
  const bk = recAl(); const rec = bk.reduce((s, x) => s + x.n, 0);
  const marcas = {}; P.asis.forEach(x => Object.keys(x.marcas || {}).forEach(k => { const [aid, hora] = k.split("|"); if (aid === a.id) marcas[`${x.fecha}|${hora}`] = x.marcas[k]; }));
  const mesesCl = [...new Set(cl.map(c => c.fecha.slice(0, 7)))];
  const mes = mesKey(now); const estMes = estPago(a, mes); const pagoMes = { pagado: estMes === "pagado" }; const montoAct = montoMes(a, mes);
  const ops = rec > 0 ? opcionesRec() : [];
  const vino = misAsistencias().filter(x => x.fecha.startsWith(mes) && (x.estado === "vino" || x.estado === "recuperando")).length;
  return `
  <section class="hero" aria-label="Tu resumen"><span class="hero-glow" aria-hidden="true"></span>
    <span class="pill-date" style="justify-self:start">${prox ? "Tu próxima clase" : "Sin clases próximas"}</span>
    ${prox ? `<div class="hero-main"><div class="mega num" style="font-size:clamp(64px,22vw,104px)">${prox.hora}</div><div class="spec"><span class="spec-k">${prox.tipo === "recupera" ? "Recuperación" : "Clase"}</span><span style="font-weight:800">${fechaRel(prox.fecha)}</span><span class="small muted" style="text-transform:capitalize">${clubTxt(prox.club)}</span></div></div>` : ""}
    <div class="hero-stats">
      <button class="stat" data-pa="irRec" style="background:none;border:0;padding:0;text-align:left;color:inherit"><div class="val num" style="${rec ? "color:var(--sun)" : ""}">${rec}</div><div class="lbl">Para recuperar${rec ? " ›" : ""}</div></button>
      <div class="stat"><div class="val num" style="font-size:24px;color:${pagoMes.pagado ? "var(--ok)" : estMes === "vencido" ? "var(--warn)" : "var(--sun)"}">${pagoMes.pagado ? "Pagado" : montoAct ? money(montoAct).replace("$ ", "$") : "—"}</div><div class="lbl">${pagoMes.pagado ? mesSolo(mes) : estMes === "vencido" ? "Vencido · " + mesSolo(mes) : conPlazo(mes) ? "Pagá hasta el " + pagoVence(mes) : "A pagar " + mesSolo(mes)}</div></div>
      <div class="stat"><div class="val num">${vino}</div><div class="lbl">Clases en ${mesSolo(mes)}</div></div>
    </div>
  </section>
  ${tarjetaNotif("alumno")}

  <section class="sec" id="secRec"><div class="sec-head"><h3>Recuperar</h3>${rec ? `<span class="small muted">${rec} clase${rec > 1 ? "s" : ""}</span>` : ""}</div>
    ${rec ? `<div class="list rec-box">
      <div class="rec-top"><div class="big-num num">${rec}</div><div style="display:grid;gap:2px"><b>${rec === 1 ? "clase para recuperar" : "clases para recuperar"}</b>
        ${bk.map(x => `<span class="small">${bk.length > 1 ? `${x.n} ` : ""}${bk.length > 1 ? "hasta el" : "Tenés tiempo hasta el"} <b style="color:var(--warn)">${DIAS_LARGO[isoDate(x.vence).getDay()].toLowerCase()} ${fechaDM(x.vence)}</b></span>`).join("")}</div></div>
      <p class="small" style="margin:0;line-height:1.5"><b>Tenés 2 semanas para recuperar.</b> Cada clase que faltás la podés recuperar en las 2 semanas siguientes (hasta el viernes). Si no la recuperás a tiempo, <b>se pierde</b>.</p>
    </div>
    ${ops.length ? `<div class="list">${ops.slice(0, 12).map(o => `<div class="row"><span class="main"><span class="name">${fechaRel(o.fecha)} · ${o.hora}</span><span class="meta">${o.fecha === hoyISO || fechaRel(o.fecha) === "Mañana" ? `${DIAS_LARGO[o.dia]} ${isoDate(o.fecha).getDate()} · ` : ""}${clubsDe(a).size > 1 ? clubTxt(o.club) + " · " : ""}<span class="free">${o.libres} lugar${o.libres > 1 ? "es" : ""}</span></span></span><button class="mini go" data-pa="reservar" data-f="${o.fecha}" data-h="${o.hora}" data-c="${o.club}">Reservar</button></div>`).join("")}</div>`
      : `<div class="empty">Por ahora no hay horarios libres que se ajusten a tu nivel antes de que venzan. Te avisamos cuando se libere uno. ${wa ? `<a class="wa-link" href="${wa}" target="_blank" rel="noopener">Escribile a Gabriel</a>` : ""}</div>`}`
    : `<div class="empty">No tenés clases para recuperar.</div>`}
  </section>

  ${mesesCl.map((mk, mi) => { const cm = cl.filter(c => c.fecha.startsWith(mk)); return `
  <section class="sec"><div class="sec-head"><h3>Tus clases de ${mesSolo(mk)}</h3><span class="small muted">${cm.length} clase${cm.length === 1 ? "" : "s"}</span></div>
    ${cm.length ? `<div class="list">${cm.map(c => claseHTML(c, marcas)).join("")}</div>`
      : `<div class="empty">No tenés clases este mes.</div>`}
    ${mi === mesesCl.length - 1 ? `<p class="small" style="margin:0;color:rgba(247,242,237,.85)">Si avisás con <b>24 horas o más</b> de anticipación, la clase te queda para recuperar.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="mini" data-pa="ptab" data-t="ausencias">¿No podés venir? Avisá con tiempo</button><button class="mini" data-pa="calendario">Recordatorios en mi calendario</button></div>` : ""}
  </section>`; }).join("")}
  ${wa ? `<a class="cta wa" href="${wa}" target="_blank" rel="noopener" style="margin-top:22px;justify-self:start">Escribirle a Gabriel <i>→</i></a>` : ""}`;
}

function vAusencias(a, wa) {
  const asis = misAsistencias(); const mes = mesKey(now);
  const vino = asis.filter(x => x.fecha.startsWith(mes) && (x.estado === "vino" || x.estado === "recuperando")).length;
  const prox = misClases(21).filter(c => inicioDe(c.fecha, c.hora).getTime() > Date.now()); const marcas = marcasAl(a);
  return `
  <section class="sec" style="margin-top:4px"><div class="sec-head"><h3>¿No podés venir a una clase?</h3></div>
    ${prox.length ? `<div class="list">${prox.map(c => claseHTML(c, marcas)).join("")}</div>` : `<div class="empty">No tenés clases en las próximas 3 semanas.</div>`}
    <p class="small" style="margin:0;color:rgba(247,242,237,.85)">Tocá <b>No voy</b> en la clase. Si avisás con <b>24 horas o más</b>, te queda para recuperar en las 2 semanas siguientes.</p>
  </section>
  <section class="sec"><div class="sec-head"><h3>Ausencias programadas</h3></div>
    <div class="list" style="padding:16px;display:grid;gap:12px">
      <div style="display:flex;gap:12px;align-items:center"><span style="font-size:34px;line-height:1" aria-hidden="true">🗓️</span><div style="display:grid;gap:2px"><b>¿Sabés que no vas a poder venir por algo?</b><span class="small muted">Un turno médico, trabajo, un acto, un viaje… Avisá con tiempo: elegí un día, o desde y hasta qué día y avisamos todas tus clases de esas fechas.</span></div></div>
      <button class="btn pri" data-pa="viaje" style="width:100%">Programar ausencia</button>
      <button class="linkish" data-pa="varias" style="justify-self:center">O elegí clase por clase</button>
    </div>
  </section>
  ${avisadasHTML(wa) || `<section class="sec"><div class="sec-head"><h3>Avisaste que no venís</h3></div><div class="empty">No tenés ausencias avisadas.</div></section>`}
  <section class="sec"><div class="sec-head"><h3>Tu asistencia</h3><span class="small muted">${vino} en ${mesSolo(mes)}</span></div>
    ${asis.length ? `<div class="list">${asis.slice(0, 20).map(x => { const d = isoDate(x.fecha); const e = EST_AL[x.estado] || [x.estado, "var(--muted)"];
      return `<div class="row"><span class="name">${DIAS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} · ${x.hora}</span><span class="small" style="font-weight:800;color:${e[1]}">${e[0]}</span></div>`; }).join("")}</div>`
      : `<div class="empty">Todavía no hay asistencias cargadas.</div>`}
  </section>`;
}

function vPagos(a, wa) {
  const mes = mesKey(now);
  return `
  <section class="sec" style="margin-top:4px"><div class="sec-head"><h3>Pagos</h3></div>
    <div class="list">${mesesPago().map(m => { const n = clasesMes(a, m); const tot = montoMes(a, m); const aj = ajusteDe(a, m) !== null; const ex = extraDias(a, m).length;
      const p = (a.pagos || {})[m] || {}; const est = estPago(a, m); const ok = est === "pagado"; const c = P.comps[m];
      return `<div class="row" style="flex-wrap:wrap"><span class="main"><span class="name" style="text-transform:capitalize">${mesLbl(m)}</span><span class="meta">${aj ? (p.nota ? esc(p.nota) : "Monto acordado") : `${n} clases x ${money(precioEn(a, m))}${ex ? " · incluye clase extra" : ""}`}${extrasTxt(a, m) ? ` · + ${extrasTxt(a, m)}` : ""}${ok && c && c.estado === "enviado" ? " · comprobante enviado" : ""}</span></span>
        <span style="display:grid;justify-items:end;gap:6px"><b class="num">${money(tot)}</b>${ok ? `<span class="tag" style="background:var(--ok-soft);color:var(--ok)">PAGADO ✓</span>` : conPlazo(m) ? `<button class="btn pri" data-pa="pagar" data-m="${m}" style="padding:8px 18px">Pagar</button>` : `<span class="small muted" style="text-align:right">Lo arreglás<br>con Gabriel</span>`}</span>
        ${c && c.estado === "rechazado" && !ok ? `<span class="small" style="flex-basis:100%;color:var(--warn);font-weight:700">Gabriel no pudo confirmar el comprobante. Volvé a mandarlo.</span>` : ""}
        ${est === "vencido" ? `<span class="small" style="flex-basis:100%;color:var(--warn);font-weight:700"><span class="tag" style="background:var(--warn-soft);color:var(--warn)">VENCIDO</span> Venció el ${pagoVence(m)}. Pagalo cuanto antes.</span>` : !ok && conPlazo(m) ? `<span class="small muted" style="flex-basis:100%">Tenés hasta el <b>${pagoVence(m)}</b> para pagar.</span>` : ""}</div>`; }).join("")}</div>
  </section>
  ${wa ? `<a class="small" href="${waURL(P.info.telGabriel, `Hola Gabi! Soy ${a.nombre}. Tengo una consulta sobre el pago de ${mesSolo(mes)}.`)}" target="_blank" rel="noopener" style="margin-top:18px;display:inline-block;color:inherit;opacity:.8">¿Dudas con el pago? Escribile a Gabriel →</a>` : ""}`;
}

// Achica la foto del comprobante para guardarla (máx. 1280 px, JPEG, menos de ~700 KB).
async function achicarFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    let lado = 1280, q = 0.72, out = "";
    for (let k = 0; k < 6; k++) {
      const r = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * r); cv.height = Math.round(img.naturalHeight * r);
      const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
      out = cv.toDataURL("image/jpeg", q); if (out.length < 700000) return out;
      lado = Math.round(lado * 0.8); q = Math.max(0.5, q - 0.06);
    }
    return out.length < 700000 ? out : null;
  } finally { URL.revokeObjectURL(url); }
}

function abrirPagar(m) {
  const a = P.a; const tot = montoMes(a, m); P.compFoto = null;
  openSheet(`<div style="display:grid;gap:4px"><h2 class="disp" style="text-transform:capitalize">Pagar ${mesLbl(m)}</h2><div class="mega num" id="pagTot" style="font-size:40px">${money(tot)}</div></div>
    <div style="display:grid;gap:14px">
      <div id="pagFam" hidden></div>
      ${P.info.alias ? `<div class="msg" style="gap:8px"><span class="small"><b>1.</b> Transferí al alias <b>${esc(P.info.alias)}</b></span><button class="mini" data-pa="alias" style="justify-self:start">Copiar alias</button></div>` : ""}
      <div class="msg" style="gap:8px"><span class="small"><b>${P.info.alias ? "2." : "1."}</b> Subí la foto o captura del comprobante</span>
        <label class="mini" style="justify-self:start;cursor:pointer">Elegir foto<input type="file" id="compFile" accept="image/*" hidden></label>
        <img id="compPrev" alt="Comprobante" hidden style="max-width:100%;max-height:220px;border-radius:10px;justify-self:start">
        <span id="compEst" class="small muted"></span></div>
      <button class="btn pri" data-pa="pagarOk" data-m="${m}" id="compOk" disabled style="width:100%;font-size:16px;padding:14px">Pagar</button>
      <button class="linkish" data-pa="cerrar" style="justify-self:center;font-size:12px;opacity:.7">Cancelar</button>
    </div>`);
  P.pagFam = []; if ((P.lista || []).length > 1) cargarFamPago(m);
}
// Cuenta familiar (ej. una mamá con sus dos hijos): se paga todo junto con una sola transferencia y un solo comprobante.
async function cargarFamPago(m) {
  const otros = [];
  for (const id of P.lista.filter(x => x !== P.a.id)) {
    try { const d = await fdb.doc("alumnos/" + id).get(); if (!d.exists) continue; const o = { id: d.id, ...d.data() };
      if (o.activo === false || (o.pagos && o.pagos[m] && o.pagos[m].pagado) || (o.inicio && m < o.inicio.slice(0, 7))) continue;
      let c = null; try { const cd = await fdb.doc(`comprobantes/${id}_${m}`).get(); if (cd.exists) c = cd.data(); } catch (x) {}
      if (c && c.estado === "enviado") continue;
      const monto = montoMes(o, m); if (monto > 0) otros.push({ id, nombre: o.nombre || "", monto });
    } catch (e) { console.error(e); }
  }
  const box = $("#pagFam"); if (!box || !otros.length) return;
  P.pagFam = otros.map(o => ({ ...o, si: true }));
  box.hidden = false; box.className = "msg"; box.style.gap = "8px";
  box.innerHTML = `<span class="small"><b>Pagás todo junto</b> con una sola transferencia y un solo comprobante:</span>
    <label class="small" style="display:flex;justify-content:space-between;gap:8px;opacity:.8"><span>✓ ${esc(nombreCorto(P.a.nombre))}</span><b class="num">${money(montoMes(P.a, m))}</b></label>
    ${P.pagFam.map((o, i) => `<label class="small" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><input type="checkbox" data-fam="${i}" checked> ${esc(nombreCorto(o.nombre))}</span><b class="num">${money(o.monto)}</b></label>`).join("")}`;
  const tot = () => { const t = montoMes(P.a, m) + P.pagFam.filter(o => o.si).reduce((x, o) => x + o.monto, 0); const el = $("#pagTot"); if (el) el.textContent = money(t); };
  box.addEventListener("change", e => { const i = e.target.dataset.fam; if (i == null) return; P.pagFam[+i].si = e.target.checked; tot(); });
  tot();
}
document.addEventListener("change", async e => {
  if (window.MODO_STAFF || e.target.id !== "compFile") return;
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const est = $("#compEst"), ok = $("#compOk"), pv = $("#compPrev");
  est.textContent = "Preparando la foto…"; ok.disabled = true;
  let foto = null; try { foto = await achicarFoto(f); } catch (x) { console.error(x); }
  if (!$("#compOk") || P.enviando) return;
  if (!foto) { est.textContent = "No se pudo leer esa imagen. Probá con una captura de pantalla."; return; }
  P.compFoto = foto; pv.src = foto; pv.hidden = false; est.textContent = ""; ok.disabled = false;
});
async function mandarComprobante(m, b) {
  const a = P.a; if (P.enviando) return; if (!P.compFoto) { toast("Primero elegí la foto del comprobante"); return; }
  P.enviando = true; b.disabled = true; b.textContent = "Enviando…";
  const id = `${a.id}_${m}`;
  try {
    const bt = fdb.batch();
    bt.set(fdb.doc("fotosPago/" + id), { alumnoId: a.id, mes: m, foto: P.compFoto });
    bt.set(fdb.doc("comprobantes/" + id), { alumnoId: a.id, uid: P.uid, nombre: a.nombre, mes: m, monto: montoMes(a, m), estado: "enviado", aplicado: false, notificado: false, creado: firebase.firestore.FieldValue.serverTimestamp() });
    for (const o of (P.pagFam || []).filter(o => o.si)) { const oid = `${o.id}_${m}`;
      bt.set(fdb.doc("fotosPago/" + oid), { alumnoId: o.id, mes: m, foto: P.compFoto });
      bt.set(fdb.doc("comprobantes/" + oid), { alumnoId: o.id, uid: P.uid, nombre: o.nombre, mes: m, monto: o.monto, estado: "enviado", aplicado: false, notificado: false, creado: firebase.firestore.FieldValue.serverTimestamp() }); }
    // Con mala señal la foto queda guardada en el celu y se manda sola cuando vuelve la conexión.
    const envio = bt.commit();
    const r = await Promise.race([envio.then(() => "ok"), new Promise(ok => setTimeout(() => ok("lento"), 15000))]);
    P.compFoto = null;
    if (r === "lento") {
      envio.then(() => { avisarAlInstante(); toast("Comprobante enviado ✓"); }).catch(x => { console.error(x); toast("No se pudo enviar el comprobante. Volvé a intentarlo desde Pagos."); });
      openSheet(`<div style="display:grid;gap:8px;text-align:center;justify-items:center"><div style="font-size:44px;line-height:1">📶</div><h2 class="disp" style="margin:0">Se está enviando</h2>
        <p class="small" style="margin:0">La señal está lenta. Tu comprobante de <b>${mesSolo(m)}</b> quedó guardado y se manda solo apenas tengas conexión. <b>No hace falta que lo vuelvas a subir.</b></p>
        <button class="btn pri" data-pa="cerrar" style="width:100%">Entendido</button></div>`);
      return;
    }
    avisarAlInstante();
    openSheet(`<div style="display:grid;gap:8px;text-align:center;justify-items:center"><div style="font-size:44px;line-height:1">✅</div><h2 class="disp" style="margin:0">¡Pagado!</h2>
      <p class="small" style="margin:0">Le llegó tu comprobante de <b>${mesSolo(m)}</b> a Gabriel. Ya figura como <b style="color:var(--ok)">pagado</b>.</p>
      <button class="btn pri" data-pa="cerrar" style="width:100%">Listo</button></div>`);
  } catch (x) { console.error(x); b.disabled = false; b.textContent = "Pagar"; toast(x && x.code === "permission-denied" ? "Ese mes ya tiene un comprobante enviado." : "No se pudo enviar. Probá de nuevo."); }
  finally { P.enviando = false; }
}

/* ---- Paquete de clases: pagar el próximo paquete con el comprobante ----
   comprobantes/{alumnoId_paqN}: el primer N libre (o uno rechazado, que se puede volver a mandar). */
function paqIdLibre(a) { const C = P.compsPaq || {}; for (let n = 1; n < 1000; n++) { const id = `${a.id}_paq${n}`; if (!C[id] || C[id].estado === "rechazado") return id; } return `${a.id}_paq${Date.now() % 1000}`; }
function abrirPagarPaq() {
  const a = P.a; if (!a || !esPaquete(a)) return; const tot = paqPrecio(a); P.compFoto = null; P.pagFam = [];
  openSheet(`<div style="display:grid;gap:4px"><h2 class="disp">Paquete de ${paqClases(a)} clases</h2><div class="mega num" style="font-size:40px">${money(tot)}</div><span class="small muted">${esc(paqTxt(a, true))}. Con este pago se te suman ${paqClases(a)} clases.</span></div>
    <div style="display:grid;gap:14px">
      ${P.info.alias ? `<div class="msg" style="gap:8px"><span class="small"><b>1.</b> Transferí al alias <b>${esc(P.info.alias)}</b></span><button class="mini" data-pa="alias" style="justify-self:start">Copiar alias</button></div>` : ""}
      <div class="msg" style="gap:8px"><span class="small"><b>${P.info.alias ? "2." : "1."}</b> Subí la foto o captura del comprobante</span>
        <label class="mini" style="justify-self:start;cursor:pointer">Elegir foto<input type="file" id="compFile" accept="image/*" hidden></label>
        <img id="compPrev" alt="Comprobante" hidden style="max-width:100%;max-height:220px;border-radius:10px;justify-self:start">
        <span id="compEst" class="small muted"></span></div>
      <button class="btn pri" data-pa="pagarPaqOk" id="compOk" disabled style="width:100%;font-size:16px;padding:14px">Pagar</button>
      <button class="linkish" data-pa="cerrar" style="justify-self:center;font-size:12px;opacity:.7">Cancelar</button>
    </div>`);
}
async function mandarComprobantePaq(b) {
  const a = P.a; if (P.enviando || !a) return; if (!P.compFoto) { toast("Primero elegí la foto del comprobante"); return; }
  P.enviando = true; b.disabled = true; b.textContent = "Enviando…";
  const id = paqIdLibre(a), m = mesKey(now), FV = firebase.firestore.FieldValue;
  try {
    const bt = fdb.batch();
    bt.set(fdb.doc("fotosPago/" + id), { alumnoId: a.id, mes: m, foto: P.compFoto });
    bt.set(fdb.doc("comprobantes/" + id), { alumnoId: a.id, uid: P.uid, nombre: a.nombre, mes: m, monto: paqPrecio(a), estado: "enviado", aplicado: false, notificado: false, creado: FV.serverTimestamp(), paquete: true, clases: paqClases(a) });
    const envio = bt.commit();
    const r = await Promise.race([envio.then(() => "ok"), new Promise(ok => setTimeout(() => ok("lento"), 15000))]);
    P.compFoto = null;
    if (r === "lento") envio.then(() => { avisarAlInstante(); toast("Comprobante enviado ✓"); }).catch(x => { console.error(x); toast("No se pudo enviar el comprobante. Probá de nuevo."); });
    else avisarAlInstante();
    openSheet(`<div style="display:grid;gap:8px;text-align:center;justify-items:center"><div style="font-size:44px;line-height:1">${r === "lento" ? "📶" : "✅"}</div><h2 class="disp" style="margin:0">${r === "lento" ? "Se está enviando" : "¡Listo!"}</h2>
      <p class="small" style="margin:0">${r === "lento" ? "La señal está lenta: tu comprobante quedó guardado y se manda solo apenas tengas conexión." : `Le llegó tu comprobante a Gabriel. En unos minutos se te suman las <b>${paqClases(a)} clases</b> del paquete.`}</p>
      <button class="btn pri" data-pa="cerrar" style="width:100%">Listo</button></div>`);
  } catch (x) { console.error(x); b.disabled = false; b.textContent = "Pagar"; toast("No se pudo enviar. Probá de nuevo."); }
  finally { P.enviando = false; }
}

/* ---- Mandar a alguien en tu lugar ---- */
function abrirReemplazo(f, h, club) {
  const d = isoDate(f);
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">¿Quién va en tu lugar?</h2>
      <p class="small" style="margin:0">${DIAS_LARGO[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} a las ${h} · ${clubTxt(club)}. Esta recuperación la usa otra persona en tu lugar.</p></div>
    <div style="display:grid;gap:12px">
      <input id="reempNom" type="text" maxlength="40" placeholder="Nombre y apellido" autocomplete="off" style="font-size:16px">
      <button class="btn pri" data-pa="reempOk" data-f="${f}" data-h="${h}" data-c="${club}" style="width:100%;font-size:16px;padding:14px">Confirmar</button>
      <button class="linkish" data-pa="cerrar" style="justify-self:center;font-size:12px;opacity:.7">Cancelar</button></div>`);
  setTimeout(() => { const i = $("#reempNom"); if (i) i.focus(); }, 50);
}
async function guardarReemplazo(b) {
  const { f, h, c } = b.dataset; const quien = ($("#reempNom").value || "").trim().replace(/\s+/g, " ");
  if (quien.length < 2) { toast("Escribí el nombre de quién va"); return; }
  if (inicioDe(f, h).getTime() <= Date.now()) { toast("Esa clase ya empezó"); return; }
  b.disabled = true; b.textContent = "Guardando…"; const a = P.a;
  try {
    await conTope(fdb.doc(`reemplazos/${a.id}_${f}_${hhmmDe(h)}`).set({ alumnoId: a.id, uid: P.uid, nombre: a.nombre, quien, fecha: f, hora: h, hhmm: hhmmDe(h), club: c,
      inicio: firebase.firestore.Timestamp.fromDate(inicioDe(f, h)), creado: firebase.firestore.FieldValue.serverTimestamp(), notificado: false }));
    const d = isoDate(f);
    openSheet(`<div style="display:grid;gap:8px;text-align:center;justify-items:center"><div style="font-size:44px;line-height:1">🎾</div><h2 class="disp" style="margin:0">Listo</h2>
      <p class="small" style="margin:0">Le avisamos a Gabriel que el <b>${DIAS_LARGO[d.getDay()].toLowerCase()} ${d.getDate()}/${d.getMonth() + 1} a las ${h}</b> va <b>${esc(quien)}</b> en tu lugar.</p>
      <button class="btn pri" data-pa="cerrar" style="width:100%">Listo</button></div>`);
  } catch (x) { console.error(x); b.disabled = false; b.textContent = "Confirmar"; toast("No se pudo guardar. Probá de nuevo."); }
}

/* ---- Acciones ---- */
/* ---------- Sumar un día más: el alumno elige un horario con lugar y le llega a Gabriel para aprobar ---------- */
function opcionesSumar() {
  const a = P.a; if (!a) return [];
  const mios = new Set((a.horarios || []).map(h => `${clubH(a, h)}|${h.dia}|${h.hora}`)); const misDias = new Set((a.horarios || []).map(h => h.dia));
  const cats = catsDe(a); const cl = lugaresDe(a); const out = [];
  Object.entries(P.turnos || {}).forEach(([k, t]) => { const [club, dia, hora] = k.split("|"); const d = Number(dia);
    if (!cl.has(club) || mios.has(k) || misDias.has(d)) return;
    if (cats.size && !nivelCoincide(t.nivel, cats)) return;
    const lib = CUPO - (t.n || 0); if (lib > 0) out.push({ club, dia: d, hora, nivel: t.nivel || "", lib }); });
  return out.sort((x, y) => ((x.dia || 7) - (y.dia || 7)) || x.hora.localeCompare(y.hora));
}
function abrirSumar() {
  const ops = opcionesSumar(); const a = P.a; const pc = precioEn ? precioEn(a, mesKey(now)) : a.precioClase;
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">Sumá un día más</h2><p class="small" style="margin:0">Elegí el horario que te gustaría sumar. A Gabriel le llega tu pedido y, cuando lo confirma, arrancás ese día todas las semanas.${pc ? ` Cada clase más suma <b>${money(pc)}</b> a tu cuota.` : ""}</p></div>
    ${ops.length ? `<div class="list">${ops.map(o => `<button class="row" style="width:100%;background:none;border:0;text-align:left" data-pa="sumarElegir" data-c="${o.club}" data-d="${o.dia}" data-h="${o.hora}" data-n="${esc(o.nivel)}"><span class="main"><span class="name">${DIAS_LARGO[o.dia]} ${o.hora}</span><span class="meta"><span class="tag ${lugarDe(o.club)}">${lugarDe(o.club) === "ESPACIO" ? "Espacio" : "Jump"}</span><span style="color:var(--ok)">${o.lib} lugar${o.lib === 1 ? "" : "es"}</span></span></span><span class="small" style="font-weight:700">Elegir ›</span></button>`).join("")}</div>`
      : `<div class="empty">Ahora no hay lugares libres de tu nivel en otros días. Escribile a Gabriel y te avisa cuando se libere uno.</div>`}
    <div class="btns"><span></span><button class="btn sec2" data-pa="cerrar">Cerrar</button></div>`);
}
async function pedirSumar(b) {
  const a = P.a; const { c, d, h, n } = b.dataset; const dia = Number(d);
  confirmar(`¿Sumás los ${DIAS_LARGO[dia].toLowerCase()} ${h}?`, `En ${lugarDe(c) === "ESPACIO" ? "Espacio La 10" : "Jump"}. Le mandamos el pedido a Gabriel y te avisamos cuando lo confirme.`, "Pedir este día", async () => {
    try { const sr = fdb.doc(`solicitudes/${a.id}_${c}_${dia}_${hhmmDe(h)}`); const ss = await conTope(sr.get(), 5000); if (ss && ss.exists && ss.data().estado !== "pendiente") await conTope(sr.delete(), 5000); } catch (e) {}
    await conTope(fdb.doc(`solicitudes/${a.id}_${c}_${dia}_${hhmmDe(h)}`).set({ alumnoId: a.id, nombre: a.nombre || "", club: c, dia, hora: h, nivel: n || "", estado: "pendiente", notificado: false, creado: firebase.firestore.FieldValue.serverTimestamp() }));
    return { titulo: "¡Pedido enviado!" }; });
}
function confirmar(titulo, texto, boton, accion) {
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">${titulo}</h2><p class="small" style="margin:0">${texto}</p></div>
    <p class="small" id="pErr" style="margin:0;color:var(--warn)"></p>
    <div class="btns"><span></span><span style="display:flex;gap:8px"><button class="btn sec2" data-pa="cerrar">Cancelar</button><button class="btn pri" data-pa="ok">${boton}</button></span></div>`);
  P.accion = accion;
}
// Guarda con un tope de espera. Si la señal se corta o el alumno minimiza la app en el medio,
// no sabemos si llegó: lo confirmamos con el servidor antes de decirle que falló.
const ESPERA_TX = 20000;
const ERR_LOGICOS = ["ya", "lleno", "sin-clases", "ocupado", "susp", "tarde", "tarde-punta"];
// Con mala señal Firestore guarda en el celu y sube solo cuando vuelve la conexión: no dejamos el botón trabado esperando.
const conTope = (p, ms = 10000) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);
async function guardarSeguro(vRef, tipo, hacer) {
  let err;
  try { return { r: await Promise.race([hacer(), new Promise((_, mal) => setTimeout(() => mal({ code: "lento" }), ESPERA_TX))]) }; }
  catch (x) { err = x; }
  if (err && ERR_LOGICOS.includes(err.code)) throw err;
  for (let i = 0; i < 3; i++) {
    try { const s = await vRef.get({ source: "server" }); if (s.exists && s.data().tipo === tipo) return { r: s.data(), verificado: true }; break; }
    catch (e) { if (e && e.code === "permission-denied") break; await new Promise(ok => setTimeout(ok, 1500)); } // sin permiso = no existe
  }
  throw err;
}
// Margen de 2 minutos para que el servidor (que exige 24 h) no lo rechace por segundos.
// Vale igual para clases fijas y para recuperaciones reservadas: con 24 h de aviso, la clase te queda para recuperar en otro horario.
const conRecuperoSi = (fecha, hora) => inicioDe(fecha, hora).getTime() - Date.now() >= DIA_MS + 120000;
// Hasta cuándo vale la clase que le vuelve: una recuperación cancelada conserva su vencimiento original.
const venceSiCancela = (fecha, hora, tipo) => tipo === "recupera" ? ((P.avisos.find(v => v.tipo === "recupera" && v.fecha === fecha && v.hora === hora) || {}).vence || venceDe(hoyISO)) : venceDe(fecha);
async function avisarNoVoy(fecha, hora, tipo, ctx) {
  const a = ctx ? ctx.a : P.a; const avs = ctx ? ctx.avisos : P.avisos; const ini = inicioDe(fecha, hora);
  // Clase extra: si la cancela no le queda nada para recuperar (con 24 h no se cobra; si no, se cobra igual).
  const esEx = tipo === "recupera" && !!avs.find(v => v.tipo === "recupera" && v.extra === true && v.fecha === fecha && v.hora === hora);
  const con = esEx ? false : conRecuperoSi(fecha, hora, tipo);
  const d = isoDate(fecha); const hFija = (a.horarios || []).find(x => x.dia === d.getDay() && x.hora === hora);
  const avId = `${a.id}_${fecha}_${hhmmDe(hora)}_ausencia`; const club = tipo === "recupera" ? ((avs.find(v => v.tipo === "recupera" && v.fecha === fecha && v.hora === hora) || {}).club || clubH(a, hFija)) : clubH(a, hFija);
  const cid = cupoId(club, fecha, hora);
  if (esSusp(club, fecha, hora)) throw { code: "susp" };
  if (avs.some(v => v.id === avId)) throw { code: "ya" };
  const vRef = fdb.doc("avisos/" + avId);
  const res = await guardarSeguro(vRef, "ausencia", () => fdb.runTransaction(async tx => {
    const aRef = fdb.doc("alumnos/" + a.id), cRef = fdb.doc("cupos/" + cid);
    // (El aviso no se lee acá: si no existe, las reglas no dejan leerlo. Si ya existía, el servidor rechaza crearlo de nuevo y lo confirmamos abajo.)
    const [aS, cS] = [await tx.get(aRef), await tx.get(cRef)];
    const c = cS.exists ? cS.data() : {};
    tx.set(vRef, { alumnoId: a.id, uid: P.uid, nombre: a.nombre, club, fecha, hora, hhmm: hhmmDe(hora), dia: d.getDay(), nivel: "", tipo: "ausencia", conRecupero: con, ...(esEx ? { extra: true } : {}), inicio: firebase.firestore.Timestamp.fromDate(ini), creado: firebase.firestore.FieldValue.serverTimestamp(), visto: false, contado: false });
    tx.set(cRef, { club, fecha, hora, dia: d.getDay(), aus: (c.aus || 0) + 1, rec: c.rec || 0, ultimo: avId, ...(c.nivel ? { nivel: c.nivel } : {}) });
    if (con) tx.update(aRef, { recuperar: ((aS.data() || {}).recuperar || 0) + 1, ultimoAviso: avId });
    return con;
  }));
  return res.verificado ? !!res.r.conRecupero : res.r;
}
async function reservarRec(fecha, hora, clubElegido, ctx) {
  const a = ctx ? ctx.a : P.a; const avs = ctx ? ctx.avisos : P.avisos;
  const don = donanteRec(a); const pa = don ? don.a : a; // de quién se descuenta la clase
  const d = isoDate(fecha); const club = clubElegido || a.club; const t = P.turnos[`${club}|${d.getDay()}|${hora}`] || {};
  const avId = `${a.id}_${fecha}_${hhmmDe(hora)}_recupera`; const cid = cupoId(club, fecha, hora); const cupo = P.info.cupo || CUPO;
  if (esSusp(club, fecha, hora)) throw { code: "susp" };
  if (avs.some(v => v.id === avId)) throw { code: "ya" };
  const vRef = fdb.doc("avisos/" + avId);
  await guardarSeguro(vRef, "recupera", () => fdb.runTransaction(async tx => {
    const aRef = fdb.doc("alumnos/" + pa.id), cRef = fdb.doc("cupos/" + cid), tRef = fdb.doc("publico/turnos");
    const [aS, cS, tS] = [await tx.get(aRef), await tx.get(cRef), await tx.get(tRef)];
    const rec = (aS.data() || {}).recuperar || 0; if (rec < 1) throw { code: "sin-clases" };
    const base = ((tS.data() || {}).t || {})[`${club}|${d.getDay()}|${hora}`]; const c = cS.exists ? cS.data() : {};
    if (!base || cupo - base.n + (c.aus || 0) - (c.rec || 0) < 1) throw { code: "lleno" };
    // Punta vacía que se abre con esta reserva: hace falta más anticipación y se avisa al profe y a los de su nivel.
    const abrePunta = !!base.punta && !((c.rec || 0) - (c.aus || 0) > 0);
    if (inicioDe(fecha, hora).getTime() - Date.now() < anticipacionMs(abrePunta)) throw { code: abrePunta ? "tarde-punta" : "tarde" };
    tx.set(vRef, { alumnoId: a.id, uid: P.uid, nombre: a.nombre, club, fecha, hora, hhmm: hhmmDe(hora), dia: d.getDay(), nivel: t.nivel || "", tipo: "recupera", conRecupero: false, vence: (recBuckets(pa)[0] || {}).vence || venceDe(hoyISO), ...(don ? { usaDe: pa.id } : {}), inicio: firebase.firestore.Timestamp.fromDate(inicioDe(fecha, hora)), creado: firebase.firestore.FieldValue.serverTimestamp(), visto: false, contado: false, ...(abrePunta ? { abrePunta: true } : {}) });
    // Turno vacío: el primero que reserva le pone su nivel para esa fecha (no se muestra a los alumnos).
    const nivelC = c.nivel || (!base.n && !base.nivel ? ([...catsDe(a)][0] || "") : "");
    tx.set(cRef, { club, fecha, hora, dia: d.getDay(), aus: c.aus || 0, rec: (c.rec || 0) + 1, ultimo: avId, ...(nivelC ? { nivel: nivelC } : {}) });
    // Guardamos hasta cuándo valía la clase que usa: si después cancela con 24 h, le vuelve con esa misma fecha.
    tx.update(aRef, { recuperar: rec - 1, ultimoAviso: avId });
  }));
}
/* ---------- Clase extra: entrenar un día más esta semana, si hay lugar de su nivel ----------
   No descuenta clases para recuperar: se cobra una clase más en la cuota del mes siguiente. */
function opcionesExtra(dias = 8) {
  const a = P.a; if (!a) return [];
  const mios = new Set((a.horarios || []).map(h => `${clubH(a, h)}|${h.dia}|${h.hora}`)); const cats = catsDe(a); const cl = lugaresDe(a); const out = [];
  for (let i = 0; i < dias; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); const f = toISO(d);
    Object.entries(P.turnos).forEach(([k, t]) => {
      const [club, dia, hora] = k.split("|");
      if (!cl.has(club) || Number(dia) !== d.getDay() || mios.has(`${club}|${dia}|${hora}`)) return;
      if (cats.size && !nivelOk(t, cats, club, f, hora)) return;
      if (esSusp(club, f, hora)) return;
      if (P.avisos.some(v => v.tipo === "recupera" && v.fecha === f && v.hora === hora)) return;
      // Un turno vacío de la punta no se abre para una clase extra (sí si ya lo abrió alguien).
      const c = P.cupos[cupoId(club, f, hora)] || {}; if (t.punta && !((c.rec || 0) - (c.aus || 0) > 0)) return;
      if (inicioDe(f, hora).getTime() - Date.now() < anticipacionMs(false)) return;
      const libres = libresDe(club, f, hora); if (libres > 0) out.push({ club, fecha: f, hora, nivel: t.nivel, dia: d.getDay(), libres });
    });
  }
  return out.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
}
async function reservarExtra(fecha, hora, club) {
  const a = P.a; const d = isoDate(fecha); const t = P.turnos[`${club}|${d.getDay()}|${hora}`] || {};
  const avId = `${a.id}_${fecha}_${hhmmDe(hora)}_recupera`; const cid = cupoId(club, fecha, hora); const cupo = P.info.cupo || CUPO;
  if (esSusp(club, fecha, hora)) throw { code: "susp" };
  if (P.avisos.some(v => v.id === avId)) throw { code: "ya" };
  const vRef = fdb.doc("avisos/" + avId);
  await guardarSeguro(vRef, "recupera", () => fdb.runTransaction(async tx => {
    const aRef = fdb.doc("alumnos/" + a.id), cRef = fdb.doc("cupos/" + cid), tRef = fdb.doc("publico/turnos");
    const [aS, cS, tS] = [await tx.get(aRef), await tx.get(cRef), await tx.get(tRef)];
    const base = ((tS.data() || {}).t || {})[`${club}|${d.getDay()}|${hora}`]; const c = cS.exists ? cS.data() : {};
    if (!base || cupo - base.n + (c.aus || 0) - (c.rec || 0) < 1) throw { code: "lleno" };
    if (inicioDe(fecha, hora).getTime() - Date.now() < anticipacionMs(false)) throw { code: "tarde" };
    tx.set(vRef, { alumnoId: a.id, uid: P.uid, nombre: a.nombre, club, fecha, hora, hhmm: hhmmDe(hora), dia: d.getDay(), nivel: t.nivel || "", tipo: "recupera", extra: true, precio: precioEn(a, fecha.slice(0, 7)) || 0, conRecupero: false, inicio: firebase.firestore.Timestamp.fromDate(inicioDe(fecha, hora)), creado: firebase.firestore.FieldValue.serverTimestamp(), visto: false, contado: false });
    tx.set(cRef, { club, fecha, hora, dia: d.getDay(), aus: c.aus || 0, rec: (c.rec || 0) + 1, ultimo: avId, ...(c.nivel ? { nivel: c.nivel } : {}) });
    tx.update(aRef, { ultimoAviso: avId });
  }));
}
function abrirExtra() {
  const a = P.a; const ops = opcionesExtra(); const pr = precioEn(a, mesKey(now));
  const DC = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">Sumá una clase extra</h2>
    <p class="small" style="margin:0">¿Esta semana tenés ganas de jugar más? Elegí un horario con lugar. ${pr ? `Se te cobra <b>una clase más (${money(pr)})</b>` : "Se te cobra <b>una clase más</b>"} en la cuota del mes que viene.</p></div>
    ${ops.length ? `<div class="v2-fila ex">${ops.slice(0, 16).map(o => { const d = isoDate(o.fecha); return `<button class="v2-turno" data-pa="extraRes" data-f="${o.fecha}" data-h="${o.hora}" data-c="${o.club}"><span class="d">${DC[d.getDay()]} ${d.getDate()}</span><span class="h">${o.hora}</span><span class="l"><b>${o.libres}</b> ${o.libres === 1 ? "lugar libre" : "lugares libres"}${clubsDe(a).size > 1 ? " · " + clubTxt(o.club) : ""}</span></button>`; }).join("")}</div>`
      : `<div class="empty">Esta semana no quedan lugares libres de tu nivel. Probá en unos días.</div>`}
    <p class="small muted" style="margin:0">Si después no podés ir, avisá con 24 h y no se cobra.</p>
    <div class="btns"><span></span><button class="btn sec2" data-pa="cerrar">Cerrar</button></div>`);
}
// Hermanos (cuenta familiar) que tienen esa misma clase y todavía no avisaron.
function famLista() { return Object.values(P.fam || {}).filter(o => o.a && o.a.activo !== false); }
function hermanosNoVoy(f, h) {
  const dia = isoDate(f).getDay();
  return famLista().map(o => {
    if (o.avisos.some(v => v.tipo === "ausencia" && v.fecha === f && v.hora === h)) return null;
    const t = o.avisos.some(v => v.tipo === "recupera" && v.fecha === f && v.hora === h) ? "recupera" : (o.a.horarios || []).some(x => Number(x.dia) === dia && x.hora === h) ? "fija" : null;
    return t ? { o, t } : null; }).filter(Boolean);
}
function hermanosRec(f, h) { const pool = recAl().reduce((s, x) => s + x.n, 0); return famLista().filter(o => ((o.a.recuperar || 0) > 0 || pool >= 2) && !o.avisos.some(v => v.tipo === "recupera" && v.fecha === f && v.hora === h)).map(o => ({ o })); }
function famChecks(l, txt) { return l.length ? `<div class="msg" style="gap:6px;margin-top:10px"><span class="small"><b>${txt}</b></span>${l.map((x, i) => `<label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="famChk" data-i="${i}" checked> ${esc(nombreCorto(x.o.a.nombre))}</label>`).join("")}</div>` : ""; }
const famElegidos = l => [...document.querySelectorAll(".famChk:checked")].map(x => l[+x.dataset.i]).filter(Boolean);
const ERR_AL = { susp: "Esa clase está suspendida: no hace falta avisar, ya te queda para recuperar.", ocupado: "Tu lugar ya lo tomó otra persona. Hablá con Gabriel.", ya: "Ya estaba avisado.", lleno: "Justo se ocupó ese lugar. Elegí otro.", tarde: "Ese horario ya cerró: se puede reservar hasta 10 minutos antes. Elegí otro.", "tarde-punta": "Ese horario se tenía que reservar con 3 horas de anticipación. Elegí otro.", "sin-clases": "No tenés clases para recuperar.", "permission-denied": "No se pudo: quizás ya pasó el horario. Recargá la página.", unavailable: "Sin conexión. Probá de nuevo.", lento: "La señal está lenta y no se pudo confirmar. Revisá la conexión y tocá Reintentar.", "deadline-exceeded": "La señal está lenta. Tocá Reintentar." };
document.addEventListener("click", async e => {
  if (window.MODO_STAFF) return;
  const b = e.target.closest("[data-pa]"); if (!b) return;
  const pa = b.dataset.pa;
  if (pa === "salir") { salir(); return; }
  if (pa === "cuenta") { abrirCuenta(); return; }
  if (pa === "claveOk") { try { localStorage.setItem("claveOk_" + P.uid, "1"); } catch (e) {} renderPortal(); return; }
  if (pa === "cuUsuario" || pa === "cuClave") { await guardarCuenta(pa, b); return; }
  if (pa === "cerrar") { closeSheet(); return; }
  if (pa === "reemp") { abrirReemplazo(b.dataset.f, b.dataset.h, b.dataset.c); return; }
  if (pa === "reempOk") { await guardarReemplazo(b); return; }
  if (pa === "reempNo") { const { f, h } = b.dataset; confirmar("¿Cancelás el reemplazo?", "Tu lugar vuelve a ser tuyo para esa clase.", "Sí, cancelar", async () => {
      await conTope(fdb.doc(`reemplazos/${P.a.id}_${f}_${hhmmDe(h)}`).delete()); return { titulo: "Listo", texto: "Cancelaste el reemplazo." }; }); return; }
  if (pa === "pagar") { abrirPagar(b.dataset.m); return; }
  if (pa === "pagarPaq") { abrirPagarPaq(); return; }
  if (pa === "pagarPaqOk") { await mandarComprobantePaq(b); return; }
  if (pa === "sumar") { abrirSumar(); return; }
  if (pa === "sumarElegir") { pedirSumar(b); return; }
  if (pa === "sumarCancelar") { const id = b.dataset.id; confirmar("¿Cancelás el pedido?", "Gabriel ya no lo va a ver.", "Sí, cancelar", async () => { await conTope(fdb.doc("solicitudes/" + id).delete()); return { titulo: "Pedido cancelado" }; }); return; }
  if (pa === "sumarVisto") { try { await fdb.doc("solicitudes/" + b.dataset.id).delete(); } catch (x) {} return; }
  if (pa === "pagarOk") { await mandarComprobante(b.dataset.m, b); return; }
  if (pa === "alias") { const al = String(P.info.alias || "").trim(); try { await navigator.clipboard.writeText(al); toast(`Alias copiado: ${al}`); } catch (x) { prompt("Copiá el alias:", al); } return; }
  if (pa === "novoy") {
    const { f, h, t } = b.dataset; const con = conRecuperoSi(f, h, t); const herm = hermanosNoVoy(f, h);
    const cuando = `${fechaRel(f).toLowerCase() === "hoy" ? "hoy" : "el " + fechaLarga(f).toLowerCase()} a las ${h}`;
    if (t === "recupera" && P.avisos.some(v => v.tipo === "recupera" && v.extra === true && v.fecha === f && v.hora === h)) {
      confirmar(`¿Cancelás la clase extra ${cuando}?`, con ? "Como avisás con más de 24 horas, <b>no se te cobra</b>." : '<b style="color:var(--warn)">Faltan menos de 24 horas: la clase extra se cobra igual.</b> Podés avisar igual.',
        "Cancelar la clase extra", async () => { await avisarNoVoy(f, h, t);
          return { titulo: "Listo, cancelada", texto: con ? "No se te cobra." : "Quedó registrado. Como fue con menos de 24 horas, se cobra igual.", msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Cancelé la clase extra de ${cuando}. Avisé por la app.` }; });
      return;
    }
    // Paquete: si falta, esa clase no se descuenta (no importa con cuánta anticipación avise) y no recupera.
    if (esPaquete(P.a) && t !== "recupera") {
      confirmar(`¿No venís ${cuando}?`, "Esta clase <b>no se descuenta de tu paquete</b>. Seguís en tus días de siempre.", "Avisar que no voy", async () => {
        await avisarNoVoy(f, h, t);
        return { titulo: "Listo, avisado", texto: `Quedó registrado que no venís. No se descuenta de tu paquete: ${esc(paqTxt(P.a, true).toLowerCase())}.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. No voy a ir ${cuando}. Avisé por la app.` }; });
      return;
    }
    confirmar(`¿No venís ${cuando}?`,
      t === "recupera" ? (con ? `Como avisás con más de 24 horas, <b>la clase te vuelve</b> y la podés recuperar en otro horario hasta el <b>${fechaDM(venceSiCancela(f, h, t))}</b>.`
          : '<b style="color:var(--warn)">Faltan menos de 24 horas: si no venís, esta recuperación se pierde.</b> Podés avisar igual.')
        : con ? "Como avisás con más de 24 horas, <b>te queda una clase para recuperar</b>."
        : '<b style="color:var(--warn)">Faltan menos de 24 horas: si no venís, esta clase se pierde y no se recupera.</b> Podés avisar igual.',
      con ? "Avisar que no voy" : "Avisar igual", async () => {
        const fam = famElegidos(herm);
        const r = await avisarNoVoy(f, h, t);
        const ok = [P.a], mal = [];
        for (const x of fam) { try { await avisarNoVoy(f, h, x.t, x.o); ok.push(x.o.a); } catch (e) { console.error(e); if (e && e.code === "ya") ok.push(x.o.a); else mal.push(x.o.a); } }
        const nom = ok.map(z => nombreCorto(z.nombre)).join(" y "), varios = ok.length > 1;
        return { titulo: "Listo, avisado", texto: (r ? `${varios ? "Les quedó" : "Te quedó"} una clase para recuperar <b>hasta el ${fechaDM(venceSiCancela(f, h, t))}</b>. Reservala en <b>Inicio</b>, donde dice <b>Recuperar</b>.` : "Quedó registrado que no venís.") + (varios ? ` Avisado por <b>${esc(nom)}</b>.` : "") + (mal.length ? ` <span class="due">No se pudo avisar por ${esc(mal.map(z => nombreCorto(z.nombre)).join(" y "))}: entrá a su perfil y avisá de nuevo.</span>` : ""),
          msg: varios ? `Hola Gabi, ¿cómo estás? ${nom} no van a ir ${cuando}. Avisé por la app.` : `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. No voy a ir ${cuando}${r ? ". Avisé por la app, me queda para recuperar." : ". Avisé por la app."}` };
      });
    { const sh = $("#pErr"); if (herm.length && sh) sh.insertAdjacentHTML("beforebegin", famChecks(herm, "¿Tampoco va?")); }
    return;
  }
  if (pa === "reservar") {
    const { f, h, c } = b.dataset; const cuando = `${fechaRel(f).toLowerCase() === "hoy" ? "hoy" : "el " + fechaLarga(f).toLowerCase()} a las ${h}`;
    const hermR = hermanosRec(f, h);
    const donR = donanteRec();
    confirmar(`¿Recuperás ${cuando}?`, donR ? `Se usa una de las clases para recuperar de <b>${esc(nombreCorto(donR.a.nombre))}</b> (las comparten) y te guardamos el lugar.` : `Se te descuenta una clase de las que tenés para recuperar y te guardamos el lugar.`, "Reservar", async () => {
      const famR = famElegidos(hermR), famOk = [], famMal = [];
      if (famR.length) await reservarRec(f, h, c);
      for (const x of famR) { try { await reservarRec(f, h, c, x.o); famOk.push(x.o.a); } catch (e) { console.error(e); famMal.push([x.o.a, e && e.code]); } }
      if (famR.length) { const nom = [P.a, ...famOk].map(z => nombreCorto(z.nombre)).join(" y ");
        return { titulo: "¡Reservado!", texto: `Lugar guardado ${cuando} para <b>${esc(nom)}</b>.` + (famMal.length ? ` <span class="due">${famMal.map(([z, cd]) => `${esc(nombreCorto(z.nombre))}: ${ERR_AL[cd] || "no se pudo reservar"}`).join(" ")}</span>` : ""), msg: `Hola Gabi, ¿cómo estás? Reservé por la app para recuperar ${cuando}: ${nom}.` }; }
      const quien = (($("#recQuien") || {}).value || "").trim().replace(/\s+/g, " ");
      await reservarRec(f, h, c);
      if (quien.length >= 2) {
        let okR = true; try { await conTope(fdb.doc(`reemplazos/${P.a.id}_${f}_${hhmmDe(h)}`).set({ alumnoId: P.a.id, uid: P.uid, nombre: P.a.nombre, quien: quien.slice(0, 40), fecha: f, hora: h, hhmm: hhmmDe(h), club: c,
          inicio: firebase.firestore.Timestamp.fromDate(inicioDe(f, h)), creado: firebase.firestore.FieldValue.serverTimestamp(), notificado: false })); } catch (x) { console.error(x); okR = false; }
        if (!okR) return { titulo: "¡Reservado!", texto: `Tu lugar ${cuando} quedó guardado, pero no se pudo anotar que va <b>${esc(quien)}</b>. Avisale a Gabriel por WhatsApp.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Reservé por la app para recuperar ${cuando}, va ${quien} en mi lugar.` };
        return { titulo: "¡Reservado!", texto: `Va <b>${esc(quien)}</b> a recuperar ${cuando} en tu lugar.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Reservé por la app para recuperar ${cuando}, va ${quien} en mi lugar.` };
      }
      return { titulo: "¡Reservado!", texto: `Te esperamos ${cuando}.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Reservé por la app para recuperar ${cuando}.` };
    });
    { const sh = $("#pErr"); if (hermR.length && sh) sh.insertAdjacentHTML("beforebegin", famChecks(hermR, "¿Recupera también?")); }
    return;
  }
  if (pa === "extra") { abrirExtra(); return; }
  if (pa === "extraRes") {
    const { f, h, c } = b.dataset; const cuando = `${fechaRel(f).toLowerCase() === "hoy" ? "hoy" : "el " + fechaLarga(f).toLowerCase()} a las ${h}`;
    const pr = precioEn(P.a, f.slice(0, 7)); const mc = mesSolo(mesCobroExtra(f));
    confirmar(`¿Clase extra ${cuando}?`, `Te guardamos el lugar. Se te suma <b>una clase${pr ? ` (${money(pr)})` : ""}</b> a la cuota de <b>${mc}</b>. Si no podés ir, avisá con 24 h y no se cobra.`, "Reservar", async () => {
      await reservarExtra(f, h, c);
      return { titulo: "¡Reservado!", texto: `Te esperamos ${cuando}. Se suma a tu cuota de ${mc}.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Reservé una clase extra por la app ${cuando}.` };
    });
    return;
  }
  if (pa === "varias") { abrirVarias(); return; }
  if (pa === "irRec") { const el = document.getElementById("secRec"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  if (pa === "ptab") { P.tab = b.dataset.t; renderPortal(); scrollTo(0, 0); return; }
  if (pa === "viaje") { abrirViaje(); return; }
  if (pa === "vjModo") { const d = ($("#vjD") || {}).value; abrirViaje(b.dataset.m); if (d) { $("#vjD").value = d; viajePrev(); } return; }
  if (pa === "viajeOk") { const sel = clasesViaje().map(c => ({ f: c.fecha, h: c.hora })); if (!sel.length) return; await avisarLista(b, sel); return; }
  if (pa === "copiarLink") { const u = location.origin + location.pathname; try { await navigator.clipboard.writeText(u); toast("Link copiado. Pegalo en Chrome o Safari."); } catch (x) { prompt("Copiá este link y abrilo en Chrome o Safari:", u); } return; }
  if (pa === "notif") { b.disabled = true; b.textContent = "Activando…"; const g = document.getElementById("notifGate");
    try { await activarNotificaciones(datosNotif()); try { localStorage.removeItem(NK_FALLAS); } catch (e) {} registrarIngreso(true); if (g) delete g.dataset.err; if ($("#notifSheet")) closeSheet(); toast("¡Listo! Te vamos a avisar antes de cada clase."); }
    catch (x) { console.error(x);
      if (x && x.code === "denegado") toast("No diste permiso. Sin notificaciones no podés usar la app.");
      else { let nf = 0; try { nf = Number(localStorage.getItem(NK_FALLAS) || 0) + 1; localStorage.setItem(NK_FALLAS, String(nf)); } catch (e) {}
        if (nf >= 2 && Notification.permission === "granted") { if (g) delete g.dataset.err; toast("Tu celu no deja activarlas por ahora. Podés usar la app; probá de nuevo desde el cartel rojo de arriba."); }
        const t = x && x.code === "push"
          ? (NOTIF.esIOS() ? `Tu iPhone no pudo conectarse al servicio de notificaciones. Revisá que tengas iOS actualizado (16.4 o más), reiniciá el celu y probá de nuevo. Si sigue, mandale captura a Gabriel.`
            : `Tu celu no pudo conectarse al servicio de notificaciones de Google. Probá esto y volvé a tocar <b>Activar</b>:<br>1) Abrí el link en <b>Google Chrome</b> (no Brave, Opera, Samsung u otro).<br>2) En Play Store actualizá <b>Chrome</b> y <b>Servicios de Google Play</b>.<br>3) Reiniciá el celu.<br>Si sigue, mandale captura a Gabriel. (${esc(String(x.detalle || ""))})`)
          : `No se pudo activar (${x && x.code}${x && x.detalle ? ": " + x.detalle : ""}). Probá de nuevo; si sigue, mandale captura a Gabriel.`; if (g) g.dataset.err = t; else toast(t.replace(/<[^>]+>/g, " ")); } }
    b.disabled = false; b.textContent = "Activar notificaciones"; pedirNotifAlEntrar(); renderPortal(); return; }
  if (pa === "calendario") { abrirCalendario(); return; }
  if (pa === "calOk") { descargarCalendario(); closeSheet(); return; }
  if (pa === "vuelvo") {
    const { f, h, c } = b.dataset; const cuando = `${fechaRel(f).toLowerCase() === "hoy" ? "hoy" : "el " + fechaLarga(f).toLowerCase()} a las ${h}`;
    const v = P.avisos.find(x => x.tipo === "ausencia" && x.fecha === f && x.hora === h) || {};
    const desc = v.conRecupero && !esPaquete(P.a);
    confirmar(`¿Al final venís ${cuando}?`, `<b style="color:var(--warn)">Ojo: esto se puede hacer una sola vez.</b> Volvés a tu lugar${desc ? ", se te descuenta la clase para recuperar que te había quedado," : ""} y <b>ya no vas a poder avisar que no venís a esta clase</b>: si después faltás, la perdés.`, "Sí, voy", async () => {
      try { if (desc) await reservarRec(f, h, c); else await volverSinCredito(f, h, c); } catch (x) { if (x && x.code === "lleno") throw { code: "ocupado" }; throw x; }
      return { titulo: "¡Listo, te esperamos!", texto: `Volviste a tu clase ${cuando}.`, msg: `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Al final sí voy ${cuando}. Lo cambié en la app.` };
    });
    return;
  }
  if (pa === "variasOk") { await confirmarVarias(b); return; }
  if (pa === "ok") {
    if (P.ocupado || !P.accion) return; P.ocupado = true; b.disabled = true; b.textContent = "Un segundo…";
    try { const r = await P.accion(); avisarAlInstante(); const url = r && r.msg && P.info.telGabriel ? waURL(P.info.telGabriel, r.msg) : "";
      if (r && url) openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">${r.titulo}</h2><p class="small" style="margin:0">${r.texto}</p></div>
        <div class="msg"><span class="small"><b>Último paso:</b> mandale el aviso a Gabriel por WhatsApp. Ya está escrito, solo tocás enviar.</span><div class="bubble">${esc(r.msg)}</div>
        <a class="cta wa" href="${url}" target="_blank" rel="noopener" data-pa="cerrar" style="justify-self:start">Mandar por WhatsApp <i>→</i></a></div>
        <div class="btns"><span></span><button class="btn sec2" data-pa="cerrar">Cerrar</button></div>`);
      else { closeSheet(); if (r) toast(r.titulo); } }
    catch (x) { console.error(x);
      // Ya estaba guardado (doble toque, o se guardó justo antes de que se corte la señal): para el alumno está listo.
      if (x && x.code === "ya") { closeSheet(); toast("Listo, ya estaba registrado ✓"); return; }
      const el = $("#pErr"); if (el) el.textContent = (ERR_AL[x && x.code] || "No se pudo. Probá de nuevo.") + (x && x.code ? ` (${x.code})` : ""); b.disabled = false; b.textContent = "Reintentar"; }
    finally { P.ocupado = false; renderPortal(); }
  }
});
new MutationObserver(() => { if (!window.MODO_STAFF && P.perfil && $("#overlay").hidden) renderPortal(); }).observe($("#overlay"), { attributes: true, attributeFilter: ["hidden"] });

/* ---- Clases avisadas y ausencias programadas ---- */
// Una ausencia sobre una clase de recuperación = el alumno canceló esa recuperación.
const recCancelada = v => P.avisos.some(x => x.tipo === "recupera" && x.fecha === v.fecha && x.hora === v.hora) && !esVuelta(v.fecha, v.hora);
// "Al final voy": se puede arrepentir de un "No voy" de su clase fija hasta 10 min antes, si su lugar sigue libre.
// Si el aviso le dejó una clase para recuperar, se la descuenta (y si ya la usó en otro lado, no puede volver solo).
// Si avisó con menos de 24 h o tiene paquete, vuelve sin descontar nada.
function volverInfo(v) {
  const a = P.a; if (!a || !v || v.tipo !== "ausencia" || v.movida || recCancelada(v)) return { ok: false, nota: "" };
  if (inicioDe(v.fecha, v.hora).getTime() - Date.now() < anticipacionMs(false)) return { ok: false, nota: "Ya empieza la clase: escribile a Gabriel" };
  if (libresDe(v.club, v.fecha, v.hora) <= 0) return { ok: false, nota: "Tu lugar ya lo tomó otra persona" };
  if (v.conRecupero && !esPaquete(a) && (a.recuperar || 0) < 1) return { ok: false, nota: "Ya usaste esa clase para recuperar" };
  return { ok: true, nota: "" };
}
// Vuelta a su clase sin descontar nada (avisó con menos de 24 h, o tiene paquete).
async function volverSinCredito(fecha, hora, club) {
  const a = P.a; const d = isoDate(fecha); const t = P.turnos[`${club}|${d.getDay()}|${hora}`] || {};
  const avId = `${a.id}_${fecha}_${hhmmDe(hora)}_recupera`; const cid = cupoId(club, fecha, hora); const cupo = P.info.cupo || CUPO;
  if (esSusp(club, fecha, hora)) throw { code: "susp" };
  if (P.avisos.some(v => v.id === avId)) throw { code: "ya" };
  const vRef = fdb.doc("avisos/" + avId);
  await guardarSeguro(vRef, "recupera", () => fdb.runTransaction(async tx => {
    const aRef = fdb.doc("alumnos/" + a.id), cRef = fdb.doc("cupos/" + cid), tRef = fdb.doc("publico/turnos");
    const [, cS, tS] = [await tx.get(aRef), await tx.get(cRef), await tx.get(tRef)];
    const base = ((tS.data() || {}).t || {})[`${club}|${d.getDay()}|${hora}`]; const c = cS.exists ? cS.data() : {};
    if (!base || cupo - base.n + (c.aus || 0) - (c.rec || 0) < 1) throw { code: "lleno" };
    if (inicioDe(fecha, hora).getTime() - Date.now() < anticipacionMs(false)) throw { code: "tarde" };
    tx.set(vRef, { alumnoId: a.id, uid: P.uid, nombre: a.nombre, club, fecha, hora, hhmm: hhmmDe(hora), dia: d.getDay(), nivel: t.nivel || "", tipo: "recupera", conRecupero: false, vuelta: true, inicio: firebase.firestore.Timestamp.fromDate(inicioDe(fecha, hora)), creado: firebase.firestore.FieldValue.serverTimestamp(), visto: false, contado: false });
    tx.set(cRef, { club, fecha, hora, dia: d.getDay(), aus: c.aus || 0, rec: (c.rec || 0) + 1, ultimo: avId, ...(c.nivel ? { nivel: c.nivel } : {}) });
    tx.update(aRef, { ultimoAviso: avId });
  }));
}
function avisadasHTML(wa) {
  const av = P.avisos.filter(v => v.tipo === "ausencia" && v.fecha >= hoyISO && !esVuelta(v.fecha, v.hora) && inicioDe(v.fecha, v.hora).getTime() > Date.now()).sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
  if (!av.length) return "";
  return `<section class="sec"><div class="sec-head"><h3>Avisaste que no venís</h3><span class="small muted">${av.length}</span></div>
    <div class="list">${av.map(v => { const d = isoDate(v.fecha);
      const a24 = inicioDe(v.fecha, v.hora).getTime() - Date.now() >= DIA_MS; const cu = P.cupos[cupoId(v.club, v.fecha, v.hora)] || {}; const lugar = libresDe(v.club, v.fecha, v.hora) > 0 || (cu.rec || 0) < (cu.aus || 0); /* su lugar sigue libre si nadie reservó en su lugar */ const tiene = (P.a.recuperar || 0) >= 1;
      const puede = v.conRecupero && a24 && lugar && tiene && !recCancelada(v);
      const nota = !v.conRecupero || recCancelada(v) ? "" : !a24 ? "Faltan menos de 24 h: ya no se puede cambiar" : !lugar ? "Tu lugar ya lo tomó otra persona: hablá con Gabriel" : !tiene ? "Ya usaste esa clase para recuperar" : "";
      return `<div class="row"><span class="main"><span class="name">${DIAS_LARGO[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} · ${v.hora}</span><span class="meta">${v.conRecupero ? '<span style="color:var(--sun);font-weight:700">Te queda para recuperar</span>' : (recCancelada(v) ? '<span class="due">Cancelaste la recuperación</span>' : '<span class="due">Avisaste tarde: no se recupera</span>')}</span>${nota ? `<span class="small muted">${nota}</span>` : ""}</span>${puede ? `<button class="mini" data-pa="vuelvo" data-f="${v.fecha}" data-h="${v.hora}" data-c="${v.club}">Al final voy</button>` : ""}</div>`; }).join("")}</div>
    <p class="small" style="margin:0;color:rgba(247,242,237,.85)">Podés volver atrás <b>una sola vez</b>, hasta 24 horas antes y si tu lugar sigue libre. Después ya no se puede cambiar. ¿Otro caso? ${wa ? `<a class="wa-link" style="color:#8EE6A8" href="${waURL(P.info.telGabriel, `Hola Gabi! Soy ${P.a.nombre}. Avisé que no iba pero al final sí puedo ir. ¿Me lo corregís en la app?`)}" target="_blank" rel="noopener">Escribile a Gabriel</a> y lo corrige.` : "Avisale a Gabriel y lo corrige."}</p>
  </section>`;
}
function abrirVarias() {
  const cl = misClases(56).filter(c => c.tipo === "fija" && !c.aus && !c.vuelve && inicioDe(c.fecha, c.hora).getTime() > Date.now());
  const porSemana = {}; cl.forEach(c => { const d = isoDate(c.fecha); const lun = new Date(d); lun.setDate(d.getDate() - ((d.getDay() + 6) % 7)); (porSemana[toISO(lun)] = porSemana[toISO(lun)] || []).push(c); });
  openSheet(`<div style="display:grid;gap:4px"><h2 class="disp">¿Qué clases no venís?</h2><span class="small muted">Marcá todas las que vas a faltar (próximas 8 semanas). ${esPaquete(P.a) ? "No se descuentan de tu paquete." : "Las que avisás con 24 horas o más te quedan para recuperar."}</span></div>
    <div style="display:grid;gap:12px;max-height:52vh;overflow:auto">${Object.keys(porSemana).sort().map(k => { const d = isoDate(k);
      return `<div style="display:grid;gap:6px"><span class="flabel">Semana del ${d.getDate()}/${d.getMonth() + 1}</span>${porSemana[k].map(c => { const dd = isoDate(c.fecha); const con = conRecuperoSi(c.fecha, c.hora);
        return `<label class="row" style="grid-template-columns:auto 1fr;background:rgba(255,255,255,.6);border:1px solid var(--line-2);border-radius:14px;padding:10px 12px;gap:10px"><input type="checkbox" class="chkVar" data-f="${c.fecha}" data-h="${c.hora}" style="width:20px;height:20px"><span class="main"><span class="name">${DIAS_LARGO[dd.getDay()]} ${dd.getDate()}/${dd.getMonth() + 1} · ${c.hora}</span><span class="meta">${con ? "Te queda para recuperar" : '<span class="due">Menos de 24 h: no se recupera</span>'}</span></span></label>`; }).join("")}</div>`; }).join("") || '<div class="empty">No tenés clases para marcar.</div>'}</div>
    <p class="small" id="pErr" style="margin:0;color:var(--warn)"></p>
    <div class="btns"><span></span><span style="display:flex;gap:8px"><button class="btn sec2" data-pa="cerrar">Cancelar</button><button class="btn pri" data-pa="variasOk">Avisar</button></span></div>`);
  { const fl = famLista().map(o => ({ o })); P.famVar = fl; const bt = document.querySelector('[data-pa="variasOk"]'); const bx = bt && bt.closest(".btns"); if (fl.length && bx) bx.insertAdjacentHTML("beforebegin", famChecks(fl, "¿Tampoco va? (en las que tenga la misma clase)")); }
}
async function confirmarVarias(b) {
  const sel = [...document.querySelectorAll(".chkVar:checked")].map(x => ({ f: x.dataset.f, h: x.dataset.h }));
  if (!sel.length) { $("#pErr").textContent = "Marcá al menos una clase."; return; }
  await avisarLista(b, sel, famElegidos(P.famVar || []).map(x => x.o));
}
async function avisarLista(b, sel, fam = []) {
  if (P.ocupado) return; P.ocupado = true; b.disabled = true; b.textContent = "Avisando…";
  const ok = []; let rec = 0, fallo = 0; const famOk = new Set();
  // Hermanos elegidos: se avisa por ellos en las clases que tienen en el mismo horario.
  for (const c of sel) for (const x of hermanosNoVoy(c.f, c.h).filter(x => fam.includes(x.o))) { try { await avisarNoVoy(c.f, c.h, x.t, x.o); famOk.add(nombreCorto(x.o.a.nombre)); } catch (e) { console.error(e); if (e && e.code === "ya") famOk.add(nombreCorto(x.o.a.nombre)); } }
  // Si se corta la señal, no seguimos probando una por una (tardaría minutos): las que faltan se avisan después.
  try { for (const c of sel) { if (fallo && ["lento", "unavailable", "sin-conexion"].includes(P.ultErr)) { fallo++; continue; } try { if (await avisarNoVoy(c.f, c.h, "fija")) rec++; ok.push(c); } catch (x) { console.error(x); P.ultErr = x && x.code; if (x && x.code === "ya") ok.push(c); else fallo++; } } }
  finally { P.ocupado = false; P.ultErr = null; } if (ok.length) avisarAlInstante();
  const lista = ok.map(c => `${fechaLarga(c.f).toLowerCase()} a las ${c.h}`).join(", ");
  const quienes = [nombreCorto(P.a.nombre), ...famOk];
  const msg = famOk.size ? `Hola Gabi, ¿cómo estás? Te aviso que ${quienes.join(" y ")} no van a poder ir: ${lista}. Lo cargué en la app.` : `Hola Gabi, ¿cómo estás? Soy ${P.a.nombre}. Te aviso que no voy a poder ir: ${lista}. Lo cargué en la app.`;
  const url = P.info.telGabriel && ok.length ? waURL(P.info.telGabriel, msg) : "";
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">Listo, avisado</h2><p class="small" style="margin:0">Avisaste ${ok.length} clase${ok.length === 1 ? "" : "s"}${rec ? `: sumaste ${rec} clase${rec === 1 ? "" : "s"} para recuperar` : ""}.${fallo ? ` <span class="due">${fallo} no se pudo${fallo > 1 ? "eron" : ""} avisar, probá de nuevo.</span>` : ""}</p></div>
    ${url ? `<div class="msg"><span class="small"><b>Último paso:</b> mandale el aviso a Gabriel por WhatsApp. Ya está escrito, solo tocás enviar.</span><div class="bubble">${esc(msg)}</div><a class="cta wa" href="${url}" target="_blank" rel="noopener" data-pa="cerrar" style="justify-self:start">Mandar por WhatsApp <i>→</i></a></div>` : ""}
    <div class="btns"><span></span><button class="btn sec2" data-pa="cerrar">Cerrar</button></div>`);
}

/* ---- Recordatorios: archivo de calendario con las clases fijas y aviso 3 horas antes ---- */
function descargarCalendario() {
  const a = P.a; if (!a) return;
  const p2 = n => String(n).padStart(2, "0");
  const DIAS_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const ev = (a.horarios || []).map((h, i) => {
    const lugar = lugarDe(clubH(a, h)) === "ESPACIO" ? "Espacio La 10" : "Jump";
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); for (let i = 0; i < 7 && d.getDay() !== Number(h.dia); i++) d.setDate(d.getDate() + 1);
    const [hh, mm] = h.hora.split(":").map(Number); const ini = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${p2(hh)}${p2(mm)}00`;
    const fin = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${p2(Math.min(hh + 1, 23))}${p2(hh + 1 > 23 ? 59 : mm)}00`;
    return ["BEGIN:VEVENT", `UID:clase-${a.id}-${i}-${h.dia}-${h.hora.replace(":", "")}@clasespadel`, `DTSTAMP:${stamp}`, `DTSTART;TZID=America/Argentina/Cordoba:${ini}`, `DTEND;TZID=America/Argentina/Cordoba:${fin}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${DIAS_ICS[h.dia]}`, `SUMMARY:Clase de pádel (${lugar})`, `LOCATION:${lugar}`, `DESCRIPTION:Si no podés venir avisá en la app: ${LINK_APP}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Hoy tenés pádel a las " + h.hora, "TRIGGER:-PT3H", "END:VALARM", "END:VEVENT"].join("\r\n");
  });
  const tz = ["BEGIN:VTIMEZONE", "TZID:America/Argentina/Cordoba", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:-0300", "TZOFFSETTO:-0300", "TZNAME:-03", "END:STANDARD", "END:VTIMEZONE"].join("\r\n");
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Clases de Padel//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", tz, ...ev, "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const el = document.createElement("a"); el.href = url; el.download = "clases-padel.ics"; document.body.appendChild(el); el.click(); setTimeout(() => { URL.revokeObjectURL(url); el.remove(); }, 4000);
}
function abrirCalendario() {
  openSheet(`<div style="display:grid;gap:6px"><h2 class="disp">Recordatorios</h2><p class="small" style="margin:0">Agregamos tus clases fijas al calendario del celu, y <b>3 horas antes de cada clase te suena un aviso</b>: "Hoy tenés pádel a las…".</p>
    <p class="small muted" style="margin:0">Al tocar el botón, el celu te pregunta si querés agregarlas: tocá <b>Agregar todo</b>. Si cambiás de horario, volvé a hacerlo.</p></div>
    <div class="btns"><span></span><span style="display:flex;gap:8px"><button class="btn sec2" data-pa="cerrar">Cancelar</button><button class="btn pri" data-pa="calOk">Agregar al calendario</button></span></div>`);
}

/* ---- Ausencia programada: avisa todas las clases entre dos fechas ---- */
function abrirViaje(modo = P.vjModo || "uno") {
  P.vjModo = modo;
  const man = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const d1 = toISO(man), d2 = toISO(new Date(man.getFullYear(), man.getMonth(), man.getDate() + 6));
  openSheet(`<div style="display:grid;gap:4px"><h2 class="disp">Programar ausencia</h2><span class="small muted">¿Faltás un solo día o varios seguidos? Elegí y avisamos todas tus clases de esas fechas.</span></div>
    <div style="display:flex;gap:8px"><button class="mini ${P.vjModo === "uno" ? "go" : ""}" data-pa="vjModo" data-m="uno">Un día</button><button class="mini ${P.vjModo === "varios" ? "go" : ""}" data-pa="vjModo" data-m="varios">Varios días</button></div>
    <div class="two"><div class="field"><label for="vjD">${P.vjModo === "uno" ? "Día" : "Desde"}</label><input id="vjD" type="date" min="${hoyISO}" value="${d1}"></div><div class="field" ${P.vjModo === "uno" ? "hidden" : ""}><label for="vjH">Hasta</label><input id="vjH" type="date" min="${hoyISO}" value="${d2}"></div></div>
    <div id="vjPrev" style="display:grid;gap:8px"></div>
    <p class="small" id="pErr" style="margin:0;color:var(--warn)"></p>
    <div class="btns"><span></span><span style="display:flex;gap:8px"><button class="btn sec2" data-pa="cerrar">Cancelar</button><button class="btn pri" data-pa="viajeOk" id="vjBtn">Avisar</button></span></div>`);
  viajePrev();
}
function clasesViaje() {
  const d = ($("#vjD") || {}).value, h = P.vjModo === "uno" ? d : ($("#vjH") || {}).value; if (!d || !h || h < d) return [];
  return misClases(130).filter(c => c.tipo === "fija" && !c.aus && !c.vuelve && c.fecha >= d && c.fecha <= h && inicioDe(c.fecha, c.hora).getTime() > Date.now());
}
function viajePrev() {
  const el = $("#vjPrev"), btn = $("#vjBtn"); if (!el || !btn) return;
  const d = $("#vjD").value, h = P.vjModo === "uno" ? d : $("#vjH").value;
  if (d && h && h < d) { el.innerHTML = '<span class="small due">La fecha "hasta" tiene que ser igual o posterior a "desde".</span>'; btn.disabled = true; btn.textContent = "Avisar"; return; }
  const cl = clasesViaje(); const con = cl.filter(c => conRecuperoSi(c.fecha, c.hora)).length; const sin = cl.length - con;
  btn.disabled = !cl.length; btn.textContent = cl.length ? `Avisar ${cl.length} clase${cl.length === 1 ? "" : "s"}` : "Avisar";
  el.innerHTML = cl.length ? `<div class="list" style="max-height:38vh;overflow:auto">${cl.map(c => { const dd = isoDate(c.fecha); return `<div class="row"><span class="name">${DIAS_LARGO[dd.getDay()]} ${dd.getDate()}/${dd.getMonth() + 1} · ${c.hora}</span><span class="small muted">${clubTxt(c.club)}</span></div>`; }).join("")}</div>
    <p class="small" style="margin:0">${con ? `<b>${con}</b> te ${con === 1 ? "queda" : "quedan"} para recuperar, en las 2 semanas siguientes a cada clase.` : ""}${sin ? ` <span class="due">${sin} con menos de 24 h: no se recupera${sin > 1 ? "n" : ""}.</span>` : ""}</p>`
    : '<div class="empty">No tenés clases en esas fechas.</div>';
}
["input", "change"].forEach(ev => document.addEventListener(ev, e => { if (!window.MODO_STAFF && e.target && (e.target.id === "vjD" || e.target.id === "vjH")) viajePrev(); }));

/* ---- Mi cuenta: el alumno elige su usuario y su contraseña ---- */
function abrirCuenta() {
  const usuario = (P.perfil && P.perfil.usuario) || ((fauth.currentUser && fauth.currentUser.email) || "").split("@")[0];
  openSheet(`<div style="display:grid;gap:4px"><span class="flabel">Mi cuenta</span><h2 class="disp">${esc(P.a ? P.a.nombre : "")}</h2></div>
    <div class="field"><label for="cuU">Tu usuario</label><div style="display:flex;gap:8px"><input id="cuU" value="${esc(usuario)}" autocapitalize="none" autocorrect="off" spellcheck="false" style="flex:1"><button type="button" class="mini go" data-pa="cuUsuario">Guardar</button></div>
      <span class="small muted">Es con lo que entrás. Letras, números y puntos, sin espacios ni tildes.</span></div>
    <div class="field"><span class="flabel">Cambiar contraseña</span>
      <input id="cuA" type="password" placeholder="Contraseña actual" autocomplete="current-password">
      <input id="cuN" type="password" placeholder="Contraseña nueva (mínimo 6)" autocomplete="new-password">
      <input id="cuR" type="password" placeholder="Repetí la nueva" autocomplete="new-password">
      <button type="button" class="mini go" data-pa="cuClave" style="justify-self:start">Cambiar contraseña</button></div>
    <p class="small" id="cuMsg" style="margin:0"></p>
    <p class="small muted" style="margin:0">¿Te olvidaste la contraseña? Pedile a Gabriel una nueva.</p>
    <div class="btns"><button type="button" class="linkish" data-pa="salir">Cerrar sesión</button><button class="btn sec2" data-pa="cerrar">Cerrar</button></div>`);
}
async function guardarCuenta(pa, b) {
  const msg = $("#cuMsg"); const ok = t => { msg.style.color = "var(--ok)"; msg.textContent = t; }, mal = t => { msg.style.color = "var(--warn)"; msg.textContent = t; };
  b.disabled = true; const txt0 = b.textContent; b.textContent = "Un segundo…";
  try {
    if (pa === "cuUsuario") {
      const u = $("#cuU").value.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9._]{2,23}$/.test(u)) { mal("El usuario tiene que tener de 3 a 24 letras o números (podés usar puntos), sin espacios ni tildes."); return; }
      const r = await llamarCuenta("/cuenta/usuario", { usuario: u });
      P.perfil = { ...(P.perfil || {}), usuario: r.usuario }; try { await fauth.currentUser.reload(); } catch (e) {}
      ok(`Listo. Desde ahora entrás con el usuario "${r.usuario}".`);
    } else {
      const a = $("#cuA").value, n = $("#cuN").value, r = $("#cuR").value;
      if (!a) { mal("Poné tu contraseña actual."); return; }
      if (n.length < 6) { mal("La nueva tiene que tener al menos 6 caracteres."); return; }
      if (n !== r) { mal("Las dos contraseñas nuevas no coinciden."); return; }
      const u = fauth.currentUser;
      try { await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, a)); }
      catch (e) { mal(["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(e && e.code) ? "La contraseña actual no es correcta." : errorAuth(e)); return; }
      await u.updatePassword(n); $("#cuA").value = $("#cuN").value = $("#cuR").value = ""; try { localStorage.setItem("claveOk_" + P.uid, "1"); } catch (e) {}
      ok("Listo, contraseña cambiada. La próxima vez entrás con la nueva.");
    }
  } catch (x) { console.error(x); mal((x && x.msg) || (x && x.code ? errorAuth(x) : "No se pudo. Probá de nuevo.")); }
  finally { b.disabled = false; b.textContent = txt0; }
}
