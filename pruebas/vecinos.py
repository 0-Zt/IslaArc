import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':700},device_scale_factor=1.5,is_mobile=True,has_touch=True)
    ctx.add_init_script("localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.03,v:2,daycycle:true,quality:'media'}))")
    ctx.add_init_script("const R=window.requestAnimationFrame.bind(window);window.HOLD=false;let w=null;window.requestAnimationFrame=f=>{if(window.HOLD){w=f;return 0}return R(f)};window.GO=()=>{window.HOLD=false;if(w){const f=w;w=null;R(f)}}")
    pg=ctx.new_page();pg.set_default_timeout(150000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);J=pg.evaluate
    look="""([x,z,zoom,clk])=>{const I=__isla;I.S.clock=clk;I.controls.target.set(x,.5,z);I.camera.position.set(x+18,18,z+18);I.camera.zoom=zoom;I.camera.updateProjectionMatrix();I.controls.update()}"""
    def shot(n,a): J('GO()');J(look,a);pg.wait_for_timeout(1000);J(look,a);pg.wait_for_timeout(600);J('HOLD=true');pg.screenshot(path=f'/tmp/{n}.jpg',type='jpeg',quality=88)
    pg.goto(''+BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J('HOLD=true')
    print(J(open(HERE+'/preparar.js').read(),'full'));J("__isla.S.flags.planoBalsa=true;__isla.S.flags.planosForja=true")
    print('mejoras',J("""()=>{const I=__isla,S=I.S,o=[];for(let r=0;r<2;r++)for(const b of I.buildings){for(const k in S.res)S.res[k]=99999;const e=I.startUpgrade(b);if(e){continue}for(let n=0;n<200;n++)I.buildHit(b);o.push([b.type,b.lvl,!!b.group.parent])}return o}"""))
    J("__isla.step(200)");print('vecinos',J("__isla.neighbors.map(n=>[n.def.id,n.path.length,n.carry])"))
    print('carga',J("(()=>{const S=__isla.S;for(const k in S.res)S.res[k]=5;__isla.step(4000);return [S.stats.cargas,S.beach.items,S.stats.cajas]})()"))
    J("__isla.addStars(200,null)");print('etapa',J("__isla.islandStage()"))
    J("__isla.crew.forEach(c=>c.life=null);__isla.persist()");J('GO()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(1500);J('HOLD=true');J("__isla.step(60)")
    bs=J("__isla.buildings.map(b=>[b.type,b.lvl,b.group.position.x,b.group.position.z])");print(bs);print('vecinos tras recargar',J("__isla.neighbors.map(n=>n.def.id)"))
    J("for(const s of ['#top','#bottom','#labels','#toast','#goal'])document.querySelector(s)?.style.setProperty('visibility','hidden')")
    for t in ['casa','horno','almacen','aserradero','muelle','farol']:
        q=[x for x in bs if x[0]==t][0]
        shot(t,[q[2],q[3],2.6,.1])
    J("for(const s of ['#top','#bottom','#labels','#toast','#goal'])document.querySelector(s)?.style.removeProperty('visibility')")
    for id in ('hormiga','cangrejo'):
        J("id=>{const n=__isla.neighbors.find(q=>q.def.id===id);__isla.greet(id)}",id);x=J("id=>{const p=__isla.neighbors.find(q=>q.def.id===id).body.root.position;return [p.x,p.z]}",id);shot(id,[x[0],x[1],3.2,.12])
    J('GO()');J("__isla.toast('x')");pg.click('#diarioBtn');pg.wait_for_timeout(400);J("document.querySelector('[data-tab=equipo]').click()");pg.wait_for_timeout(500);J("[...document.querySelectorAll('#sheet h3')].find(h=>h.textContent==='Vecinos').scrollIntoView()");pg.wait_for_timeout(400);pg.screenshot(path='/tmp/diario.jpg',type='jpeg',quality=88)
    print(errs)
