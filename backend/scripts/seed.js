import neo4j from 'neo4j-driver';
import 'dotenv/config';

const ESCALA = Number(process.argv[2] || 1);
const base = { red: 100, srv: 1000, vm: 4000, app: 10000, bd: 3000, svc: 2000 };
const N = Object.fromEntries(
    Object.entries(base).map(([k, v]) => [k, Math.round(v * ESCALA)])
);
const LOTE = 5000;

const driver = neo4j.driver(
    process.env.NEO4J_URI || 'bolt://localhost:7687',
    neo4j.auth.basic(
        process.env.NEO4J_USER || 'neo4j',
        process.env.NEO4J_PASSWORD || 'clave12345'
    )
);

const pad = (i) => String(i).padStart(6, '0');
const pick = (arr, i) => arr[i % arr.length];
const ref = (pref, i, n) => `${pref}-${pad(((i - 1) % n) + 1)}`;

const SO = ['Ubuntu 22.04', 'Windows Server 2022', 'RHEL 9', 'Debian 12'];
const ESTADO = ['activo', 'activo', 'activo', 'mantenimiento', 'caido'];
const TIPO_RED = ['switch', 'router', 'firewall'];
const MOTORES = ['PostgreSQL', 'MySQL', 'Oracle', 'MongoDB', 'SQL Server'];
const CRIT = ['baja', 'media', 'alta', 'critica'];
const PROTO = ['HTTP', 'HTTPS', 'TCP', 'gRPC'];
const SEDES = ['Lima', 'Trujillo', 'Arequipa', 'Cusco'];

const ESQUEMA = [
    'CREATE CONSTRAINT componente_id IF NOT EXISTS FOR (n:Componente) REQUIRE n.id IS UNIQUE',
    'CREATE INDEX componente_nombre IF NOT EXISTS FOR (n:Componente) ON (n.nombre)',
    'CREATE INDEX aplicacion_criticidad IF NOT EXISTS FOR (n:Aplicacion) ON (n.criticidad)',
    'CREATE INDEX servidor_estado IF NOT EXISTS FOR (n:Servidor) ON (n.estado)',
    'CREATE CONSTRAINT aplicacion_id IF NOT EXISTS FOR (n:Aplicacion) REQUIRE n.id IS UNIQUE',
    'CREATE CONSTRAINT servidor_id IF NOT EXISTS FOR (n:Servidor) REQUIRE n.id IS UNIQUE'
];

const NODOS = [
    { label: 'EquipoRed', n: N.red, build: (i) => ({ id: `RED-${pad(i)}`, nombre: `red-${pad(i)}`, tipo: pick(TIPO_RED, i), ip: `10.0.${i % 250}.${1 + (i % 250)}` }) },
    { label: 'Servidor', n: N.srv, build: (i) => ({ id: `SRV-${pad(i)}`, nombre: `srv-${pad(i)}`, ip: `10.1.${(i >> 8) % 256}.${i % 256}`, so: pick(SO, i), ubicacion: pick(SEDES, i), estado: pick(ESTADO, i) }) },
    { label: 'MaquinaVirtual', n: N.vm, build: (i) => ({ id: `VM-${pad(i)}`, nombre: `vm-${pad(i)}`, ip: `10.2.${(i >> 8) % 256}.${i % 256}`, so: pick(SO, i + 1), estado: pick(ESTADO, i + 2) }) },
    { label: 'Aplicacion', n: N.app, build: (i) => ({ id: `APP-${pad(i)}`, nombre: `app-${pad(i)}`, version: `1.${i % 10}.${i % 7}`, criticidad: pick(CRIT, i) }) },
    { label: 'BaseDatos', n: N.bd, build: (i) => ({ id: `BD-${pad(i)}`, nombre: `bd-${pad(i)}`, motor: pick(MOTORES, i), puerto: pick([5432, 3306, 1521, 27017, 1433], i) }) },
    { label: 'Servicio', n: N.svc, build: (i) => ({ id: `SVC-${pad(i)}`, nombre: `svc-${pad(i)}`, puerto: pick([80, 443, 8080, 9000], i), protocolo: pick(PROTO, i) }) },
];

const RELACIONES = [
    { tipo: 'ALOJADA_EN', n: N.vm, fila: (i) => ({ a: `VM-${pad(i)}`, b: ref('SRV', i, N.srv), p: {} }) },
    { tipo: 'CONECTADO_A', n: N.srv, fila: (i) => ({ a: `SRV-${pad(i)}`, b: ref('RED', i, N.red), p: { ancho_banda_mbps: pick([100, 1000, 10000], i) } }) },
    { tipo: 'CORRE_EN', n: N.app, fila: (i) => ({ a: `APP-${pad(i)}`, b: ref('VM', i, N.vm), p: {} }) },
    { tipo: 'CORRE_EN', n: N.bd, fila: (i) => ({ a: `BD-${pad(i)}`, b: ref('SRV', i, N.srv), p: {} }) },
    { tipo: 'CORRE_EN', n: N.svc, fila: (i) => ({ a: `SVC-${pad(i)}`, b: ref('VM', i * 2, N.vm), p: {} }) },
    { tipo: 'USA_BD', n: N.app, fila: (i) => ({ a: `APP-${pad(i)}`, b: ref('BD', i, N.bd), p: {} }) },
    { tipo: 'DEPENDE_DE', n: N.app, fila: (i) => ({ a: `APP-${pad(i)}`, b: ref('SVC', i, N.svc), p: { criticidad: pick(CRIT, i) } }) },
    {
        tipo: 'DEPENDE_DE',
        n: N.app,
        fila: (i) => {
            let j = ((i * 7 + 2) % N.app) + 1;
            if (j === i) j = (j % N.app) + 1;
            return { a: `APP-${pad(i)}`, b: `APP-${pad(j)}`, p: { criticidad: pick(CRIT, i + 1) } };
        },
    },
];

async function ejecutar(cypher, params = {}) {
    const s = driver.session();
    try {
        return await s.run(cypher, params);
    } finally {
        await s.close();
    }
}

async function enLotes(cypher, filas) {
    for (let i = 0; i < filas.length; i += LOTE) {
        await ejecutar(cypher, { rows: filas.slice(i, i + LOTE) });
    }
}

const t0 = Date.now();
console.log('Escala:', ESCALA, N);

console.log('Limpiando base...');
await ejecutar('MATCH (n) CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 10000 ROWS');

console.log('Creando esquema...');
for (const q of ESQUEMA) await ejecutar(q);
await ejecutar('CALL db.awaitIndexes(60)');

let totalNodos = 0;
for (const g of NODOS) {
    const filas = [];
    for (let i = 1; i <= g.n; i++) filas.push(g.build(i));
    await enLotes(`UNWIND $rows AS r CREATE (n:Componente:${g.label}) SET n = r`, filas);
    totalNodos += filas.length;
    console.log(`  ${g.label}: ${filas.length}`);
}

let totalRel = 0;
for (const r of RELACIONES) {
    const filas = [];
    for (let i = 1; i <= r.n; i++) filas.push(r.fila(i));
    await enLotes(
        `UNWIND $rows AS r
     MATCH (a:Componente {id: r.a})
     MATCH (b:Componente {id: r.b})
     CREATE (a)-[x:${r.tipo}]->(b)
     SET x += r.p`,
        filas
    );
    totalRel += filas.length;
    console.log(`  ${r.tipo}: ${filas.length}`);
}

console.log(`Listo: ${totalNodos} nodos + ${totalRel} relaciones = ${totalNodos + totalRel} registros`);
console.log(`Tiempo de carga: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await driver.close();