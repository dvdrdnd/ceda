const PAIS = window.CEDA_PAIS || 'es';
const CLAVE = `ceda-${PAIS}-B-v1`;
const VACIO = '{"tarjetas":{},"examen":null,"nuevasHoy":{"dia":"","n":0},"historial":[]}';
let estado; try { estado = JSON.parse(localStorage.getItem(CLAVE) || VACIO); } catch (e) { estado = JSON.parse(VACIO); }
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch (e) {} };
const $ = s => document.querySelector(s);
const vista = $('#vista');
let banco, sesion = null;
const NUEVAS_DIA = 25, TAM_SESION = 20;
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const diasHastaExamen = () => estado.examen ? Math.ceil((new Date(estado.examen+'T00:00') - new Date(hoy()+'T00:00'))/86400000) : null;
const esc = t => t.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const art = a => /^anexo/i.test(String(a)) ? esc(String(a)).replace(/^a/,'A') : `Artículo ${esc(String(a))}`;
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
  return Math.max(0, NUEVAS_DIA - estado.nuevasHoy.n);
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
    ? `<table><thead><tr><th>Tema</th><th class="num">Vistas</th><th class="num">Dominio</th></tr></thead><tbody>${temas.sort((x,y)=>x.m-y.m).map(t=>`<tr class="${t.v&&t.m<60?'flojo':''}"><td>${esc(t.n)}</td><td class="num">${t.v}/${t.total}</td><td class="num">${t.m} %</td></tr>`).join('')}</tbody></table><p class="nota">Ordenados de más flojo a más seguro.</p>`
    : `<details><summary>${temas.length} temas, ${N} preguntas</summary><ul class="indice">${temas.map(t=>`<li><span>${esc(t.n)}</span><span class="num">${t.total}</span></li>`).join('')}</ul></details>`;
  const reglas = E.puntos_minimos ? `${E.preguntas} preguntas, ${E.minutos} minutos, ${E.puntos_minimos} puntos de ${E.preguntas+(E.dobles||0)} para aprobar.` : `${E.preguntas} preguntas, ${E.minutos} minutos, ${E.fallos_max} fallos como máximo.`;
  vista.innerHTML = `
  <div class="dia">
    <span class="clave"><b>${hayHoy ? sesion.cola.length : 0}</b>para hoy</span>
    <span><b>${vistas}</b>de ${N} vistas</span>
    ${prob!=null ? `<span><b>${prob} %</b>aprobarías hoy</span>` : ''}
    ${dias!=null && dias>0 ? `<span><b>${dias}</b>${dias===1?'día':'días'} para el examen</span>` : ''}
  </div>
  ${hayHoy ? htmlPregunta(true) : `<p class="veredicto">Hoy ya está.</p><p class="nota">Los siguientes repasos aparecerán aquí cuando toque${pend?'':', a partir de mañana'}.</p>`}
  <section class="bloque">
    <h2>Simulacro de examen</h2>
    <p>${reglas} Como en el examen: una pregunta por pantalla y puedes cambiar respuestas hasta finalizar.</p>
    ${prob==null ? `<p class="nota">Tras 30 preguntas respondidas verás aquí tu probabilidad de aprobar.</p>` : ''}
    ${PAIS==='es' ? '<p class="nota">Practica también con los <a href="https://www.dgt.es/.galleries/enlaces/sede/permisos/test-examen.html" target="_blank" rel="noopener">tests oficiales de la DGT</a>.</p>' : ''}
    <button class="secundario" id="simulacro">Empezar simulacro</button>
  </section>
  <section class="bloque">
    <label for="fecha">Fecha de tu examen</label>
    <input type="date" id="fecha" value="${estado.examen||''}" min="${hoy()}">
    <p class="nota">Con fecha, los repasos se reparten para llegar a ese día con todo fresco.</p>
  </section>
  <section class="bloque"><h2>Temario</h2>${tablaTemas}</section>${bloqueInstalar()}`;
  if (hayHoy) enlazarOpciones();
  $('#simulacro').onclick = empezarSimulacro;
  const bi = $('#instalar'); if (bi) bi.onclick = async () => { if (!avisoInstalar) return; avisoInstalar.prompt(); await avisoInstalar.userChoice; avisoInstalar = null; $('#inst').hidden = true; };
  $('#fecha').onchange = e => { estado.examen = e.target.value || null; guardar(); inicio(); };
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
  <div class="ex-cab"><span>${esc(banco.examen.titulo || 'Examen teórico')}</span>${fin ? `<span class="${s.apto?'txt-ok':'txt-mal'}">${s.apto?'APTO':'NO APTO'} · ${banco.examen.puntos_minimos ? `${s.puntos} de ${s.peso.reduce((a,b)=>a+b,0)} puntos (mínimo ${banco.examen.puntos_minimos})` : `${s.fallos} ${s.fallos===1?'fallo':'fallos'}`}</span>` : `<span>Tiempo restante <b id="reloj">${Math.ceil((s.fin-Date.now())/60000)}</b> min <button class="enlace" id="abandonar">Salir</button></span>`}</div>
  <div class="ex-cuerpo">
    ${p.imagen ? `<figure class="ex-img"><img src="${p.imagen}" alt="${esc(p.imagen_alt||'')}"></figure>` : ''}
    <div class="ex-preg">
      <h2 class="ex-enun"><span class="ex-n">${s.i+1}.</span> ${esc(p.enunciado)}${s.peso[s.i]===2?' <span class="doble">vale doble</span>':''}</h2>
      <div class="ex-ops" role="radiogroup">${p.opciones.map((o,k)=>{
        const cls = fin ? (k===p.correcta?'ok':(k===m?'mal':'')) : (k===m?'sel':'');
        return `<button class="ex-op ${cls}" role="radio" aria-checked="${k===m}" data-k="${k}" ${fin?'disabled':''}><span class="ex-letra">${'ABC'[k]}</span><span>${esc(o)}</span></button>`;}).join('')}</div>
      ${fin ? `<div class="ex-expl"><p>${m==null?'<b class="txt-mal">Sin contestar.</b> ':''}${esc(p.explicacion)}</p><p class="fuente">${art(p.fuente.articulo)} del <a href="${p.fuente.url}" target="_blank" rel="noopener">${esc(p.fuente.norma)}</a></p></div>` : ''}
      <div class="ex-nav"><button class="secundario" id="ant" aria-label="Anterior" ${s.i===0?'disabled':''}>←</button><button class="secundario" id="sig">Siguiente →</button>${fin ? '<button class="principal" id="salir">Volver</button>' : '<button class="principal" id="finalizar">Finalizar test</button>'}</div>
    </div>
  </div>
  <nav class="ex-rejilla" aria-label="Preguntas">${s.cola.map((_,k)=>`<button class="ex-num ${estadoNum(k)} ${k===s.i?'actual':''}" data-i="${k}" aria-label="Pregunta ${k+1}">${String(k+1).padStart(2,'0')}</button>`).join('')}</nav>
  <p class="ex-leyenda">${fin ? '<i class="n-ok"></i> acertada <i class="n-mal"></i> fallada o sin contestar' : '<i class="n-si"></i> contestada <i></i> no contestada'}</p>`;
  document.querySelectorAll('.ex-op').forEach(b => b.onclick = () => { s.marcadas[s.i] = +b.dataset.k; pantallaExamen(); });
  document.querySelectorAll('.ex-num').forEach(b => b.onclick = () => { s.i = +b.dataset.i; pantallaExamen(); });
  $('#ant').onclick = () => { if (s.i>0) { s.i--; pantallaExamen(); } };
  $('#sig').onclick = () => { s.i = (s.i+1) % s.cola.length; pantallaExamen(); };
  if (fin) $('#salir').onclick = () => { document.body.classList.remove('modo-examen'); sesion = null; inicio(); };
  else { $('#abandonar').onclick = () => { clearInterval(s.reloj); document.body.classList.remove('modo-examen'); sesion = null; inicio(); }; }
  if (!fin) $('#finalizar').onclick = () => { corregir(); };
}
function corregir() {
  const s = sesion; clearInterval(s.reloj); s.corregido = true;
  s.fallos = s.cola.filter((p,k) => s.marcadas[k] !== p.correcta).length;
  s.puntos = s.cola.reduce((a,p,k) => a + (s.marcadas[k] === p.correcta ? s.peso[k] : 0), 0);
  s.apto = banco.examen.puntos_minimos ? s.puntos >= banco.examen.puntos_minimos : s.fallos <= banco.examen.fallos_max;
  // Las preguntas del simulacro también alimentan la memoria (falladas = nota 1, acertadas = 3).
  s.cola.forEach((p,k) => { const bien = s.marcadas[k] === p.correcta; estado.tarjetas[p.id] = FSRS.repasar(estado.tarjetas[p.id], bien?3:1, Date.now(), 0.9, diasHastaExamen()); });
  estado.historial.push([Date.now(), 'simulacro', s.apto?1:0, s.fallos]); guardar();
  s.i = Math.max(0, s.cola.findIndex((p,k) => s.marcadas[k] !== p.correcta)); pantallaExamen();
}
function htmlPregunta(portada) {
  const p = sesion.cola[sesion.i];
  sesion.orden = barajar([0,1,2]); sesion.t0 = Date.now();
  return `
  ${portada ? `<p class="tema">${esc(banco.temas[p.tema])} · <span class="mono">${sesion.i+1}/${sesion.cola.length}</span></p>`
            : `<div class="cab"><button class="enlace" id="salir">Salir</button><span class="mono">${String(sesion.i+1).padStart(2,'0')} / ${sesion.cola.length}</span></div><p class="tema">${esc(banco.temas[p.tema])}</p>`}
  <h2 class="enunciado">${esc(p.enunciado)}</h2>
  <div class="opciones">${sesion.orden.map((o,k)=>`<button class="opcion" data-o="${o}"><span class="letra">${'ABC'[k]}</span><span>${esc(p.opciones[o])}</span></button>`).join('')}</div>
  <div id="resultado" aria-live="polite"></div>`;
}
function enlazarOpciones() {
  const p = sesion.cola[sesion.i];
  document.querySelectorAll('.opcion').forEach(b => b.onclick = () => responder(p, +b.dataset.o, b));
}
function mostrar() {
  if (!sesion.cola[sesion.i]) return finRepaso();
  vista.innerHTML = htmlPregunta(false);
  $('#salir').onclick = inicio;
  enlazarOpciones(); window.scrollTo(0,0);
}
function responder(p, o, boton) {
  const bien = o === p.correcta, seg = (Date.now()-sesion.t0)/1000;
  const nota = !bien ? 1 : seg < 6 ? 4 : seg < 15 ? 3 : 2;
  if (!estado.tarjetas[p.id]) estado.nuevasHoy.n++;
  estado.tarjetas[p.id] = FSRS.repasar(estado.tarjetas[p.id], nota, Date.now(), 0.9, diasHastaExamen());
  estado.historial.push([Date.now(), p.id, bien?1:0]); guardar();
  if (bien) sesion.aciertos++; else sesion.cola.push(p);   // las falladas vuelven al final de la sesión
  document.querySelectorAll('.opcion').forEach(b => { b.disabled = true; if (+b.dataset.o === p.correcta) b.classList.add('ok'); });
  if (!bien) boton.classList.add('mal');
  $('#resultado').innerHTML = `<p class="veredicto ${bien?'txt-ok':'txt-mal'}">${bien?'Correcto.':'No. La buena es la marcada en verde.'}</p><p>${esc(p.explicacion)}</p>
    <p class="fuente">${art(p.fuente.articulo)} del <a href="${p.fuente.url}" target="_blank" rel="noopener">${esc(p.fuente.norma)}</a></p>
    <button class="principal" id="sig">Siguiente pregunta</button>`;
  $('#sig').focus(); $('#sig').onclick = () => { sesion.i++; mostrar(); };
}
function finRepaso() {
  const total = sesion.i;
  vista.innerHTML = `<p class="cifra">${sesion.aciertos}/${total}</p><p>aciertos, contando los reintentos de lo fallado.</p>
  <p class="nota">Lo fallado vuelve pronto; lo acertado, cada vez más espaciado.</p><button class="principal" id="v">Volver</button>`;
  $('#v').onclick = inicio;
}
let avisoInstalar = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); avisoInstalar = e; const b = $('#inst'); if (b) b.hidden = false; });
function bloqueInstalar() {
  if (matchMedia('(display-mode: standalone)').matches) return '';
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return `<section class="bloque" id="inst"><h2>En el iPhone</h2><p class="nota">En Safari, Compartir y luego «Añadir a pantalla de inicio». Funciona sin conexión.</p></section>`;
  return `<section class="bloque" id="inst" ${avisoInstalar?'':'hidden'}><h2>En el móvil</h2><p class="nota">Sin tienda de apps. Funciona sin conexión.</p><button class="secundario" id="instalar">Instalar Ceda</button></section>`;
}
const PERMISO = 'B';
fetch('banco.json').then(r=>r.json()).then(b => { b.preguntas = b.preguntas.filter(p => p.permisos.includes(PERMISO)); b.temas = Object.fromEntries(Object.entries(b.temas).filter(([k]) => b.preguntas.some(p => p.tema === k))); banco = b; $('#actualizado').textContent = `Preguntas revisadas con la normativa vigente a ${new Date(b.actualizado+'T12:00').toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'})}.`; inicio(); });
