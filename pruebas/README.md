# Pruebas automáticas

Abren el juego en un navegador sin ventana y lo hacen avanzar rápido con el enlace `#debug`.

```
npm run build
(cd dist && python3 -m http.server 8766) &
pip install playwright
python3 pruebas/vida.py    # vida propia: qué hace cada figura de día, de noche, con órdenes y con el interruptor apagado
python3 pruebas/pelea.py   # niveles: una pelea en las Profundidades al nivel 1 y al subir a 5
python3 pruebas/vecinos.py # mejoras de edificios, vecinos y etapas de la isla
python3 pruebas/clima.py   # lluvia, viento, niebla, visitas y 25 minutos sin tocar nada
```

Imprimen lo que pasó y, al final, la lista de errores (`[]` si no hubo). Con `JUEGO=http://…` se prueba otra copia.

- `capitulo14.py`: el capítulo 14 completo, del barco al mirador, con recargas en medio (usa `JUEGO` y `SALIDA`).
- `capitulo15.py`: el capítulo 15 completo con toques: las cinco casas, los gatos, la torre, el Guardián y la vuelta.
- `dibujar_ciudad.py`: genera el mapa y los textos de la ciudad y comprueba que cada figura llega a su cama.
