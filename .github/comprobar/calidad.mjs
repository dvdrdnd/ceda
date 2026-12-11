// Informe de calidad de las preguntas: avisos de error de los alumnos (últimos 14 días) y preguntas sospechosas
// según la estadística anónima (análisis de ítems como en Moodle). Escribe calidad.md; vacío si no hay nada que revisar.
import { writeFileSync } from 'node:fs';
const BASE = 'https://dvdrdnd.github.io/ceda', API = 'https://ceda-clase.pages.dev/api/ceda';
const MIN = 30;  // respuestas mínimas para opinar de una pregunta
const sm = await (await fetch(BASE + '/sitemap.xml')).text();
const apps = [''].concat([...new Set([...sm.matchAll(/\/ceda\/([a-z-]+)\/app\/<\/loc>/g)].map(m => '/' + m[1]))]);
const lineas = [];
for (const cc of apps) {
  const pais = cc ? cc.slice(1) : 'es';
  const banco = await (await fetch(`${BASE}${cc}/app/banco.json`)).json();
  const porId = Object.fromEntries(banco.preguntas.map(p => [p.id, p]));
  const est = await (await fetch(`${API}/estadisticas?pais=${pais}`)).json();
  const hace14 = Date.now() - 14 * 86400000;
  const avisos = est.reportes.filter(r => r.fecha > hace14);
  const sospechosas = [];
  for (const [id, n] of Object.entries(est.items)) {
    const p = porId[id]; if (!p) continue;
    const total = n.reduce((a, b) => a + b, 0); if (total < MIN) continue;
    const facil = n[p.correcta] / total;
    const trampa = n.findIndex((x, k) => k !== p.correcta && x > n[p.correcta]);
    if (facil < 0.4 || trampa >= 0) sospechosas.push(`- \`${id}\` «${p.enunciado}»: acierta el ${Math.round(facil * 100)} % de ${total}` +
      (trampa >= 0 ? `; la opción falsa «${p.opciones[trampa]}» se elige más que la correcta` : ''));
  }
  const nulos = Object.keys(est.items).filter(id => {
    const p = porId[id]; if (!p) return false; const n = est.items[id], t = n.reduce((a, b) => a + b, 0);
    return t >= MIN * 3 && n.some((x, k) => k !== p.correcta && x === 0);
  }).map(id => `- \`${id}\`: una opción falsa no la elige nadie (distractor poco creíble)`);
  if (avisos.length || sospechosas.length || nulos.length) {
    lineas.push(`## ${cc || '/es'} (${pais})`);
    if (avisos.length) lineas.push('### Avisos de alumnos', ...avisos.map(r => `- ${new Date(r.fecha).toISOString().slice(0, 10)} \`${r.id}\` ${porId[r.id] ? '«' + porId[r.id].enunciado + '»' : '(pregunta ya no existe)'}: **${r.motivo}**${r.texto ? ' — ' + r.texto.replace(/[<>@`]/g, '') : ''}`));
    if (sospechosas.length) lineas.push('### Preguntas que fallan demasiado', ...sospechosas);
    if (nulos.length) lineas.push('### Opciones que nadie elige', ...nulos);
  }
  console.log(`${pais}: ${Object.keys(est.items).length} preguntas con datos, ${avisos.length} avisos, ${sospechosas.length} sospechosas`);
}
writeFileSync('calidad.md', lineas.length ? `Revisión automática de la calidad de las preguntas (${new Date().toISOString().slice(0, 10)}).\n\n${lineas.join('\n')}\n` : '');
