// Reglas de las clases para recuperar y de los turnos. Las usa notificar.mjs (y se pueden probar sin Firebase).
// Las fechas son textos "AAAA-MM-DD" en hora de Córdoba.

const pad = n => String(n).padStart(2, "0");
export const fechaISO = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
export const partes = f => f.split("-").map(Number);
export const sumarDias = (f, n) => { const [y, m, d] = partes(f); return fechaISO(y, m, d + n); };
export const diaSemana = f => { const [y, m, d] = partes(f); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

// Cada clase se recupera en las 2 semanas siguientes a la falta: vence el viernes de la segunda semana después.
// Las clases son de lunes a viernes: habil() lleva al viernes anterior una fecha que caiga sábado o domingo.
export function habil(f) { while ([0, 6].includes(diaSemana(f))) f = sumarDias(f, -1); return f; }
// Arranque: lo que se debe de antes de noviembre vale hasta el 30/11 (igual que en app.js).
const REC_INI = { corte: "2026-11-01", vence: "2026-11-30", desde: "2026-10-16", hasta: "2026-11-21" };
const recIni = k => (k >= REC_INI.desde && k < REC_INI.hasta) ? REC_INI.vence : k;
export function venceDe(f) { if (f < REC_INI.corte) return REC_INI.vence; return sumarDias(f, 18 - ((diaSemana(f) + 6) % 7)); }

// Ordena las clases para recuperar según cuándo vencen.
// a.recuperar = cuántas tiene (lo que manda). a.recVence = {"AAAA-MM-DD": cantidad}.
// pend = fechas de faltas avisadas por la app que todavía no están en recVence (ya sumadas en "recuperar").
// Devuelve { recVence, recuperar } solo con las vigentes (las vencidas se pierden).
// Alumnos con paquete de clases (a.paquete.clases > 0): no recuperan; si faltan, no se les descuenta del paquete.
export const esPaquete = a => !!(a && a.paquete && Number(a.paquete.clases) > 0);
export function normalizar(a, hoy, pend = []) {
  if (esPaquete(a)) return { recVence: {}, recuperar: 0 };
  const tot = Math.max(0, Number(a.recuperar) || 0); const m = {};
  Object.entries(a.recVence || {}).forEach(([k, n]) => { n = Number(n) || 0; if (n > 0) { k = recIni(habil(k)); m[k] = (m[k] || 0) + n; } });
  // pend: fechas de faltas (vencen a las 2 semanas) o {vence} de recuperaciones canceladas a tiempo (conservan su vencimiento).
  pend.forEach(f => { const k = typeof f === "string" ? venceDe(f) : f.vence; m[k] = (m[k] || 0) + 1; });
  const sum = Object.values(m).reduce((s, n) => s + n, 0);
  if (tot > sum) { const k = venceDe(hoy); m[k] = (m[k] || 0) + tot - sum; }
  else if (tot < sum) { let r = sum - tot; for (const k of Object.keys(m).sort()) { const q = Math.min(r, m[k]); m[k] -= q; r -= q; if (!m[k]) delete m[k]; if (!r) break; } }
  const out = {}; Object.keys(m).filter(k => k >= hoy).sort().forEach(k => { out[k] = m[k]; });
  return { recVence: out, recuperar: Object.values(out).reduce((s, n) => s + n, 0) };
}
// ¿Es un horario fijo del alumno? (si avisó y reservó ahí, "volvió"; si no, canceló una recuperación)
export const esFijo = (a, club, f, hora) => (a.horarios || []).some(h => Number(h.dia) === diaSemana(f) && h.hora === hora && clubH(a, h) === club);
export const igualRec = (a, b) => (Number(a.recuperar) || 0) === b.recuperar && JSON.stringify(Object.fromEntries(Object.entries(a.recVence || {}).filter(([, n]) => n > 0).sort())) === JSON.stringify(b.recVence);

export const catNorm = c => String(c || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^iniciales$/, "inicial").replace(/^nino$/, "ninos");
// Un horario puede tener una o varias categorías ("sexta,séptima"). Igual que en app.js.
export const nivelesDe = n => String(n || "").split(",").map(catNorm).filter(Boolean);
export const nivelCoincide = (n, cats) => nivelesDe(n).some(c => cats.has(c));
// Categorías con las que puede recuperar: la suya. Si todavía no tiene, las de sus horarios.
export function catsDe(a) { const s = new Set(nivelesDe(a.categoria)); if (!s.size) (a.horarios || []).forEach(h => nivelesDe(h.nivel).forEach(c => s.add(c))); return s; }
export const clubH = (a, h) => (h && h.club) || a.club || "JUMP";
export const clubsDe = a => { const s = new Set((a.horarios || []).map(h => clubH(a, h))); if (!s.size && a.club) s.add(a.club); return s; };
// Dónde puede recuperar: sus clubes; Espacio y "Espacio · Esteban" (ESPACIO_E) son el mismo lugar.
export const lugaresDe = a => { const s = new Set(clubsDe(a)); if (s.has("ESPACIO") || s.has("ESPACIO_E")) { s.add("ESPACIO"); s.add("ESPACIO_E"); } return s; };
export const hhmm = h => String(h || "").replace(":", "");
export const masUnaHora = h => { const [hh, mm] = h.split(":").map(Number); return hh >= 23 ? null : `${pad(hh + 1)}:${pad(mm)}`; };

// Clases de un alumno en una fecha (fijas + recuperaciones reservadas), sin las que avisó que no va.
export function clasesDelDia(a, f, avisos) {
  const dow = diaSemana(f); const mios = avisos.filter(v => v.alumnoId === a.id && v.fecha === f);
  const tiene = (tipo, hora) => mios.some(v => v.tipo === tipo && v.hora === hora);
  if (a.inicio && a.inicio > f) return [];
  const out = (a.horarios || []).filter(h => Number(h.dia) === dow && !(h.desde && h.desde > f)).map(h => ({ hora: h.hora, club: clubH(a, h), tipo: "fija" }));
  mios.filter(v => v.tipo === "recupera" && !out.some(c => c.hora === v.hora)).forEach(v => out.push({ hora: v.hora, club: v.club, tipo: "recupera" }));
  // Avisó que no va (y no volvió atrás) → no cuenta.
  return out.filter(c => !(tiene("ausencia", c.hora) && !(c.tipo === "fija" && tiene("recupera", c.hora))));
}

// Lugares libres en un turno de una fecha. turnos = publico/turnos.t ; cupos = {id: {aus, rec}}.
export function libres(turnos, cupos, cupo, club, f, hora) {
  const t = turnos[`${club}|${diaSemana(f)}|${hora}`]; if (!t) return 0;
  const c = cupos[`${club}_${f}_${hhmm(hora)}`] || {};
  return cupo - (t.n || 0) + (c.aus || 0) - (c.rec || 0);
}

export const puntaAbierta = (cupos, club, f, hora) => { const c = cupos[`${club}_${f}_${hhmm(hora)}`] || {}; return (c.rec || 0) - (c.aus || 0) > 0; };
// Turnos de ese día donde el alumno puede recuperar: sus clubes, su categoría, con lugar, que no sean los suyos.
export function opcionesDelDia(a, f, turnos, cupos, cupo, avisos, desdeMs) {
  const dow = diaSemana(f); const cats = catsDe(a); const cl = lugaresDe(a);
  const mios = new Set((a.horarios || []).map(h => `${clubH(a, h)}|${h.dia}|${h.hora}`));
  const out = [];
  Object.entries(turnos).forEach(([k, t]) => {
    const [club, dia, hora] = k.split("|");
    if (!cl.has(club) || Number(dia) !== dow || mios.has(k)) return;
    if (cats.size && !nivelCoincide(t.nivel, cats)) return;
    if (new Date(`${f}T${hora}:00-03:00`).getTime() < desdeMs) return;
    if (avisos.some(v => v.alumnoId === a.id && v.tipo === "recupera" && v.fecha === f && v.hora === hora)) return;
    // Turno vacío en la punta del día: los avisos no lo ofrecen (en la app aparece solo como último recurso), salvo que alguien ya reservó ahí ese día.
    if (t.punta && !puntaAbierta(cupos, club, f, hora)) return;
    const n = libres(turnos, cupos, cupo, club, f, hora); if (n > 0) out.push({ club, hora, libres: n });
  });
  return out.sort((x, y) => x.hora.localeCompare(y.hora));
}
