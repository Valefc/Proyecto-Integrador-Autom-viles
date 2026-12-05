// Dashboard: SOLO lee y presenta los JSON generados en Python (carpeta data/). No inventa cifras ni predicciones.
const CFG = { repo: null, commit: null, evidently: null, fx: 6.96 }; // configurables; null = pendiente
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const nz = v => v !== null && v !== undefined && v !== '' && !(typeof v === 'number' && isNaN(v));
const fm = (v, d = 0) => nz(v) ? Number(v).toLocaleString('es-BO', { maximumFractionDigits: d }) : 'No disponible';
const usd = v => nz(v) ? '$' + fm(v) : 'No disponible';
const sum = a => a.reduce((x, y) => x + y, 0), mean = a => a.length ? sum(a) / a.length : null;
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 };
const uniq = (a, k) => [...new Set(a.map(r => r[k]).filter(nz))].sort();
const price = r => r.precio_lista_usd > 0 ? r.precio_lista_usd : null;
const pct = (a, b) => nz(a) && nz(b) && b ? (a - b) / b * 100 : null; // ((A-B)/B)*100
const grp = (a, f) => a.reduce((o, r) => { const k = f(r); if (nz(k)) (o[k] = o[k] || []).push(r); return o }, {});
const pv = rows => rows.filter(price).map(price);
const sgn = v => nz(v) ? (v > 0 ? '+' : '') + v.toFixed(1) + '%' : 'No disponible';
let D = [], P = [], M = {}, IND = {}, SH = [], CH = {};
const ab = v => !nz(v) ? '' : Math.abs(v) >= 1000 ? (v / 1000).toFixed(Math.abs(v) >= 1e4 ? 0 : 1) + 'k' : (+v).toFixed(v % 1 ? 1 : 0);
Chart.register(ChartDataLabels);
const mk = (id, cfg) => { if (CH[id]) CH[id].destroy(); const o = cfg.options = cfg.options || {}, pl = o.plugins = o.plugins || {}; o.layout = { padding: { top: 22, right: 46 } };
  pl.datalabels = { display: c => (cfg.type !== 'scatter' && c.dataset.type !== 'line') || c.dataset.label === 'Mediana', anchor: 'end', align: 'end', clamp: true, color: '#1b2437', font: { weight: 700, size: 11 }, formatter: v => Array.isArray(v) ? ab(v[0]) + '–' + ab(v[1]) : (v && typeof v === 'object' ? '' : ab(v)) };
  CH[id] = new Chart($('#' + id), cfg) };
const PAL = ['#1f4fd8', '#ff6b35', '#14b8a6', '#8b5cf6', '#f59e0b', '#64748b'];
const FILT = { marca: 'marca', empresa: 'empresa', carroceria: 'carroceria', segmento: 'segmento', combustible: 'combustible', transmision: 'transmision_limpia', anio: 'anio_modelo', tipo: 'tipo_registro' };

async function load() {
  try {
    const g = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f + ' (' + r.status + ')'); return r.json() });
    [D, P, M, IND, SH] = await Promise.all(['datos_vehiculos', 'predicciones', 'metricas_modelo', 'indicadores', 'shap_global'].map(n => g(n + '.json')));
    if (!Array.isArray(D) || !D.length) throw new Error('datos_vehiculos.json vacío');
    $('#estado').hidden = true; init();
  } catch (e) { $('#estado').className = 'warn err'; $('#estado').textContent = '⚠ Error de lectura de datos: ' + e.message + '. No se muestran resultados (no significa que existan 0 vehículos). Ejecuta scripts/generar_datos_dashboard.py y abre con un servidor local.'; }
}
function init() {
  $('#filtros').innerHTML = Object.entries(FILT).map(([k, c]) => `<select id="f-${k}" title="${c}"><option value="">${k}: todos</option>${uniq(D, c).map(v => `<option>${v}</option>`).join('')}</select>`).join('');
  $$('#filtros select').forEach(s => s.onchange = renderAll);
  $('#limpiar').onclick = () => { $$('#filtros select').forEach(s => s.value = ''); renderAll() };
  $$('nav button').forEach(b => b.onclick = () => { $$('nav button').forEach(x => x.classList.toggle('on', x === b)); $$('.tab').forEach(t => t.classList.toggle('on', t.id === b.dataset.tab)); window.scrollTo({ top: $('#panel').offsetTop, behavior: 'smooth' }); renderAll() });
  const mp = mean(pv(D)), ok = IND.todos && Math.abs(mp - IND.todos.precio_medio) < 0.5;
  $('#valid').textContent = ok ? ' ✔ Validado: precio medio JS = Python' : ' ⚠ El precio medio de JS no coincide con indicadores.json';
  fetch('evidently/informe_evidently.html', { method: 'HEAD' }).then(r => { const ok = r.ok; $('#evb').style.display = ok ? 'inline-block' : 'none'; $('#evc').innerHTML = '<h3>Monitoreo de datos (Evidently)</h3>' + (ok ? '<p>Compara la captura inicial con la actualización: cobertura y distribuciones.</p><a class="btn" target="_blank" rel="noopener" href="evidently/informe_evidently.html">📊 Abrir informe en una pestaña nueva</a>' : '<p class="m">Informe aún no disponible: se genera al procesar la captura de actualización (escenario 2).</p>') }).catch(() => { $('#evc').innerHTML = '<h3>Monitoreo de datos (Evidently)</h3><p class="m">No se pudo comprobar el informe.</p>' });
  initT2(); initT3(); initT4(); renderAll();
}
const filt = () => D.filter(r => Object.entries(FILT).every(([k, c]) => { const v = $('#f-' + k).value; return !v || String(r[c]) === v }));
function renderAll() {
  const R = filt(); $('#sin').hidden = R.length > 0; $('#nfil').textContent = ` ${R.length} de ${D.length} registros`;
  const s = R.filter(r => r.tipo_registro === 'sintetico').length, a = $('#aviso');
  a.hidden = !s; a.textContent = `Advertencia metodológica: ${s} de ${R.length} registros filtrados son SINTÉTICOS (${fm(s / R.length * 100)}%). No son observaciones verificadas del mercado; use el filtro tipo = real para ver evidencia de mercado.`;
  r1(R); r2(); r3(); r4();
  $('#src').innerHTML = srcHtml();
}
const st = rows => { const v = pv(rows); return { n: rows.length, mean: mean(v), min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null, marcas: uniq(rows, 'marca').length, mod: uniq(rows, 'id_modelo').length } };
function r1(R) {
  const A = st(R), Re = st(R.filter(r => r.tipo_registro === 'real'));
  const K = [['Vehículos analizados', 'n', 0, 'Conteo de filas filtradas'], ['Precio promedio de lista (USD)', 'mean', 1, 'Suma de precios válidos / registros con precio válido'], ['Precio mínimo (USD)', 'min', 1, 'Mínimo de precio_lista_usd válido'], ['Precio máximo (USD)', 'max', 1, 'Máximo de precio_lista_usd válido'], ['Marcas', 'marcas', 0, 'Marcas distintas'], ['Modelos', 'mod', 0, 'Marca + modelo distintos']];
  $('#kpis').innerHTML = K.map(([l, k, u, f]) => `<div class="card kpi" title="${f}"><small>${l}</small><b>${u ? usd(A[k]) : fm(A[k])}</b><small>Solo reales: ${u ? usd(Re[k]) : fm(Re[k])}</small></div>`).join('');
  const V = R.filter(price), gm = grp(V, r => r.marca), mm = Object.entries(gm).map(([k, v]) => [k, mean(pv(v)), v.length]).sort((a, b) => a[1] - b[1]);
  mk('c1', { type: 'bar', data: { labels: mm.map(x => x[0]), datasets: [{ label: 'Precio promedio (USD)', data: mm.map(x => x[1]), backgroundColor: '#1f4fd8' }] }, options: { indexAxis: 'y', plugins: { tooltip: { callbacks: { afterLabel: c => 'Vehículos: ' + mm[c.dataIndex][2] } } } } });
  const bars = (id, k) => { const c = Object.entries(grp(R, r => r[k])).map(([a, v]) => [a, v.length]).sort((a, b) => b[1] - a[1]); mk(id, { type: 'bar', data: { labels: c.map(x => x[0]), datasets: [{ label: 'Vehículos', data: c.map(x => x[1]), backgroundColor: PAL }] }, options: { plugins: { legend: { display: false } } } }) };
  bars('c2', 'carroceria'); bars('c4', 'combustible');
  const gs = Object.entries(grp(V, r => r.segmento)), sg = gs.map(([k, v]) => [k, Math.min(...pv(v)), Math.max(...pv(v)), med(pv(v))]);
  mk('c3', { type: 'bar', data: { labels: sg.map(x => x[0]), datasets: [{ label: 'Rango mín–máx', data: sg.map(x => [x[1], x[2]]), backgroundColor: '#1f4fd888' }, { type: 'line', label: 'Mediana', data: sg.map(x => x[3]), showLine: false, pointRadius: 6, backgroundColor: '#111' }] } });
  const pr = pv(R), lo = Math.min(...pr), hi = Math.max(...pr), w = Math.max(1, Math.ceil((hi - lo) / 8 / 1000) * 1000), hb = {};
  pr.forEach(p => { const b = Math.floor((p - lo) / w); hb[b] = (hb[b] || 0) + 1 }); const hl = Object.keys(hb).sort((a, b) => a - b);
  mk('c11', { type: 'bar', data: { labels: hl.map(b => '$' + ab(lo + b * w) + '–' + ab(lo + (+b + 1) * w)), datasets: [{ label: 'Vehículos', data: hl.map(b => hb[b]), backgroundColor: '#ff6b35' }] }, options: { plugins: { legend: { display: false } } } });
  const ga = Object.entries(grp(V, r => r.anio_modelo)).sort();
  mk('c12', { type: 'bar', data: { labels: ga.map(x => x[0]), datasets: [{ label: 'Precio promedio (USD)', data: ga.map(x => mean(pv(x[1]))), backgroundColor: '#1f4fd8' }] }, options: { plugins: { legend: { display: false } } } });
  const ge = uniq(R, 'empresa');
  mk('c13', { type: 'bar', data: { labels: ge, datasets: ['real', 'sintetico'].map((t, i) => ({ label: t, data: ge.map(e => R.filter(r => r.empresa === e && r.tipo_registro === t).length), backgroundColor: i ? '#94a3b8' : '#14b8a6' })) } });
  const I = [], gb = mm.filter(x => x[2] >= 3), seg = Object.entries(grp(R, r => r.segmento)).sort((a, b) => b[1].length - a[1].length);
  if (gb.length) { I.push(['Marca con mayor precio promedio', gb[gb.length - 1][0] + ' · ' + usd(gb[gb.length - 1][1]), 'Mínimo 3 registros con precio. Describe la muestra; puede reflejar el tamaño o equipamiento de sus modelos.']); I.push(['Marca con menor precio promedio', gb[0][0] + ' · ' + usd(gb[0][1]), 'Posible referencia de entrada; no implica causalidad.']) }
  const su = mean(pv(V.filter(r => r.carroceria === 'SUV'))), cr = mean(pv(V.filter(r => r.carroceria === 'Crossover')));
  I.push(['SUV vs Crossover (precio promedio)', nz(su) && nz(cr) ? sgn(pct(su, cr)) + ' (SUV vs Crossover)' : 'No disponible con los filtros', 'Diferencia % = ((SUV − Crossover) / Crossover) × 100.']);
  if (seg.length) I.push(['Segmento más representado', seg[0][0] + ' · ' + fm(seg[0][1].length / R.length * 100) + '%', 'Participación = vehículos del segmento / total × 100.']);
  I.push(['Registros reales', fm(R.filter(r => r.tipo_registro === 'real').length / (R.length || 1) * 100) + '%', 'Solo los reales son observaciones verificadas.']);
  $('#ins').innerHTML = I.map(([t, d, e]) => `<div class="card kpi"><small>${t}</small><b style="font-size:1.1rem">${d}</b><small>${e}</small></div>`).join('');
  const low = seg.length ? seg[seg.length - 1] : null;
  $('#opo').innerHTML = `<p>Oportunidades <b>analíticas</b> (no comprobadas comercialmente):</p><ul>${low ? `<li>Segmento menos representado en la muestra: <b>${low[0]}</b> (${low[1].length} registros).</li>` : ''}<li>Comparar versiones equivalentes en la pestaña 2 antes de fijar precios.</li><li>Seguimiento periódico de precios publicados: hoy hay ${fm(uniq(D, 'fecha_captura').length)} fechas de captura.</li></ul>`;
}
// ---------- Pestaña 2
const vid = r => r.version_limpia + ' | ' + r.anio_modelo, flag = v => v === 1 ? 'Sí' : v === 0 ? 'No' : 'Sin información';
const SP = [['Precio de lista (USD)', 'precio_lista_usd', 1], ['Descuento (USD)', 'descuento_usd', 1], ['Precio final calculado (USD)', 'precio_final_calc_usd', 1], ['Combustible', 'combustible'], ['Cilindrada (cc)', 'cilindrada_cc', 1], ['Potencia (HP)', 'potencia_hp', 1], ['Torque (Nm)', 'torque_nm', 1], ['Consumo (km/l)', 'consumo_km_l', 1], ['Transmisión', 'transmision_limpia'], ['Largo (mm)', 'largo_mm', 1], ['Ancho (mm)', 'ancho_mm', 1], ['Alto (mm)', 'alto_mm', 1], ['Distancia entre ejes (mm)', 'distancia_ejes_mm', 1], ['Altura libre (mm)', 'altura_libre_mm', 1], ['Maletero (L)', 'maletero_litros', 1], ['Airbags', 'n_airbags', 1], ['Funciones ADAS', 'n_funciones_adas', 1], ['Control de estabilidad', 'control_estabilidad', 2], ['Frenado de emergencia', 'frenado_emergencia', 2], ['Cámara 360', 'camara_360', 2], ['Pantalla (pulg.)', 'pantalla_pulgadas', 1], ['Techo panorámico', 'techo_panoramico', 2], ['CarPlay / Android Auto', 'carplay_android_auto', 2], ['Garantía (años)', 'garantia_anios', 1], ['Mantenimiento prepagado', 'mantenimiento_prepagado', 2], ['Disponibilidad', 'disponibilidad_limpia']];
function casc(p) {
  const w = $('#sel2'), d = document.createElement('div'); d.className = 'card'; d.innerHTML = `<b>Vehículo ${p}</b><br><select id="${p}m"></select><select id="${p}o"></select><select id="${p}v"></select><div id="${p}c"></div>`; w.appendChild(d);
  const fill = (id, vals) => $('#' + id).innerHTML = vals.map(v => `<option>${v}</option>`).join('');
  const cm = () => { fill(p + 'o', uniq(D.filter(r => r.marca === $('#' + p + 'm').value), 'modelo')); co() }, co = () => { fill(p + 'v', [...new Set(D.filter(r => r.marca === $('#' + p + 'm').value && r.modelo === $('#' + p + 'o').value).map(vid))].sort()); r2() };
  fill(p + 'm', uniq(D, 'marca')); $('#' + p + 'm').onchange = cm; $('#' + p + 'o').onchange = co; $('#' + p + 'v').onchange = r2; cm();
}
function initT2() { casc('A'); casc('B'); const o = $('#Bm'); if (o.options.length > 1) { o.selectedIndex = 1; o.onchange() } $('#csv2').onclick = () => csv([...$('#cmp').rows].map(r => [...r.cells].map(c => c.textContent)), 'comparacion.csv') }
const pick = p => { const rs = D.filter(r => r.marca === $('#' + p + 'm').value && r.modelo === $('#' + p + 'o').value && vid(r) === $('#' + p + 'v').value).sort((a, b) => a.fecha_captura < b.fecha_captura ? 1 : -1); return rs[0] };
function r2() {
  if (!$('#Av') || !$('#Bv')) return; const a = pick('A'), b = pick('B'); if (!a || !b) return;
  for (const [p, r] of [['A', a], ['B', b]]) $('#' + p + 'c').innerHTML = `<p><b>${r.marca} ${r.modelo}</b> · ${r.version_limpia} · ${r.anio_modelo}<br>${usd(r.precio_lista_usd)} · ${r.combustible} · ${r.carroceria} · ${r.segmento ?? 'Sin información'}<br><small class="m">Registro ${r.tipo_registro} · ${r.empresa} · captura ${r.fecha_captura}</small></p>`;
  const f = (r, [l, k, t]) => t === 2 ? flag(r[k]) : t ? fm(r[k], 1) : (r[k] ?? 'No disponible');
  $('#cmp').innerHTML = `<tr><th>Característica</th><th>A</th><th>B</th><th>Dif. (A−B)</th><th>Dif. %</th></tr>` + SP.map(s => { const x = a[s[1]], y = b[s[1]], n = s[2] === 1 && nz(x) && nz(y); return `<tr><td>${s[0]}</td><td>${f(a, s)}</td><td>${f(b, s)}</td><td>${n ? fm(x - y, 1) : '—'}</td><td>${n ? sgn(pct(x, y)) : '—'}</td></tr>` }).join('');
  mk('c5', { type: 'bar', data: { labels: ['Precio lista', 'Descuento', 'Precio final calc.'], datasets: [{ label: 'A', data: [a.precio_lista_usd, a.descuento_usd, a.precio_final_calc_usd], backgroundColor: '#1f4fd8' }, { label: 'B', data: [b.precio_lista_usd, b.descuento_usd, b.precio_final_calc_usd], backgroundColor: '#94a3b8' }] }, options: { plugins: { title: { display: true, text: 'USD' } } } });
  const dual = (id, L) => mk(id, { type: 'bar', data: { labels: L.map(x => x[0]), datasets: [['A', a, '#1f4fd8'], ['B', b, '#ff6b35']].map(([n, r, c]) => ({ label: n + ' · ' + r.modelo, data: L.map(x => nz(r[x[1]]) ? r[x[1]] / (x[2] || 1) : null), backgroundColor: c })) } });
  dual('c14', [['Airbags', 'n_airbags'], ['Funciones ADAS', 'n_funciones_adas'], ['Equipos (Sí)', 'n_equipamiento'], ['Garantía (años)', 'garantia_anios'], ['Pantalla (pulg.)', 'pantalla_pulgadas']]);
  dual('c15', [['Largo', 'largo_mm', 1000], ['Ancho', 'ancho_mm', 1000], ['Alto', 'alto_mm', 1000], ['Entre ejes', 'distancia_ejes_mm', 1000]]);
  const w = (k, hi) => nz(a[k]) && nz(b[k]) && a[k] !== b[k] ? ((hi ? a[k] > b[k] : a[k] < b[k]) ? 'A' : 'B') : 'sin diferencia o sin datos';
  $('#res2').innerHTML = `<h3>¿Qué vehículo ofrece mejores características dentro de esta comparación?</h3><ul><li>Menor precio de lista: <b>${w('precio_lista_usd', 0)}</b> (dif. ${sgn(pct(a.precio_lista_usd, b.precio_lista_usd))} de A vs B)</li><li>Mayor potencia: <b>${w('potencia_hp', 1)}</b></li><li>Más funciones ADAS: <b>${w('n_funciones_adas', 1)}</b></li><li>Mayor garantía: <b>${w('garantia_anios', 1)}</b></li></ul><p class="m">No se declara un ganador absoluto: los criterios pueden pesar distinto según la necesidad. Los datos faltantes no se interpretan como ausencia de la característica.</p>`;
}
function csv(rows, name) { const t = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n'), u = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/csv' })), l = document.createElement('a'); l.href = u; l.download = name; l.click() }
// ---------- Pestaña 3 (simulación con fórmulas transparentes; NO es el modelo de ML)
const CF = [['tipo_motor_limpio', 'Tipo de motor'], ['transmision_limpia', 'Transmisión'], ['traccion_grupo', 'Tracción'], ['aro_pulgadas', 'Aro (pulgadas)'], ['tapiceria', 'Tapicería'], ['climatizador', 'Climatizador'], ['carroceria', 'Carrocería'], ['techo_panoramico', 'Techo panorámico', 1], ['camara_360', 'Cámara 360°', 1], ['carplay_android_auto', 'CarPlay / Android Auto', 1], ['llave_inteligente', 'Llave inteligente', 1], ['faros_led', 'Faros LED', 1], ['carga_inalambrica', 'Carga inalámbrica', 1], ['frenado_emergencia', 'Frenado de emergencia', 1]];
const COL = { Blanco: '#f8fafc', Negro: '#111827', Gris: '#6b7280', Plata: '#cbd5e1', Azul: '#1f4fd8', Rojo: '#dc2626', Verde: '#15803d' };
const DEF = { d: 0, m: 0, fx: CFG.fx, c: -5, o: 5 };
function initT3() {
  const prods = [...new Set(D.filter(price).map(r => r.id_producto))].sort();
  $('#par').innerHTML = `<h3>Parámetros (supuestos de simulación)</h3><select id="sp"><option value="__cfg">★ Según mi configuración</option>${prods.map(p => `<option>${p}</option>`).join('')}</select><p class="m">Configura tu auto (vacío = cualquiera):</p>${CF.map(([k, l, f]) => `<select id="c-${k}"><option value="">${l}: cualquiera</option>${f ? '<option value="1">Sí</option><option value="0">No</option>' : uniq(D, k).map(v => `<option>${v}</option>`).join('')}</select>`).join('')}<select id="c-color">${Object.keys(COL).map(c => `<option>Color: ${c}</option>`).join('')}</select>` +
    [['d', 'Descuento hipotético (%)', 0, 30], ['m', 'Ajuste de margen hipotético (%)', -20, 30], ['c', 'Escenario conservador (±%)', -30, 30], ['o', 'Escenario optimista (±%)', -30, 30]].map(([k, l, a, b]) => `<p>${l}: <b id="v${k}"></b><br><input type="range" id="s${k}" min="${a}" max="${b}" step="0.5" value="${DEF[k]}"></p>`).join('') +
    `<p>Tipo de cambio Bs por USD (supuesto editable, no es cotización oficial ni vigente):<br><input type="number" id="sfx" step="0.01" value="${DEF.fx}"></p><button class="btn s" id="rst">Restablecer</button><p class="m">Fórmula: Precio simulado = Base × (1 + (margen + escenario)/100) × (1 − descuento/100). Bs = USD × tipo de cambio. Es una simulación, no una predicción del modelo.</p>`;
  $$('#par input,#par select').forEach(e => e.oninput = r3); $('#rst').onclick = () => { for (const k of ['d', 'm', 'c', 'o']) $('#s' + k).value = DEF[k]; $('#sfx').value = DEF.fx; r3() };
}
function r3() {
  if (!$('#sp')) return; const cfgm = $('#sp').value === '__cfg', rs = cfgm ? D.filter(r => price(r) && CF.every(([k]) => { const v = $('#c-' + k).value; return !v || String(r[k]) === v })) : D.filter(r => r.id_producto === $('#sp').value && price(r)).sort((a, b) => a.fecha_captura < b.fecha_captura ? 1 : -1), base = !rs.length ? null : cfgm ? med(pv(rs)) : mean(pv(rs.filter(r => r.fecha_captura === rs[0].fecha_captura)));
  const col = $('#c-color').value.replace('Color: ', ''), pp = pv(rs);
  $('#cfgres').innerHTML = cfgm ? `<h3>Tu configuración en el mercado</h3><p><span class="sw" style="background:${COL[col]}"></span>Color <b>${col}</b> (solo visual: la base no publica sobreprecio por color). ${rs.length ? `Hay <b>${rs.length}</b> registros que coinciden (${uniq(rs, 'id_modelo').length} modelos), con precios de <b>${usd(Math.min(...pp))}</b> a <b>${usd(Math.max(...pp))}</b>; la mediana, usada como precio base, es <b>${usd(base)}</b>.` : '<b>Ningún vehículo coincide:</b> relaja alguna característica.'}</p>${rs.length ? '<p class="m">Ejemplos: ' + [...new Set(rs.map(r => r.id_producto))].slice(0, 5).join(' · ') + '</p>' : ''}` : '';
  const g = k => +$('#s' + k).value, fx = +$('#sfx').value; for (const k of ['d', 'm', 'c', 'o']) $('#v' + k).textContent = g(k) + '%';
  if (!nz(base) || !(fx > 0)) { $('#out').innerHTML = '<p class="warn">Faltan variables: precio base válido o tipo de cambio mayor que 0.</p>'; return }
  const sim = s => base * (1 + (g('m') + s) / 100) * (1 - g('d') / 100), fin = sim(0);
  $('#out').innerHTML = `<h3>Resultado</h3><div class="kpi"><small>Precio resultante</small><b>${usd(fin)} · Bs ${fm(fin * fx)}</b></div><table><tr><td>Precio base (${cfgm ? 'mediana de coincidencias' : 'captura ' + rs[0].fecha_captura})</td><td>${usd(base)}</td></tr><tr><td>Descuento simulado</td><td>${usd(base * g('d') / 100)}</td></tr><tr><td>Diferencia vs base</td><td>${usd(fin - base)} (${sgn(pct(fin, base))})</td></tr><tr><td>Equivalente base en Bs</td><td>Bs ${fm(base * fx)}</td></tr></table>`;
  const sc = [['Base original', base], ['Conservador', sim(g('c'))], ['Base', fin], ['Optimista', sim(g('o'))]];
  mk('c6', { type: 'bar', data: { labels: sc.map(x => x[0]), datasets: [{ label: 'USD', data: sc.map(x => x[1]), backgroundColor: ['#94a3b8', '#14b8a6', '#1f4fd8', '#f59e0b'] }, { label: 'Bs', data: sc.map(x => x[1] * fx), backgroundColor: '#94a3b855', hidden: true }] } });
  const xs = [...Array(9)].map((_, i) => fx * (0.9 + 0.025 * i));
  mk('c7', { type: 'line', data: { labels: xs.map(x => x.toFixed(2)), datasets: [{ label: 'Precio en Bs', data: xs.map(x => fin * x), borderColor: '#1f4fd8' }] }, options: { plugins: { title: { display: true, text: 'Bs según tipo de cambio supuesto (±10%)' } } } });
  const cm = Object.entries(grp(filt().filter(r => price(r) && r.id_producto !== $('#sp').value), r => r.id_modelo)).map(([k, v]) => [k, mean(pv(v))]).sort((a, b) => a[1] - b[1]), bj = cm.filter(x => x[1] < fin), al = cm.filter(x => x[1] >= fin);
  const all = [...cm, ['★ Tu simulación', fin]].sort((x, y) => x[1] - y[1]), ix = all.findIndex(x => x[0][0] === '★'), win = all.slice(Math.max(0, ix - 5), ix + 6);
  mk('c16', { type: 'bar', data: { labels: win.map(x => x[0]), datasets: [{ label: 'USD', data: win.map(x => x[1]), backgroundColor: win.map(x => x[0][0] === '★' ? '#ff6b35' : '#94a3b8') }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  $('#pos').innerHTML = `<h3>Posicionamiento (según filtros globales)</h3><p>Con ${usd(fin)}, el vehículo quedaría en la posición <b>${bj.length + 1} de ${cm.length + 1}</b> por precio. Modelos más baratos: ${bj.length}${bj.length ? ' (el más cercano: ' + bj[bj.length - 1][0] + ', ' + sgn(pct(fin, bj[bj.length - 1][1])) + ')' : ''}. Más caros: ${al.length}${al.length ? ' (el más cercano: ' + al[0][0] + ', ' + sgn(pct(fin, al[0][1])) + ')' : ''}.</p>`;
}
// ---------- Pestaña 4 (resultados del modelo entrenado en Colab)
function initT4() {
  const k = Object.keys(M.prueba || {}); if (!k.length) { $('#mi').innerHTML = '<p class="warn err">metricas_modelo.json sin métricas de prueba.</p>'; return }
  $('#fl4').innerHTML = `Conjunto: <select id="p-con"><option value="prueba">prueba</option><option value="validacion">validacion</option><option value="entrenamiento">entrenamiento</option><option value="">todos</option></select> Marca: <select id="p-mar"><option value="">todas</option>${uniq(P, 'marca').map(v => `<option>${v}</option>`).join('')}</select> Vehículo: <select id="p-veh"></select><div id="pind"></div>`;
  $$('#fl4 select').forEach(s => s.onchange = r4);
}
function r4() {
  const k = Object.keys(M.prueba || {}); if (!k.length || !$('#p-con')) return; const m = M.prueba[k[0]], refs = k.slice(1).map(x => M.prueba[x].MAE_usd), lo = M.dejar_un_modelo_fuera?.[k[0]];
  $('#mi').innerHTML = `<h3>Modelo</h3><p>Objetivo: <b>${M.variable_objetivo}</b> (${M.unidad}). Algoritmo: <b>${M.algoritmo}</b>. Datos: ${M.n_filas_con_precio} filas con precio de ${M.n_modelos_independientes} modelos independientes. Separación por modelo de vehículo (entrenamiento / validación / prueba). Veredicto del Colab: <b>${M.veredicto ?? 'No disponible'}</b>.</p>`;
  const nT = P.filter(r => r.conjunto === 'prueba').length, KP = [['MAE (prueba, USD)', usd(m.MAE_usd), 'Error absoluto medio'], ['RMSE (prueba, USD)', usd(m.RMSE_usd), 'Raíz del error cuadrático medio; penaliza errores grandes'], ['R² (prueba)', fm(m.R2, 2), 'Proporción de variación explicada; puede ser inestable con pocos modelos'], ['Referencia sencilla MAE (USD)', usd(Math.min(...refs)), 'Mejor predicción simple (mediana)'], ['MAE dejando un modelo fuera', usd(lo?.MAE_usd), 'Validación con todos los modelos por turnos'], ['Observaciones de prueba', fm(nT), 'Filas del conjunto de prueba']];
  $('#mk').innerHTML = KP.map(([l, v, t]) => `<div class="card kpi" title="${t}"><small>${l}</small><b>${v}</b><small>${t}</small></div>`).join('');
  const con = $('#p-con').value, mar = $('#p-mar').value, S = P.filter(r => nz(r.precio_real_usd) && nz(r.prediccion_usd) && (!con || r.conjunto === con) && (!mar || r.marca === mar));
  const mx = Math.max(1, ...S.map(r => Math.max(r.precio_real_usd, r.prediccion_usd)));
  mk('c8', { type: 'scatter', data: { datasets: [{ label: 'Vehículos', data: S.map(r => ({ x: r.precio_real_usd, y: r.prediccion_usd, r })), backgroundColor: '#ff6b3599' }, { type: 'line', label: 'Ideal', data: [{ x: 0, y: 0 }, { x: mx, y: mx }], borderColor: '#111', pointRadius: 0 }] }, options: { plugins: { tooltip: { callbacks: { label: c => c.raw.r ? `${c.raw.r.marca} ${c.raw.r.modelo}: real ${usd(c.raw.x)}, pred. ${usd(c.raw.y)}, error ${usd(c.raw.r.error_usd)}` : '' } } }, scales: { x: { title: { display: true, text: 'Real (USD)' } }, y: { title: { display: true, text: 'Predicho (USD)' } } } } });
  const bins = [...Array(13)].map((_, i) => -60 + i * 10), cnt = bins.map(() => 0); S.forEach(r => { if (nz(r.error_pct)) cnt[Math.max(0, Math.min(12, Math.floor((r.error_pct + 60) / 10)))]++ });
  mk('c9', { type: 'bar', data: { labels: bins.map(b => b + '%'), datasets: [{ label: 'Filas', data: cnt, backgroundColor: '#1f4fd8' }] } });
  const sh = [...SH].sort((a, b) => b.importancia_media_abs_usd - a.importancia_media_abs_usd).slice(0, 12);
  mk('c10', { type: 'bar', data: { labels: sh.map(x => x.caracteristica), datasets: [{ label: 'Impacto medio (USD)', data: sh.map(x => x.importancia_media_abs_usd), backgroundColor: '#14b8a6' }] }, options: { indexAxis: 'y' } });
  const sel = $('#p-veh'), prev = sel.value; sel.innerHTML = S.map(r => `<option value="${r.id_fila}">${r.marca} ${r.modelo} · ${r.version_limpia} · ${r.anio_modelo} · ${r.fecha_captura}</option>`).join(''); if (prev) sel.value = prev;
  const v = S.find(r => r.id_fila === sel.value);
  $('#pind').innerHTML = v ? `<table><tr><td>Precio observado</td><td>${usd(v.precio_real_usd)}</td></tr><tr><td>Precio predicho</td><td>${usd(v.prediccion_usd)}</td></tr><tr><td>Diferencia</td><td>${usd(v.error_usd)} (${sgn(v.error_pct)})</td></tr><tr><td>Tipo de predicción</td><td>${v.tipo_prediccion}</td></tr></table>` : '<p class="m">Sin registros para esta selección.</p>';
  $('#ind').innerHTML = `<h3>Indicadores del modelo</h3><p class="m">MAE = promedio de |real − predicho|. Error % = (predicho − real)/real × 100. Las predicciones de entrenamiento son optimistas (dentro de muestra). SHAP explica al modelo, no causalidad.</p>`;
  const em = Object.entries(grp(P.filter(r => nz(r.error_usd)), r => r.id_modelo)).map(([k, v]) => [k, mean(v.map(r => Math.abs(r.error_usd)))]).sort((x, y) => x[1] - y[1]);
  mk('c17', { type: 'bar', data: { labels: em.map(x => x[0]), datasets: [{ label: 'Error absoluto medio (USD)', data: em.map(x => x[1]), backgroundColor: '#8b5cf6' }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  const ve = Object.entries(grp(P.filter(r => nz(r.vs_esperado_pct)), r => r.id_modelo)).map(([k, v]) => [k, mean(v.map(r => r.vs_esperado_pct))]).sort((x, y) => x[1] - y[1]);
  mk('c18', { type: 'bar', data: { labels: ve.map(x => x[0]), datasets: [{ label: '% vs esperado', data: ve.map(x => x[1]), backgroundColor: ve.map(x => x[1] > 0 ? '#ff6b35' : '#14b8a6') }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });
  const pe = Object.entries(grp(P.filter(r => nz(r.vs_esperado_pct)), r => r.empresa)).map(([e, v]) => `${e} ${sgn(mean(v.map(r => r.vs_esperado_pct)))}`), tp = sh.slice(0, 3).map(x => x.caracteristica).join(', ');
  const mo = Object.entries(grp(P.filter(r => nz(r.vs_esperado_pct)), r => r.id_modelo)).map(([k, v]) => [k, mean(v.map(r => r.vs_esperado_pct))]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
  $('#rec').innerHTML = `<ul><li>Precio real frente a lo esperado por sus características (modelo aplicado sin ver ese modelo): ${pe.join('; ')}. Es una señal para investigar, no un veredicto.</li><li>Revisar los modelos más alejados de lo esperado: ${mo.map(x => x[0] + ' (' + sgn(x[1]) + ')').join(', ')}.</li><li>Variables más influyentes en el modelo: ${tp}.</li><li>Mejorar cobertura y calidad de datos: solo ${fm(IND.real?.n)} de ${fm(IND.todos?.n)} registros son reales.</li><li>Monitorear variaciones entre capturas (informe de Evidently).</li></ul>`;
}
function srcHtml() {
  const R = D, real = R.filter(r => r.tipo_registro === 'real').length, f = uniq(R, 'fecha_captura'), L = (t, u) => u ? `<a href="${u}" style="color:#1f4fd8" target="_blank" rel="noopener">${t}</a>` : `${t}: <b>pendiente de integración</b>`;
  return `<p>Periodo: ${f[0]} a ${f[f.length - 1]} (${f.length} capturas) · Registros: ${R.length} (${real} reales = ${fm(real / R.length * 100)}%, ${R.length - real} sintéticos) · Empresas: ${uniq(R, 'empresa').join(', ')}</p><p>Fuentes (URL): ${uniq(R, 'fuente_url').map(u => `<a style="color:#1f4fd8" href="${u}" target="_blank" rel="noopener">${u}</a>`).join(' · ')}</p><p>Unidades: precios en USD; potencia HP; torque Nm; dimensiones mm. Precios publicados (referenciales), no transaccionales; sin cuotas. Datos sintéticos: no son observaciones verificadas.</p><p>Generado: ${IND.fecha_generacion ?? 'No disponible'} · Commit: ${IND.commit ?? CFG.commit ?? 'pendiente'} · ${L('Repositorio', IND.repo ?? CFG.repo)} · ${L('Informe Evidently', IND.evidently ?? CFG.evidently)}</p><p class="m">Limitaciones: pocos modelos independientes, fichas técnicas incompletas, el modelo no ve marca ni costos. Sin datos de ventas, inventario, demanda ni rentabilidad.</p>`;
}
load();
