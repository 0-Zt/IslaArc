# Propuesta: la isla viva

Revisión del juego en la v0.22 y propuestas ordenadas (22 de diciembre de 2026). Lo gráfico de la primera parte ya está hecho en la v0.23; las propuestas 1 y 2 están hechas en la v0.24, y la 3 y los dos primeros vecinos de la 4, en la v0.25, y la 5 en la v0.26. Lo demás espera decisión.

## Lo que encontró la revisión

| Tema | Hallazgo | Estado |
| --- | --- | --- |
| Luz | De día el sol pasaba justo detrás de la cámara: todo se veía plano y cada cosa tapaba su propia sombra | Arreglado (v0.23) |
| Suelo | Las casillas se leían como un tablero, y las líneas punteadas del bosque se veían siempre | Arreglado (v0.23) |
| Cuevas | Muy oscuras, con anillos alrededor de la luz; la cámara casi solo mostraba los sombreros | Arreglado (v0.23) |
| Rendimiento | Cerca de 440 órdenes de dibujo por cuadro con la isla construida | Ahora unas 256 (v0.23) |
| Rendimiento | Los árboles son la mayor parte de los triángulos | Pendiente |
| Figuras | Nunca cambian: misma vida en combate, misma fuerza y mismo aspecto del capítulo 1 al 13 | Arreglado (v0.24) |
| Figuras | Sin una orden se quedan quietas con «zzz» | Arreglado (v0.24) |
| Edificios | Subir de nivel solo agrega un banderín | Arreglado (v0.25) |
| Isla | Fuera del equipo y los ayudantes, no vive nadie en ella | Dos vecinos (v0.25) |
| Pruebas | Las pruebas automáticas no están guardadas en el repositorio | Las dos de la v0.24 ya están en `pruebas/`; faltan los capítulos |

## 1. Figuras que crecen (hecho, v0.24)

Cada figura gana experiencia en lo que hace: talar, picar, construir, pescar, pelear. Cinco niveles por figura.

- **Se nota al jugar:** más vida en combate, trabajo más rápido y una habilidad nueva en los niveles 3 y 5.
- **Se nota a la vista:** un detalle nuevo por nivel, sobre el mismo cuerpo.

| Figura | Nivel 3 | Nivel 5 |
| --- | --- | --- |
| Arci | Delantal y cinturón de herramientas · golpea dos bloques a la vez | Hombreras de barro cocido · levanta edificios al doble |
| Musgo | Flores en la cabeza · planta de a tres | Un arbolito que crece · los retoños cerca de él crecen al doble |
| Brasa | Grietas más anchas · el mineral cercano sale fundido | Corona de llamas · mantiene encendido el horno desde lejos |
| Marea | Capa de espuma · los peces se acercan | Caracola en la espalda · riega toda una zona |

## 2. Figuras con vida propia, la IA interna (hecho, v0.24)

No necesita internet ni un modelo de lenguaje. Cada figura libre puntúa varias acciones según lo que pasa a su alrededor y elige la mejor, con un poco de azar y de personalidad.

| Mira | Puede decidir |
| --- | --- |
| Hora, clima, almacén, obras pendientes, quién está cerca, su cansancio | Trabajar en lo que falta, conversar, sentarse junto al fuego, dormir de noche, celebrar, mirar el mar |

- **Tus órdenes siempre mandan.** La IA solo decide cuando la figura está libre.
- **Personalidad:** Arci busca obras, Musgo cuida árboles, Brasa se queda cerca del horno, Marea va a la orilla.
- **Control:** un interruptor por figura, «Trabajar por su cuenta».

## 3. Una isla que crece a la vista (hecho, v0.25; faltan los senderos solos)

- **Cada nivel cambia el edificio:** segundo piso, chimenea, toldo, jardín, luces.
- **Etapas de la isla:** campamento, aldea, pueblo, ciudad de arcilla. Cada etapa cambia el muelle, los faroles y la plaza.
- **Senderos que aparecen solos** donde las figuras caminan mucho.

## 4. Vecinos con un oficio (hormiga y cangrejo hechos, v0.25)

Personajes pequeños con una sola tarea clara, movidos por la misma IA. Llegan cuando la isla cumple algo.

| Vecino | Qué hace | Cuándo llega |
| --- | --- | --- |
| La hormiga cargadora | Lleva materiales de los puestos al almacén | Tres puestos |
| El topo jardinero | Riega y replanta el bosque | Bosque grande |
| El cangrejo guardián | Junta lo que trae la marea y avisa de cosas raras | Muelle nivel 2 |
| La luciérnaga farolera | Enciende los faroles al anochecer | Cuatro faroles |
| Gallinas de barro | Pasean, huyen y dejan arcilla | Corral |

## 5. Cosas que pasan (hecho, v0.26)

- **Clima:** lluvia que hace crecer el bosque, niebla que trae al barco fantasma, viento fuerte que bota ramas.
- **Visitas y pequeños problemas:** una gaviota ladrona, un vecino perdido, una noche de estrellas fugaces.
- **Regla:** ninguno castiga por no jugar.

## 6. Lo técnico que falta

- Árboles más livianos cuando la cámara está lejos.
- Guardar las pruebas automáticas dentro del repositorio.
- Partir `cave.ts` (cerca de 1.600 líneas) por zonas antes de agregar otra.
- Usar en las otras islas el mismo suelo y el mismo mar de la isla principal.

## Orden sugerido

| Versión | Qué trae | Por qué en ese lugar |
| --- | --- | --- |
| v0.24 (hecho) | Figuras que crecen y con vida propia (1 y 2) | Es lo que más cambia el juego y la base de los vecinos |
| v0.25 (hecho) | Isla que crece y los dos primeros vecinos (3 y 4) | Usa la IA ya probada |
| v0.26 (hecho) | Clima y eventos (5) | Da motivos para volver |
| v0.27 | El origen, capítulo 14 | Llega con figuras que ya crecieron contigo |
