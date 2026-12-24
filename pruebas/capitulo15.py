"""Capitulo 15 completo: baja por el mirador, camina por la ciudad, despierta las casas, gatos, torre y Guardian."""
import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__));OUT=os.environ.get('SALIDA','/tmp')
from playwright.sync_api import sync_playwright
errs=[];bad=[]
def ok(n,v):
    print('OK ' if v else 'MAL',n); 
    if not v: bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':760},device_scale_factor=1.5,is_mobile=True,has_touch=True)
    ctx.add_init_script("if(!localStorage.getItem('isla-arcilla-gfx'))localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.05,v:2,daycycle:true,weather:false,quality:'media'}));const R=window.requestAnimationFrame.bind(window);let q=[];window.HOLD=false;window.requestAnimationFrame=f=>window.HOLD?(q.push(f),1):R(f);window.GO=()=>{window.HOLD=false;const l=q;q=[];l.forEach(f=>R(f))}")
    pg=ctx.new_page();pg.set_default_timeout(150000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:600]) if m.type=='error' else None);J=pg.evaluate
    CH=json.load(open(HERE+'/../src/data/chapters.json'));ids=[g['id'] for c in CH for g in c['goals']]
    G=lambda:(lambda i:ids[i] if i<len(ids) else 'FIN')(J("__isla.S.goal"))
    st=lambda:J("__isla.caveState()");mp=lambda:J("__isla.caveDebugMap()");flag=lambda f:J("f=>!!__isla.S.flags[f]",f)
    def shot(n,ms=700): J('GO()');pg.wait_for_timeout(ms);pg.screenshot(path=f'{OUT}/r_{n}.jpg',type='jpeg',quality=88);J('HOLD=true')
    def story(n=None):
        J('GO()');t=''
        for _ in range(30):
            pg.wait_for_timeout(300);t=J("(()=>{const s=document.querySelector('#sheet');return s.hidden?'':(s.querySelector('h2')||{}).innerText||''})()")
            if t: break
        if n: pg.wait_for_timeout(300);pg.screenshot(path=f'{OUT}/r_{n}.jpg',type='jpeg',quality=88)
        J("document.querySelector('#sheet [data-act=close]')?.click()");pg.wait_for_timeout(500);J('HOLD=true');print('   historia:',t);return t
    def cont():
        g=max(J("__isla.S.goal"),ids.index('ciBajar'));J("__isla.persist()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(900);J('HOLD=true');J("g=>{const S=__isla.S;if(S.goal<g)S.goal=g;S.trader&&(S.trader.next=1e9);__isla.checkGoals(true)}",g);J("document.querySelector('#sheet [data-act=close]')?.click()")
    def tap(x,z,n=260): J("([x,z])=>__isla.tapCell(x,z)",[x,z]);J("n=>__isla.step(n)",n)
    pg.goto(BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J('HOLD=true')
    J(open(HERE+'/preparar.js').read(),'full')
    J("""([g,done])=>{const S=__isla.S;S.goal=g;S.chDone=done;S.done=true;S.ruins.awake=true;Object.assign(S.flags,{zarpo:true,puertaAlfareros:true,puertaVista:true,campamento:true,hondoAbierto:true,quintaMano:true,ciudadVista:true,cvWhoHint:true,golemCalmo:true,ceiboDespierto:true});for(const k of['musgo','brasa','marea','bruma'])if(!S.crew.includes(k))S.crew.push(k);S.clock=.1}""",[ids.index('ciBajar'),[c['id'] for c in CH[:-2]]])
    cont();print('empieza en',G());ok('objetivo ciBajar',G()=='ciBajar')
    # desde el mirador, por la baranda
    J("__isla.enterZone('hondo',true)");J("__isla.caveDebugFloor(10)");J("__isla.caveWarp(6,2)");J("__isla.caveFace('N')");J("__isla.step(3)");ok('boton Bajar',st()['label']=='Bajar')
    J("__isla.caveAct()");story('1hola');ok('en la ciudad',J("__isla.zoneId()")=='ciudad');ok('objetivo mesa',G()=='ciMesa')
    # caminando de verdad hasta la mesa
    tap(16,16);story('2mesa');ok('mesa',flag('mesaPuesta') and G()=='ciDos')
    # el camino de cada casa: solo toques, como un jugador
    J("__isla.switchLeader('arci')");tap(10,24,300)
    for _ in range(3): J("__isla.caveFace('W')");J("__isla.caveStepDir('W')");J("__isla.step(12)")
    print('   caja',mp()['st']['b']);tap(7,22,200);ok('casa Arci','7,22' in mp()['st']['lit']);story('3arci');tap(7,26,160);ok('cofre Arci','7,26' in mp()['st']['opened'])
    cont();ok('recarga guarda',J("__isla.S.ciudad.f[0].lit.length")==1);J("__isla.enterZone('ciudad',true)");J("__isla.step(5)")
    tap(4,9,420);
    if '4,9' not in mp()['st']['broken']: tap(4,9,200)
    ok('enredadera','4,9' in mp()['st']['broken']);tap(2,7,260);ok('casa Musgo','2,7' in mp()['st']['lit']);story();ok('dos casas',G()=='ciTodas')
    tap(28,10,420);J("__isla.switchLeader('brasa')");tap(29,7,300);ok('casa Brasa','29,7' in mp()['st']['lit']);shot('4brasa');story()
    tap(20,24,420);tap(25,23,300);ok('casa Marea','25,23' in mp()['st']['lit']);story();tap(24,26,200);ok('cofre Marea','24,26' in mp()['st']['opened'])
    J("__isla.caveWarp(16,7)");J("__isla.step(3)");d=J("__isla.keeperState()");ok('puerta cerrada antes',not mp()['st']['door'])
    J("__isla.caveWarp(16,18-6)");tap(10,5,420);ok('casa Bruma','10,5' in mp()['st']['lit']);story('5bruma')
    J('GO()');pg.wait_for_timeout(2500);t=story('6despierta');ok('barrios',t.lower().startswith('la ciudad despierta'));ok('puerta',mp()['st']['door']);ok('objetivo torre',G()=='ciTorre');J("__isla.step(60)")
    # el resto: cosas para mirar, tablillas y gatos
    n=0
    for z,r in enumerate(mp()['map']):
        for x,c in enumerate(r):
            if c in 'zLv':
                J("__isla.caveWarp(16,12)");J("__isla.step(2)");J("__isla.switchLeader('arci')");tap(x,z,420);n+=1
                if c=='v':
                    if f'{x},{z}' not in mp()['st']['opened']: ok(f'gato {x},{z}',False)
                if c=='L':
                    if f'{x},{z}' not in mp()['st']['read']: ok(f'tablilla {x},{z}',False)
                    else: story()
                    J("document.querySelector('#sheet [data-act=close]')?.click()")
    print('   cosas',n);story('7gatos');ok('siete gatos',flag('gatosTodos'))
    # la torre
    J("__isla.caveWarp(16,5)");tap(16,1,200);J('GO()');pg.wait_for_timeout(1500);J('HOLD=true');ok('dentro',st()['floor']==1);ok('objetivo guardian',G()=='ciGuardian')
    J("__isla.step(80)");shot('8torre');tap(5,2,200);story('9guardian');J("__isla.step(5)");J('GO()');pg.wait_for_timeout(1500);ok('capitulo cerrado',flag('guardianVisto') and G()=='FIN');pg.screenshot(path=f'{OUT}/r_10fin.jpg',type='jpeg',quality=88);J('HOLD=true')
    J("document.querySelector('#sheet [data-act=close]')?.click()")
    tap(5,7,200);J('GO()');pg.wait_for_timeout(1500);J('HOLD=true');ok('sale a la plaza',st()['floor']==0)
    J("__isla.caveWarp(16,28)");tap(16,29,60);J('GO()');pg.wait_for_timeout(1500);J('HOLD=true');ok('sube al mirador',J("__isla.zoneId()")=='hondo' and st()['floor']==10)
    J("__isla.exitCave(true)");J("__isla.step(120)");ok('la gata llega',J("__isla.neighbors.some(n=>n.def.id==='gato')"))
    J("(()=>{const I=__isla,c=I.neighbors.find(n=>n.def.id==='gato').body.root.position;I.controls.target.copy(c);I.camera.position.set(c.x+18,c.y+18,c.z+18);I.camera.zoom=3;I.camera.updateProjectionMatrix()})()");shot('11gata')
    J("__isla.openSheet('bajada')");shot('12bajada');J("document.querySelector('[data-act=irCiudad]').click()");J('GO()');pg.wait_for_timeout(1500);J('HOLD=true');ok('baja directo',J("__isla.zoneId()")=='ciudad');J("__isla.exitCave(true)")
    J("__isla.openDiario?.('mar')");cont();ok('no se repite el final',J("document.querySelector('#sheet').hidden"));print('MAL:',bad);print('ERRORES',errs)
