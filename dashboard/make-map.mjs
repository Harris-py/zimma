// Sign-in illustration. OpenFreeMap vector tiles, © OpenStreetMap contributors.
import {VectorTile} from '@mapbox/vector-tile'
import Pbf from 'pbf'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
const get=url=>execFileSync('curl',['-fsSL','--compressed',url])
const url=JSON.parse(get('https://tiles.openfreemap.org/planet')).tiles[0]
const paths={water:'',park:'',local:'',main:'',major:'',rail:''}
for(let x=2893;x<=2894;x++)for(let y=1668;y<=1670;y++){
 const tile=new VectorTile(new Pbf(get(url.replace('{z}',12).replace('{x}',x).replace('{y}',y))))
 for(let name of ['water','waterway','landcover','transportation','landuse']){
 const l=tile.layers[name]
 for(let i=0;i<l?.length;i++){
  let f=l.feature(i),c=f.properties.class
  let key=name.startsWith('water')?'water':name.startsWith('land')?['grass','pitch','stadium','cemetery','wood','zoo'].includes(c)?'park':null:
  ['motorway','primary','trunk'].includes(c)?'major':['secondary','tertiary'].includes(c)?'main':c==='rail'?'rail':c==='minor'?'local':null
  if(!key) continue
  for(let line of f.loadGeometry()){
   let points=line.map(p=>[Math.round((x-2893+p.x/f.extent)*1000),Math.round((y-1668.78+p.y/f.extent)*1000)])
   if(points.every(([a,b])=>a>1520||b>1520||b<0))continue
   paths[key]+='M'+points.map(p=>p.join(',')).join(' ')+(f.type===3?'Z':'')
  }
 }
 }
}
writeFileSync('public/lahore.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 1500" stroke-linecap="round" stroke-linejoin="round" fill="none">
<!-- OpenFreeMap © OpenStreetMap contributors, ODbL -->
<rect width="1500" height="1500" fill="#ebedee"/>
<path fill="#d9e2dd" d="${paths.park}"/>
<path fill="#ccd9e1" stroke="#ccd9e1" stroke-width="3" d="${paths.water}"/>
<path stroke="#fff" stroke-width="2.4" d="${paths.local}"/>
<path stroke="#c8ced0" stroke-width="2" stroke-dasharray="5 3" d="${paths.rail}"/>
<path id="a" stroke="#d5d9db" stroke-width="7" d="${paths.main}"/>
<path id="b" stroke="#cbd0d2" stroke-width="10" d="${paths.major}"/>
<use href="#a" style="stroke:white;stroke-width:5"/>
<use href="#b" style="stroke:white;stroke-width:7"/>
</svg>`.replace('<path id="a" stroke="#d5d9db" stroke-width="7"','<g stroke="#d5d9db" stroke-width="7"><path id="a"').replace('<path id="b" stroke="#cbd0d2" stroke-width="10"','</g><g stroke="#cbd0d2" stroke-width="10"><path id="b"').replace('<use href="#a"','</g><use href="#a"'))
