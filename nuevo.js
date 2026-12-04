/* ---------- Gente nueva que se anota sola desde la página (clases-padel.web.app) ----------
   Entra con Google → datos → notificaciones → elige su primera clase (si no le gusta, no paga).
   Después de la clase: "¿Qué te pareció?" → sigue (elige horario fijo y queda como alumno para pagar el mes),
   "No es para mí" (queda como interesado para promos) o "No pude ir" (puede elegir otro día, una vez).
   Todo se guarda en nuevos/{uid}. El proceso automático (scripts/landing.mjs) confirma el lugar,
   avisa a Gabriel, crea el alumno con su primer mes y manda los recordatorios.
   El cálculo del primer mes está igual en scripts/landing.mjs: si se cambia uno, cambiar el otro. */
const NV = { u: null, d: null, info: {}, turnos: {}, cupos: {}, susp: {}, paso: null, club: null, nivel: null, sel: [], dia: null, enviando: false, saltarNotif: false };
const NV_NIVELES = [["inicial", "Nunca jugué o juego hace poco"], ["octava", "Octava"], ["séptima", "Séptima"], ["sexta", "Sexta o más"]];
const NV_CLUB = { JUMP: "Jump", ESPACIO: "Espacio La 10", ESPACIO_E: "Espacio La 10" };
// Para el que se anota, Espacio incluye los turnos de Esteban ahí (ESPACIO_E).
const nvLugar = c => c === "ESPACIO_E" ? "ESPACIO" : c;
const NV_MAX_RESERVAS = 2; // la primera y, si no pudo ir, otra más
const nvPad = n => String(n).padStart(2, "0");
const nvISO = d => `${d.getFullYear()}-${nvPad(d.getMonth() + 1)}-${nvPad(d.getDate())}`;
const nvFecha = f => new Date(`${f}T12:00:00`);
const nvIni = (f, h) => new Date(`${f}T${h}:00-03:00`).getTime();
const nvDiaTxt = f => { const d = nvFecha(f); return `${["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; };
const nvPlata = n => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
const nvE = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nvNivelOk = (tn, nivel) => { const t = String(tn || "").toLowerCase(); if (!t) return true; if (t.includes("niños")) return false; return t.split(",").map(x => x.trim()).includes(nivel); };
const nvPrecio = () => Number(NV.info.precioLanding) > 0 ? Number(NV.info.precioLanding) : 25000;
const nvPromo = () => Number(NV.info.promoLanding) > 0 ? Number(NV.info.promoLanding) : 0;

/* ---- Entrar con Google ---- */
const esNavInterno = () => /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok/i.test(navigator.userAgent);
async function entrarConGoogle(btn) {
  if (esNavInterno()) { mostrarAbrirNavegador(); return; }
  const prov = new firebase.auth.GoogleAuthProvider(); prov.setCustomParameters({ prompt: "select_account" });
  if (btn) { btn.disabled = true; btn.textContent = "Abriendo Google…"; }
  try { await fauth.signInWithPopup(prov); }
  catch (e) {
    console.error(e);
    if (e && ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].includes(e.code)) { try { await fauth.signInWithRedirect(prov); return; } catch (x) { console.error(x); } }
    const err = document.getElementById("nvErr");
    if (err && e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") err.textContent = e.code === "auth/operation-not-allowed" ? "Todavía no está habilitada la entrada con Google. Avisale a Gabriel." : "No se pudo entrar con Google. Probá de nuevo.";
    if (btn) { btn.disabled = false; btn.textContent = "Continuar con Google"; }
  }
}
function mostrarAbrirNavegador() {
  const url = location.href; const android = /android/i.test(navigator.userAgent);
  if (android) { location.href = `intent://${url.replace(/^https?:\/\//, "")}#Intent;scheme=https;package=com.android.chrome;end`; return; }
  pantalla(`<div class="login-card nv-card">
    <div class="login-brand"><span class="wm">Clases de Pádel</span><span class="wm-sub">Jump · Espacio La 10</span></div>
    <h2 class="disp">Abrilo en Safari</h2>
    <p class="small" style="margin:0">Instagram no deja entrar con Google desde acá. Tocá los <b>tres puntitos ⋯</b> arriba a la derecha y elegí <b>Abrir en el navegador</b>.</p>
    <button class="btn pri" id="nvCopiar">Copiar el link</button>
    <p class="small muted" id="nvCopEst" style="margin:0;min-height:1em"></p>
  </div>`);
  document.getElementById("nvCopiar").onclick = async () => { try { await navigator.clipboard.writeText(url); document.getElementById("nvCopEst").textContent = "Copiado. Pegalo en Safari."; } catch (e) { document.getElementById("nvCopEst").textContent = url; } };
}
// Pantalla de entrada para los que vienen de la página (?primera=1).
function mostrarPrimera() {
  pantalla(`<div class="login-card nv-card">
    <div class="login-brand"><span class="wm">Clases de Pádel</span><span class="wm-sub">Jump · Espacio La 10</span></div>
    <h2 class="disp">Tu primera clase</h2>
    <p class="nv-oferta">Si no te gusta, <b>no pagás</b>.</p>
    <p class="small" style="margin:0">Entrá con tu Gmail: elegís club, día y horario, y te llega todo al celu.</p>
    <button class="btn pri nv-google" id="nvG"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#fff" opacity=".85" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#fff" opacity=".7" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z"/><path fill="#fff" opacity=".55" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>Continuar con Google</button>
    <p class="small" id="nvErr" style="margin:0;color:var(--warn);min-height:1em"></p>
    <button class="linkish" id="nvYaSoy" style="justify-self:center;font-size:12px">Ya soy alumno: entrar con mi usuario</button>
  </div>`);
  document.getElementById("nvG").onclick = e => entrarConGoogle(e.currentTarget);
  document.getElementById("nvYaSoy").onclick = () => { try { sessionStorage.removeItem("primera"); } catch (e) {} mostrarLogin(); };
}

/* ---- Arranque de una persona nueva (entró con Google y no es alumno) ---- */
async function iniciarNuevo(u) {
  NV.u = u; document.documentElement.classList.add("nv-on");
  pantalla(`<div class="login-card nv-card" style="text-align:center"><span class="small muted">Cargando…</span></div>`);
  const ref = fdb.doc("nuevos/" + u.uid);
  try {
    const d = await ref.get();
    if (!d.exists) await fdb.doc("nuevos/" + u.uid).set({ uid: u.uid, email: (u.email || "").toLowerCase(), nombre: u.displayName || "", tel: "", nivel: "", estado: "datos", reservas: 0, origen: "pagina", creado: firebase.firestore.FieldValue.serverTimestamp() }, { merge: false });
  } catch (e) { console.error(e); pantalla(`<div class="login-card nv-card" style="display:grid;gap:12px"><span class="small">No se pudo conectar. Revisá la señal.</span><button class="btn pri" onclick="location.reload()">Reintentar</button><button class="linkish" onclick="salir()">Salir</button></div>`); return; }
  ref.onSnapshot(s => { const v = s.data() || null; const antes = NV.d && NV.d.estado; NV.d = v; if (v && v.estado === "alumno" && antes !== "alumno") { try { localStorage.removeItem("perfil_" + u.uid); } catch (e) {} setTimeout(() => location.reload(), 800); return; } nvPintar(); }, e => console.error(e));
  fdb.doc("publico/info").onSnapshot(s => { NV.info = s.data() || {}; nvPintar(); }, () => {});
  fdb.doc("publico/turnos").onSnapshot(s => { NV.turnos = (s.data() || {}).t || {}; nvPintar(); }, () => {});
  fdb.doc("publico/suspendidas").onSnapshot(s => { NV.susp = (s.data() || {}).t || {}; nvPintar(); }, () => {});
  { const hoy = nvISO(new Date()), hasta = nvISO(new Date(Date.now() + 16 * 864e5));
    fdb.collection("cupos").where("fecha", ">=", hoy).where("fecha", "<=", hasta).onSnapshot(s => { NV.cupos = {}; s.docs.forEach(x => { NV.cupos[x.id] = x.data(); }); nvPintar(); }, () => {}); }
}

/* ---- Qué pantalla le toca ---- */
function nvPaso() {
  const v = NV.d; if (!v) return "cargando";
  if (!v.tel || !v.nivel || !v.nombre) return "datos";
  if (!NV.saltarNotif && typeof estadoNotif === "function" && ["pedir", "instalar"].includes(estadoNotif()) && !nvNotifVista()) return "notif";
  const r = v.reserva, pasada = r && Date.now() > nvIni(r.fecha, r.hora) + 70 * 60e3;
  if (v.estado === "sigue") return "armando";
  if (v.estado === "no_sigue") return "gracias";
  if (v.respuesta === "sigue" && v.estado !== "alumno") return "fijo";
  if (v.estado === "no_fue") return (v.reservas || 0) < NV_MAX_RESERVAS ? "elegir" : "contacto";
  if (["pendiente", "reservada"].includes(v.estado) && r) return pasada ? "pregunta" : "reservada";
  if ((v.reservas || 0) >= NV_MAX_RESERVAS && !["datos", "sin_lugar", "cancelada"].includes(v.estado)) return "contacto";
  return "elegir";
}
const nvNotifVista = () => { try { return localStorage.getItem("nvNotif_" + NV.u.uid) === "1"; } catch (e) { return false; } };
function nvPintar() {
  if (!NV.u || document.activeElement && document.activeElement.matches && document.activeElement.matches("#nvForm input")) return;
  const p = nvPaso(); NV.paso = p;
  const html = ({ cargando: () => `<div class="nv-carga">Cargando…</div>`, datos: nvDatos, notif: nvNotif, elegir: nvElegir, reservada: nvReservada, pregunta: nvPregunta, fijo: nvFijo, armando: nvArmando, gracias: nvGracias, contacto: nvContacto })[p]();
  pantalla(`<div class="nv">${nvCabecera()}${html}</div>`);
}
function nvCabecera() {
  const n = (NV.d && NV.d.nombre || "").split(" ")[0];
  return `<header class="nv-top"><span class="nv-marca">Clases de Pádel</span><button class="nv-salir" data-nv="salir">Salir</button></header>
    ${n ? `<p class="nv-hola">Hola, <b>${nvE(n)}</b></p>` : ""}`;
}
const nvWA = txt => { const t = String(NV.info.telGabriel || "").replace(/\D/g, ""); return t ? `https://wa.me/549${t.replace(/^0/, "").replace(/^549/, "")}?text=${encodeURIComponent(txt)}` : ""; };

/* ---- 1. Datos ---- */
function nvDatos() {
  const v = NV.d || {};
  return `<section class="nv-box"><span class="nv-k">Paso 1 de 3</span><h1 class="nv-h">Tus datos</h1>
    <form id="nvForm" class="nv-form">
      <label class="nv-f"><span>Nombre y apellido</span><input id="nvNom" value="${nvE(v.nombre)}" autocomplete="name" required maxlength="60"></label>
      <label class="nv-f"><span>WhatsApp</span><input id="nvTel" value="${nvE(v.tel)}" inputmode="tel" autocomplete="tel" placeholder="351 123-4567" required maxlength="20"></label>
      <div class="nv-f"><span>¿Cómo jugás?</span><div class="nv-ops">${NV_NIVELES.map(([k, l]) => `<button type="button" class="nv-op${(NV.nivel || v.nivel) === k ? " on" : ""}" data-nv="nivel" data-k="${k}">${l}</button>`).join("")}</div></div>
      <p class="nv-err" id="nvErr"></p>
      <button class="nv-cta">Seguir</button>
    </form><p class="nv-chico">Tu mail: ${nvE(v.email)}</p></section>`;
}
/* ---- 2. Notificaciones ---- */
function nvNotif() {
  const ios = estadoNotif() === "instalar";
  return `<section class="nv-box"><span class="nv-k">Paso 2 de 3</span><h1 class="nv-h">Activá las notificaciones</h1>
    <p class="nv-p">Así te llega la confirmación de tu clase, el recordatorio del día y todo lo importante.</p>
    ${ios ? `<ol class="nv-pasos"><li>Tocá <b>Compartir</b> <span aria-hidden="true">⬆︎</span> abajo en Safari.</li><li>Elegí <b>Agregar a inicio</b>.</li><li>Abrí la app desde el ícono nuevo y activá las notificaciones ahí.</li></ol>`
      : `<button class="nv-cta" data-nv="notif">Activar notificaciones</button>`}
    <p class="nv-err" id="nvErr"></p>
    <button class="nv-link" data-nv="notifDespues">${ios ? "Ahora no, sigo desde acá" : "Ahora no"}</button></section>`;
}
/* ---- 3. Elegir la primera clase ---- */
function nvOpciones(club) {
  const v = NV.d || {}, nivel = v.nivel, cupo = Number(NV.info.cupo) || 4, out = [];
  const desde = Date.now() + 3 * 3600e3;
  for (let i = 0; i < 15; i++) {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i); const f = nvISO(d), dow = d.getDay();
    if (dow === 0 || dow === 6) continue;
    Object.entries(NV.turnos).forEach(([k, t]) => {
      const [c, dia, hora] = k.split("|"); if (nvLugar(c) !== club || Number(dia) !== dow) return;
      if (t.punta || !nvNivelOk(t.nivel, nivel) || nvIni(f, hora) < desde) return;
      if (NV.susp[`${c}|${f}|${hora}`] || NV.susp[`${c}|${f}|*`]) return;
      const cp = NV.cupos[`${c}_${f}_${hora.replace(":", "")}`] || {};
      const lib = cupo - (t.n || 0) + (cp.aus || 0) - (cp.rec || 0); if (lib < 1) return;
      out.push({ club: c, fecha: f, hora, dia: dow, nivel: t.nivel || "", libres: lib });
    });
  }
  return out.sort((x, y) => (x.fecha + x.hora).localeCompare(y.fecha + y.hora));
}
function nvElegir() {
  const v = NV.d || {}; const club = NV.club || (v.reserva && v.reserva.club) || "";
  const aviso = v.estado === "sin_lugar" ? `<p class="nv-alerta">${nvE(v.error || "Gabriel no puede ese horario")}. Elegí otro, porfa.</p>` : v.estado === "no_fue" ? `<p class="nv-alerta">No pasa nada: elegí otro día para tu primera clase.</p>` : "";
  let lista = "";
  if (club) {
    const ops = nvOpciones(club); const dias = [...new Set(ops.map(o => o.fecha))];
    const dia = dias.includes(NV.dia) ? NV.dia : dias[0];
    lista = ops.length ? `<div class="nv-dias">${dias.map(f => { const d = nvFecha(f); return `<button class="nv-dia${f === dia ? " on" : ""}" data-nv="dia" data-f="${f}"><span>${["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][d.getDay()]}</span><b>${d.getDate()}</b></button>`; }).join("")}</div>
      <div class="nv-horas">${ops.filter(o => o.fecha === dia).map(o => `<button class="nv-hora" data-nv="reservar" data-f="${o.fecha}" data-h="${o.hora}" data-c="${o.club}"><b>${o.hora}</b><span>${o.libres === 1 ? "1 lugar" : o.libres + " lugares"}</span></button>`).join("")}</div>`
      : `<p class="nv-p">En ${NV_CLUB[club]} no hay lugar para tu nivel en las próximas dos semanas. Probá en el otro club o escribile a Gabriel.</p>`;
  }
  return `<section class="nv-box"><span class="nv-k">Paso 3 de 3</span><h1 class="nv-h">Elegí tu primera clase</h1>${aviso}
    <p class="nv-p">Si no te gusta, <b>no pagás</b>. Elegí un horario y Gabriel te lo confirma.</p>
    <div class="nv-clubs">${["JUMP", "ESPACIO"].map(c => `<button class="nv-club${club === c ? " on" : ""}" data-nv="club" data-c="${c}"><b>${NV_CLUB[c]}</b></button>`).join("")}</div>
    ${lista}</section>`;
}
/* ---- Reservada: su primera clase ---- */
function nvReservada() {
  const v = NV.d, r = v.reserva, conf = v.estado === "reservada";
  const falta = nvIni(r.fecha, r.hora) - Date.now(); const puede = falta > 3 * 3600e3;
  return `<section class="nv-clase"><span class="nv-k">${conf ? "Tu primera clase · confirmada ✓" : "Pedido enviado · Gabriel te confirma"}</span>
    <h1 class="nv-cuando">${nvDiaTxt(r.fecha)}<br><span>${r.hora}</span></h1>
    <p class="nv-donde">${NV_CLUB[r.club] || r.club}</p>
    <p class="nv-p">${conf ? "Te esperamos. Traé ropa cómoda y agua; las paletas, si no tenés, las conseguimos." : "Gabriel revisa el grupo y te confirma. Te llega una notificación apenas lo haga."}</p>
    <p class="nv-oferta chico">Si no te gusta, <b>no pagás</b>.</p></section>
    ${puede ? `<button class="nv-link" data-nv="cancelar">No puedo ir: elegir otro día</button>` : ""}
    ${nvWA("") ? `<a class="nv-wa" href="${nvWA(`Hola Gabi! Soy ${v.nombre}. Me anoté para la primera clase del ${nvDiaTxt(r.fecha)} a las ${r.hora}.`)}" target="_blank" rel="noopener">¿Dudas? Escribile a Gabriel</a>` : ""}`;
}
/* ---- Después de la clase ---- */
function nvPregunta() {
  const r = NV.d.reserva;
  return `<section class="nv-box"><span class="nv-k">${nvDiaTxt(r.fecha)} · ${r.hora}</span><h1 class="nv-h">¿Qué te pareció?</h1>
    <div class="nv-resp">
      <button class="nv-cta" data-nv="resp" data-r="sigue">Me gustó, quiero seguir</button>
      <button class="nv-cta sec" data-nv="resp" data-r="no_sigue">No es para mí</button>
      <button class="nv-link" data-nv="resp" data-r="no_fue">No pude ir</button>
    </div>
    <p class="nv-chico">Si no es para vos, no pagás nada.</p></section>`;
}
/* ---- Sigue: elegir horario fijo y ver lo que paga ---- */
function nvFijos(club) {
  const v = NV.d || {}, cupo = Number(NV.info.cupo) || 4, out = [];
  Object.entries(NV.turnos).forEach(([k, t]) => { const [c, dia, hora] = k.split("|"); if (nvLugar(c) !== club || t.punta || (t.n || 0) >= cupo || !nvNivelOk(t.nivel, v.nivel)) return; out.push({ club: c, dia: Number(dia), hora, nivel: t.nivel || "", libres: cupo - (t.n || 0) }); });
  return out.sort((x, y) => x.dia - y.dia || x.hora.localeCompare(y.hora));
}
function nvFijo() {
  const v = NV.d; const club = nvLugar(NV.club || (v.reserva && v.reserva.club) || "JUMP");
  const ops = nvFijos(club); const sel = NV.sel.filter(s => nvLugar(s.club) === club);
  const plan = sel.length ? planNuevo({ horarios: sel, primera: v.reserva && v.reserva.fecha, precio: nvPrecio(), promo: nvPromo(), hoy: nvISO(new Date()) }) : null;
  return `<section class="nv-box"><span class="nv-k">¡Genial!</span><h1 class="nv-h">Elegí tu horario fijo</h1>
    <p class="nv-p">Podés elegir uno o más días por semana.</p>
    <div class="nv-clubs">${["JUMP", "ESPACIO"].map(c => `<button class="nv-club${club === c ? " on" : ""}" data-nv="clubFijo" data-c="${c}"><b>${NV_CLUB[c]}</b></button>`).join("")}</div>
    ${ops.length ? `<div class="nv-fijos">${ops.map(o => { const on = sel.some(s => s.dia === o.dia && s.hora === o.hora); return `<button class="nv-fijo${on ? " on" : ""}" data-nv="fijo" data-d="${o.dia}" data-h="${o.hora}" data-c="${o.club}" data-n="${nvE(o.nivel)}"><b>${["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"][o.dia]}</b><span>${o.hora}</span><small>${o.libres === 1 ? "1 lugar" : o.libres + " lugares"}</small></button>`; }).join("")}</div>`
      : `<p class="nv-p">En ${NV_CLUB[club]} no hay horarios fijos libres para tu nivel. Probá el otro club o escribile a Gabriel.</p>`}
    ${plan ? `<div class="nv-plan"><span class="nv-k">Lo que pagás</span><div class="nv-monto">${nvPlata(plan.monto)}</div><p>${nvE(plan.detalle)}</p><p class="nv-chico">Se paga del 1 al 14 de cada mes, por transferencia desde la app. Si faltás avisando con 24 h, recuperás la clase en las 2 semanas siguientes.</p></div>
      <button class="nv-cta" data-nv="confirmarFijo">Confirmar y pasar a pagar</button>` : ""}
    <p class="nv-err" id="nvErr"></p>
    <button class="nv-link" data-nv="volverPregunta">Volver</button></section>`;
}
function nvArmando() {
  return `<section class="nv-box"><span class="nv-k">Casi listo</span><h1 class="nv-h">Armando tu ficha</h1>
    <p class="nv-p">En unos minutos se te abre la app de alumno con el botón para <b>pagar tu primer mes</b>. Te avisamos con una notificación.</p>
    <div class="nv-spinner" aria-hidden="true"></div></section>`;
}
function nvGracias() {
  return `<section class="nv-box"><h1 class="nv-h">¡Gracias por venir!</h1>
    <p class="nv-p">No pagás nada. Si más adelante te dan ganas de volver, te vamos a avisar las promos por acá.</p>
    <button class="nv-link" data-nv="resp" data-r="sigue">Cambié de idea: quiero seguir</button></section>`;
}
function nvContacto() {
  const w = nvWA(`Hola Gabi! Soy ${NV.d.nombre}. Me anoté desde la página y quiero coordinar una clase.`);
  return `<section class="nv-box"><h1 class="nv-h">Hablemos</h1><p class="nv-p">Para elegir otra clase, escribile a Gabriel y lo coordinan.</p>${w ? `<a class="nv-cta" href="${w}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ""}</section>`;
}

/* ---- Cálculo del primer mes (igual que scripts/landing.mjs) ----
   Paga la primera clase + las clases fijas que le quedan del mes desde su primer día fijo.
   Si le quedan 2 o menos (empieza muy a fin de mes), se junta con el mes siguiente.
   Promo (si Gabriel la cargó): precio por clase del primer pago. */
function planNuevo({ horarios, primera, precio, promo, hoy }) {
  const p = promo > 0 ? promo : precio; const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const dias = horarios.map(h => Number(h.dia));
  const d0 = new Date(`${hoy}T12:00:00`); d0.setDate(d0.getDate() + 1); while (!dias.includes(d0.getDay())) d0.setDate(d0.getDate() + 1);
  const ini = iso(d0), m = ini.slice(0, 7);
  const cuenta = (desde, hasta) => { let n = 0; const d = new Date(`${desde}T12:00:00`), h = new Date(`${hasta}T12:00:00`); for (; d <= h; d.setDate(d.getDate() + 1)) n += dias.filter(x => x === d.getDay()).length; return n; };
  const finMes = k => { const [y, mm] = k.split("-").map(Number); return iso(new Date(y, mm, 0, 12)); };
  const sig = (() => { const [y, mm] = m.split("-").map(Number); return iso(new Date(y, mm, 1, 12)).slice(0, 7); })();
  const quedan = cuenta(ini, finMes(m)); const dm = f => { const d = new Date(`${f}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const mesN = k => MESES[Number(k.slice(5, 7)) - 1];
  const pri = primera ? 1 : 0; const pTxt = primera ? `tu primera clase (${dm(primera)}) + ` : "";
  if (quedan <= 2) {
    const n = quedan + cuenta(`${sig}-01`, finMes(sig)) + pri;
    return { ini, mes: sig, modo: "sig", monto: n * p, clases: n, precio: p,
      detalle: `${pTxt}${quedan ? `${quedan} de ${mesN(m)} + ` : ""}${n - pri - quedan} de ${mesN(sig)} = ${n} clases × ${nvPlata(p)}${promo > 0 ? " (promo)" : ""}. Empezás el ${dm(ini)}.`,
      pagos: { [m]: { pagado: true, monto: 0, ajuste: 0, nota: `Empieza el ${dm(ini)}: estas clases se pagan con ${mesN(sig)}` }, [sig]: { ajuste: n * p, nota: `Primer mes: ${pTxt}${n - pri} clases${promo > 0 ? " · promo" : ""}` } } };
  }
  const n = quedan + pri;
  return { ini, mes: m, modo: "este", monto: n * p, clases: n, precio: p,
    detalle: `${pTxt}${quedan} clases desde el ${dm(ini)} = ${n} clases × ${nvPlata(p)}${promo > 0 ? " (promo)" : ""}.`,
    pagos: { [m]: { ajuste: n * p, nota: `Primer mes: ${pTxt}${quedan} clases desde el ${dm(ini)}${promo > 0 ? " · promo" : ""}` } } };
}

/* ---- Acciones ---- */
async function nvGuardar(datos) { await fdb.doc("nuevos/" + NV.u.uid).set({ ...datos, actualizado: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); }
document.addEventListener("submit", async e => {
  if (e.target.id !== "nvForm") return; e.preventDefault();
  const nom = document.getElementById("nvNom").value.trim(), tel = document.getElementById("nvTel").value.trim(), nivel = NV.nivel || (NV.d && NV.d.nivel), err = document.getElementById("nvErr");
  if (nom.length < 3) { err.textContent = "Escribí tu nombre y apellido."; return; }
  if (tel.replace(/\D/g, "").length < 8) { err.textContent = "Revisá tu WhatsApp: con código de área."; return; }
  if (!nivel) { err.textContent = "Elegí cómo jugás."; return; }
  try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); await nvGuardar({ nombre: nom.slice(0, 60), tel: tel.slice(0, 20), nivel }); } catch (x) { console.error(x); err.textContent = "No se pudo guardar. Probá de nuevo."; }
});
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-nv]"); if (!b || !NV.u) return; const a = b.dataset.nv; const err = () => document.getElementById("nvErr");
  if (a === "salir") { salir(); return; }
  if (a === "nivel") { NV.nivel = b.dataset.k; document.querySelectorAll(".nv-op").forEach(x => x.classList.toggle("on", x === b)); return; }
  if (a === "notif") { b.disabled = true; b.textContent = "Activando…"; try { await activarNotificaciones({ rol: "nuevo" }); try { localStorage.setItem("nvNotif_" + NV.u.uid, "1"); } catch (x) {} nvPintar(); } catch (x) { console.error(x); b.disabled = false; b.textContent = "Activar notificaciones"; if (err()) err().textContent = x && x.code === "denegado" ? "Las bloqueaste. Podés activarlas después desde la configuración del celu." : "No se pudieron activar. Podés seguir igual."; } return; }
  if (a === "notifDespues") { NV.saltarNotif = true; nvPintar(); return; }
  if (a === "club") { NV.club = b.dataset.c; NV.dia = null; nvPintar(); return; }
  if (a === "dia") { NV.dia = b.dataset.f; nvPintar(); return; }
  if (a === "reservar") {
    if (NV.enviando) return; const v = NV.d; if ((v.reservas || 0) >= NV_MAX_RESERVAS) { nvPintar(); return; }
    const f = b.dataset.f, h = b.dataset.h, c = b.dataset.c; const t = NV.turnos[`${c}|${nvFecha(f).getDay()}|${h}`] || {};
    if (!confirm(`¿Pedís tu primera clase el ${nvDiaTxt(f)} a las ${h} en ${NV_CLUB[c]}? Gabriel te la confirma.`)) return;
    NV.enviando = true;
    // Es un pedido: Gabriel lo confirma. "reservas" (clases confirmadas) lo suma Gabriel al confirmar, no acá.
    try { await nvGuardar({ estado: "pendiente", reserva: { club: c, fecha: f, hora: h, hhmm: h.replace(":", ""), dia: nvFecha(f).getDay(), nivel: t.nivel || "" }, respuesta: firebase.firestore.FieldValue.delete(), error: firebase.firestore.FieldValue.delete() }); avisarAlInstanteNv(); }
    catch (x) { console.error(x); alert("No se pudo reservar. Probá de nuevo."); } finally { NV.enviando = false; } return;
  }
  if (a === "cancelar") { if (!confirm("¿Cancelás esta clase? Vas a poder elegir otro día.")) return; try { await nvGuardar({ estado: "cancelada" }); } catch (x) { console.error(x); } return; }
  if (a === "resp") { const r = b.dataset.r;
    if (r === "no_sigue" && !confirm("¿Seguro? No pagás nada y te avisamos las promos más adelante.")) return;
    try { await nvGuardar(r === "sigue" ? { respuesta: "sigue", estado: NV.d.estado === "no_sigue" ? "reservada" : NV.d.estado } : { respuesta: r, estado: r }); } catch (x) { console.error(x); } return; }
  if (a === "clubFijo") { NV.club = b.dataset.c; NV.sel = []; nvPintar(); return; }
  if (a === "fijo") { const d = Number(b.dataset.d), h = b.dataset.h, c = b.dataset.c; const i = NV.sel.findIndex(s => s.dia === d && s.hora === h && s.club === c);
    if (i >= 0) NV.sel.splice(i, 1); else NV.sel.push({ dia: d, hora: h, club: c, nivel: b.dataset.n || "" }); nvPintar(); return; }
  if (a === "volverPregunta") { try { await nvGuardar({ respuesta: firebase.firestore.FieldValue.delete() }); } catch (x) {} return; }
  if (a === "confirmarFijo") {
    const club = NV.club || (NV.d.reserva && NV.d.reserva.club); const sel = NV.sel.filter(s => nvLugar(s.club) === club); if (!sel.length) return;
    b.disabled = true; b.textContent = "Un segundo…";
    try { await nvGuardar({ estado: "sigue", respuesta: "sigue", horarios: sel }); avisarAlInstanteNv(); }
    catch (x) { console.error(x); b.disabled = false; b.textContent = "Confirmar y pasar a pagar"; if (err()) err().textContent = "No se pudo guardar. Probá de nuevo."; } return;
  }
});
// Despierta el proceso automático (si está el aviso al instante configurado). Si no, igual corre cada 10 minutos.
function avisarAlInstanteNv() { try { if (typeof avisarAlInstante === "function") avisarAlInstante(); } catch (e) {} }
