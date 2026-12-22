import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
    ctx.add_init_script("localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.1,v:2,daycycle:true,quality:'baja'}))")
    pg=ctx.new_page();pg.set_default_timeout(300000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);J=pg.evaluate
    # antes de la casa: nadie trabaja solo
    pg.goto(''+BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800)
    J("window.requestAnimationFrame=()=>0")
    print('sin casa, 5 min:',J("(()=>{const I=__isla,seen={};for(let k=0;k<6000;k++){I.step(1);const c=I.crew[0];const a=c.life?c.life.act:c.job?'job '+c.job.kind:'-';seen[a]=(seen[a]||0)+1}return [seen,{...I.S.got}.madera,I.S.xp]})()"))
    J('localStorage.clear()');pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J('window.requestAnimationFrame=()=>0')
    print(J(open(HERE+'/preparar.js').read(),'full'))
    J("(()=>{const S=__isla.S;for(const k in S.res)S.res[k]=5;S.res.madera=200;S.clock=.05;S.flags.avivado=true;for(const b of __isla.buildings)if(b.type==='horno')b.jobs=['lingote','lingote','lingote'];const c=document.querySelector('#pCancel');if(c&&c.offsetParent)c.click()})()")
    run="""(n)=>{const I=__isla,seen={};let far=0;for(let k=0;k<n;k++){I.step(1);for(const c of I.crew){const a=c.id+':'+(c.life?c.life.act:c.job?(c.job.own?'own ':'ORDEN ')+c.job.kind:'-');seen[a]=(seen[a]||0)+1;if(!I.tileAt(Math.floor(c.root.position.x+26),Math.floor(c.root.position.z+26)))far++}}
      const o={};Object.entries(seen).sort().forEach(([k,v])=>o[k]=Math.round(v/n*100));return [o,'fuera',far,I.S.clock,I.S.xp]}"""
    print('dia',json.dumps(J(run,4000)))
    J("__isla.S.clock=.63");print('noche',json.dumps(J(run,1500)))
    print('amanece',J("(()=>{const I=__isla;I.S.clock=.97;I.step(400);I.S.clock=.05;I.step(100);return I.crew.map(c=>[c.id,c.anim,c.life&&c.life.act,c.job&&c.job.kind])})()"))
    # la orden manda
    print('orden',J("""(()=>{const I=__isla,out=[];for(const c of I.crew){let r;for(const t of I.landTiles())if(t.type==='arena'&&(r=I.order(c,t,'sand'))===true)break;out.push([c.id,r,!!c.life,c.job&&c.job.own])}I.step(2400);return [out,I.crew.map(c=>[c.id,c.job&&c.job.kind,c.job&&c.job.own])]})()"""))
    # suelta y selecciona
    print('seleccion',J("""(()=>{const I=__isla;I.S.res.arena=5;for(const c of I.crew){I.order(c,I.tileAt(Math.floor(c.root.position.x+26),Math.floor(c.root.position.z+26)),'walk')}I.step(500);const a=I.crew.map(c=>[c.id,!!c.job,!!c.life]);I.step(400);const d=I.crew.map(c=>[c.id,c.job&&c.job.kind,c.life&&c.life.act]);return [a,d]})()"""))
    # interruptor
    J("['arci','musgo','brasa','marea'].forEach(i=>__isla.S.auto[i]=false)");print('interruptor apagado',json.dumps(J(run,2500)));J("__isla.S.auto={}")
    # niveles
    print('subir',J("(()=>{const I=__isla,o=[];for(const c of I.crew){I.addXp(c.id,2300);o.push([c.id,I.figLevel(c.id),!!c.root.parent])}I.step(20);return o})()"))
    J("(()=>{const I=__isla;for(const b of I.buildings)if(b.type==='horno'){b.jobs=['lingote','lingote'];b.lvl=1}I.step(3);})()");print('horno avivado',J("__isla.buildings.filter(b=>b.type==='horno').map(b=>b.stoked)"))

    J("__isla.persist()");sv=J("localStorage.getItem('isla-arcilla-v05').length")
    pg.reload();pg.wait_for_timeout(2500);J("document.querySelector('#tContinue').click()");pg.wait_for_timeout(2500)
    print('recarga',sv,J("__isla.crew.map(c=>[c.id,__isla.figLevel(c.id)])"));pg.screenshot(path='/tmp/home.jpg',type='jpeg',quality=88)
    pg.click('#diarioBtn');pg.wait_for_timeout(500);J("document.querySelector('[data-tab=equipo]').click()");pg.wait_for_timeout(700);pg.screenshot(path='/tmp/equipo.jpg',type='jpeg',quality=88)
    J("document.querySelector('[data-auto=arci]').click()");print('auto',J("__isla.S.auto"))
    print(errs)
