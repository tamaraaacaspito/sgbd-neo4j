// URL del backend. Se puede cambiar con ?api=http://otro-host:3000
const API = new URLSearchParams(location.search).get('api') || 'http://localhost:3000';

const TIPOS = {
  Servidor:       { color: '#c2410c', shape: 'box',      label: 'Servidor' },
  MaquinaVirtual: { color: '#7c3aed', shape: 'square',   label: 'Máquina virtual' },
  EquipoRed:      { color: '#0f766e', shape: 'diamond',  label: 'Equipo de red' },
  Aplicacion:     { color: '#2563eb', shape: 'dot',      label: 'Aplicación' },
  BaseDatos:      { color: '#b45309', shape: 'database', label: 'Base de datos' },
  Servicio:       { color: '#be185d', shape: 'hexagon',  label: 'Servicio' },
};

const RELACIONES = {
  ALOJADA_EN:  { color: '#c2410c', label: 'Alojada en' },
  CORRE_EN:    { color: '#7c3aed', label: 'Corre en' },
  USA_BD:      { color: '#b45309', label: 'Usa base de datos' },
  DEPENDE_DE:  { color: '#2563eb', label: 'Depende de' },
  CONECTADO_A: { color: '#0f766e', label: 'Conectado a' },
};

const $ = (id) => document.getElementById(id);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

let network = null;
let nodes = new vis.DataSet();
let edges = new vis.DataSet();
let centroActual = null;
let fisicaActiva = true;
const tiposOcultos = new Set();

// ---------- Opciones de vis-network ----------
function opciones() {
  const groups = {};
  for (const [tipo, t] of Object.entries(TIPOS)) {
    groups[tipo] = {
      shape: t.shape,
      color: { background: t.color, border: t.color, highlight: { background: t.color, border: css('--ink') }, hover: { background: t.color, border: css('--ink') } },
      font: { color: css('--ink') },
    };
  }
  return {
    groups,
    nodes: { size: 16, borderWidth: 2, font: { size: 12, face: 'IBM Plex Sans, sans-serif', color: css('--ink') } },
    edges: {
      width: 1.5,
      arrows: { to: { enabled: true, scaleFactor: 0.6 } },
      smooth: { type: 'continuous' },
      font: { size: 10, face: 'IBM Plex Sans, sans-serif', color: css('--muted'), strokeWidth: 3, strokeColor: css('--bg'), align: 'middle' },
      selectionWidth: 2,
    },
    interaction: { hover: true, tooltipDelay: 200, navigationButtons: false, keyboard: false },
    physics: {
      solver: 'forceAtlas2Based',
      forceAtlas2Based: { gravitationalConstant: -60, springLength: 110, springConstant: 0.06, avoidOverlap: 0.6 },
      stabilization: { iterations: 250, updateInterval: 25 },
    },
  };
}

function crearRed() {
  network = new vis.Network($('grafo'), { nodes, edges }, opciones());

  network.on('stabilizationIterationsDone', () => {
    network.fit({ animation: { duration: 400 } });
    setFisica(false);
  });
  network.on('click', (p) => {
    if (p.nodes.length) mostrarDetalle(p.nodes[0]);
    else $('detalle').hidden = true;
  });
  network.on('doubleClick', (p) => {
    if (p.nodes.length) cargar(p.nodes[0]);
  });
}

function setFisica(on) {
  fisicaActiva = on;
  network.setOptions({ physics: { enabled: on } });
  $('fisica').textContent = on ? 'Detener' : 'Mover';
}

// ---------- Carga de datos ----------
function mensaje(texto, esError = false) {
  const m = $('mensaje');
  m.hidden = !texto;
  m.textContent = texto || '';
  m.classList.toggle('error', esError);
}

async function cargar(centro = $('centro').value.trim()) {
  const limite = $('limite').value;
  const url = new URL('/api/grafo', API);
  if (centro) url.searchParams.set('centro', centro);
  url.searchParams.set('limite', limite);

  $('centro').value = centro;
  mensaje('Cargando grafo…');
  $('detalle').hidden = true;
  const t0 = performance.now();

  try {
    const resp = await fetch(url);
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || `Error ${resp.status}`);
    const total = performance.now() - t0;

    const { nodes: ns, edges: es } = json.datos;
    centroActual = centro || null;

    if (!ns.length) {
      nodes.clear(); edges.clear();
      mensaje(centro
        ? `No hay relaciones para "${centro}". Revisa que el ID exista (por ejemplo APP-000001).`
        : 'La base de datos no tiene relaciones. Ejecuta el seed del backend.');
      actualizarStats(0, 0, json.ms, total);
      actualizarLeyendas();
      return;
    }
    mensaje('');
    dibujar(ns, es);
    actualizarStats(ns.length, es.length, json.ms, total);
  } catch (e) {
    const sinConexion = e instanceof TypeError;
    mensaje(sinConexion
      ? `No se pudo conectar con el backend en ${API}. ¿Está corriendo "npm.cmd start"?`
      : e.message, true);
  }
}

function dibujar(ns, es) {
  nodes.clear();
  edges.clear();

  nodes.add(ns.map((n) => {
    const esCentro = n.id === centroActual;
    return {
      ...n,
      hidden: tiposOcultos.has(n.group),
      size: esCentro ? 26 : 16,
      borderWidth: esCentro ? 4 : 2,
      color: esCentro ? { border: css('--focus') } : undefined,
      font: esCentro ? { size: 14, bold: true } : undefined,
      title: `${n.id}\n${TIPOS[n.group]?.label ?? n.group}`,
    };
  }));

  edges.add(es.map((e, i) => ({
    ...e,
    id: i,
    color: { color: RELACIONES[e.label]?.color ?? '#888', opacity: 0.8 },
    label: $('verEtiquetas').checked ? e.label : undefined,
    _tipo: e.label,
  })));

  actualizarLeyendas();
  network.setOptions(opciones());
  setFisica(true);
  network.stabilize();
}

// ---------- Panel lateral ----------
function actualizarStats(n, e, ms, total) {
  $('stNodos').textContent = n;
  $('stAristas').textContent = e;
  $('stMs').textContent = ms != null ? `${ms} ms` : '–';
  $('stTotal').textContent = total != null ? `${total.toFixed(0)} ms` : '–';
}

function actualizarLeyendas() {
  const porTipo = {};
  nodes.forEach((n) => { porTipo[n.group] = (porTipo[n.group] || 0) + 1; });
  const porRel = {};
  edges.forEach((e) => { porRel[e._tipo] = (porRel[e._tipo] || 0) + 1; });

  $('leyendaNodos').innerHTML = Object.entries(TIPOS).map(([k, t]) => `
    <li><label>
      <input type="checkbox" data-tipo="${k}" ${tiposOcultos.has(k) ? '' : 'checked'}>
      <span class="swatch" style="color:${t.color};border-color:${t.color};border-radius:${t.shape === 'dot' ? '50%' : t.shape === 'diamond' ? '2px' : '3px'}"></span>
      ${t.label}<span class="count">${porTipo[k] || 0}</span>
    </label></li>`).join('');

  $('leyendaRel').innerHTML = Object.entries(RELACIONES).map(([k, r]) => `
    <li><span class="line-swatch" style="border-color:${r.color}"></span>${r.label}
    <span class="count" style="margin-left:auto;color:var(--muted)">${porRel[k] || 0}</span></li>`).join('');
}

$('leyendaNodos').addEventListener('change', (ev) => {
  const tipo = ev.target.dataset.tipo;
  if (!tipo) return;
  ev.target.checked ? tiposOcultos.delete(tipo) : tiposOcultos.add(tipo);
  nodes.update(nodes.get({ filter: (n) => n.group === tipo }).map((n) => ({ id: n.id, hidden: tiposOcultos.has(tipo) })));
});

function mostrarDetalle(id) {
  const n = nodes.get(id);
  if (!n) return;
  const salientes = edges.get({ filter: (e) => e.from === id });
  const entrantes = edges.get({ filter: (e) => e.to === id });
  const li = (e, otro, flecha) =>
    `<li>${RELACIONES[e._tipo]?.label ?? e._tipo} ${flecha} <a data-id="${otro}">${otro}</a> <small>${nodes.get(otro)?.label ?? ''}</small></li>`;

  $('detalleCuerpo').innerHTML = `
    <div class="nombre">${n.label}</div>
    <div class="meta">${n.id} · ${TIPOS[n.group]?.label ?? n.group}</div>
    <strong>Salen (${salientes.length})</strong>
    <ul>${salientes.map((e) => li(e, e.to, '→')).join('') || '<li>Ninguna</li>'}</ul>
    <strong>Llegan (${entrantes.length})</strong>
    <ul>${entrantes.map((e) => li(e, e.from, '←')).join('') || '<li>Ninguna</li>'}</ul>`;
  $('detalle').hidden = false;
}

$('detalleCuerpo').addEventListener('click', (ev) => {
  const id = ev.target.dataset.id;
  if (!id) return;
  network.selectNodes([id]);
  network.focus(id, { scale: 1, animation: { duration: 400 } });
  mostrarDetalle(id);
});

// ---------- Eventos ----------
$('cargar').addEventListener('click', () => cargar());
$('centro').addEventListener('keydown', (e) => { if (e.key === 'Enter') cargar(); });
$('limite').addEventListener('change', () => cargar());
document.querySelectorAll('.chip').forEach((c) =>
  c.addEventListener('click', () => cargar(c.dataset.centro)));

$('verEtiquetas').addEventListener('change', (e) => {
  edges.update(edges.get().map((x) => ({ id: x.id, label: e.target.checked ? x._tipo : undefined })));
});
$('ajustar').addEventListener('click', () => network.fit({ animation: { duration: 400 } }));
$('fisica').addEventListener('click', () => setFisica(!fisicaActiva));

crearRed();
actualizarLeyendas();
cargar('APP-000001');
