import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__));OUT=os.environ.get('SALIDA','/tmp')
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':760},device_scale_factor=1.5,is_mobile=True,has_touch=True)
    ctx.add_init_script("if(!localStorage.getItem('isla-arcilla-gfx'))localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.05,v:2,daycycle:true,weather:false,quality:'media'}));const R=window.requestAnimationFrame.bind(window);window.HOLD=false;let w=null;window.requestAnimationFrame=f=>{if(window.HOLD){w=f;return 0}return R(f)};window.GO=()=>{window.HOLD=false;if(w){const f=w;w=null;R(f)}}")
    pg=ctx.new_page();pg.set_default_timeout(150000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:900]) if m.type=='error' else None);J=pg.evaluate
    CH=json.load(open(HERE+'/../src/data/chapters.json'));ids=[g['id'] for c in CH for g in c['goals']]
    def shot(n,ms=900): J('GO()');pg.wait_for_timeout(ms);pg.screenshot(path=f'{OUT}/q_{n}.jpg',type='jpeg',quality=88);J('HOLD=true')
    def story(n=None,ms=1500):
        J('GO()')
        for _ in range(14):
            pg.wait_for_timeout(400)
            t=J("(()=>{const s=document.querySelector('#sheet');return s.hidden?'':(s.querySelector('h2')||{}).innerText||''})()")
            if t: break
        if n: pg.screenshot(path=f'{OUT}/q_{n}.jpg',type='jpeg',quality=88)
        print('  historia:',t);J("document.querySelector('#sheet [data-act=close]')?.click()");pg.wait_for_timeout(300);J('HOLD=true')
    goal=lambda:J("(()=>{const e=document.querySelector('#goalT');return [__isla.S.goal,e&&e.textContent]})()")
    def cont(): J("__isla.persist()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(900);J('HOLD=true');J("g=>{if(__isla.S.goal<g)__isla.S.goal=g}",ids.index('bruNiebla'));J('__isla.step(2)')
    def warp(x,z,d,who=None):
        if who: J("w=>__isla.switchLeader(w)",who)
        J("([x,z,d])=>{__isla.caveWarp(x,z);__isla.caveFace(d)}",[x,z,d]);J("__isla.step(4)")
    def act(n=50): r=J("__isla.caveState().label");J("__isla.caveAct()");J("n=>__isla.step(n)",n);return r
    pg.goto(BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J('HOLD=true')
    J(open(HERE+'/preparar.js').read(),'full')
    J("""([g,done])=>{const S=__isla.S;S.goal=g;S.chDone=done;S.done=true;S.ruins.awake=true;S.trader&&(S.trader.next=1e9);Object.assign(S.flags,{zarpo:true,puertaAlfareros:true,puertaVista:true,campamento:true,hondoAbierto:true,hondoVisitado:true,golemCalmo:true,ceiboDespierto:true,cuevaEntro:true,brasas:true,crecen:true,brumaVoz:false});S.tools.hacha=true;
      const h=__isla.buildings.find(b=>b.type==='horno');h.lvl=3;S.xp={arci:700,musgo:500,brasa:600,marea:450};for(const k in S.res)S.res[k]=60;S.clock=.1}""",[ids.index('bruNiebla'),[c['id'] for c in CH[:-2]]])
    cont();print('partida lista',goal())
    # el muelle ofrece esperar; el clima esta apagado y aun asi llega la niebla
    J("__isla.S.clock=.68;__isla.step(300)");print('de noche',J("__isla.visitState().ship"));J("__isla.step(400)");s=J("__isla.visitState().ship");print('esperando',s)
    J("(()=>{const I=__isla;I.controls.target.set(13,.5,13);I.camera.position.set(31,18,31);I.camera.zoom=.6;I.camera.updateProjectionMatrix()})()");shot('1barco')
    J("__isla.visitTap('fantasma')");J('GO()');pg.wait_for_timeout(1300);story('2abordo');print('zona',J("__isla.zoneId()"),goal());shot('3cubierta')
    # faroles
    warp(3,12,'W','brasa');J("__isla.step(2)");print(act());print('faroles',J("__isla.caveDebugMap().st.lit"))
    warp(4,10,'S','musgo');print('algas',act())
    # la caja: Arci la empuja dos veces y llega al farol
    warp(8,10,'S','arci');J("__isla.caveStepDir('S')");J("__isla.step(12)");J("__isla.caveStepDir('S')");J("__isla.step(12)");print('caja',J("__isla.caveDebugMap().st.b"),J("(({x,z})=>[x,z])(__isla.caveState())"))
    J("__isla.switchLeader('brasa')");warp(9,12,'E','brasa');print(act());shot('4faroles')
    warp(5,9,'N','musgo');print('grieta',act());print('puente',J("__isla.caveDebugMap().st.built"))
    J("__isla.caveStepDir('N')");J("__isla.step(12)");J("__isla.caveStepDir('N')");J("__isla.step(12)");print('cruza',J("(({x,z})=>[x,z])(__isla.caveState())"))
    warp(9,6,'S','marea');J("__isla.caveStepDir('S')");J("__isla.step(12)");J("__isla.caveFace('E')");print('cofre',act())
    warp(4,5,'W','brasa');print(act(60),goal());J("__isla.step(40)");warp(6,5,'N','arci');shot('5camarote')
    J("__isla.caveStepDir('N')");J("__isla.step(12)");print('entra',J("(({x,z})=>[x,z])(__isla.caveState())"));warp(4,3,'W');print(act());story('6bitacora')
    warp(6,3,'N');shot('7lampara');print(act());story('8bruma');print(goal())
    J("__isla.exitCave(true)");J("__isla.step(20)")
    # la figurita del piso 1
    J("__isla.enterZone('cueva',true)");m=J("__isla.caveDebugMap().map");x=[(r.index('Y'),z) for z,r in enumerate(m) if 'Y' in r][0];xx=[(r.index('X'),z) for z,r in enumerate(m) if 'X' in r][0];print('nicho',x,'pared',xx)
    J("k=>{__isla.caveDebugMap().st.broken.push(k)}",f'{xx[0]},{xx[1]}')
    for d,(a,c) in {'N':(0,1),'S':(0,-1),'W':(1,0),'E':(-1,0)}.items():
        if (x[0]+a,x[1]+c)==xx: warp(xx[0],xx[1],d);print(act())
    story();print(goal());J("__isla.exitCave(true)");J("__isla.step(20)");story('9receta')
    # el horno
    J("(()=>{const I=__isla,b=I.buildings.find(b=>b.type==='horno');I.controls.target.copy(b.group.position);I.openSheet('prod',b)})()");shot('10horno');print('primera receta',J("document.querySelector('#sheet [data-recipe]').dataset.recipe"))
    J("document.querySelector('#sheet [data-recipe=bruma]').click()");print('en cola',J("__isla.buildings.find(b=>b.type==='horno').jobs"),'se puede repetir',J("!!document.querySelector('#sheet [data-recipe=bruma]')"));J("document.querySelector('#sheet [data-act=close]').click()")
    cont();print('tras recargar',J("__isla.buildings.find(b=>b.type==='horno').jobs"));J("__isla.step(1400)");print('equipo',J("__isla.S.crew"),J("__isla.S.xp"));story('11nace');print(goal())
    J("(()=>{const I=__isla,c=I.crew.find(c=>c.id==='bruma').root.position;I.controls.target.set(c.x,.5,c.z);I.camera.position.set(c.x+18,18,c.z+18);I.camera.zoom=2.6;I.camera.updateProjectionMatrix()})()");J("__isla.S.clock=.1;__isla.step(10)");shot('12isla')
    cont();print('recarga con Bruma',J("__isla.crew.map(c=>c.id)"))
    # trabaja de noche
    J("__isla.S.clock=.68;for(const k in __isla.S.res)__isla.S.res[k]=5");a={}
    for _ in range(40):
        J("__isla.step(60)")
        for i,v in J("__isla.crew.map(c=>[c.id,c.life?c.life.act:c.job?c.job.kind:c.anim])"): a.setdefault(i,{}).setdefault(v,0);a[i][v]+=1
        J("__isla.S.clock=.75")
    print('noche',json.dumps(a))
    # la puerta: la cuerda baja directo
    J("__isla.enterZone('hondo',true)");u=J("(()=>{const m=__isla.caveDebugMap().map;for(let z=0;z<m.length;z++){const x=m[z].indexOf('u');if(x>=0)return[x,z]}})()");print('cuerda',u,'equipo',J("__isla.caveState().party"))
    if u:
        for d,(dx,dz) in {'N':(0,1),'S':(0,-1),'W':(1,0),'E':(-1,0)}.items():
            if J("([x,z])=>__isla.caveDebugMap().map[z][x]",[u[0]+dx,u[1]+dz]) in '.,': warp(u[0]+dx,u[1]+dz,d);act(2);break
        J('GO()');pg.wait_for_timeout(1300);J('HOLD=true')
    print('piso',J("__isla.caveState().floor"));warp(10,2,'N','arci');print('con Arci:',J("__isla.caveState().label"));J("__isla.switchLeader('bruma')");J("__isla.caveFace('N')");J("__isla.step(3)");shot('13puerta');print(act(26));J("__isla.step(24)");shot('14abre',1200);J("__isla.step(50)");story('15mano');shot('16abierta');print(goal(),J("__isla.caveState().label"))
    J("__isla.caveAct()");J('GO()');pg.wait_for_timeout(1500);J('HOLD=true');print('piso',J("__isla.caveState().floor"));warp(6,2,'N','bruma');J("__isla.step(60)");shot('17mirador',1500);print(act(70));shot('17torre',300);story('18ciudad',3000);print(goal(),'fin',J("__isla.S.done"));J('GO()');pg.wait_for_timeout(1800);pg.screenshot(path=f'{OUT}/q_19fin.jpg',type='jpeg',quality=88);J("document.querySelector('#sheet [data-act=close]')?.click()");J('HOLD=true')
    st=J("(()=>{const m=__isla.caveDebugMap().map;for(let z=0;z<m.length;z++){const x=m[z].indexOf('S');if(x>=0)return[x,z]}})()");warp(st[0],st[1]-1,'S');J("__isla.caveStepDir('S')");J("__isla.step(12)");J('GO()');pg.wait_for_timeout(1300);J('HOLD=true');print('vuelve al piso',J("__isla.caveState().floor"),J("(({x,z})=>[x,z])(__isla.caveState())"))
    J("__isla.exitCave(true)");J("__isla.step(20)")
    # rejas y puentes en las Profundidades
    cnt={'r':0,'i':0};ok=0
    for k in range(60):
        J("__isla.enterZone('hondo',true)")
        for f in range(4):
            J("f=>__isla.caveDebugFloor(f)",f);m=J("__isla.caveDebugMap().map")
            for c in 'ri':
                for z,r in enumerate(m):
                    if c in r:
                        cnt[c]+=1
                        if cnt[c]==1:
                            x=r.index(c);side=[(d,x+dx,z+dz) for d,(dx,dz) in {'N':(0,1),'S':(0,-1),'W':(1,0),'E':(-1,0)}.items() if m[z+dz][x+dx] in '.,'][0];
                            warp(side[1],side[2],side[0],'arci');a0=J("d=>__isla.caveStepDir(d)",side[0]);J("__isla.step(12)");J("__isla.switchLeader('bruma')");J("d=>__isla.caveFace(d)",side[0]);J("__isla.step(3)");shot('20'+c);
                            if c=='i': print('i',act())
                            a1=J("d=>__isla.caveStepDir(d)",side[0]);J("__isla.step(12)");print(c,'arci pasa',a0,'bruma pasa',a1);shot('21'+c)
        J("__isla.exitCave(true)")
        if min(cnt.values())>=1: break
    print('pasos',cnt);print('ERRORES',errs)
