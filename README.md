# Sistema de gestión de dependencias de infraestructura (Neo4j)

Proyecto final NoSQL, UPAO. Grafo de servidores, máquinas virtuales, equipos de red,
aplicaciones, bases de datos y servicios, con API REST (Node.js) y visualización web.

## Requisitos
Docker, Node.js 18 o superior.

## Cómo ejecutarlo (en PowerShell usar `npm.cmd` si bloquea `npm`)
1. `docker compose up -d`
2. `cd backend`
3. `Copy-Item .env.example .env`
4. `npm install`
5. `npm run seed -- 1.5` (carga 105 150 registros y crea restricciones e índices)
6. `npm start` (API en http://localhost:3000)
7. Abrir `frontend/index.html` en el navegador

## Endpoints
- POST /api/componentes · GET /api/componentes
- POST /api/relaciones
- GET /api/aplicaciones/:id/dependencias
- GET /api/rutas?origen=X&destino=Y
- GET /api/servidores/:id/impacto
- GET /api/grafo?centro=ID&limite=150

## Pruebas de rendimiento
Con la API corriendo: `node scripts/bench.js 100`

## Respaldo (la edición Community exige detener la base)
    docker compose stop neo4j
    docker run --rm -v "${PWD}/data:/data" -v "${HOME}/backups:/backups" neo4j:5 neo4j-admin database dump neo4j --to-path=/backups
    docker compose start neo4j

Usuario y clave de Neo4j en entorno local: neo4j / clave12345 (solo para pruebas).