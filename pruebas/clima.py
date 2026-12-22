import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__));OUT=os.environ.get('SALIDA','/tmp')
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':760},device_scale_factor=1.5,is_mobile=True,has_touch=True)
    ctx.add_init_script("localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.05,v:2,daycycle:true,quality:'media'}));const R=window.requestAnimationFrame.bind(window);window.HOLD=false;let w=null;window.requestAnimationFrame=f=>{if(window.HOLD){w=f;return 0}return R(f)};window.GO=()=>{window.HOLD=false;if(w){const f=w;w=null;R(f)}}")
    pg=ctx.new_page();pg.set_default_timeout(150000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:600]) if m.type=='error' else None);J=pg.evaluate
    look="""([x,z,zoom])=>{const I=__isla;I.controls.target.set(x,.5,z);I.camera.position.set(x+18,18,z+18);I.camera.zoom=zoom;I.camera.updateProjectionMatrix();I.controls.update()}"""
    def shot(n,a,clk): J("c=>{__isla.S.clock=c}",clk);J(look,a);J("__isla.step(4)");J('GO()');pg.wait_for_timeout(1300);J('HOLD=true');pg.screenshot(path=f'{OUT}/w_{n}.jpg',type='jpeg',quality=88)
    pg.goto(BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J('HOLD=true')
    J(open(HERE+('/preparar.js' if os.path.exists(HERE+'/preparar.js') else '/setup.js')).read(),'full');J("__isla.persist()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(900);J('HOLD=true')
    J("__isla.S.flags.zarpo=true;for(const k in __isla.S.res)__isla.S.res[k]=20")
    h=J("(()=>{const p=__isla.buildings[0].group.position;return [p.x,p.z]})()")
    # lluvia: los retonos crecen al doble
    J("__isla.S.clock=.1;__isla.S.weather.next=1e9;__isla.S.visits={next:1e9,last:''}")
    gr="(()=>{const I=__isla;const g=[...I.growing.values()].filter(g=>g.stage<4)[0];return g?[g.stage,g.at-I.S.time]:null})()"
    J("(()=>{const I=__isla;const t=I.landTiles().find(t=>t.type==='pasto'&&!t.tree&&!t.building&&!t.rock&&!t.forest);I.S.grown.push({i:t.i,j:t.j,type:'roble',stage:0,at:I.S.time+30});I.persist()})()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(900);J('HOLD=true');J("__isla.S.weather.next=1e9;__isla.S.visits={next:1e9,last:''}")
    a=J(gr);J("__isla.step(100)");b1=J(gr);J("__isla.startWeather('lluvia',500);__isla.step(140)");c=J(gr);J("__isla.step(100)");d=J(gr);print('retono seco 5s',a,b1,'lloviendo 5s',c,d)
    shot('lluvia',[h[0],h[1],1.1],.12);print('figuras',J("__isla.crew.map(c=>[c.id,c.life&&c.life.act,c.job&&c.job.kind])"))
    J("__isla.startWeather('claro');__isla.step(160)");shot('arco',[h[0],h[1],.62],.1)
    J("__isla.startWeather('viento',500);__isla.step(700)");print('ramas',J("__isla.drops.map(d=>d.kind)"),'madera',J("__isla.S.res.madera"));shot('viento',[h[0],h[1],1.1],.3)
    J("__isla.startWeather('claro');__isla.step(100);__isla.startWeather('niebla',900);__isla.step(140)");shot('niebla',[h[0],h[1],.8],.2)
    J("__isla.S.clock=.7;__isla.step(500)");print('barco',J("__isla.visitState()"));J("__isla.S.clock=.75;__isla.step(300)");print(J("(()=>{const s=__isla.visitState().ship;return s&&[Math.cos(s.a)*22,Math.sin(s.a)*22]})()"));shot('barco',[7,7,.5],.75)
    J("__isla.visitTap('fantasma')");J('GO()');pg.wait_for_timeout(600);print('historia',J("document.querySelector('#sheet').innerText.slice(0,60)"),J("__isla.drops.map(d=>d.kind)"));J("document.querySelector('#sheet [data-act=close]').click()");J('HOLD=true')
    # gaviota
    J("__isla.startWeather('claro');__isla.S.clock=.1;__isla.step(200)");print('gaviota',J("__isla.startVisit('gaviota')"));J("__isla.step(90)")
    g=J("(()=>{const s=__isla.scene.children.find(o=>{let f=0;o.traverse(q=>{if(q.userData.visit==='gaviota')f=1});return f});return [s.position.x,s.position.z]})()");shot('gaviota',[g[0],g[1],2.6],.1)
    tap=J("""(()=>{const I=__isla,s=I.scene.children.find(o=>{let f=0;o.traverse(q=>{if(q.userData.visit==='gaviota')f=1});return f});const [x,y]=I.screen(s.position.x,s.position.y+.4,s.position.z);return I.debugPick(x,y).kind})()""");print('toque',tap)
    for _ in range(3): J("__isla.visitTap('gaviota');__isla.step(40)")
    print('tras 3 toques',J("__isla.visitState()"));J("__isla.step(80)")
    # tortuga
    print('tortuga',J("__isla.startVisit('tortuga')"));J("__isla.step(20)");g=J("(()=>{const s=__isla.scene.children.find(o=>{let f=0;o.traverse(q=>{if(q.userData.visit==='tortuga')f=1});return f});return [s.position.x,s.position.z]})()");shot('tortuga',[g[0],g[1],2.6],.12)
    st=J("__isla.S.stars");J("__isla.visitTap('tortuga')");m=[]
    for _ in range(60):
        J("__isla.step(40)");s=J("(__isla.visitState().turtle)");
        if not m or m[-1]!=s: m.append(s)
        if s is None: break
    print('camino',m,'estrellas +',J("__isla.S.stars")-st)
    J("__isla.S.clock=.75;__isla.step(60)");print('fugaces',J("__isla.startVisit('estrellas')"));J("__isla.step(60)");shot('estrellas',[h[0],h[1],.7],.75);J("__isla.step(360)")
    print('cayo',J("__isla.drops.map(d=>[d.kind,d.y])"));print('recoger',J("(()=>{const I=__isla,d=I.drops.find(d=>d.kind==='estrella');if(!d)return 'no';const s=I.S.stars;const r=I.crew.map(c=>I.order(c,d.tile,'recoger')).find(x=>x===true);for(let k=0;k<900&&I.drops.includes(d);k++)I.step(1);return [r,I.S.stars-s]})()"))
    # solo, sin forzar nada: 25 minutos
    J("__isla.S.weather={kind:'claro',until:0,next:__isla.S.time+60,bow:0};__isla.S.visits={next:__isla.S.time+60,last:''}")
    print('25 min solos',J("(()=>{const I=__isla,o={};let v='',w='';for(let k=0;k<30000;k++){I.step(1);const a=I.weather(),s=I.visitState(),b=s.gull?'gaviota':s.turtle?'tortuga':s.stars>0?'estrellas':s.ship?'barco':'';if(a!==w){w=a;o[a]=(o[a]||0)+1}if(b!==v){v=b;if(b)o[b]=(o[b]||0)+1}}return o})()"))
    J("__isla.startWeather('lluvia',100);__isla.persist()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(900);print('recarga',J("__isla.weather()"))
    J("document.querySelector('#diarioBtn').click()");pg.wait_for_timeout(400);J("document.querySelector('[data-tab=mar]').click()");pg.wait_for_timeout(400);J("[...document.querySelectorAll('.mtier')].find(h=>h.innerText.includes('Cielo')).scrollIntoView()");pg.wait_for_timeout(500);pg.screenshot(path=f'{OUT}/w_diario.jpg',type='jpeg',quality=88)
    print(errs)
