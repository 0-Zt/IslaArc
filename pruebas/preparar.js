(kind)=>{const I=__isla,S=I.S;const a=I.crew[0].root.position,t=I.tileAt(Math.floor(a.x+26),Math.floor(a.z+26));
 if(kind==='full'){for(const id of ['musgo','brasa','marea']){I.spawnCrew(id,t);S.crew.push(id)}
 Object.assign(S.flags,{musgoFree:true,corazon:true,semilla:true,mareaUnida:true,ayudanteListo:true,semillaCeibo:true});S.tools.pico=true;
 const fill=()=>{for(const k of ['madera','piedra','arena','tierra','tablas','ladrillo','carbon','cuarzo','mineral','lingote','vidrio','semilla'])S.res[k]=99;S.res.ayudante=3};
 const put=(type,R)=>{fill();for(let d=(type==="farol"?2:4);d<R;d++)for(let dj=-d;dj<=d;dj++)for(let di=-d;di<=d;di++){const t=I.tileAt(Math.floor(a.x+26)+di,Math.floor(a.z+26)+dj);if(t&&I.buildings.every(q=>type==='farol'||Math.abs(q.i-t.i)+Math.abs(q.j-t.j)>=5)&&I.footprintValid(I.footprint(type,t.i,t.j,0))){I.startPlace(type,t);const b=I.confirmPlace();if(typeof b==='string')continue;for(let n=0;n<300;n++)I.buildHit(b);return type}}return 'no '+type};
 const out=[];for(const b of ['casa','horno','aserradero','almacen','taller','cantera','lenera','criba','ceibo','casa','muelle','farol','farol'])try{out.push(put(b,26))}catch(e){out.push(b+' '+e.message)}
 return out}}
