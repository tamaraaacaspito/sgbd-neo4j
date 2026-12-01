import neo4j from 'neo4j-driver';
import 'dotenv/config';

export const driver = neo4j.driver(
    process.env.NEO4J_URI || 'bolt://localhost:7687',
    neo4j.auth.basic(
        process.env.NEO4J_USER || 'neo4j',
        process.env.NEO4J_PASSWORD || 'clave12345'
    )
);

const nativo = (v) => {
    if (neo4j.isInt(v)) return v.toNumber();
    if (Array.isArray(v)) return v.map(nativo);
    if (v && typeof v === 'object') {
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nativo(x)]));
    }
    return v;
};

export async function run(cypher, params = {}) {
    const session = driver.session();
    try {
        const res = await session.run(cypher, params);
        return res.records.map((r) => nativo(r.toObject()));
    } finally {
        await session.close();
    }
}