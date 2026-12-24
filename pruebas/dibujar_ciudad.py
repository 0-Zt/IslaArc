"""Dibuja src/data/ciudad.json (mapa, textos y capitulo 15) y comprueba que cada figura llega a su cama. Correr desde la raiz del repo."""
import json
from collections import deque
W,H=33,31
g=[['#']*W for _ in range(H)]
def R(x0,z0,x1,z1,c='.'):
    for z in range(z0,z1+1):
        for x in range(x0,x1+1): g[z][x]=c
def P(c,*ps):
    for x,z in ps: g[z][x]=c
R(11,12,21,19);R(15,4,17,11);R(15,20,17,28);R(2,14,10,16);R(22,14,30,16)
R(2,17,3,28);R(29,17,30,28);R(2,28,30,28);R(15,1,17,2);P('>',(16,1));P('D',(16,3));P('S',(16,29))
rooms=[{"who":"musgo","r":[1,6,7,13]},{"who":"brasa","r":[25,6,31,13]},{"who":"bruma","r":[8,4,14,10]},{"who":"","r":[18,4,24,10]},{"who":"arci","r":[6,21,14,27]},{"who":"marea","r":[18,21,26,27]}]
for q in rooms: x0,z0,x1,z1=q['r'];R(x0,z0,x1,z1,'%');R(x0+1,z0+1,x1-1,z1-1,'.')
P('.',(4,13),(28,13),(18,7),(14,24),(18,24));P('r',(14,7))
# Arci: la caja en el paso
R(10,22,10,26,'%');P('B',(10,24));P('y',(7,22));P('z',(9,22),(7,24),(12,22),(12,26));P('K',(7,26))
# Musgo: enredadera y pasto
R(2,9,6,9,'%');P('V',(4,9));P('y',(2,7));P('z',(6,7),(2,11),(6,12));P('h',(3,11),(4,11),(5,10),(3,10))
# Brasa: brasas
R(26,9,30,9,'b');P('y',(29,7));P('z',(26,7),(26,12),(30,11))
# Marea: el canal
R(22,22,22,26,'w');P('y',(25,23));P('z',(20,22),(20,26),(24,22));P('K',(24,26));P('v',(25,26))
# Bruma
P('y',(10,5));P('z',(12,5),(9,8),(13,9));P('v',(9,9))
# escuela
P('L',(21,5));P('z',(20,7),(22,7),(20,9),(22,9),(19,5));P('K',(23,5));P('v',(23,9))
# plaza y calles
R(15,14,17,16,'+');P('e',(15,18),(16,18),(17,18))
P('/',(11,12),(21,12),(11,19),(21,19),(15,6),(17,10),(17,22),(15,26),(6,16),(9,14),(23,14),(27,16),(3,22),(29,22))
P('L',(12,13),(30,16),(2,14));P('z',(20,13),(12,18),(20,18),(8,28),(24,28))
P('v',(2,28),(30,28),(30,14),(2,16))
m=[''.join(r) for r in g]
assert all(len(r)==W for r in m)
pas=set('.,S>DBVhrby')-{'y'}
def reach(who):
    ok=set('.,S>DBVh');ok|={'brasa':{'b'},'marea':{'w'},'bruma':{'r'}}.get(who,set())
    q=deque([(16,28)]);s={(16,28)}
    while q:
        x,z=q.popleft()
        for a,b in((1,0),(-1,0),(0,1),(0,-1)):
            n=(x+a,z+b)
            if n not in s and m[n[1]][n[0]] in ok: s.add(n);q.append(n)
    return s
rs={w:reach(w) for w in('arci','musgo','brasa','marea','bruma')}
beds={"7,22":"arci","2,7":"musgo","29,7":"brasa","25,23":"marea","10,5":"bruma"}
def near(p,s): return any((p[0]+a,p[1]+b) in s for a,b in((1,0),(-1,0),(0,1),(0,-1)))
for k,w in beds.items(): assert near(tuple(map(int,k.split(','))),rs[w]),(k,w)
for z in range(H):
    for x in range(W):
        if m[z][x] in 'LKvez/+' and not any(near((x,z),r) for r in rs.values()): print('sin acceso',x,z,m[z][x]) if (x,z)!=(16,15) else None
cats=[("2,28","Migas","Duerme hecha un ovillo sobre una reja tibia. Abre un ojo y lo vuelve a cerrar."),
("30,28","Teja","Color teja, claro. Te muestra la panza y muerde en cuanto la tocas."),
("30,14","Barro","Tiene una huella de dedo en el lomo. Alguien lo acarició antes de cocerlo."),
("2,16","Sombra","Te venía siguiendo desde la plaza. Ahora hace como que no."),
("23,9","Tiza","Vive en la escuela. Tiene polvo blanco hasta en los bigotes."),
("9,9","Nube","Pasa entre los barrotes igual que Bruma. Se miran largo rato, sin decir nada."),
("25,26","Charco","El único gato al que le gusta el agua. Marea ya lo adoptó.")]
looks={"9,22":"Un banco de carpintero. Las herramientas son chiquitas: calzan justo en la mano de Arci.","7,24":"Un perchero con cinco ganchos, todos a la misma altura.","12,22":"Una repisa con tazas de arcilla. Hay cinco. Una tiene una rama pintada, otra una ola.","12,26":"Una silla coja, arreglada con cuidado por alguien de manos muy grandes.",
"6,7":"Maceteros vacíos con letreros: «para lo que él quiera plantar».","2,11":"Una regadera con el asa gastada. Está llena, y el agua está limpia.","6,12":"Un banquito para alcanzar las plantas de arriba.",
"26,7":"Una pila de leña cortada en trozos muy cortos, para brazos cortos.","26,12":"Un guante de horno. Le sobra: Brasa nunca se ha quemado.","30,11":"Una ventana pintada en la pared, con un sol. Aquí abajo no hay sol.",
"20,22":"Una red de pesca doblada. Nunca se usó: todavía tiene la etiqueta.","20,26":"Una bañera. O un bote. No queda claro.","24,22":"Un frasco con agua de mar. La marea de adentro sube y baja sola.",
"12,5":"Un espejo. Cuando Bruma se mira, tarda un segundo en aparecer.","9,8":"Un farol apagado con una nota: «por si le da miedo la oscuridad».","13,9":"Una silla frente a la puerta. Alguien se sentó aquí a esperar muchas noches.",
"20,7":"Un pupitre. Alguien talló una carita sonriente en la madera.","22,7":"Un pupitre con cinco lápices de carbón, bien afilados.","20,9":"Un cuaderno abierto: la misma mano dibujada treinta veces, cada vez mejor.","22,9":"Un pupitre. Debajo hay migas frescas.","19,5":"Un globo terráqueo de arcilla. La isla está marcada con una estrella.",
"20,13":"Un puesto de pan. Los panes son de arcilla… menos uno.","12,18":"Una carretilla llena de ladrillos nuevos. Alguien todavía hace reparaciones.","20,18":"Un tablón con un solo aviso: «Si llegan, toquen la campana».","8,28":"Baldes y una escoba. Las calles están barridas de hoy.","24,28":"Una pila de platos lavados. El de arriba todavía gotea."}
for k in looks: x,z=map(int,k.split(','));assert m[z][x]=='z',k
for z in range(H):
    for x in range(W):
        if m[z][x]=='z': assert f'{x},{z}' in looks,(x,z)
props={"9,22":"banco","7,24":"perchero","12,22":"repisa","12,26":"silla","6,7":"macetas","2,11":"regadera","6,12":"silla","26,7":"lena","26,12":"banco","30,11":"ventana","20,22":"red","20,26":"tina","24,22":"frasco","12,5":"espejo","9,8":"farol","13,9":"silla","20,7":"pupitre","22,7":"pupitre","20,9":"pupitre","22,9":"pupitre","19,5":"globo","20,13":"pan","12,18":"carretilla","20,18":"tablon","8,28":"baldes","24,28":"platos"}
assert set(props)==set(looks)
nm={"arci":"La casa de Arci","musgo":"La casa de Musgo","brasa":"La casa de Brasa","marea":"La casa de Marea","bruma":"La casa de Bruma","":"La escuela"}
for q in rooms: q["name"]=nm[q["who"]]
T=lambda t,x:{"title":t,"text":x}
lore={"12,13":T("Placa de la fuente","«Ciudad de Arcilla. Se empezó por la mesa.\n\nLos planos dicen: puertas bajas, escalones cortos, camas de este largo. —»\n\nAl final hay una línea marcada en la piedra. Mide exactamente lo que mide Arci."),
"30,16":T("El muro de las manos","Diecisiete huellas de manos grandes, cada una con un nombre debajo.\n\nLas últimas están más abajo que las primeras, como si quien las puso ya no pudiera levantar bien los brazos.\n\nQueda un espacio en blanco."),
"2,14":T("El libro de la puerta","Un registro de visitas. Todas las páginas dicen lo mismo, con la misma letra:\n\n«Hoy no llegó nadie. Barrí. Calenté la sopa. Toqué la campana.»\n\nHay miles de páginas. La última es de hoy."),
"21,5":T("El pizarrón","«LECCIÓN 1: cómo se hace una mano.\nLECCIÓN 2: cómo se saluda con ella.\nLECCIÓN 3: cómo se suelta.»\n\nLa lección 3 está subrayada dos veces.")}
gv=lambda st,**k:{"gives":k,"stars":st}
c0={"name":"La ciudad de arcilla","theme":"ciudad","door":"barrios","intro":"","map":m,"decor":{"mushrooms":[],"stalagmites":[]},"lore":"","chest":gv(1,cobre=3),"rooms":rooms,"beds":beds,"looks":looks,"props":props,"loreAt":lore,
"chestAt":{"7,26":gv(2,arcilla=4,lingote=6,tablas=10),"24,26":gv(2,cobre=6,cuarzo=6,algas=8),"23,5":gv(2,vidrio=8,arcilla=3,cuarzo=4)},"cats":[{"at":a,"name":n,"text":t} for a,n,t in cats]}
tm=["###########","####%%%####","###%.@.%###","##%.....%##","##%/...z%##","##%.....%##","###%...%###","####%S%####","###########"]
c1={"name":"La torre","theme":"ciudad","door":"","intro":"","map":tm,"decor":{"mushrooms":[],"stalagmites":[]},"lore":"","chest":gv(0),"rooms":[{"who":"","r":[2,1,8,7]}],"beds":{},"props":{"7,4":"sillas"},"looks":{"7,4":"Una silla enorme, y al lado cinco sillas chicas. Las chicas no tienen polvo."},"loreAt":{},"cats":[]}
story={
"ciudadHola":T("Las calles","De cerca, las ventanas no alumbran: guardan una luz azul y quieta, como la de un sueño.\n\nLos escalones son bajos. Los picaportes quedan justo a la altura de la mano. Nadie tiene que ponerse en puntas de pie.\n\n«Está barrido», dice Musgo.\n\nY es cierto. No hay ni una hoja en el suelo."),
"mesaPuesta":T("La mesa puesta","Una mesa larga, baja, con cinco platos y cinco cucharas.\n\nEn el medio hay una olla. Marea levanta la tapa y sale vapor.\n\nLa sopa está tibia.\n\nNadie dice nada, pero todos miran las ventanas."),
"rec_arci":T("La casa de Arci","En el marco de la puerta hay rayitas talladas, una sobre otra, cada una con una fecha. Es la altura de alguien que todavía no existía: «así de alto», «no, un poco más», «así».\n\nArci se para contra el marco. La última rayita le llega justo a la cabeza.\n\nEn la cama hay un martillo envuelto en un paño. El mango ya tiene la forma de su mano.\n\n«Me estaban esperando», dice."),
"rec_musgo":T("La casa de Musgo","Junto a la cama hay un macetero con tierra negra y un papel: «No sabemos qué flores le van a gustar. Que elija él».\n\nMusgo mete un dedo en la tierra. Está húmeda. Alguien la regó hoy.\n\nSe saca una semilla de la cabeza, la planta y se sienta a mirar. No tiene apuro."),
"rec_brasa":T("La casa de Brasa","La cama tiene tres frazadas gruesas. Encima, una nota: «Ya sabemos que es de fuego. Es por si acaso».\n\nBrasa lee la nota dos veces. Después se acuesta, se tapa hasta la nariz y no dice nada por un rato.\n\nLas frazadas no se queman. Las hicieron con cuidado."),
"rec_marea":T("La casa de Marea","La ventana de su pieza no da a la calle: da a un canal que baja directo al mar. Si uno se queda callado, se oye.\n\nEn la repisa hay conchas ordenadas de chica a grande, con un espacio vacío entre cada una.\n\n«Para las que yo encuentre», dice Marea.\n\nSaca una del bolsillo. Calza."),
"rec_bruma":T("La casa de Bruma","Todas las camas tienen un nombre tallado. Esta tiene la madera lisa, y al lado, las herramientas para tallarlo.\n\nDebajo de la almohada hay una hoja doblada: «La última la vamos a hacer con calma. Que nos salga la mejor. Hay tiempo».\n\nBruma pasa la mano por la madera lisa. Arci le alcanza el cuchillo.\n\nEntre los cinco, le tallan el nombre."),
"barrios":T("La ciudad despierta","Con la última casa, la luz corre por las calles de un farol al otro. Las ventanas dejan de ser azules.\n\nAhora se entiende. No es una ciudad abandonada. Es una ciudad sin estrenar.\n\nArriba, en la torre, la campana suena. Y esta vez no suena una vez: suena cinco."),
"guardianHola":T("El que toca la campana","Es más alto que una puerta. Está hecho de la misma arcilla que ustedes, pero vieja, llena de grietas rellenas con cuidado. En el pecho tiene un hueco redondo, negro, donde alguna vez hubo fuego.\n\nTira de la cuerda. La campana suena. Cuenta con los dedos: uno, dos, tres, cuatro, cinco.\n\n«Hoy tampoco llegó nadie», dice.\n\nArci le toca la mano. El Guardián mira sin ver y vuelve a barrer.\n\nDebajo de la torre algo respira, muy despacio. Es un horno. El más grande de todos. Está casi frío."),
"gatosTodos":T("Siete gatos","Los siete gatos se sientan en el borde de la fuente y miran hacia el mismo lado.\n\nEn la base de la fuente, donde nadie se fijaría, dice: «Los gatos no estaban en los planos. Llegaron solos y se quedaron. Nos pareció buena señal».\n\nMigas se levanta, se estira y los mira. Parece que quiere conocer la isla.")}
json.dump({"floors":[c0,c1],"story":story},open('src/data/ciudad.json','w'),ensure_ascii=False,indent=1)
c=json.load(open('src/data/chapters.json'));assert c[-1]['locked']
c=[q for q in c if q['id']!='ciudad']
if True:
    c.insert(len(c)-1,{"id":"ciudad","title":"La ciudad de arcilla","desc":"Una ciudad entera hecha a la medida de las figuras. Está vacía, pero alguien la barre.","reward":{"stars":10,"text":"La ciudad está despierta. Al anochecer, su campana se oye en la isla"},
    "stages":[{"name":"Las calles","n":2},{"name":"Las casas","n":2},{"name":"La torre","n":2}],
    "goals":[{"id":"ciBajar","text":"Baja a la ciudad por el mirador"},{"id":"ciMesa","text":"Encuentra la mesa puesta en la plaza"},{"id":"ciDos","text":"Despierta dos casas: cada figura tiene la suya"},{"id":"ciTodas","text":"Despierta las cinco casas"},{"id":"ciTorre","text":"Entra a la torre de la campana"},{"id":"ciGuardian","text":"Descubre quién toca la campana"}]})
    c[-1].update({"title":"El horno del mundo","desc":"Debajo de la torre respira un horno casi frío. El Guardián ya no recuerda a quién espera."})
json.dump(c,open('src/data/chapters.json','w'),ensure_ascii=False,indent=2)
print('\n'.join(m))
