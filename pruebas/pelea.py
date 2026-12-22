import json,os
BASE=os.environ.get('JUEGO','http://localhost:8766/index.html');HERE=os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
    ctx.add_init_script("localStorage.setItem('isla-arcilla-gfx',JSON.stringify({tilt:0.1,v:2,daycycle:true,quality:'baja'}))")
    pg=ctx.new_page();pg.set_default_timeout(300000);pg.on('pageerror',lambda e:errs.append(str(e)[:400]));pg.on('console',lambda m:errs.append(m.text[:300]) if m.type=='error' else None);J=pg.evaluate
    shot=lambda n:pg.screenshot(path=f'/tmp/{n}.jpg',type='jpeg',quality=88)
    pg.goto(''+BASE+'#debug');pg.wait_for_timeout(2500);J("document.querySelector('#tNew').click()");pg.wait_for_timeout(800);J(open(HERE+'/preparar.js').read(),'full')
    J("(()=>{const c=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancelar'&&b.offsetParent);if(c)c.click()})()")
    look="""([zoom,clk,who])=>{const I=__isla,b=(who?I.crew.find(c=>c.id===who).root:I.buildings[0].group).position;I.S.clock=clk;I.controls.target.set(b.x,.5,b.z);I.camera.position.set(b.x+18,18,b.z+18);I.camera.zoom=zoom;I.camera.updateProjectionMatrix();I.controls.update()}"""
    # charla de cerca
    J("(()=>{for(const id of ['arci','musgo','brasa','marea']){__isla.S.auto[id]=false}for(const [id,x] of [['arci',450],['musgo',2300],['brasa',1100],['marea',2300]])__isla.S.xp[id]=x-1})()");J("['arci','musgo','brasa','marea'].forEach(i=>__isla.addXp(i,2))");pg.wait_for_timeout(1200);J(look,[1.9,.1,'arci']);pg.wait_for_timeout(700);shot('sube')
    for k in range(200):
        J("__isla.step(10)")
        w=J("(()=>{const c=__isla.crew.find(c=>c.say&&c.anim==='talk');return c&&c.id})()")
        if w: J(look,[2.6,.1,w]);pg.wait_for_timeout(500);shot('charla');break
    print('charla',k,w)
    J("__isla.S.clock=.75");J("__isla.step(1200)");w=J("(__isla.crew.find(c=>c.anim==='sleep')||{}).id");print('duerme',w,J("__isla.crew.map(c=>[c.id,c.anim])"));J(look,[2.0,.75,w]);pg.wait_for_timeout(900);shot('noche')
    for xp in (0,2190):
        J("x=>{['arci','musgo','brasa','marea'].forEach(i=>__isla.S.xp[i]=x)}",xp)
        J("__isla.enterZone('hondo')");pg.wait_for_timeout(1500)
        ok=None
        for fl in (1,2,3,4):
            J("n=>__isla.caveDebugFloor(n)",fl);pg.wait_for_timeout(300)
            c=J("(()=>{const m=__isla.caveDebugMap().map;for(let z=0;z<m.length;z++)for(let x=0;x<m[z].length;x++)if(m[z][x]==='N')for(const [d,a,b] of [['N',0,1],['S',0,-1],['W',1,0],['E',-1,0]])if((m[z+b]||'')[x+a]==='.')return [x+a,z+b,x,z,d];return null})()")
            if c: ok=c;break
        print('lagarto',fl,ok)
        if ok:
            J("c=>{__isla.caveWarp(c[0],c[1]);__isla.caveFace(c[4]);__isla.caveAct()}",ok)
            pg.wait_for_timeout(2500)
            hp=None
            for t in range(700):
                J("__isla.step(6)");s=J("__isla.battleState()")
                if s and hp is None and s['state']=='choose': hp=s['hp'];print('vida',hp,J("document.querySelector('.bMoves').innerText.replace(/\\n/g,' · ')"));pg.wait_for_timeout(300);shot(f'pelea{xp}')
                if s and s['state']=='choose': J("__isla.battleChoose(__isla.battleMoves()[0])")
                if hp and not s: break
                pg.wait_for_timeout(20)
            print('fin',J("[__isla.S.xp,['arci','musgo','brasa','marea'].map(__isla.figLevel)]"));pg.wait_for_timeout(1200);shot(f'tras{xp}')
        J("__isla.exitCave()");pg.wait_for_timeout(1500)
    print(errs)
