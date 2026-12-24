// Drawn here in the browser. The link never goes to an outside service.
import make from 'qrcode-generator'
import {t} from './strings'

export default function Qr({text}:{text:string}){
  const q=make(0,'M');q.addData(text);q.make()
  const n=q.getModuleCount();let d=''
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+='M'+x+' '+y+'h1v1h-1z'
  return <svg className="qr" viewBox={'-3 -3 '+(n+6)+' '+(n+6)} role="img" aria-label={t('QR code of the link')} shapeRendering="crispEdges"><rect x="-3" y="-3" width={n+6} height={n+6} fill="#fff"/><path d={d} fill="#0b0b0c"/></svg>
}
