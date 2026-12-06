// Corre cada 10 minutos en GitHub Actions.
// 1) Le avisa a Gabriel cuando un alumno cancela, reserva o vuelve a su clase (respaldo del aviso al instante),
//    y cuando un alumno paga subiendo el comprobante (el mes queda pagado).
// 2) Ordena las clases para recuperar por vencimiento y borra las vencidas.
// 3) Al alumno: recordatorio el día antes y 3 horas antes, avisos de lugar para recuperar y de vencimiento,
//    y del pago del mes (se paga del 1 al 14: avisos el 1, el 11, el 14 y el 15 si quedó vencido).
// 4) Al profe de Jump: si a la noche le falta cargar asistencia u horas (y a la mañana si sigue faltando lo de ayer).
import admin from "firebase-admin";
import { esPaquete, lugaresDe, venceDe, normalizar, igualRec, clasesDelDia, opcionesDelDia, libres, catsDe, catNorm, nivelCoincide, puntaAbierta, masUnaHora, sumarDias, diaSemana, hhmm, clubH, clubsDe, esFijo } from "./logica.mjs";

if (!process.env.FIREBASE_SA) { console.log("Falta el secreto FIREBASE_SA: no se envía nada."); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
const fcm = admin.messaging();
const LINK = "https://masterpadel360.github.io/clases-padel/";
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const CLUB = { JUMP: "Jump", ESPACIO: "Espacio La 10", ESPACIO_E: "Espacio La 10" };
// Turnos que da Esteban: Jump y sus clases en Espacio La 10 (ESPACIO_E). Para los alumnos es todo "Espacio La 10".
const DE_ESTEBAN = ["JUMP", "ESPACIO_E"];
const pad = n => String(n).padStart(2, "0");
const ahora = new Date();
const ar = new Date(ahora.getTime() - 3 * 3600e3); // hora de Córdoba en los campos UTC
const hoy = `${ar.getUTCFullYear()}-${pad(ar.getUTCMonth() + 1)}-${pad(ar.getUTCDate())}`;
const inicioDe = (fecha, hora) => new Date(`${fecha}T${hora}:00-03:00`);
const fechaTxt = f => { const d = new Date(`${f}T12:00:00-03:00`); return f === hoy ? "hoy" : `el ${DIAS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
const primerNombre = n => String(n || "").trim().split(/\s+/)[0].replace(/^./, c => c.toUpperCase());

const tokens = {};
(await db.collection("tokens").get()).forEach(d => { tokens[d.id] = d.data(); });

async function enviar(uid, { title, body, tag, link }) {
  const t = tokens[uid]; if (!t || !t.tokens || !t.tokens.length) return 0;
  const res = await fcm.sendEachForMulticast({
    tokens: t.tokens,
    data: { title, body, tag: tag || "", link: link || LINK },
    webpush: { headers: { Urgency: "high", TTL: "7200" }, fcmOptions: { link: link || LINK } },
  });
  const malos = [];
  res.responses.forEach((r, i) => { if (!r.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"].includes(r.error && r.error.code)) malos.push(t.tokens[i]); });
  if (malos.length) await db.doc("tokens/" + uid).update({ tokens: admin.firestore.FieldValue.arrayRemove(...malos) });
  return res.successCount;
}

// Tope de avisos para recuperar: 2 por día por alumno (cuenta también "se abrió un lugar").
async function topeRecuperar(alumnoId) {
  const ref = db.doc(`recordatorios/tope_${alumnoId}_${hoy}`);
  return db.runTransaction(async tx => { const s = await tx.get(ref); const n = (s.exists && s.data().n) || 0; if (n >= 2) return false; tx.set(ref, { n: n + 1 }); return true; });
}

/* ---------- Tareas pesadas (leen mucha asistencia): como mucho una vez por hora ----------
   Firebase gratis permite 50.000 lecturas por día. Este proceso corre cada 10 minutos: si las tareas que leen
   semanas de asistencia corrieran siempre, a la noche se agota el límite y la app deja de andar hasta las 5. */
const pesadasRef = db.doc("recordatorios/_pesadas");
const pesadas = (await pesadasRef.get()).data() || {};
const tocaPesada = (k, min = 55) => !pesadas[k] || !pesadas[k].toMillis || ahora.getTime() - pesadas[k].toMillis() > min * 60e3;
const marcarPesada = k => pesadasRef.set({ [k]: admin.firestore.Timestamp.fromDate(ahora) }, { merge: true });

/* ---------- 00) Paquetes de clases: contar las clases usadas (asistencia "vino" desde que arrancó el paquete) ---------- */
if (tocaPesada("paquetes")) try {
  await marcarPesada("paquetes");
  const paqs = (await db.collection("alumnos").where("paquete.clases", ">", 0).get()).docs;
  if (paqs.length) {
    const desdeMin = paqs.map(d => d.data().paquete.desde || hoy).sort()[0];
    const asis = (await db.collection("asistencia").where("fecha", ">=", desdeMin).get()).docs.map(d => d.data());
    for (const d of paqs) {
      const p = d.data().paquete || {}; const desde = p.desde || hoy; let n = 0;
      for (const v of asis) { if (v.fecha < desde) continue; for (const [k, e] of Object.entries(v.marcas || {})) if (e === "vino" && k.startsWith(d.id + "|")) n++; }
      if ((Number(p.usadas) || 0) !== n) { await d.ref.update({ "paquete.usadas": n }); console.log(`Paquete ${d.id}: ${n} clases usadas`); }
    }
  }
} catch (e) { console.log("Paquetes:", e && e.message); }

/* ---------- 0) Lluvia: avisar a cada alumno que se suspendió su clase ---------- */
// Los de paquete (l.paq) van aparte, con su propia marca: el aviso al instante (Cloudflare) solo manda a "alumnos".
{
  const porAlumno = {}; Object.entries(tokens).forEach(([uid, t]) => { if (t.rol === "alumno" && t.alumnoId && t.tokens && t.tokens.length) (porAlumno[t.alumnoId] = porAlumno[t.alumnoId] || []).push(uid); });
  for (const d of (await db.collection("lluvias").where("paqAvisado", "==", false).get()).docs) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().paqAvisado !== false) return false; tx.update(d.ref, { paqAvisado: true }); return true; });
    if (!ok) continue;
    const l = d.data(); const cuando = l.fecha === hoy ? "de hoy" : `del ${fechaTxt(l.fecha).replace(/^el /, "")}`;
    for (const aid of l.paq || []) for (const uid of porAlumno[aid] || []) await enviar(uid, { title: `🌧 Se suspendió tu clase ${cuando} ${l.hora}`, body: "Por lluvia. No se descuenta de tu paquete: seguís en tus días de siempre.", tag: "lluvia-" + aid });
  }
}
{
  const porAlumno = {}; Object.entries(tokens).forEach(([uid, t]) => { if (t.rol === "alumno" && t.alumnoId && t.tokens && t.tokens.length) (porAlumno[t.alumnoId] = porAlumno[t.alumnoId] || []).push(uid); });
  const pend = (await db.collection("lluvias").where("notificado", "==", false).get()).docs;
  for (const d of pend) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
    if (!ok) continue;
    const l = d.data(); const cuando = l.fecha === hoy ? "de hoy" : `del ${fechaTxt(l.fecha).replace(/^el /, "")}`;
    let n = 0;
    for (const aid of l.alumnos || []) for (const uid of porAlumno[aid] || []) n += await enviar(uid, { title: `🌧 Se suspendió tu clase ${cuando} ${l.hora}`, body: `Por lluvia. Te queda una clase para recuperar: reservala desde la app cuando quieras.`, tag: "lluvia-" + aid });
    console.log(`Lluvia ${l.fecha} ${l.hora} ${l.club}: ${n} notificaciones`);
  }
}

/* ---------- 0a) Días sin clases: un aviso por alumno con todas sus clases suspendidas ---------- */
{
  const porAlumno = {}; Object.entries(tokens).forEach(([uid, t]) => { if (t.rol === "alumno" && t.alumnoId && t.tokens && t.tokens.length) (porAlumno[t.alumnoId] = porAlumno[t.alumnoId] || []).push(uid); });
  for (const d of (await db.collection("suspensiones").where("notificado", "==", false).get()).docs) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
    if (!ok) continue;
    const suyas = {}; (d.data().items || []).forEach(it => [...(it.alumnos || []), ...(it.paq || [])].forEach(aid => (suyas[aid] = suyas[aid] || []).push(it)));
    const esPaqS = aid => (d.data().items || []).some(it => (it.paq || []).includes(aid));
    let n = 0;
    for (const [aid, its] of Object.entries(suyas)) {
      its.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
      const txt = its.map(it => `${it.fecha === hoy ? "hoy" : fechaTxt(it.fecha).replace(/^el /, "")} ${it.hora}`);
      const lista = txt.length > 1 ? txt.slice(0, -1).join(", ") + " y " + txt[txt.length - 1] : txt[0];
      const body = esPaqS(aid) ? `${its.length > 1 ? `No hay clases ${lista}.` : "Se suspende tu clase."} No se descuenta${its.length > 1 ? "n" : ""} de tu paquete.` : `${its.length > 1 ? `No hay clases ${lista}. Te quedan` : "Se suspende tu clase. Te queda"} para recuperar: reservá otro horario desde la app.`;
      for (const uid of porAlumno[aid] || []) n += await enviar(uid, { title: its.length > 1 ? "📢 Se suspenden tus clases" : `📢 No hay clase ${lista}`, body, tag: "suspension-" + aid });
    }
    console.log(`Suspensión ${d.id}: ${n} notificaciones`);
  }
}

/* ---------- 0b) Lo que hace Esteban (respaldo del aviso al instante) ---------- */
for (const d of (await db.collection("staffAvisos").where("notificado", "==", false).get()).docs) {
  const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
  if (!ok) continue; const v = d.data();
  for (const [uid] of Object.entries(tokens).filter(([, t]) => t.rol === "dueño")) await enviar(uid, { title: v.titulo || "Aviso de Esteban", body: v.cuerpo || "", tag: "profe-" + d.id });
}

/* ---------- 0c) Primer ingreso de alumnos (respaldo) ---------- */
for (const d of (await db.collection("ingresos").where("notificado", "==", false).get()).docs) {
  const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
  if (!ok) continue; const v = d.data();
  for (const [uid] of Object.entries(tokens).filter(([, t]) => t.rol === "dueño")) await enviar(uid, { title: `📱 ${v.nombre || "Un alumno"} entró a la app`, body: "Primera vez que inicia sesión. En Alumnos ves quiénes faltan.", tag: "ingreso-" + v.alumnoId });
}

/* ---------- 0d) Pedidos para sumar un día: a Gabriel cuando llegan, al alumno cuando se responden ---------- */
{
  const DL = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"];
  for (const d of (await db.collection("solicitudes").where("notificado", "==", false).get()).docs) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
    if (!ok) continue; const v = d.data();
    for (const [uid] of Object.entries(tokens).filter(([, t]) => t.rol === "dueño")) await enviar(uid, { title: `🎾 ${primerNombre(v.nombre) || "Un alumno"} quiere sumar un día`, body: `${DL[v.dia]} ${v.hora} · ${CLUB[v.club] || v.club}. Aprobalo desde la app.`, tag: "sumar-" + d.id });
  }
  const porAl = {}; Object.entries(tokens).forEach(([uid, t]) => { if (t.rol === "alumno" && t.alumnoId) (porAl[t.alumnoId] = porAl[t.alumnoId] || []).push(uid); });
  for (const d of (await db.collection("solicitudes").where("avisadoAl", "==", false).get()).docs) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().avisadoAl !== false) return false; tx.update(d.ref, { avisadoAl: true }); return true; });
    if (!ok) continue; const v = d.data(); const dd = v.desde ? new Date(`${v.desde}T12:00:00-03:00`) : null;
    const msg = v.estado === "aprobado"
      ? { title: "¡Listo! Sumaste un día 🎾", body: `${DL[v.dia]} ${v.hora} en ${CLUB[v.club] || v.club}${dd ? `, desde el ${dd.getUTCDate()}/${dd.getUTCMonth() + 1}` : ""}.` }
      : { title: "Sobre tu pedido para sumar un día", body: v.motivo || "Gabriel no pudo sumarte ese horario. Escribile y vemos otro." };
    for (const uid of porAl[v.alumnoId] || []) await enviar(uid, { ...msg, tag: "sumar-res-" + d.id });
  }
}

/* ---------- 1) Avisos para Gabriel ---------- */
const staff = Object.entries(tokens).filter(([, t]) => t.rol === "dueño").map(([uid]) => uid);
const profes = Object.entries(tokens).filter(([, t]) => t.rol === "profe").map(([uid]) => uid);
const desde = admin.firestore.Timestamp.fromDate(new Date(ahora.getTime() - 6 * 3600e3));
const pendientes = (await db.collection("avisos").where("creado", ">=", desde).get()).docs.filter(d => !d.data().notificado);
// Los marcamos notificados antes de mandar: si el aviso al instante (Cloudflare) ya lo mandó, no sale repetido.
const nuevos = [];
for (const d of pendientes) {
  const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
  if (ok) nuevos.push(d);
}
if (nuevos.length) {
  const todos = (await db.collection("avisos").where("fecha", ">=", hoy).get()).docs.map(d => d.data());
  const porAlumno = {};
  nuevos.forEach(d => { const v = d.data(); (porAlumno[v.alumnoId] = porAlumno[v.alumnoId] || []).push(v); });
  for (const lista of Object.values(porAlumno)) {
    const n = primerNombre(lista[0].nombre);
    const vuelta = v => v.tipo === "recupera" && todos.some(x => x.tipo === "ausencia" && x.alumnoId === v.alumnoId && x.fecha === v.fecha && x.hora === v.hora);
    let msg;
    if (lista.length === 1) {
      const v = lista[0];
      if (vuelta(v)) msg = { title: `${n} al final sí va`, body: `${fechaTxt(v.fecha)} a las ${v.hora} · ${CLUB[v.club] || v.club}` };
      else if (v.tipo === "ausencia" && v.extra) msg = { title: `${n} canceló la clase extra`, body: `${fechaTxt(v.fecha)} a las ${v.hora} · ${CLUB[v.club] || v.club}` };
      else if (v.tipo === "recupera" && v.extra) msg = { title: `${n} reservó una clase extra`, body: `${fechaTxt(v.fecha)} a las ${v.hora}${v.nivel ? ` (${v.nivel})` : ""} · ${CLUB[v.club] || v.club} · se cobra aparte` };
      else if (v.tipo === "ausencia") msg = { title: `${n} no va`, body: `${fechaTxt(v.fecha)} a las ${v.hora} · ${v.conRecupero ? "queda para recuperar" : "avisó tarde, no recupera"}` };
      else msg = { title: `${n} reservó para recuperar`, body: `${fechaTxt(v.fecha)} a las ${v.hora}${v.nivel ? ` (${v.nivel})` : ""} · ${CLUB[v.club] || v.club}` };
    } else {
      const aus = lista.filter(v => v.tipo === "ausencia"), rec = lista.filter(v => v.tipo === "recupera");
      msg = { title: `${n}: ${lista.length} avisos`, body: [aus.length ? `no va ${aus.map(v => `${fechaTxt(v.fecha)} ${v.hora}`).join(", ")}` : "", rec.length ? `recupera ${rec.map(v => `${fechaTxt(v.fecha)} ${v.hora}`).join(", ")}` : ""].filter(Boolean).join(" · ") };
    }
    for (const uid of staff) await enviar(uid, { ...msg, tag: "aviso-" + lista[0].alumnoId });
    // A Esteban (profe de Jump) también le llega lo de sus turnos.
    if (lista.some(v => DE_ESTEBAN.includes(v.club))) for (const uid of profes) await enviar(uid, { ...msg, tag: "aviso-" + lista[0].alumnoId });
  }
  console.log(`Avisos notificados: ${nuevos.length}`);
}

/* ---------- 1a) Reemplazos: un alumno manda a otra persona en su lugar ---------- */
for (const d of (await db.collection("reemplazos").where("notificado", "==", false).get()).docs) {
  const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().notificado) return false; tx.update(d.ref, { notificado: true }); return true; });
  if (!ok) continue; const r = d.data();
  for (const uid of staff) await enviar(uid, { title: `${primerNombre(r.nombre)} manda a alguien a recuperar`, body: `Va ${r.quien} en su lugar ${fechaTxt(r.fecha)} a las ${r.hora} · ${CLUB[r.club] || r.club}`, tag: "reemp-" + r.alumnoId });
}

/* ---------- 1b) Pagos con comprobante: el mes queda pagado y le avisamos a Gabriel ---------- */
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const plata = n => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
for (const d of (await db.collection("comprobantes").where("notificado", "==", false).get()).docs) {
  const c = await db.runTransaction(async tx => {
    const s = await tx.get(d.ref); const v = s.exists && s.data(); if (!v || v.notificado || v.estado !== "enviado") return null;
    const fecha = v.creado && v.creado.toDate ? new Date(v.creado.toDate().getTime() - 3 * 3600e3).toISOString().slice(0, 10) : hoy;
    // Paquete: se suma como una compra con el id del comprobante (si el panel ya la aplicó, queda igual).
    if (!v.aplicado && v.paquete) tx.set(db.doc("alumnos/" + v.alumnoId), { paquete: { compras: { [d.id]: { clases: Number(v.clases) || 8, monto: v.monto || 0, mes: v.mes, fecha, comprobante: true } } } }, { merge: true });
    else if (!v.aplicado) tx.set(db.doc("alumnos/" + v.alumnoId), { pagos: { [v.mes]: { pagado: true, monto: v.monto || 0, fecha, comprobante: true } } }, { merge: true });
    tx.update(d.ref, { aplicado: true, notificado: true }); return v;
  });
  if (!c) continue;
  const mes = MESES[Number(c.mes.slice(5, 7)) - 1] || c.mes;
  if (!c.avisado && c.paquete) for (const uid of staff) await enviar(uid, { title: `${primerNombre(c.nombre)} pagó un paquete 💸`, body: `${plata(c.monto)} · paquete de ${Number(c.clases) || 8} clases, subió el comprobante. Tocá 🧾 en su ficha para verlo.`, tag: "pago-" + c.alumnoId });
  else if (!c.avisado) for (const uid of staff) await enviar(uid, { title: `${primerNombre(c.nombre)} pagó ${mes} 💸`, body: `${plata(c.monto)} · subió el comprobante. Tocá 🧾 en su ficha para verlo.`, tag: "pago-" + c.alumnoId });
}

/* ---------- 1c) Gente nueva desde la página: primera clase, "¿Qué te pareció?", alta como alumno, promos ---------- */
try {
  const { correrLanding } = await import("./landing.mjs");
  await correrLanding({ db, admin, enviar, tokens, staff, profes, hoy, ahora, fechaTxt, primerNombre });
} catch (e) { console.log("Página:", e && e.message); }

/* ---------- 1d) Faltas seguidas: aviso a Gabriel cuando un alumno suma 2 o más (Jump o Espacio) ----------
   Mismo criterio que "Se están yendo" en el panel: cuenta faltas sin avisar y avisadas desde la última vez que vino
   (vino a su clase o a recuperar). Las clases sin asistencia tomada y las suspendidas no cuentan. Una vez por racha. */
try {
  const hAR = ar.getUTCHours();
  if (hAR >= 10 && hAR <= 22 && staff.length && tocaPesada("racha")) {
    await marcarPesada("racha");
    let d0 = sumarDias(hoy, -42); if (d0 < "2026-11-01") d0 = "2026-11-01";
    const asis = {}; (await db.collection("asistencia").where("fecha", ">=", d0).get()).docs.forEach(x => { const v = x.data(); asis[`${v.fecha}_${v.club}`] = v.marcas || {}; });
    const avs = (await db.collection("avisos").where("fecha", ">=", d0).get()).docs.map(x => x.data()).filter(v => v.tipo === "ausencia");
    const suspT = ((await db.doc("publico/suspendidas").get()).data() || {}).t || {};
    const als = (await db.collection("alumnos").get()).docs.map(x => ({ id: x.id, ...x.data() })).filter(a => a.activo !== false);
    for (const a of als) {
      const L = [];
      for (let f = d0; f <= hoy; f = sumarDias(f, 1)) {
        if (a.inicio && a.inicio > f) continue; const dow = diaSemana(f);
        for (const h of (a.horarios || [])) {
          if (Number(h.dia) !== dow || (h.desde && h.desde > f)) continue; const club = clubH(a, h);
          if (inicioDe(f, h.hora).getTime() + 3600e3 > ahora.getTime()) continue;
          const mk = (asis[`${f}_${club}`] || {})[`${a.id}|${h.hora}`];
          let e = mk === "vino" || mk === "recuperando" ? "vino" : mk === "falto" ? "falto" : mk === "recupera" ? "aviso" : mk === "lluvia" ? "susp" : null;
          if (!e) e = suspT[`${club}|${f}|${h.hora}`] || suspT[`${club}|${f}|*`] ? "susp" : avs.some(v => v.alumnoId === a.id && v.fecha === f && v.hora === h.hora) ? "aviso" : "sin";
          L.push({ f, hora: h.hora, club, e, fija: true });
        }
      }
      for (const [k, mk] of Object.entries(asis)) { const f = k.slice(0, 10), club = k.slice(11); for (const [kk, e] of Object.entries(mk)) { const [id, h] = kk.split("|"); if (id === a.id && (e === "recuperando" || e === "vino") && !L.some(x => x.f === f && x.hora === h)) L.push({ f, hora: h, club, e: "vino", fija: false }); } }
      L.sort((x, y) => (x.f + x.hora).localeCompare(y.f + y.hora));
      const malas = []; for (let i = L.length - 1; i >= 0; i--) { const x = L[i]; if (x.e === "vino") break; if (x.fija && (x.e === "falto" || x.e === "aviso")) malas.push(x); }
      if (malas.length < 2 || malas[0].f < sumarDias(hoy, -7)) continue;
      const ult = malas[0]; const id = `racha_${a.id}_${ult.f}_${hhmm(ult.hora)}`;
      if ((await db.doc("recordatorios/" + id).get()).exists) continue;
      const sin = malas.filter(x => x.e === "falto").length; const ultVino = [...L].reverse().find(x => x.e === "vino");
      for (const uid of staff) await enviar(uid, { title: `⚠️ ${a.nombre}: ${malas.length} faltas seguidas`, body: `${CLUB[ult.club] || ult.club} · ${malas.length} clases seguidas sin venir${sin ? ` (${sin} sin avisar)` : ""}.${ultVino ? ` Vino por última vez ${fechaTxt(ultVino.f)}.` : ""} Mirá Asistencia → Quién viene.`, tag: "racha-" + a.id });
      await db.doc("recordatorios/" + id).set({ enviado: admin.firestore.FieldValue.serverTimestamp() });
      console.log(`Faltas seguidas: ${a.id} (${malas.length})`);
    }
  }
} catch (e) { console.log("Faltas seguidas:", e && e.message); }

/* ---------- 2) Clases para recuperar: cada una con su vencimiento ---------- */
const fechaDM = f => { const [, m, d] = f.split("-").map(Number); return `${d}/${m}`; };
const diaDM = f => `${DIAS[diaSemana(f)]} ${fechaDM(f)}`;
// a) Faltas y reservas nuevas desde la app: ubicar cada falta en su mes.
{
  const sinContar = (await db.collection("avisos").where("contado", "==", false).get()).docs;
  const porAl = {}; sinContar.forEach(d => { const v = d.data(); (porAl[v.alumnoId] = porAl[v.alumnoId] || []).push(d); });
  for (const [aid, docs] of Object.entries(porAl)) {
    try {
      await db.runTransaction(async tx => {
        const aRef = db.doc("alumnos/" + aid); const aS = await tx.get(aRef); if (!aS.exists) return;
        const pend = [], marcar = [];
        for (const d of docs) { const s = await tx.get(d.ref); if (!s.exists || s.data().contado !== false) continue; marcar.push(d.ref);
          const v = s.data(); if (v.tipo !== "ausencia" || !v.conRecupero) continue;
          const vuelta = await tx.get(db.doc(`avisos/${aid}_${v.fecha}_${v.hhmm}_recupera`));
          if (!vuelta.exists) pend.push(v.fecha);
          // Canceló una recuperación con 24 h: la clase le vuelve con el mismo vencimiento que tenía.
          else if (!esFijo(aS.data(), v.club, v.fecha, v.hora)) pend.push({ vence: vuelta.data().vence || venceDe(hoy) }); }
        const n = normalizar(aS.data(), hoy, pend);
        if (!igualRec(aS.data(), n)) tx.update(aRef, n);
        marcar.forEach(r => tx.update(r, { contado: true }));
      });
    } catch (e) { console.log("No se pudo ordenar", aid, e.message); }
  }
  if (sinContar.length) console.log(`Avisos ubicados por vencimiento: ${sinContar.length}`);
}
// b) Una vez por hora: vencer las que pasaron de fecha y ordenar las que no tenían fecha.
{
  const estRef = db.doc("recordatorios/_estado"); const est = (await estRef.get()).data() || {};
  if (!est.repaso || ahora.getTime() - est.repaso.toMillis() > 55 * 60e3) {
    const conRec = (await db.collection("alumnos").where("recuperar", ">", 0).get()).docs;
    let cambios = 0, vencidas = 0;
    for (const d of conRec) {
      try {
        await db.runTransaction(async tx => { const s = await tx.get(d.ref); const a = s.data(); const n = normalizar(a, hoy);
          if (!igualRec(a, n)) { vencidas += Math.max(0, (a.recuperar || 0) - n.recuperar); cambios++; tx.update(d.ref, n); } });
      } catch (e) { console.log("Repaso", d.id, e.message); }
    }
    await estRef.set({ repaso: admin.firestore.Timestamp.fromDate(ahora) }, { merge: true });
    console.log(`Repaso de recuperaciones: ${cambios} alumnos ordenados, ${vencidas} clases vencidas`);
  }
}

/* ---------- 3) Avisos para los alumnos ---------- */
const alumnosConApp = Object.entries(tokens).filter(([, t]) => t.rol === "alumno" && t.alumnoId && t.tokens && t.tokens.length);
if (alumnosConApp.length) {
  const manana = sumarDias(hoy, 1); const horaAR = ar.getUTCHours();
  const avisos = (await db.collection("avisos").where("fecha", "in", [hoy, manana]).get()).docs.map(d => d.data());
  const turnos = ((await db.doc("publico/turnos").get()).data() || {}).t || {};
  const cupo = ((await db.doc("publico/info").get()).data() || {}).cupo || 4;
  const cupos = {}; (await db.collection("cupos").where("fecha", "in", [hoy, manana]).get()).docs.forEach(d => { cupos[d.id] = d.data(); });
  // Turnos suspendidos (lluvia o día sin clases): ni recordatorio ni ofrecerlos para recuperar.
  const susp = ((await db.doc("publico/suspendidas").get()).data() || {}).t || {};
  const suspendida = (club, f, h) => !!susp[`${club}|${f}|${h}`] || !!susp[`${club}|${f}|*`];
  const yaEnviado = async id => (await db.doc("recordatorios/" + id).get()).exists;
  const marcar = (id, extra = {}) => db.doc("recordatorios/" + id).set({ enviado: admin.firestore.FieldValue.serverTimestamp(), ...extra });
  const lugarTxt = c => CLUB[c] || c;
  const lunes = sumarDias(hoy, -((diaSemana(hoy) + 6) % 7));
  let enviados = 0;
  for (const [uid, t] of alumnosConApp) {
    try {
    const aS = await db.doc("alumnos/" + t.alumnoId).get(); if (!aS.exists) continue;
    const a = { id: aS.id, ...aS.data() }; if (a.activo === false) continue;
    const nombre = primerNombre(a.nombre);
    const rec = normalizar(a, hoy); const nRec = rec.recuperar; const vences = Object.keys(rec.recVence);
    const mandar = async (id, msg, extra) => { const ok = await enviar(uid, msg); await marcar(id, { ok, ...extra }); enviados++; };

    // Aumento programado: aviso apenas se carga y recordatorio desde el 20 del mes anterior (de 10 a 20 h).
    {
      const act = hoy.slice(0, 7); const px = (a.aumentos || []).filter(x => x && x.desde && !x.aplicado && x.desde > act && x.precio > 0).sort((x, y) => x.desde.localeCompare(y.desde))[0];
      if (px && horaAR >= 10 && horaAR < 20) {
        const MN = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][Number(px.desde.slice(5, 7)) - 1];
        const id1 = `aum_${a.id}_${px.desde}_${px.precio}`;
        const [yy, mm] = px.desde.split("-").map(Number); const mesAntes = `${mm === 1 ? yy - 1 : yy}-${pad(mm === 1 ? 12 : mm - 1)}`;
        const id2 = `aum2_${a.id}_${px.desde}_${px.precio}`;
        if (!(await yaEnviado(id1))) await mandar(id1, { title: `Nuevo precio desde ${MN}`, body: `${nombre}, desde ${MN} la clase pasa a ${plata(px.precio)}. Hasta entonces seguís pagando ${plata(px.antes || a.precioClase)}.`, tag: "aumento-" + a.id });
        else if (act === mesAntes && Number(hoy.slice(8)) >= 20 && !(await yaEnviado(id2))) await mandar(id2, { title: `Recordatorio: desde ${MN} cambia el precio`, body: `${nombre}, desde el 1 de ${MN} la clase pasa a ${plata(px.precio)}.`, tag: "aumento-" + a.id });
      }
    }

    // Pago del mes: se paga del 1 al 14. Avisos el 1, el 7, el 11 y el 14 (si ya pagó, no le llegan más); el 15 avisa que está vencido (de 10 a 20 h).
    {
      const mesAct = hoy.slice(0, 7); const dia = Number(hoy.slice(8)); const MESN = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][Number(hoy.slice(5, 7)) - 1];
      const PAGO = { 1: { title: `Ya podés pagar ${MESN} 💳`, body: `${nombre}, tenés del 1 al 14 para pagar la cuota. Entrá a la app, tocá Pagar y subí el comprobante.` },
        7: { title: `Recordá pagar ${MESN} 💳`, body: `${nombre}, tenés hasta el 14 para pagar la cuota. Tocá Pagar en la app y subí el comprobante.` },
        11: { title: `Te quedan 3 días para pagar ${MESN}`, body: `${nombre}, el pago vence el 14. Tocá Pagar en la app y subí el comprobante.` },
        14: { title: `Hoy vence el pago de ${MESN} ⏳`, body: `${nombre}, hoy es el último día para pagar. Tocá Pagar en la app y subí el comprobante.` },
        15: { title: `Tu pago de ${MESN} está vencido`, body: `${nombre}, venció el 14. Pagalo cuanto antes desde la app: tocá Pagar y subí el comprobante.` } }[dia];
      const tieneCuota = !esPaquete(a) && ((a.horarios || []).length || ((a.pagos || {})[mesAct] || {}).monto); // con paquete no hay cuota mensual
      if (PAGO && mesAct >= "2026-11" && tieneCuota && horaAR >= 10 && horaAR < 20 && !((a.pagos || {})[mesAct] || {}).pagado) {
        const idP = `pago_${a.id}_${mesAct}_${dia}`;
        if (!(await yaEnviado(idP))) {
          const comp = (await db.doc(`comprobantes/${a.id}_${mesAct}`).get()).data();
          if (!(comp && comp.estado === "enviado")) await mandar(idP, { ...PAGO, tag: "pago-" + a.id });
        }
      }
    }

    // Paquete: cuando le quedan 2, 1 o se terminó, un aviso para pagar el próximo (una vez por cada uno, de 10 a 20 h).
    // El id lleva cuántas clases compró en total: con cada paquete nuevo los avisos vuelven a salir.
    if (esPaquete(a) && horaAR >= 10 && horaAR < 20) {
      const p = a.paquete; const compras = Object.values(p.compras || {}).filter(c => c && Number(c.clases) > 0);
      const total = (Number(p.inicial) || 0) + compras.reduce((s, c) => s + Number(c.clases), 0); const r = total - (Number(p.usadas) || 0);
      const n = Number(p.clases) || 8;
      const pend = (await db.collection("comprobantes").where("alumnoId", "==", a.id).get()).docs.some(x => { const c = x.data(); return c.paquete && c.estado === "enviado" && !c.aplicado; });
      if (r <= 2 && !pend) {
        const k = r <= 0 ? 0 : r; const idQ = `paq_${a.id}_${total}_${k}`;
        if (!(await yaEnviado(idQ))) await mandar(idQ, k === 0
          ? { title: "Se terminó tu paquete de clases 🎾", body: `${nombre}, ya usaste las clases de tu paquete. Pagá el próximo de ${n} clases desde la app: tocá Pagar próximo paquete.`, tag: "paquete-" + a.id }
          : { title: `Te ${k === 1 ? "queda 1 clase" : "quedan 2 clases"} de tu paquete 🎾`, body: `${nombre}, ya podés pagar el próximo paquete de ${n} clases desde la app: tocá Pagar próximo paquete.`, tag: "paquete-" + a.id });
      }
    }

    // El día antes (unas 26 h antes): "mañana tenés clase; si no podés, avisá ahora y la recuperás".
    const noVaTxt = esPaquete(a) ? "avisá en la app: esa clase no se descuenta de tu paquete." : null;
    for (const f of [hoy, manana]) for (const c of clasesDelDia(a, f, avisos)) {
      if (suspendida(c.club, f, c.hora)) continue;
      const falta = (inicioDe(f, c.hora) - ahora) / 60000;
      if (falta <= 1450 || falta > 1620) continue;
      const id = `${a.id}_${f}_${hhmm(c.hora)}_dia`; if (await yaEnviado(id)) continue;
      await mandar(id, { title: "Mañana tenés pádel 🎾", body: noVaTxt && c.tipo !== "recupera" ? `${nombre}, mañana a las ${c.hora} en ${lugarTxt(c.club)}. Si no podés venir, ${noVaTxt}` : c.tipo === "recupera"
        ? `${nombre}, mañana a las ${c.hora} recuperás en ${lugarTxt(c.club)}. Si no podés venir, avisá ahora en la app y la volvés a recuperar; si no avisás, se pierde.`
        : `${nombre}, mañana a las ${c.hora} en ${lugarTxt(c.club)}. Si no podés venir, avisá ahora en la app y la recuperás; si no avisás, se pierde.`, tag: "dia-antes-" + a.id });
    }
    // El mismo día, 3 horas antes. Si tiene clases para recuperar y hay lugar en la hora siguiente, se lo ofrece.
    for (const c of clasesDelDia(a, hoy, avisos)) {
      if (suspendida(c.club, hoy, c.hora)) continue;
      const falta = (inicioDe(hoy, c.hora) - ahora) / 60000;
      if (falta <= 0 || falta > 180) continue;
      const id = `${a.id}_${hoy}_${hhmm(c.hora)}`; if (await yaEnviado(id)) continue;
      let extra = "";
      const sig = masUnaHora(c.hora); const ts = sig && turnos[`${c.club}|${diaSemana(hoy)}|${sig}`]; const cats = catsDe(a);
      if (nRec > 0 && ts && !(ts.punta && !puntaAbierta(cupos, c.club, hoy, sig)) && (!cats.size || nivelCoincide(ts.nivel, cats)) && libres(turnos, cupos, cupo, c.club, hoy, sig) > 0 && !suspendida(c.club, hoy, sig) && !(a.horarios || []).some(h => h.hora === sig && h.dia === diaSemana(hoy)))
        extra = ` ¿Te quedás? A las ${sig} hay lugar para recuperar una clase: reservalo en la app.`;
      await mandar(id, { title: "Hoy tenés pádel 🎾", body: `${nombre}, te esperamos a las ${c.hora} en ${lugarTxt(c.club)}${c.tipo === "recupera" ? " (recuperación)" : ""}.${extra}`, tag: "recordatorio-" + a.id });
    }
    if (!nRec || horaAR < 10 || horaAR >= 20) continue;
    // Avisos para recuperar: como mucho 2 por día por alumno (los de pago y lluvia no cuentan).
    const tope = () => topeRecuperar(a.id);
    // Hoy es el último día para recuperar alguna.
    if (vences.includes(hoy)) { const id = `venc0_${a.id}_${hoy}`;
      if (!(await yaEnviado(id)) && await tope()) await mandar(id, { title: "Hoy es el último día para recuperar ⏳", body: `${nombre}, hoy se te vence${rec.recVence[hoy] > 1 ? "n" : ""} ${rec.recVence[hoy]} clase${rec.recVence[hoy] > 1 ? "s" : ""} para recuperar. Si hay lugar, reservá ya en la app.`, tag: "recuperar-" + a.id }); }
    // Se le vencen en 3 días o menos (una vez por fecha de vencimiento).
    const proxV = vences.find(k => k > hoy && k <= sumarDias(hoy, 3));
    if (proxV) { const id = `venc_${a.id}_${proxV}`;
      if (!(await yaEnviado(id)) && await tope()) await mandar(id, { title: "Se te vencen clases para recuperar ⏳", body: `${nombre}, tenés ${rec.recVence[proxV]} clase${rec.recVence[proxV] > 1 ? "s" : ""} para recuperar hasta el ${diaDM(proxV)}. Después se pierde${rec.recVence[proxV] > 1 ? "n" : ""}: reservá en la app.`, tag: "recuperar-" + a.id }); }
    // Una vez por semana (el lunes): "tenés clases para recuperar", aunque no haya un lugar puntual hoy.
    const entrenaHoy = (a.horarios || []).some(h => h.dia === diaSemana(hoy));
    const hayLugarHoy = !entrenaHoy && opcionesDelDia(a, hoy, turnos, cupos, cupo, avisos, ahora.getTime() + 90 * 60e3).some(o => !suspendida(o.club, hoy, o.hora));
    if (diaSemana(hoy) === 1 && !hayLugarHoy && !avisos.some(v => v.alumnoId === a.id && v.tipo === "recupera")) { const id = `recsem_${a.id}_${hoy}`;
      if (!(await yaEnviado(id)) && await tope()) await mandar(id, { title: `Tenés ${nRec} clase${nRec > 1 ? "s" : ""} para recuperar 🎾`, body: `${nombre}, no te olvides: la${nRec > 1 ? "s" : ""} tenés que recuperar antes del ${diaDM(vences[0])}. Entrá a Recuperá y elegí un horario.`, tag: "recuperar-" + a.id }); }
    // Días que no entrena: si hoy hay lugar para recuperar, avisarle (máximo 3 por semana).
    if ((a.horarios || []).some(h => h.dia === diaSemana(hoy))) continue;
    const idHoy = `rec_${a.id}_${hoy}`; if (await yaEnviado(idHoy)) continue;
    const ops = opcionesDelDia(a, hoy, turnos, cupos, cupo, avisos, ahora.getTime() + 90 * 60e3).filter(o => !suspendida(o.club, hoy, o.hora));
    if (!ops.length) continue;
    const semana = []; for (let f = lunes; f < hoy; f = sumarDias(f, 1)) semana.push(db.doc(`recordatorios/rec_${a.id}_${f}`));
    const yaSemana = semana.length ? (await db.getAll(...semana)).filter(x => x.exists).length : 0;
    if (yaSemana >= 3) continue;
    if (!(await tope())) continue;
    const horas = [...new Set(ops.map(o => o.hora))].slice(0, 3); const clubs = [...new Set(ops.map(o => lugarTxt(o.club)))];
    const lista = horas.length > 1 ? horas.slice(0, -1).join(", ") + " y " + horas[horas.length - 1] : horas[0];
    await mandar(idHoy, { title: `Tenés ${nRec} clase${nRec > 1 ? "s" : ""} para recuperar 🎾`, body: `${nombre}, hoy hay lugar a las ${lista} en ${clubs.join(" y ")}. Recuperá antes del ${diaDM(vences[0])}: reservá en la app.`, tag: "recuperar-" + a.id });
    } catch (e) { console.log("Aviso a alumno", t.alumnoId, e && e.message); }
  }
  console.log(`Avisos a alumnos: ${enviados}`);
}

/* ---------- 4) Recordatorio al profe de Jump: lo que le falta cargar ---------- */
{
  const INICIO_PROFE = "2026-11-01"; // Esteban arranca con la app el 1/11/2026
  const profes = Object.entries(tokens).filter(([, t]) => t.rol === "profe" && t.tokens && t.tokens.length).map(([uid]) => uid);
  const horaAR = ar.getUTCHours(), minAR = ar.getUTCMinutes();
  // A la noche (desde las 21:30) revisa hoy; a la mañana (desde las 10) revisa ayer.
  const revisar = [];
  if (horaAR > 22 || (horaAR === 22 && minAR >= 45)) revisar.push({ f: hoy, id: "noche", cuando: "hoy" });
  if (horaAR >= 10 && horaAR < 20) revisar.push({ f: sumarDias(hoy, -1), id: "manana", cuando: "ayer" });
  if (profes.length && revisar.length) {
    let alumnos = null, suspR = null;
    for (const uid of profes) for (const r of revisar) {
      if (r.f < INICIO_PROFE) continue;
      const ref = db.doc(`recordatorios/profe_${uid}_${r.f}_${r.id}`); if ((await ref.get()).exists) continue;
      if (!alumnos) alumnos = (await db.collection("alumnos").get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.activo !== false);
      const dow = diaSemana(r.f); const turnos = {};
      // Los que avisaron por la app que no van (y no volvieron) no hace falta marcarlos.
      const avs = (await db.collection("avisos").where("fecha", "==", r.f).get()).docs.map(d => d.data());
      const avisoNoVa = (id, h) => avs.some(v => v.alumnoId === id && v.hora === h && v.tipo === "ausencia") && !avs.some(v => v.alumnoId === id && v.hora === h && v.tipo === "recupera");
      // Sus turnos: Jump y sus clases en Espacio (ESPACIO_E). Clave "club|hora".
      alumnos.forEach(a => { if (a.inicio && a.inicio > r.f) return; (a.horarios || []).forEach(h => { const c = clubH(a, h); if (h.dia === dow && DE_ESTEBAN.includes(c) && !(h.desde && h.desde > r.f) && !avisoNoVa(a.id, h.hora)) (turnos[`${c}|${h.hora}`] = turnos[`${c}|${h.hora}`] || []).push(a.id); }); });
      if (!suspR) suspR = ((await db.doc("publico/suspendidas").get()).data() || {}).t || {};
      // Turnos suspendidos (lluvia o feriado) no cuentan: ese día no hay que cargar asistencia ni horas de esos turnos.
      const claves = Object.keys(turnos).filter(k => { const [c, h] = k.split("|"); return !suspR[`${c}|${r.f}|${h}`] && !suspR[`${c}|${r.f}|*`]; }).sort((x, y) => x.split("|")[1].localeCompare(y.split("|")[1]));
      if (!claves.length) { await ref.set({ enviado: admin.firestore.FieldValue.serverTimestamp(), nada: true }); continue; }
      const marcasDe = {}; for (const c of new Set(claves.map(k => k.split("|")[0]))) marcasDe[c] = ((await db.doc(`asistencia/${r.f}_${c}`).get()).data() || {}).marcas || {};
      const sinAsist = claves.filter(k => { const [c, h] = k.split("|"); return turnos[k].some(id => !marcasDe[c][`${id}|${h}`]); }).map(k => { const [c, h] = k.split("|"); return c === "JUMP" ? h : `${h} (Espacio)`; });
      const sinHoras = !((((await db.doc("horas/" + uid).get()).data() || {}).dias || {})[r.f]);
      if (!sinAsist.length && !sinHoras) { await ref.set({ enviado: admin.firestore.FieldValue.serverTimestamp(), nada: true }); continue; }
      const falta = [sinAsist.length ? `la asistencia de ${sinAsist.length > 1 ? sinAsist.slice(0, -1).join(", ") + " y " + sinAsist[sinAsist.length - 1] : sinAsist[0]}` : "", sinHoras ? "las horas" : ""].filter(Boolean).join(" y ");
      const ok = await enviar(uid, { title: r.id === "noche" ? "Te falta cargar lo de hoy 📋" : "Te quedó sin cargar lo de ayer 📋", body: `Te falta cargar ${falta} de ${r.cuando}. Hacelo en la app así no se pierde.`, tag: "profe-" + r.f });
      await ref.set({ enviado: admin.firestore.FieldValue.serverTimestamp(), ok });
      console.log(`Recordatorio al profe (${r.cuando}): ${falta}`);
    }
  }
}
/* ---------- 4b) Al profe (Jump y sus clases en Espacio): 15 minutos antes de cada clase, quién viene ---------- */
const CLUB_P = { JUMP: "Jump", ESPACIO_E: "Espacio" };
// Lo que se lee para los dos grupos de Esteban se lee UNA vez por pasada (para no gastar lecturas de Firebase).
let DATOS_4B = null;
const datos4b = async () => DATOS_4B || (DATOS_4B = {
  avs: (await db.collection("avisos").where("fecha", "==", hoy).get()).docs.map(d => d.data()),
  alumnos: (await db.collection("alumnos").get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.activo !== false && !(a.inicio && a.inicio > hoy)),
  susp: ((await db.doc("publico/suspendidas").get()).data() || {}).t || {},
  reemp: (await db.collection("reemplazos").where("fecha", "==", hoy).get()).docs.map(d => d.data()),
  extras: (await db.collection("extras").where("fecha", "==", hoy).get()).docs.map(d => d.data()),
});
for (const CJ of DE_ESTEBAN) try {
  const profesJ = Object.entries(tokens).filter(([, t]) => t.rol === "profe" && t.tokens && t.tokens.length).map(([uid]) => uid);
  const dowHoy = diaSemana(hoy); const hJ = ar.getUTCHours();
  // Solo de 9 a 23 (las clases son de tarde; a la mañana sale la jornada). De noche no lee nada.
  if (profesJ.length && dowHoy >= 1 && dowHoy <= 5 && hJ >= 9 && hJ < 23) {
    const nowMs = ahora.getTime(); const D4 = await datos4b();
    const avsHoy = D4.avs.filter(v => v.club === CJ);
    const alumnosJ = D4.alumnos;
    const susp = D4.susp;
    const reemp = D4.reemp.filter(r => r.club === CJ);
    const extras = D4.extras.filter(x => x.club === CJ);
    const nom0 = a => { const p = String(a.nombre || "").trim().split(/\s+/); return primerNombre(p[0]) + (p[1] ? " " + p[1][0].toUpperCase() + "." : ""); };
    // Alumnos nuevos (igual que en la app): si arranca del 1 al 14 es nuevo ese mes; si arranca después, hasta fin del mes siguiente.
    const arranque = a => a.antiguo ? "" : (a.inicio || "");
    const nuevoHasta = a => { const i = arranque(a); if (!i) return ""; const [y, m, d] = i.split("-").map(Number); const t = new Date(Date.UTC(y, d <= 14 ? m : m + 1, 0)); return t.toISOString().slice(0, 10); };
    const primeraHoy = a => { const i = arranque(a); if (!i || i > hoy) return false; for (let f = i; f < hoy; f = sumarDias(f, 1)) if ((a.horarios || []).some(h => Number(h.dia) === diaSemana(f) && !(h.desde && h.desde > f))) return false; return true; };
    const etiquetaNuevo = a => primeraHoy(a) ? " (1ª clase)" : (nuevoHasta(a) && hoy <= nuevoHasta(a) ? " (nuevo)" : "");
    const nom = a => nom0(a) + (a.id ? etiquetaNuevo(a) : "");
    const listaY = l => l.length > 1 ? l.slice(0, -1).join(", ") + " y " + l[l.length - 1] : (l[0] || "");
    const turnos = {};
    const t = h => turnos[h] || (turnos[h] = { fijos: [], noVan: [], recs: [], otros: [] });
    alumnosJ.forEach(a => (a.horarios || []).forEach(h => { if (Number(h.dia) === dowHoy && clubH(a, h) === CJ && !(h.desde && h.desde > hoy)) t(h.hora).fijos.push(a); }));
    const porId = Object.fromEntries(alumnosJ.map(a => [a.id, a]));
    const tieneAv = (id, h, tipo) => avsHoy.some(v => v.alumnoId === id && v.hora === h && v.tipo === tipo);
    avsHoy.filter(v => v.tipo === "recupera" && !tieneAv(v.alumnoId, v.hora, "ausencia")).forEach(v => { const a = porId[v.alumnoId] || { nombre: v.nombre }; t(v.hora).recs.push(a); });
    extras.forEach(x => t(x.hora).otros.push((x.nombre || "Prueba") + (x.tipo === "invitado" ? " (invitado)" : " (prueba)")));
    for (const [hora, tt] of Object.entries(turnos)) {
      if ((susp[`${CJ}|${hoy}|${hora}`] || susp[`${CJ}|${hoy}|*`])) continue;
      const empieza = inicioDe(hoy, hora).getTime(); const falta = (empieza - nowMs) / 60e3;
      if (falta > 20 || falta < -5) continue; // sale unos 15 min antes (el proceso corre cada 10 min)
      const vienen = [], noVan = [];
      tt.fijos.forEach(a => { const r = reemp.find(x => x.alumnoId === a.id && x.hora === hora);
        if (tieneAv(a.id, hora, "ausencia") && !tieneAv(a.id, hora, "recupera")) { if (r) vienen.push(`${r.quien} (por ${nom(a)})`); else noVan.push(nom(a)); }
        else vienen.push(nom(a)); });
      const recs = tt.recs.map(nom);
      const total = vienen.length + recs.length + tt.otros.length; if (!total) continue;
      const partes = [];
      if (vienen.length) partes.push(listaY(vienen));
      if (recs.length) partes.push(`recupera${recs.length > 1 ? "n" : ""} ${listaY(recs)}`);
      if (tt.otros.length) partes.push(listaY(tt.otros));
      if (noVan.length) partes.push(`no ${noVan.length > 1 ? "vienen" : "viene"} ${listaY(noVan)}`);
      for (const uid of profesJ) {
        const ref = db.doc(`recordatorios/clase_${uid}_${hoy}_${hora.replace(":", "")}`);
        const nuevo = await db.runTransaction(async tx => { const s = await tx.get(ref); if (s.exists) return false; tx.set(ref, { enviado: admin.firestore.FieldValue.serverTimestamp() }); return true; });
        if (!nuevo) continue;
        await enviar(uid, { title: `🎾 ${hora} · Clase en ${CLUB_P[CJ]} (${total})`, body: partes.join(" · ").replace(/\.?$/, ".") + " Al terminar, marcá la asistencia.", tag: "clase-" + hoy + "-" + hora });
        console.log(`Aviso de clase al profe: ${hora} (${total})`);
      }
    }
    // Si se bajan todos de un horario de hoy: avisarle al profe (y si con eso termina antes o empieza más tarde).
    // Si después alguien reserva ahí, se le avisa que vuelve a haber clase.
    {
      const cuenta = hora => { const tt = turnos[hora]; let n = tt.recs.length + tt.otros.length;
        tt.fijos.forEach(a => { if (!(tieneAv(a.id, hora, "ausencia") && !tieneAv(a.id, hora, "recupera")) || reemp.some(x => x.alumnoId === a.id && x.hora === hora)) n++; }); return n; };
      const conFijos = Object.keys(turnos).filter(h => turnos[h].fijos.length && !(susp[`${CJ}|${hoy}|${h}`] || susp[`${CJ}|${hoy}|*`])).sort();
      const conClase = Object.keys(turnos).filter(h => !(susp[`${CJ}|${hoy}|${h}`] || susp[`${CJ}|${hoy}|*`]) && cuenta(h) > 0).sort();
      for (const hora of conFijos) {
        if (inicioDe(hoy, hora).getTime() <= nowMs) continue;
        const vacio = cuenta(hora) === 0;
        for (const uid of profesJ) {
          const ref = db.doc(`recordatorios/vacio_${uid}_${hoy}_${hora.replace(":", "")}`);
          const prev = await ref.get(); const estaba = prev.exists && prev.data().vacio;
          if (vacio && !estaba) {
            const quienes = turnos[hora].fijos.map(nom0); const todos = quienes.length > 1 ? `los ${quienes.length === 2 ? "dos" : quienes.length}` : quienes[0];
            let extra = "";
            if (!conClase.length) extra = " Hoy no te queda ninguna clase en ${CLUB_P[CJ]}.";
            else if (hora > conClase[conClase.length - 1]) extra = ` Hoy terminás antes: tu última clase es a las ${conClase[conClase.length - 1]} (terminás ${masUnaHora(conClase[conClase.length - 1]) || ""}).`;
            else if (hora < conClase[0]) extra = ` Hoy empezás más tarde: tu primera clase es a las ${conClase[0]}.`;
            else extra = " Te queda ese hueco libre.";
            await enviar(uid, { title: quienes.length > 1 ? `🔕 Se bajaron ${todos} de las ${hora}` : `🔕 Sin clase a las ${hora}`, body: `${quienes.length > 1 ? `Se bajaron ${todos} (${listaY(quienes)})` : `Se bajó ${todos}`}: hoy a las ${hora} no hay clase en ${CLUB_P[CJ]}.${extra}`, tag: "vacio-" + hoy + "-" + hora });
            await ref.set({ vacio: true, enviado: admin.firestore.FieldValue.serverTimestamp() });
            console.log(`Turno vacío avisado al profe: ${hora}`);
          } else if (!vacio && estaba) {
            const tt = turnos[hora]; const van = [...tt.recs.map(nom), ...tt.otros, ...tt.fijos.filter(a => !(tieneAv(a.id, hora, "ausencia") && !tieneAv(a.id, hora, "recupera"))).map(nom)];
            await enviar(uid, { title: `🎾 Vuelve a haber clase a las ${hora}`, body: `Hoy a las ${hora} en ${CLUB_P[CJ]} viene${van.length > 1 ? "n" : ""} ${listaY(van)}.`, tag: "vacio-" + hoy + "-" + hora });
            await ref.set({ vacio: false, enviado: admin.firestore.FieldValue.serverTimestamp() });
          }
        }
      }
    }
    // A la mañana (desde las 10): los turnos que tiene hoy, una vez por día.
    const horaJ = ar.getUTCHours();
    if (horaJ >= 10 && horaJ < 16) {
      const cuantos = hora => { const tt = turnos[hora]; let n = tt.recs.length + tt.otros.length;
        tt.fijos.forEach(a => { if (!(tieneAv(a.id, hora, "ausencia") && !tieneAv(a.id, hora, "recupera")) || reemp.some(x => x.alumnoId === a.id && x.hora === hora)) n++; }); return n; };
      const horas = Object.keys(turnos).filter(h => !(susp[`${CJ}|${hoy}|${h}`] || susp[`${CJ}|${hoy}|*`]) && cuantos(h) > 0).sort();
      for (const uid of profesJ) {
        const ref = db.doc(`recordatorios/jornada_${uid}_${hoy}${CJ === "JUMP" ? "" : "_" + CJ}`);
        const nuevo = await db.runTransaction(async tx => { const s = await tx.get(ref); if (s.exists) return false; tx.set(ref, { enviado: admin.firestore.FieldValue.serverTimestamp(), horas }); return true; });
        if (!nuevo || !horas.length) continue;
        const fin = masUnaHora(horas[horas.length - 1]) || horas[horas.length - 1];
        const nuevos = []; horas.forEach(h => turnos[h].fijos.forEach(a => { const e = etiquetaNuevo(a); if (e && !(tieneAv(a.id, h, "ausencia") && !tieneAv(a.id, h, "recupera"))) nuevos.push(`${nom0(a)} a las ${h}${e.includes("1ª") ? " (primera clase)" : ""}`); }));
        await enviar(uid, { title: `🎾 Hoy trabajás en ${CLUB_P[CJ]} · ${horas[0]} a ${fin}`, body: `${horas.length} clase${horas.length > 1 ? "s" : ""}: ${listaY(horas)}.${nuevos.length ? ` Alumnos nuevos: ${listaY(nuevos)}.` : ""} Si se suma una clase nueva, te avisamos.`, tag: "jornada-" + hoy });
        console.log(`Jornada al profe: ${horas.join(", ")}`);
      }
    }
  }
} catch (e) { console.log("Aviso de clase al profe:", e && e.message); }

/* ---------- 4c) Se abrió un turno vacío de la punta (alguien reservó ahí): aviso al profe y a los de ese nivel ---------- */
try {
  const avsP = (await db.collection("avisos").where("fecha", ">=", hoy).get()).docs.filter(d => { const v = d.data(); return v.abrePunta && !v.puntaAvisada; });
  if (avsP.length) {
    const profesP = Object.entries(tokens).filter(([, t]) => (t.rol === "profe" || t.rol === "dueño") && t.tokens && t.tokens.length).map(([uid, t]) => ({ uid, rol: t.rol }));
    const porAlP = {}; Object.entries(tokens).forEach(([uid, t]) => { if (t.rol === "alumno" && t.alumnoId && t.tokens && t.tokens.length) (porAlP[t.alumnoId] = porAlP[t.alumnoId] || []).push(uid); });
    const turnosP = ((await db.doc("publico/turnos").get()).data() || {}).t || {};
    const cupoP = ((await db.doc("publico/info").get()).data() || {}).cupo || 4;
    const suspP = ((await db.doc("publico/suspendidas").get()).data() || {}).t || {};
    let alumnosP = null;
    for (const d of avsP) {
      const ok = await db.runTransaction(async tx => { const s = await tx.get(d.ref); if (!s.exists || s.data().puntaAvisada) return false; tx.update(d.ref, { puntaAvisada: true }); return true; });
      if (!ok) continue; const v = d.data();
      const empieza = inicioDe(v.fecha, v.hora).getTime(); if (empieza < ahora.getTime() || suspP[`${v.club}|${v.fecha}|${v.hora}`]) continue;
      // Sigue en pie: no la canceló (si la canceló, ya no ocupa lugar en el cupo).
      const cupoDoc = (await db.doc(`cupos/${v.club}_${v.fecha}_${hhmm(v.hora)}`).get()).data() || {};
      if (!((cupoDoc.rec || 0) - (cupoDoc.aus || 0) > 0)) continue;
      // Al profe (y a Gabriel): tiene que ir a esa hora, que antes estaba vacía.
      for (const p of profesP) if (p.rol === "dueño" || DE_ESTEBAN.includes(v.club))
        await enviar(p.uid, { title: `⚠️ Nueva clase ${fechaTxt(v.fecha)} a las ${v.hora}`, body: `${primerNombre(v.nombre)} reservó para recuperar en ${CLUB[v.club] || v.club} en un horario que estaba vacío. Ese día hay clase a las ${v.hora}.`, tag: "punta-" + d.id });
      // A los alumnos de ese nivel que tienen clases para recuperar: se abrió un lugar.
      if (!alumnosP) alumnosP = (await db.collection("alumnos").get()).docs.map(x => ({ id: x.id, ...x.data() })).filter(a => a.activo !== false);
      const avsDia = (await db.collection("avisos").where("fecha", "==", v.fecha).get()).docs.map(x => x.data());
      if ((empieza - ahora.getTime()) / 60e3 < 40) continue; // muy encima: no llega a organizarse
      if (libres(turnosP, { [`${v.club}_${v.fecha}_${hhmm(v.hora)}`]: cupoDoc }, cupoP, v.club, v.fecha, v.hora) < 1) continue;
      const nivel = cupoDoc.nivel || "";
      let n = 0;
      for (const a of alumnosP) {
        if (a.id === v.alumnoId || !porAlP[a.id] || !lugaresDe(a).has(v.club)) continue;
        const cats = catsDe(a); if (nivel && cats.size && !nivelCoincide(nivel, cats)) continue;
        if (esFijo(a, v.club, v.fecha, v.hora) || avsDia.some(x => x.alumnoId === a.id && x.hora === v.hora && x.tipo === "recupera")) continue;
        const r = normalizar(a, hoy); if (!r.recuperar || !Object.keys(r.recVence).some(k => k >= v.fecha)) continue;
        const ref = db.doc(`recordatorios/abre_${a.id}_${v.fecha}`);
        if ((await ref.get()).exists || !(await topeRecuperar(a.id))) continue;
        const nuevo = await db.runTransaction(async tx => { const s = await tx.get(ref); if (s.exists) return false; tx.set(ref, { enviado: admin.firestore.FieldValue.serverTimestamp(), hora: v.hora }); return true; });
        if (!nuevo) continue;
        for (const uid of porAlP[a.id]) await enviar(uid, { title: "Se abrió un lugar para recuperar 🎾", body: `${primerNombre(a.nombre)}, ${fechaTxt(v.fecha)} a las ${v.hora} en ${CLUB[v.club] || v.club} hay lugar para vos. Reservalo en la app.`, tag: "recuperar-" + a.id });
        n++;
      }
      console.log(`Se abrió la punta ${v.fecha} ${v.hora} ${v.club}: aviso al profe y a ${n} alumnos`);
    }
  }
} catch (e) { console.log("Punta abierta:", e && e.message); }

/* ---------- 5) Mi Agenda (personal de Gabriel) ---------- */
try {
  const { correrAgenda } = await import("./agenda.mjs");
  await correrAgenda({ db, admin, enviar, uids: staff, ahora, hoy, link: LINK + "agenda/" });
} catch (e) { console.log("Mi Agenda:", e.message); }
console.log("Listo");
