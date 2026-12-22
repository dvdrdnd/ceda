const PAIS = window.CEDA_PAIS || 'es';
const CLAVE = `ceda-${PAIS}-B-v1`;
const VACIO = '{"tarjetas":{},"examen":null,"nuevasHoy":{"dia":"","n":0},"historial":[]}';
let estado; try { estado = JSON.parse(localStorage.getItem(CLAVE) || VACIO); } catch (e) { estado = JSON.parse(VACIO); }
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) {} if (window.Cuentas) Cuentas.guardado(); };
const $ = s => document.querySelector(s);
const vista = $('#vista');
let banco, sesion = null;
const TAM_SESION = 20;
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const diasHastaExamen = () => estado.examen ? Math.ceil((new Date(estado.examen+'T00:00') - new Date(hoy()+'T00:00'))/86400000) : null;
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let T = TEXTOS.es;
const art = a => /^anexo/i.test(String(a)) ? esc(String(a)).replace(/^a/,'A') : `${esc(banco.cita||T.art)} ${esc(String(a))}`;
const cita = f => `${art(f.articulo)} ${T.de} <a href="${f.url}" target="_blank" rel="noopener">${esc(f.norma)}</a>`;
const LETRAS = 'ABCDE';
const barajar = a => { a = a.slice(); for (let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };

// Probabilidad de acertar cada pregunta ahora: memoria si ya se vio; si no, una estimación por tema.
function pAcierto(p) {
  const c = estado.tarjetas[p.id];
  const R = FSRS.retenibilidad(c);
  if (R != null) return R;
  const vistas = banco.preguntas.filter(q => q.tema === p.tema && estado.tarjetas[q.id]);
  if (!vistas.length) return 0.55;  // sin datos: alguien sin estudiar acierta algo más que al azar
  const acierto = vistas.reduce((a,q)=>a+(FSRS.retenibilidad(estado.tarjetas[q.id])||0),0)/vistas.length;
  return 0.5*acierto + 0.25;
}
// Simula exámenes de 30 preguntas y cuenta cuántos se aprueban (3 fallos o menos).
function probAprobar(n = 3000) {
  const ps = banco.preguntas.map(pAcierto), N = ps.length, E = Math.min(banco.examen.preguntas, N);
  let ok = 0;
  for (let k=0;k<n;k++){ let f=0; const usadas=new Set(); while (usadas.size<E){ usadas.add(Math.floor(Math.random()*N)); }
    for (const i of usadas){ if (Math.random()>ps[i]) f++; if (f>banco.examen.fallos_max) break; } if (f<=banco.examen.fallos_max) ok++; }
  return ok/n;
}
function pendientes() {
  const ahora = Date.now();
  return banco.preguntas.filter(p => estado.tarjetas[p.id] && estado.tarjetas[p.id].vence <= ahora)
    .sort((a,b)=>estado.tarjetas[a.id].vence-estado.tarjetas[b.id].vence);
}
function nuevasDisponibles() {
  if (estado.nuevasHoy.dia !== hoy()) estado.nuevasHoy = {dia: hoy(), n: 0};
  return Math.max(0, Premium.nuevasDia() - estado.nuevasHoy.n);
}

function inicio() {
  sesion = null; document.body.classList.remove('modo-examen');
  const N = banco.preguntas.length, vistas = Object.keys(estado.tarjetas).length, pend = pendientes().length;
  const nuevas = Math.min(nuevasDisponibles(), banco.preguntas.filter(p=>!estado.tarjetas[p.id]).length);
  const hayHoy = pend + nuevas > 0, dias = diasHastaExamen(), E = banco.examen;
  if (hayHoy) prepararRepaso();
  const prob = vistas >= 30 ? Math.round(probAprobar()*100) : null;
  const temas = Object.entries(banco.temas).map(([k,n]) => {
    const qs = banco.preguntas.filter(p=>p.tema===k), v = qs.filter(p=>estado.tarjetas[p.id]).length;
    const m = Math.round(qs.reduce((a,p)=>a+(FSRS.retenibilidad(estado.tarjetas[p.id])||0),0)/qs.length*100);
    return {n, total: qs.length, v, m}; });
  const tablaTemas = vistas
    ? `<table><thead><tr><th>${T.tema}</th><th class="num">${T.c_vistas}</th><th class="num">${T.dominio}</th></tr></thead><tbody>${temas.sort((x,y)=>x.m-y.m).map(t=>`<tr class="${t.v&&t.m<60?'flojo':''}"><td>${esc(t.n)}</td><td class="num">${t.v}/${t.total}</td><td class="num">${t.m} %</td></tr>`).join('')}</tbody></table><p class="nota">${T.orden}</p>`
    : `<details><summary>${T.ntemas(temas.length,N)}</summary><ul class="indice">${temas.map(t=>`<li><span>${esc(t.n)}</span><span class="num">${t.total}</span></li>`).join('')}</ul></details>`;
  const listo = bloqueListo(prob, vistas, N, dias);
  const reglas = E.dobles ? T.r_puntos(E, E.preguntas+E.dobles) : E.puntos_minimos ? T.r_aciertos(E) : T.r_fallos(E);
  vista.innerHTML = `
  <div class="dia">
    <span class="clave"><b>${hayHoy ? sesion.cola.length : 0}</b>${T.hoy}</span>
    <span><b>${vistas}</b>${T.vistas(vistas,N)}</span>
    ${prob!=null ? `<span><b>${prob} %</b>${T.aprob}</span>` : ''}
    ${dias!=null && dias>0 ? `<span><b>${dias}</b>${T.dias(dias)}</span>` : ''}
    ${racha() > 1 ? `<span><b>${racha()}</b>${T.racha}</span>` : ''}
  </div>
  ${hayHoy ? htmlPregunta(true) : `<p class="veredicto">${T.hecho}</p><p class="nota">${T.luego(!pend)}</p>`}
  ${listo}
  <section class="bloque">
    <h2>${T.simulacro}</h2>
    <p>${reglas} ${T.como}</p>
    ${prob==null ? `<p class="nota">${T.tras30}</p>` : ''}
    ${PAIS==='es' ? '<p class="nota">Practica también con los <a href="https://www.dgt.es/.galleries/enlaces/sede/permisos/test-examen.html" target="_blank" rel="noopener">tests oficiales de la DGT</a>.</p>' : ''}
    ${Premium.puedeSimulacro() ? `<button class="secundario" id="simulacro">${T.empezar}</button>` : `<p class="nota">${T.p_limite}</p>`}
  </section>
  <section class="bloque">
    <label for="fecha">${T.fecha}</label>
    <input type="date" id="fecha" value="${estado.examen||''}" min="${hoy()}">
    <p class="nota">${T.fecha_n}</p>
  </section>
  <section class="bloque"><h2>${T.temario}</h2>${tablaTemas}</section>${Premium.bloque()}${window.Cuentas ? Cuentas.html() : ''}${bloqueInstalar()}
  ${['es','cl','co','ar'].includes(PAIS) ? '<p class="nota bloque">¿Das clase en una autoescuela? Con <a href="https://ceda-clase.pages.dev/">Ceda en clase</a> proyectas un test y tus alumnos contestan desde el móvil.</p>' : ''}`;
  if (hayHoy) enlazarOpciones();
  const bs = $('#simulacro'); if (bs) bs.onclick = empezarSimulacro;
  Premium.enlazar();
  if (window.Cuentas) Cuentas.enlazar();
  const bi = $('#instalar'); if (bi) bi.onclick = async () => { if (!avisoInstalar) return; avisoInstalar.prompt(); await avisoInstalar.userChoice; avisoInstalar = null; $('#inst').hidden = true; };
  $('#fecha').onchange = e => { estado.examen = e.target.value || null; guardar(); inicio(); };
}

// Días seguidos estudiando (hoy cuenta si ya has respondido algo; si no, la racha sigue viva hasta medianoche).
function racha() {
  const dias = new Set(estado.historial.map(h => { const d = new Date(h[0]); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }));
  const d = new Date(); let n = 0;
  const clave = x => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
  if (!dias.has(clave(d))) d.setDate(d.getDate()-1);
  while (dias.has(clave(d))) { n++; d.setDate(d.getDate()-1); }
  return n;
}
// «¿Estoy listo?»: semáforo con tres condiciones y plan diario hasta la fecha del examen.
function bloqueListo(prob, vistas, N, dias) {
  const sims = estado.historial.filter(h => h[1] === 'simulacro').slice(-3);
  const ultimos2 = sims.slice(-2);
  const c = [
    [vistas >= Math.ceil(N*0.8), T.l_cubre(Math.round(vistas/N*100))],
    [prob != null && prob >= 85, prob == null ? T.l_prob_sin : T.l_prob(prob)],
    [ultimos2.length === 2 && ultimos2.every(h => h[2] === 1), T.l_sims(ultimos2.filter(h => h[2] === 1).length)],
  ];
  const ok = c.filter(x => x[0]).length;
  const color = ok === 3 ? 'verde' : ok >= 1 && prob != null && prob >= 60 ? 'ambar' : 'rojo';
  let plan = '';
  if (dias != null && dias > 0) {
    const sinVer = N - vistas, porDia = Math.ceil(sinVer / Math.max(1, dias - 2));  // dos últimos días, solo repaso y simulacros
    plan = sinVer > 0 ? `<p>${T.l_plan(porDia, dias)}</p>${porDia > Premium.nuevasDia() ? `<p class="nota">${T.l_plan_lim(Premium.nuevasDia())}</p>` : ''}`
                      : `<p>${T.l_plan_rep}</p>`;
  } else plan = `<p class="nota">${T.l_sin_fecha}</p>`;
  return `<section class="bloque listo listo-${color}"><h2><i class="luz" aria-hidden="true"></i>${T['l_'+color]}</h2>
    <ul class="criterios">${c.map(([b, t]) => `<li class="${b?'si':'no'}"><span aria-hidden="true">${b?'✓':'○'}</span> ${t}</li>`).join('')}</ul>${plan}</section>`;
}
function prepararRepaso() {
  const pend = pendientes().slice(0, TAM_SESION);
  const nuevas = barajar(banco.preguntas.filter(p=>!estado.tarjetas[p.id])).slice(0, Math.min(nuevasDisponibles(), TAM_SESION - pend.length));
  sesion = { modo:'repaso', cola: barajar([...pend, ...nuevas]), i:0, aciertos:0 };
}
// Simulacro con el mismo flujo que el examen real de la DGT: una pregunta por pantalla, opciones A/B/C en orden fijo,
// se puede ir y volver (Anterior, Siguiente o la rejilla de 30 números) y cambiar la respuesta hasta pulsar "Finalizar test".
function empezarSimulacro() {
  const E = banco.examen.preguntas;
  Premium.contarSimulacro();
  sesion = { modo:'examen', cola: barajar(banco.preguntas).slice(0, E), i:0, marcadas: Array(E).fill(null), corregido:false, fin: Date.now()+banco.examen.minutos*60000 };
  sesion.peso = sesion.cola.map((_,k) => k < (banco.examen.dobles||0) ? 2 : 1);  // en Chile, 3 preguntas valen doble
  if (banco.examen.dobles) { const orden = barajar(sesion.cola.map((p,k)=>k)); const c = orden.map(k=>sesion.cola[k]), w = orden.map(k=>sesion.peso[k]); sesion.cola = c; sesion.peso = w; }
  sesion.reloj = setInterval(() => { if (!sesion || sesion.corregido) return; const r = sesion.fin - Date.now(); if (r <= 0) return corregir(); const el = $('#reloj'); if (el) el.textContent = `${Math.ceil(r/60000)}`; }, 1000);
  pantallaExamen();
}
function pantallaExamen() {
  const s = sesion, p = s.cola[s.i], m = s.marcadas[s.i], fin = s.corregido;
  const estadoNum = k => fin ? (s.marcadas[k] === s.cola[k].correcta ? 'n-ok' : 'n-mal') : (s.marcadas[k] != null ? 'n-si' : '');
  document.body.classList.add('modo-examen');
  vista.innerHTML = `
  <div class="ex-cab"><span>${esc(banco.examen.titulo || T.titulo_ex)}</span>${fin ? `<span class="${s.apto?'txt-ok':'txt-mal'}">${s.apto?T.apto:T.noapto} · ${banco.examen.dobles ? T.puntos(s.puntos, s.peso.reduce((a,b)=>a+b,0), banco.examen.puntos_minimos) : banco.examen.puntos_minimos ? T.aciertos(s.puntos, s.cola.length, banco.examen.puntos_minimos) : T.fallos(s.fallos)}</span>` : `<span>${T.tiempo} <b id="reloj">${Math.ceil((s.fin-Date.now())/60000)}</b> min <button class="enlace" id="abandonar">${T.salir}</button></span>`}</div>
  <div class="ex-cuerpo">
    ${p.imagen ? `<figure class="ex-img"><img src="${p.imagen}" alt="${esc(p.imagen_alt||'')}"></figure>` : ''}
    <div class="ex-preg">
      <h2 class="ex-enun"><span class="ex-n">${s.i+1}.</span> ${esc(p.enunciado)}${s.peso[s.i]===2?` <span class="doble">${T.doble}</span>`:''}</h2>
      <div class="ex-ops" role="radiogroup">${p.opciones.map((o,k)=>{
        const cls = fin ? (k===p.correcta?'ok':(k===m?'mal':'')) : (k===m?'sel':'');
        return `<button class="ex-op ${cls}" role="radio" aria-checked="${k===m}" data-k="${k}" ${fin?'disabled':''}><span class="ex-letra">${LETRAS[k]}</span><span>${esc(o)}</span></button>`;}).join('')}</div>
      ${fin ? `<div class="ex-expl"><p>${m==null?`<b class="txt-mal">${T.sin}</b> `:''}${esc(p.explicacion)}</p>${porQueNo(p, m, p.opciones.map((_,k)=>k))}<p class="fuente">${cita(p.fuente)}</p>${htmlReporte(p)}</div>` : ''}
      <div class="ex-nav"><button class="secundario" id="ant" aria-label="${T.ant}" ${s.i===0?'disabled':''}>←</button><button class="secundario" id="sig">${T.sig}</button>${fin ? `<button class="principal" id="salir">${T.volver}</button>` : `<button class="principal" id="finalizar">${T.finalizar}</button>`}</div>
    </div>
  </div>
  <nav class="ex-rejilla" aria-label="${T.preguntas}">${s.cola.map((_,k)=>`<button class="ex-num ${estadoNum(k)} ${k===s.i?'actual':''}" data-i="${k}" aria-label="${T.pregunta} ${k+1}">${String(k+1).padStart(2,'0')}</button>`).join('')}</nav>
  <p class="ex-leyenda">${fin ? `<i class="n-ok"></i> ${T.l_ok} <i class="n-mal"></i> ${T.l_mal}` : `<i class="n-si"></i> ${T.l_si} <i></i> ${T.l_no}`}</p>`;
  document.querySelectorAll('.ex-op').forEach(b => b.onclick = () => { s.marcadas[s.i] = +b.dataset.k; pantallaExamen(); });
  document.querySelectorAll('.ex-num').forEach(b => b.onclick = () => { s.i = +b.dataset.i; pantallaExamen(); });
  $('#ant').onclick = () => { if (s.i>0) { s.i--; pantallaExamen(); } };
  $('#sig').onclick = () => { s.i = (s.i+1) % s.cola.length; pantallaExamen(); };
  if (fin) $('#salir').onclick = () => { document.body.classList.remove('modo-examen'); sesion = null; inicio(); };
  else { $('#abandonar').onclick = () => { clearInterval(s.reloj); document.body.classList.remove('modo-examen'); sesion = null; inicio(); }; }
  if (!fin) $('#finalizar').onclick = () => { corregir(); };
  if (fin) enlazarReporte(p);
}
function corregir() {
  const s = sesion; clearInterval(s.reloj); s.corregido = true;
  s.fallos = s.cola.filter((p,k) => s.marcadas[k] !== p.correcta).length;
  s.puntos = s.cola.reduce((a,p,k) => a + (s.marcadas[k] === p.correcta ? s.peso[k] : 0), 0);
  s.apto = banco.examen.puntos_minimos ? s.puntos >= banco.examen.puntos_minimos : s.fallos <= banco.examen.fallos_max;
  // Las preguntas del simulacro también alimentan la memoria (falladas = nota 1, acertadas = 3).
  s.cola.forEach((p,k) => { if (s.marcadas[k] != null) registrar(p, s.marcadas[k]); });
  s.cola.forEach((p,k) => { const bien = s.marcadas[k] === p.correcta; estado.tarjetas[p.id] = FSRS.repasar(estado.tarjetas[p.id], bien?3:1, Date.now(), 0.9, diasHastaExamen()); });
  estado.historial.push([Date.now(), 'simulacro', s.apto?1:0, s.fallos]); guardar();
  s.i = Math.max(0, s.cola.findIndex((p,k) => s.marcadas[k] !== p.correcta)); pantallaExamen();
}
// Calidad: estadística anónima de respuestas (contadores por pregunta y opción, sin identificadores) y reportes de errores.
const API = 'https://ceda-clase.pages.dev/api/ceda';
const ENVIO = 'ceda-envio-v1';
function registrar(p, o) {
  let r; try { r = JSON.parse(localStorage.getItem(ENVIO) || '[]'); } catch (e) { r = []; }
  r.push([p.id, o]); try { localStorage.setItem(ENVIO, JSON.stringify(r.slice(-200))); } catch (e) {}
  if (r.length >= 10) enviarRespuestas();
}
function enviarRespuestas() {
  let r; try { r = JSON.parse(localStorage.getItem(ENVIO) || '[]'); } catch (e) { return; }
  if (!r.length || !navigator.sendBeacon) return;
  if (navigator.sendBeacon(`${API}/respuestas`, JSON.stringify({pais: PAIS, r: r.slice(0, 60)}))) {
    try { localStorage.setItem(ENVIO, JSON.stringify(r.slice(60))); } catch (e) {}
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviarRespuestas(); });
const MOTIVOS = ['respuesta', 'desactualizada', 'confusa', 'imagen', 'otro'];
function htmlReporte(p) {
  return `<details class="reporte"><summary>${T.rep_t}</summary>
    <form id="form-rep"><label for="rep-m">${T.rep_m}</label><select id="rep-m">${MOTIVOS.filter(m => m !== 'imagen' || p.imagen).map((m) => `<option value="${m}">${T['rep_'+m]}</option>`).join('')}</select>
    <label for="rep-x">${T.rep_x}</label><textarea id="rep-x" maxlength="500" rows="3"></textarea>
    <button class="secundario" type="submit">${T.rep_env}</button><p class="nota" id="rep-ok" aria-live="polite"></p></form></details>`;
}
function enlazarReporte(p) {
  const f = $('#form-rep'); if (!f) return;
  f.onsubmit = async ev => {
    ev.preventDefault(); const ok = $('#rep-ok'); f.querySelector('button').disabled = true;
    try {
      const r = await fetch(`${API}/reporte`, {method: 'POST', body: JSON.stringify({pais: PAIS, id: p.id, motivo: $('#rep-m').value, texto: $('#rep-x').value})});
      ok.textContent = r.ok ? T.rep_gracias : T.rep_error;
    } catch (e) { ok.textContent = T.rep_error; f.querySelector('button').disabled = false; }
  };
}

// Por qué es falsa cada opción incorrecta (campo opcional por_que_no del banco). orden: posición en pantalla -> índice de opción.
function porQueNo(p, elegida, orden) {
  if (!p.por_que_no) return '';
  const items = orden.map((o,k) => [o,k]).filter(([o]) => o !== p.correcta && p.por_que_no[o])
    .map(([o,k]) => `<li class="${o===elegida?'elegida':''}"><b>${LETRAS[k]}.</b> ${esc(p.por_que_no[o])}</li>`).join('');
  return items ? `<div class="porque"><p class="porque-t">${T.porque || 'Por qué no son las otras'}</p><ul>${items}</ul></div>` : '';
}
function htmlPregunta(portada) {
  const p = sesion.cola[sesion.i];
  sesion.orden = barajar(p.opciones.map((_,k)=>k)); sesion.t0 = Date.now();
  return `
  ${portada ? `<p class="tema">${esc(banco.temas[p.tema])} · <span class="mono">${sesion.i+1}/${sesion.cola.length}</span></p>`
            : `<div class="cab"><button class="enlace" id="salir">${T.salir}</button><span class="mono">${String(sesion.i+1).padStart(2,'0')} / ${sesion.cola.length}</span></div><p class="tema">${esc(banco.temas[p.tema])}</p>`}
  ${p.imagen ? `<figure class="figura"><img src="${p.imagen}" alt="${esc(p.imagen_alt||'')}" width="400" height="400"></figure>` : ''}
  <h2 class="enunciado">${esc(p.enunciado)}</h2>
  <div class="opciones">${sesion.orden.map((o,k)=>`<button class="opcion" data-o="${o}"><span class="letra">${LETRAS[k]}</span><span>${esc(p.opciones[o])}</span></button>`).join('')}</div>
  <button class="enlace nose" id="nose">${T.nose}</button>
  <div id="resultado" aria-live="polite"></div>`;
}
function enlazarOpciones() {
  const p = sesion.cola[sesion.i];
  document.querySelectorAll('.opcion').forEach(b => b.onclick = () => responder(p, +b.dataset.o, b));
  const n = $('#nose'); if (n) n.onclick = () => responder(p, -1, null);
}
function mostrar() {
  if (!sesion.cola[sesion.i]) return finRepaso();
  vista.innerHTML = htmlPregunta(false);
  $('#salir').onclick = inicio;
  enlazarOpciones(); window.scrollTo(0,0);
}
// Tiempo de lectura: un acierto rápido es "fácil" según lo largo que sea leer la pregunta (unas 4 palabras por segundo).
function umbrales(p) {
  const palabras = (p.enunciado + ' ' + p.opciones.join(' ')).split(/\s+/).length;
  const rapido = 3 + palabras/4 + (p.imagen ? 2 : 0);
  return [rapido, rapido*2.5];
}
// o = -1: «No lo sé». Cuenta como fallo, pero evita que un acierto por suerte aleje la pregunta semanas.
function responder(p, o, boton) {
  const bien = o === p.correcta, seg = (Date.now()-sesion.t0)/1000, [rapido, normal] = umbrales(p);
  const nota = !bien ? 1 : seg < rapido ? 4 : seg < normal ? 3 : 2;
  if (!estado.tarjetas[p.id]) estado.nuevasHoy.n++;
  estado.tarjetas[p.id] = FSRS.repasar(estado.tarjetas[p.id], nota, Date.now(), 0.9, diasHastaExamen());
  estado.historial.push([Date.now(), p.id, bien?1:0]); guardar();
  if (bien) sesion.aciertos++; else sesion.cola.push(p);   // las falladas vuelven al final de la sesión
  document.querySelectorAll('.opcion').forEach(b => { b.disabled = true; if (+b.dataset.o === p.correcta) b.classList.add('ok'); });
  if (boton && !bien) boton.classList.add('mal');
  const nb = $('#nose'); if (nb) nb.remove();
  $('#resultado').innerHTML = `<p class="veredicto ${bien?'txt-ok':'txt-mal'}">${bien?T.bien:o<0?T.nose_r:T.mal}</p><p>${esc(p.explicacion)}</p>
    ${porQueNo(p, o, sesion.orden)}
    <p class="fuente">${cita(p.fuente)}</p>
    <button class="principal" id="sig">${T.sig_p}</button>${htmlReporte(p)}`;
  enlazarReporte(p); if (o >= 0) registrar(p, o);
  $('#sig').focus(); $('#sig').onclick = () => { sesion.i++; mostrar(); };
}
function finRepaso() {
  const total = sesion.i;
  vista.innerHTML = `<p class="cifra">${sesion.aciertos}/${total}</p><p>${T.fin}</p>
  <p class="nota">${T.fin_n}</p><button class="principal" id="v">${T.volver}</button>`;
  $('#v').onclick = inicio;
}
let avisoInstalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); avisoInstalar = e; const b = $('#inst'); if (b) b.hidden = false; });
function bloqueInstalar() {
  if (matchMedia('(display-mode: standalone)').matches) return '';
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return `<section class="bloque" id="inst"><h2>${T.ios_t}</h2><p class="nota">${T.ios}</p></section>`;
  return `<section class="bloque" id="inst" ${avisoInstalar?'':'hidden'}><h2>${T.movil}</h2><p class="nota">${T.movil_n}</p><button class="secundario" id="instalar">${T.instalar}</button></section>`;
}
const PERMISO = 'B';
// Sin red la primera vez (o con el servidor caído) se explica y se puede reintentar, en vez de dejar «Cargando…» para siempre.
const traerBanco = () => fetch('banco.json').then(r => { if (!r.ok) throw new Error('banco.json ' + r.status); return r.json(); }).catch(e => {
  const t = {es: ['No se han podido cargar las preguntas. Comprueba la conexión.', 'Reintentar'], pt: ['Não foi possível carregar as perguntas. Verifica a ligação.', 'Tentar de novo'],
    it: ['Impossibile caricare le domande. Controlla la connessione.', 'Riprova'], fr: ['Impossible de charger les questions. Vérifiez la connexion.', 'Réessayer']}[(document.documentElement.lang || 'es').slice(0, 2)] || ['The questions could not be loaded. Check your connection.', 'Try again'];
  document.querySelector('#vista').innerHTML = `<p role="alert">${t[0]}</p><button type="button" class="secundario">${t[1]}</button>`;
  document.querySelector('#vista button').onclick = () => location.reload(); throw e;
});
traerBanco().then(b => {
  T = TEXTOS[b.idioma || 'es'] || TEXTOS.es; document.documentElement.lang = b.idioma || 'es';
  b.preguntas = b.preguntas.filter(p => p.permisos.includes(PERMISO));
  b.temas = Object.fromEntries(Object.entries(b.temas).filter(([k]) => b.preguntas.some(p => p.tema === k)));
  banco = b;
  $('#actualizado').textContent = T.revisadas(new Date(b.actualizado+'T12:00').toLocaleDateString(T.locale,{day:'numeric',month:'long',year:'numeric'}));
  inicio();
  // cuentas.js llega sin bloquear la página. La sesión puede venir en el fragmento al volver de Google:
  // la compra se comprueba cuando el servicio de cuentas está listo y se repinta si algo cambió.
  const haySesion = () => { try { return !!localStorage.getItem('cuentas-token'); } catch (e) { return false; } };
  const antes = [Premium.activo(), !!window.Cuentas, haySesion()];
  const conCuentas = () => Cuentas.configurar({
    app: 'ceda', claves: [CLAVE], fusionar: {[CLAVE]: Cuentas.fusionarRepaso},
    alCambiar: () => { try { estado = JSON.parse(localStorage.getItem(CLAVE) || VACIO); } catch (e) {} Premium.comprobar(true).finally(inicio); },
  }).then(async () => {
    await Premium.comprobar();
    if ((antes[0] !== Premium.activo() || !antes[1] || antes[2] !== haySesion()) && (!sesion || sesion.modo !== 'examen')) inicio();
  }).catch(() => {});
  if (window.Cuentas) conCuentas();
  else { const s = document.getElementById('cuentas-js'); if (s) s.addEventListener('load', conCuentas, {once: true}); }
});
