const BASE = 'http://localhost:3000/api';
const REPS = Number(process.argv[2] || 100);
const CALENTAMIENTO = 10;

const pad = (n) => String(n).padStart(6, '0');
const rnd = (n) => pad(1 + Math.floor(Math.random() * n));

const pruebas = [
    ['Dependencias de una aplicación', () => `/aplicaciones/APP-${rnd(15000)}/dependencias`],
    ['Ruta más corta entre dos componentes', () => `/rutas?origen=APP-${rnd(15000)}&destino=SRV-${rnd(1500)}`],
    ['Impacto de un servidor', () => `/servidores/SRV-${rnd(1500)}/impacto`],
    ['Subgrafo para visualizar', () => `/grafo?centro=APP-${rnd(15000)}`],
    ['Búsqueda por nombre', () => `/componentes?tipo=Servidor&q=srv-00${Math.floor(Math.random() * 10)}`],
];

const percentil = (arr, p) => arr[Math.min(arr.length - 1, Math.ceil((p / 100) * arr.length) - 1)];
const f = (x) => Number(x.toFixed(2));

async function una(ruta) {
    const t = process.hrtime.bigint();
    const res = await fetch(BASE + ruta);
    const json = await res.json();
    const total = Number(process.hrtime.bigint() - t) / 1e6;
    if (json.error) throw new Error(json.error);
    return { servidor: json.ms, total };
}

const tabla = [];
for (const [nombre, genRuta] of pruebas) {
    for (let i = 0; i < CALENTAMIENTO; i++) await una(genRuta());
    const servidor = [];
    const total = [];
    for (let i = 0; i < REPS; i++) {
        const r = await una(genRuta());
        servidor.push(r.servidor);
        total.push(r.total);
    }
    servidor.sort((a, b) => a - b);
    total.sort((a, b) => a - b);
    const prom = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    tabla.push({
        consulta: nombre,
        repeticiones: REPS,
        'prom_ms (API+BD)': f(prom(servidor)),
        'p95_ms (API+BD)': f(percentil(servidor, 95)),
        'min_ms': f(servidor[0]),
        'max_ms': f(servidor[servidor.length - 1]),
        'prom_ms (total HTTP)': f(prom(total)),
    });
}
console.table(tabla);