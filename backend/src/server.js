import express from 'express';
import cors from 'cors';
import neo4j from 'neo4j-driver';
import { run } from './db.js';

const app = express();
app.use(cors());
app.use(express.json());

const TIPOS = ['Servidor', 'MaquinaVirtual', 'EquipoRed', 'Aplicacion', 'BaseDatos', 'Servicio'];
const RELACIONES = ['ALOJADA_EN', 'CORRE_EN', 'USA_BD', 'DEPENDE_DE', 'CONECTADO_A'];
const tipoDe = (v) => `[l IN labels(${v}) WHERE l <> 'Componente'][0]`;

// Envuelve cada endpoint: mide el tiempo de respuesta y devuelve { ms, datos }
const h = (fn) => async (req, res) => {
    const t = process.hrtime.bigint();
    try {
        const datos = await fn(req);
        const ms = Number(process.hrtime.bigint() - t) / 1e6;
        res.json({ ms: Number(ms.toFixed(2)), datos });
    } catch (e) {
        console.error(e.message);
        res.status(400).json({ error: e.message });
    }
};

app.get('/api/salud', h(async () => 'ok'));

// 1 y 2. Registrar servidores, equipos de red, aplicaciones y bases de datos
app.post('/api/componentes', h(async (req) => {
    const { tipo, id, nombre, ...resto } = req.body;
    if (!TIPOS.includes(tipo)) throw new Error('tipo inválido. Usar: ' + TIPOS.join(', '));
    if (!id || !nombre) throw new Error('id y nombre son obligatorios');
    const r = await run(
        `MERGE (n:Componente {id: $id})
     SET n:${tipo}, n += $props
     RETURN n.id AS id, n.nombre AS nombre, ${tipoDe('n')} AS tipo`,
        { id, props: { nombre, ...resto } }
    );
    return r[0];
}));

// Búsqueda de componentes (para formularios y buscador)
app.get('/api/componentes', h(async (req) => {
    const { tipo, q = '' } = req.query;
    if (tipo && !TIPOS.includes(tipo)) throw new Error('tipo inválido');
    const label = tipo || 'Componente';
    return run(
        `MATCH (n:${label})
     WHERE toLower(n.nombre) CONTAINS toLower($q)
     RETURN n.id AS id, n.nombre AS nombre, ${tipoDe('n')} AS tipo, n.estado AS estado
     ORDER BY n.id LIMIT 50`,
        { q }
    );
}));

// 3. Crear relación entre componentes
app.post('/api/relaciones', h(async (req) => {
    const { origen, destino, tipo, ...props } = req.body;
    if (!RELACIONES.includes(tipo)) throw new Error('tipo inválido. Usar: ' + RELACIONES.join(', '));
    const r = await run(
        `MATCH (a:Componente {id: $origen}), (b:Componente {id: $destino})
     MERGE (a)-[r:${tipo}]->(b)
     SET r += $props
     RETURN a.id AS origen, type(r) AS tipo, b.id AS destino`,
        { origen, destino, props }
    );
    if (!r.length) throw new Error('No existe el origen o el destino');
    return r[0];
}));

// 4. Dependencias de una aplicación (hasta 3 niveles)
app.get('/api/aplicaciones/:id/dependencias', h(async (req) => {
    return run(
        `MATCH p = (a:Aplicacion {id: $id})-[:DEPENDE_DE|USA_BD*1..3]->(x)
     RETURN x.id AS id, x.nombre AS nombre, ${tipoDe('x')} AS tipo, min(length(p)) AS nivel
     ORDER BY nivel, id
     LIMIT 200`,
        { id: req.params.id }
    );
}));

// 5. Ruta más corta entre dos componentes
app.get('/api/rutas', h(async (req) => {
    const { origen, destino } = req.query;
    const r = await run(
        `MATCH (a:Componente {id: $origen}), (b:Componente {id: $destino})
     MATCH p = shortestPath((a)-[*..6]-(b))
     RETURN [n IN nodes(p) | {id: n.id, nombre: n.nombre, tipo: ${tipoDe('n')}}] AS nodos,
            [r IN relationships(p) | type(r)] AS relaciones,
            length(p) AS saltos`,
        { origen, destino }
    );
    return r.length ? { encontrada: true, ...r[0] } : { encontrada: false };
}));

// 6. Servicios que dependen de un servidor (impacto si cae)
app.get('/api/servidores/:id/impacto', h(async (req) => {
    const [servicios, resumen] = await Promise.all([
        run(
            `MATCH (s:Servidor {id: $id})<-[:ALOJADA_EN|CORRE_EN*1..2]-(x:Servicio)
       OPTIONAL MATCH (a:Aplicacion)-[:DEPENDE_DE]->(x)
       RETURN x.id AS id, x.nombre AS servicio, count(DISTINCT a) AS apps_afectadas
       ORDER BY apps_afectadas DESC`,
            { id: req.params.id }
        ),
        run(
            `MATCH (s:Servidor {id: $id})<-[:ALOJADA_EN|CORRE_EN*1..2]-(x)
       RETURN ${tipoDe('x')} AS tipo, count(DISTINCT x) AS cantidad`,
            { id: req.params.id }
        ),
    ]);
    return { servicios, resumen };
}));

// 7. Grafo para visualizar (formato vis-network: nodes y edges)
app.get('/api/grafo', h(async (req) => {
    const { centro } = req.query;
    const lim = neo4j.int(Math.min(Number(req.query.limite) || 150, 500));
    const campos = `a.id AS desde, a.nombre AS desdeNombre, ${tipoDe('a')} AS desdeTipo,
                  type(r) AS relacion,
                  b.id AS hacia, b.nombre AS haciaNombre, ${tipoDe('b')} AS haciaTipo`;
    const filas = centro
        ? await run(
            `MATCH (c:Componente {id: $centro})-[*1..2]-(x)
         WHERE x <> c
         WITH c, collect(DISTINCT x) + c AS ns
         UNWIND ns AS a
         MATCH (a)-[r]->(b)
         WHERE b IN ns
         RETURN ${campos}
         LIMIT $lim`,
            { centro, lim }
        )
        : await run(
            `MATCH (a:Componente)-[r]->(b:Componente)
         RETURN ${campos}
         LIMIT $lim`,
            { lim }
        );
    const nodes = new Map();
    const edges = [];
    for (const f of filas) {
        nodes.set(f.desde, { id: f.desde, label: f.desdeNombre, group: f.desdeTipo });
        nodes.set(f.hacia, { id: f.hacia, label: f.haciaNombre, group: f.haciaTipo });
        edges.push({ from: f.desde, to: f.hacia, label: f.relacion, arrows: 'to' });
    }
    return { nodes: [...nodes.values()], edges };
}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API lista en http://localhost:${PORT}`));