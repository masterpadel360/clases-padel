// Gente nueva que se anota sola desde la página (clases-padel.web.app). Lo corre notificar.mjs cada 10 minutos.
// nuevos/{uid} (lo escribe la persona) → acá se confirma el lugar, se avisa a Gabriel, se mandan los recordatorios,
// se pregunta "¿Qué te pareció?" y, si sigue, se crea el alumno con su primer mes para que pague desde la app.
// El cálculo del primer mes (planNuevo) está igual en nuevo.js: si se cambia uno, cambiar el otro.
import { libres, hhmm } from "./logica.mjs";

const CLUB = { JUMP: "Jump", ESPACIO: "Espacio La 10", ESPACIO_E: "Espacio La 10" };
const DE_ESTEBAN = ["JUMP", "ESPACIO_E"];
const DIAS_PL = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const plata = n => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
const inicio = r => new Date(`${r.fecha}T${r.hora}:00-03:00`).getTime();
const ms = t => (t && typeof t.toMillis === "function" ? t.toMillis() : 0);

export function planNuevo({ horarios, primera, precio, promo, hoy }) {
  const p = promo > 0 ? promo : precio; const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const dias = horarios.map(h => Number(h.dia));
  const d0 = new Date(`${hoy}T12:00:00`); d0.setDate(d0.getDate() + 1); while (!dias.includes(d0.getDay())) d0.setDate(d0.getDate() + 1);
  const ini = iso(d0), m = ini.slice(0, 7);
  const cuenta = (desde, hasta) => { let n = 0; const d = new Date(`${desde}T12:00:00`), h = new Date(`${hasta}T12:00:00`); for (; d <= h; d.setDate(d.getDate() + 1)) n += dias.filter(x => x === d.getDay()).length; return n; };
  const finMes = k => { const [y, mm] = k.split("-").map(Number); return iso(new Date(y, mm, 0, 12)); };
  const sig = (() => { const [y, mm] = m.split("-").map(Number); return iso(new Date(y, mm, 1, 12)).slice(0, 7); })();
  const quedan = cuenta(ini, finMes(m)); const dm = f => { const d = new Date(`${f}T12:00:00`); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const mesN = k => MESES[Number(k.slice(5, 7)) - 1];
  const pri = primera ? 1 : 0; const pTxt = primera ? `tu primera clase (${dm(primera)}) + ` : "";
  if (quedan <= 2) {
    const n = quedan + cuenta(`${sig}-01`, finMes(sig)) + pri;
    return { ini, mes: sig, modo: "sig", monto: n * p, clases: n, precio: p,
      detalle: `${pTxt}${quedan ? `${quedan} de ${mesN(m)} + ` : ""}${n - pri - quedan} de ${mesN(sig)} = ${n} clases × ${plata(p)}${promo > 0 ? " (promo)" : ""}. Empezás el ${dm(ini)}.`,
      pagos: { [m]: { pagado: true, monto: 0, ajuste: 0, nota: `Empieza el ${dm(ini)}: estas clases se pagan con ${mesN(sig)}` }, [sig]: { ajuste: n * p, nota: `Primer mes: ${pTxt}${n - pri} clases${promo > 0 ? " · promo" : ""}` } } };
  }
  const n = quedan + pri;
  return { ini, mes: m, modo: "este", monto: n * p, clases: n, precio: p,
    detalle: `${pTxt}${quedan} clases desde el ${dm(ini)} = ${n} clases × ${plata(p)}${promo > 0 ? " (promo)" : ""}.`,
    pagos: { [m]: { ajuste: n * p, nota: `Primer mes: ${pTxt}${quedan} clases desde el ${dm(ini)}${promo > 0 ? " · promo" : ""}` } } };
}

export async function correrLanding({ db, admin, enviar, tokens, staff, profes, hoy, ahora, fechaTxt, primerNombre }) {
  const FV = admin.firestore.FieldValue; const ahoraMs = ahora.getTime();
  const docs = (await db.collection("nuevos").where("estado", "in", ["pendiente", "reservada", "sin_lugar", "cancelada", "no_fue", "no_sigue", "sigue"]).get()).docs;
  const promos = (await db.collection("promos").where("notificado", "==", false).get()).docs;
  if (!docs.length && !promos.length) return;
  const turnos = ((await db.doc("publico/turnos").get()).data() || {}).t || {};
  const info = (await db.doc("publico/info").get()).data() || {};
  const susp = ((await db.doc("publico/suspendidas").get()).data() || {}).t || {};
  const cupo = Number(info.cupo) || 4;
  const precio = Number(info.precioLanding) > 0 ? Number(info.precioLanding) : 25000, promo = Number(info.promoLanding) > 0 ? Number(info.promoLanding) : 0;
  const yaEnviado = async id => (await db.doc("recordatorios/" + id).get()).exists;
  const marcar = id => db.doc("recordatorios/" + id).set({ enviado: FV.serverTimestamp() });
  const aStaff = async (msg, club) => { for (const uid of staff) await enviar(uid, msg); if (DE_ESTEBAN.includes(club)) for (const uid of profes) await enviar(uid, msg); };
  const una = async (id, fn) => { if (await yaEnviado(id)) return; await fn(); await marcar(id); };
  const lead = (uid, datos) => db.doc("interesados/" + uid).set({ ...datos, actualizado: FV.serverTimestamp() }, { merge: true });
  const cuando = r => `${fechaTxt(r.fecha)} a las ${r.hora} · ${CLUB[r.club] || r.club}`;

  for (const d of docs) {
    const uid = d.id; const v = d.data(); const nom = primerNombre(v.nombre) || "Alguien"; const r = v.reserva;
    try {
      // 1) Pidió su primera clase: es una solicitud. Se le avisa a Gabriel, que la confirma (o no) desde el panel.
      //    Si el horario ya pasó sin que la confirme, se le pide a la persona que elija otro.
      if (v.estado === "pendiente" && r) {
        if (inicio(r) < ahoraMs) { await d.ref.update({ estado: "sin_lugar", error: "Ese horario ya pasó. Elegí otro, porfa." }); await enviar(uid, { title: "Elegí otro horario", body: `${nom}, no llegamos a confirmar tu primera clase. Entrá a la app y elegí otro día.`, tag: "nuevo-" + uid }); continue; }
        await una(`nv_${uid}_pide_${r.fecha}_${hhmm(r.hora)}`, async () => {
          await lead(uid, { nombre: v.nombre || "", tel: v.tel || "", email: v.email || "", club: r.club, estado: "prueba", origen: "Página (primera clase)", nota: `Pide su primera clase: ${fechaTxt(r.fecha)} ${r.hora} · ${CLUB[r.club]} · nivel ${v.nivel || "?"}. Confirmala en Inicio.`, uid, alta: hoy });
          for (const s of staff) await enviar(s, { title: `📝 ${v.nombre} pide su primera clase`, body: `${cuando(r)} · nivel ${v.nivel || "?"}. Entrá a la app para confirmarla.`, tag: "nuevo-" + uid });
          await enviar(uid, { title: "Recibimos tu pedido 🎾", body: `${nom}, Gabriel te confirma tu primera clase (${cuando(r)}) y te avisamos acá.`, tag: "nuevo-" + uid });
          console.log(`Página: pedido de primera clase ${uid} ${r.fecha} ${r.hora}`);
        });
        continue;
      }
      // 1b) Gabriel no puede ese horario: avisarle para que elija otro (una vez por pedido).
      if (v.estado === "sin_lugar" && r) {
        await una(`nv_${uid}_nopuede_${r.fecha}_${hhmm(r.hora)}`, () => enviar(uid, { title: "Elegí otro horario para tu primera clase", body: `${nom}, ${v.error || "Gabriel no puede ese horario"}. Entrá a la app y elegí otro.`, tag: "nuevo-" + uid }));
        continue;
      }
      // 2) Canceló antes de la clase: liberar el lugar.
      if (v.estado === "cancelada") {
        const bt = db.batch();
        if (v.extraId) { const ex = (await db.doc("extras/" + v.extraId).get()).data();
          if (ex) { bt.delete(db.doc("extras/" + v.extraId)); if (inicio(ex) > ahoraMs) bt.set(db.doc(`cupos/${ex.club}_${ex.fecha}_${hhmm(ex.hora)}`), { rec: FV.increment(-1) }, { merge: true }); } }
        bt.update(d.ref, { estado: "datos", extraId: FV.delete(), reserva: FV.delete() });
        bt.set(db.doc("interesados/" + uid), { estado: "nuevo", nota: `Canceló su primera clase${r ? ` (${fechaTxt(r.fecha)} ${r.hora})` : ""}. Puede elegir otra.`, actualizado: FV.serverTimestamp() }, { merge: true });
        await bt.commit();
        if (v.extraId && r) await aStaff({ title: `${v.nombre} cambió su primera clase`, body: `Ya no va ${cuando(r)}. Va a elegir otro día.`, tag: "nuevo-" + uid }, r.club);
        continue;
      }
      // 3) Reservada: recordatorios y, después de la clase, "¿Qué te pareció?".
      if (v.estado === "reservada" && r && !v.respuesta) {
        // Gabriel la acaba de confirmar desde el panel: avisarle a la persona (y al profe si es en Jump).
        if (!v.avisado) {
          await enviar(uid, { title: "¡Tu primera clase está confirmada! 🎾", body: `${nom}, ${cuando(r)}. Si no te gusta, no pagás.`, tag: "nuevo-" + uid });
          if (DE_ESTEBAN.includes(r.club)) for (const p of profes) await enviar(p, { title: `🎾 Primera clase: ${v.nombre}`, body: `${cuando(r)} · nivel ${v.nivel || "?"} · viene a probar.`, tag: "nuevo-" + uid });
          await d.ref.update({ avisado: FV.serverTimestamp() });
        }
        const falta = (inicio(r) - ahoraMs) / 60000;
        if (falta > 1380 && falta <= 1560) await una(`nv_${uid}_${r.fecha}_${hhmm(r.hora)}_dia`, () => enviar(uid, { title: "Mañana es tu primera clase 🎾", body: `${nom}, mañana a las ${r.hora} en ${CLUB[r.club]}. Si no podés ir, entrá a la app y elegí otro día.`, tag: "nuevo-" + uid }));
        else if (falta > 0 && falta <= 180) await una(`nv_${uid}_${r.fecha}_${hhmm(r.hora)}_hoy`, () => enviar(uid, { title: "Hoy es tu primera clase 🎾", body: `${nom}, te esperamos a las ${r.hora} en ${CLUB[r.club]}. Traé ropa cómoda y agua.`, tag: "nuevo-" + uid }));
        else if (falta < -75 && !v.preguntado) {
          await enviar(uid, { title: "¿Qué te pareció la clase? 🎾", body: `${nom}, contanos en la app: si te gustó elegís tu horario; si no es para vos, no pagás nada.`, tag: "nuevo-" + uid });
          await d.ref.update({ preguntado: FV.serverTimestamp() });
        } else if (v.preguntado && !v.recordado && ahoraMs - ms(v.preguntado) > 24 * 3600e3) {
          await enviar(uid, { title: "¿Te gustó la clase?", body: `${nom}, todavía no nos contaste. Entrá a la app: un toque y listo.`, tag: "nuevo-" + uid });
          await d.ref.update({ recordado: FV.serverTimestamp() });
        } else if (v.recordado && ahoraMs - inicio(r) > 72 * 3600e3) {
          const L = (await db.doc("interesados/" + uid).get()).data() || {};
          if (L.estado === "prueba") await lead(uid, { estado: "sin_respuesta", nota: `Primera clase ${fechaTxt(r.fecha)} ${r.hora}: no contestó si le gustó.` });
        }
        continue;
      }
      // 4) Respuestas: no pudo ir / no es para mí.
      if (v.estado === "no_fue") { await una(`nv_${uid}_nofue_${v.reservas || 0}`, async () => { await lead(uid, { estado: "no_vino", nota: `No pudo ir a la primera clase${r ? ` (${fechaTxt(r.fecha)} ${r.hora})` : ""}.` }); await aStaff({ title: `${v.nombre} no pudo ir a la primera clase`, body: (v.reservas || 0) < 2 ? "Puede elegir otro día desde la app." : "Ya usó sus dos reservas: escribile vos.", tag: "nuevo-" + uid }, r && r.club); }); continue; }
      if (v.estado === "no_sigue") { await una(`nv_${uid}_nosigue`, async () => { await lead(uid, { estado: "no_siguio", nota: `Fue a la primera clase${r ? ` (${fechaTxt(r.fecha)})` : ""} y dijo que no es para ella/él. Para promos.` }); await aStaff({ title: `${v.nombre}: "no es para mí"`, body: "No paga nada. Quedó en Interesados para mandarle promos.", tag: "nuevo-" + uid }); }); continue; }
      // 5) Sigue: crear el alumno con su horario fijo y su primer mes (paga desde la app como todos).
      if (v.estado === "sigue" && !v.alumnoId) {
        const hs = (v.horarios || []).filter(h => { const t = turnos[`${h.club}|${h.dia}|${h.hora}`]; return t && !t.punta && (t.n || 0) < cupo; }).map(h => ({ dia: Number(h.dia), hora: h.hora, club: h.club, ...(h.nivel ? { nivel: h.nivel } : {}) }));
        if (!hs.length) { await d.ref.update({ estado: "sin_lugar_fijo" }); await enviar(uid, { title: "Ese horario se llenó", body: `${nom}, entrá a la app y elegí otro horario fijo.`, tag: "nuevo-" + uid }); continue; }
        const plan = planNuevo({ horarios: hs, primera: r && r.fecha, precio, promo, hoy });
        const aRef = db.collection("alumnos").doc();
        const ok = await db.runTransaction(async tx => {
          const s = await tx.get(d.ref); const x = s.data(); if (!x || x.estado !== "sigue" || x.alumnoId) return false;
          const tk = await tx.get(db.doc("tokens/" + uid));
          tx.set(aRef, { nombre: x.nombre || "", tel: x.tel || "", email: x.email || "", club: hs[0].club, categoria: x.nivel || "", precioClase: precio, horarios: hs, activo: true, tipo: "Grupal",
            notas: `Se anotó solo desde la página. Primera clase: ${r ? `${fechaTxt(r.fecha)} ${r.hora}` : "-"}. Primer mes: ${plan.detalle}`,
            alta: hoy, inicio: plan.ini, inicioManual: true, pagos: plan.pagos, ...(promo > 0 ? { promo: { precioClase: promo, meses: 1, modo: plan.modo, hasta: plan.mes } } : {}),
            origen: "pagina", uid, google: true, recuperar: 0, recVence: {} });
          tx.set(db.doc("usuarios/" + uid), { rol: "alumno", alumnoId: aRef.id, nombre: x.nombre || "", email: x.email || "", origen: "pagina", creado: FV.serverTimestamp() });
          if (tk.exists) tx.update(tk.ref, { rol: "alumno", alumnoId: aRef.id });
          tx.update(d.ref, { estado: "alumno", alumnoId: aRef.id });
          tx.set(db.doc("interesados/" + uid), { estado: "alumno", ganado: hoy, alumnoId: aRef.id, actualizado: FV.serverTimestamp() }, { merge: true });
          return true;
        });
        if (!ok) continue;
        const htxt = hs.map(h => `${DIAS_PL[h.dia]} ${h.hora}`).join(" y ");
        await enviar(uid, { title: "¡Bienvenida/o a las clases! 🎾", body: `${nom}, ya podés pagar tu primer mes (${plata(plan.monto)}) desde la app: tocá Pagar y subí el comprobante.`, tag: "nuevo-" + uid });
        await aStaff({ title: `🎉 ${v.nombre} se suma`, body: `${htxt} · ${CLUB[hs[0].club]} · primer mes ${plata(plan.monto)}. Paga desde la app y te llega el aviso.`, tag: "nuevo-" + uid }, hs[0].club);
        console.log(`Página: nuevo alumno ${aRef.id} (${uid})`);
      }
    } catch (e) { console.log("Página", uid, e && e.message); }
  }

  // 6) Promos que manda Gabriel desde el panel a los interesados de la página.
  for (const p of promos) {
    const ok = await db.runTransaction(async tx => { const s = await tx.get(p.ref); if (!s.exists || s.data().notificado) return false; tx.update(p.ref, { notificado: true }); return true; });
    if (!ok) continue; const pr = p.data();
    const seg = { no_vino: ["no_vino", "sin_respuesta"], no_siguio: ["no_siguio"], todos: ["no_vino", "sin_respuesta", "no_siguio", "nuevo", "prueba"] }[pr.segmento] || [];
    const L = (await db.collection("interesados").where("estado", "in", seg).get()).docs.map(x => x.data()).filter(x => x.uid);
    let n = 0;
    for (const x of L) { const t = tokens[x.uid]; if (!t || t.rol !== "nuevo") continue; n += await enviar(x.uid, { title: pr.titulo || "Promo de clases de pádel 🎾", body: String(pr.cuerpo || "").replace(/\{nombre\}/g, primerNombre(x.nombre)), tag: "promo-" + p.id }) ? 1 : 0; }
    await p.ref.update({ enviados: n, enviado: FV.serverTimestamp() });
    console.log(`Promo ${p.id} (${pr.segmento}): ${n} enviadas`);
  }
}
