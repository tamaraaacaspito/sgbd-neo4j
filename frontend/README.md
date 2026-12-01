# Frontend: mapa de infraestructura

Página estática (HTML + JS) que dibuja el grafo con [vis-network](https://visjs.github.io/vis-network/) usando `GET /api/grafo?centro=APP-000001`.

## Cómo abrirla
1. Con el backend corriendo (`npm.cmd start` en `backend/`), abrir `frontend/index.html` en el navegador.
   - O servirla: `npx serve frontend` y abrir la URL que indique.
2. Si el backend no está en `http://localhost:3000`, usar `index.html?api=http://host:puerto`.

## Qué hace
- Muestra el componente central y lo que está a 2 saltos (nodo central resaltado).
- Colores y formas por tipo de componente; color por tipo de relación.
- Clic en un nodo: detalle con sus relaciones. Doble clic: recentra el grafo en ese nodo.
- Filtro por tipo, límite de relaciones, etiquetas on/off.
- Muestra el tiempo de la consulta Neo4j (`ms` que devuelve la API) y el tiempo total, útil para la sección de pruebas de rendimiento del informe.
