// Fixed places from OpenStreetMap (data/open). They are only marks on the map: no status, and nobody can be asked through them.
import type {GeoJSONSource,Map} from 'maplibre-gl'

export const placeKinds={fire_station:'Fire station',police:'Police station',level_crossing:'Railway crossing',helipad:'Helipad'} as const
export type PlaceKind=keyof typeof placeKinds
export const isPlace=(v:{district:string;kind:string})=>v.district==='Lahore'&&v.kind in placeKinds
// Lucide shapes (ISC), drawn once into small pictures so the map itself moves them.
const shapes:Record<PlaceKind,string>={
  fire_station:'M12 3q1 4 4 6.500t3 5.500a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.500-3-1.500-5q0-2 2.500-4',
  police:'M20 13c0 5-3.500 7.500-7.660 8.950a1 1 0 0 1-.67-.01C7.500 20.500 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.500-1.200 6.240-2.720a1.170 1.170 0 0 1 1.520 0C14.510 3.810 17 5 19 5a1 1 0 0 1 1 1z',
  level_crossing:'M4 5l16 14M20 5L4 19M12 2v20',helipad:'M7 5v14M17 5v14M7 12h10'}
function picture(d:string){
  const c=document.createElement('canvas');c.width=c.height=48
  const x=c.getContext('2d')!
  x.fillStyle='#1d1d20';x.strokeStyle='#77757c';x.lineWidth=2;x.beginPath();x.arc(24,24,21,0,7);x.fill();x.stroke()
  x.translate(12,12);x.strokeStyle='#f5f2f1';x.lineWidth=2.2;x.lineCap=x.lineJoin='round';x.stroke(new Path2D(d))
  return x.getImageData(0,0,48,48)
}
// Hidden when far out, and pins that would touch each other are left out by the map.
export async function showPlaces(map:Map,on:boolean){
  if(map.getLayer('places')){map.setLayoutProperty('places','visibility',on?'visible':'none');return}
  if(!on)return
  const rows=(await import('../../data/open/places.json')).default as {id:string;kind:string;lat:number;lng:number;district:string}[]
  if(!map.getStyle()||map.getSource('places'))return
  for(const [k,d] of Object.entries(shapes))if(!map.hasImage('place-'+k))map.addImage('place-'+k,picture(d),{pixelRatio:2})
  map.addSource('places',{type:'geojson',data:{type:'FeatureCollection',features:rows.filter(isPlace).map(r=>({type:'Feature',properties:{kind:r.kind},geometry:{type:'Point',coordinates:[r.lng,r.lat]}}))}})
  map.getSource<GeoJSONSource>('places')
  const order=['match',['get','kind'],'fire_station',0,'police',1,'helipad',2,3]
  map.addLayer({id:'places',type:'symbol',source:'places',minzoom:11,
    filter:['any',['!=',['get','kind'],'level_crossing'],['>=',['zoom'],12.5]],
    layout:{'icon-image':['concat','place-',['get','kind']],'icon-size':['interpolate',['linear'],['zoom'],11,.75,14,1.1],'icon-padding':3,'symbol-sort-key':order as never}},map.getLayer('path-edge')?'path-edge':undefined)
}
