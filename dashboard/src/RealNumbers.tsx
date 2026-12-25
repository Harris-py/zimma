import {useEffect,useMemo,useState} from 'react'
import {ArrowRight,Building2,Car,Phone,HeartPulse,MapPin} from 'lucide-react'
import {Empty} from './ui'
import {lang,t} from './strings'

// Published facts about Punjab, never our own totals. Loaded on their own, so no other screen carries them.
type Year={year:number;emergencies:number;roadCrashes:number;medical:number}
type Moved={year:number;outOfDistrict:number;withinDistrict:number;perDay:number}
type Calls={district:string;calls:number;start:string;end:string}
type Shape={id:string;geometry:{coordinates:number[][][][]};properties:{district:string}}
type Data={moved:Moved;years:Year[];calls:Calls[];shapes:Shape[]}
const REPORT='https://www.rescue.gov.pk/Downloads/Annual%20Report%20'
const n=(x:number)=>x.toLocaleString('en')
const day=(iso:string)=>new Date(iso+'T00:00:00Z').toLocaleDateString(lang()==='ur'?'ur-PK':'en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC',numberingSystem:'latn'})
const Source=({year}:{year:number})=><a className="source" href={REPORT+year+'.pdf'} target="_blank" rel="noreferrer">{t('Rescue 1122 annual report {year}',{year})}</a>

const shades=['#1b2531','#273a4f','#3b5a7a','#5c86b0','#93b8dc'],steps=[250000,500000,1000000,2000000]
const shade=(x:number)=>shades[steps.filter(s=>x>=s).length]
function Districts({calls,shapes}:{calls:Calls[];shapes:Shape[]}){
  const [at,pick]=useState('Lahore')
  const by=useMemo(()=>new Map(calls.map(c=>[c.district,c])),[calls])
  const map=useMemo(()=>{
    const k=Math.cos(31*Math.PI/180),pts=shapes.flatMap(s=>s.geometry.coordinates.flat(2)),xs=pts.map(p=>p[0]*k),ys=pts.map(p=>-p[1])
    const min=(a:number[])=>a.reduce((m,v)=>Math.min(m,v),Infinity),max=(a:number[])=>a.reduce((m,v)=>Math.max(m,v),-Infinity)
    const x0=min(xs),y0=min(ys),z=500/(max(xs)-x0)
    return {h:Math.ceil((max(ys)-y0)*z),paths:shapes.map(s=>({name:s.properties.district,d:s.geometry.coordinates.flat().map(r=>'M'+r.map(p=>((p[0]*k-x0)*z).toFixed(1)+' '+((-p[1]-y0)*z).toFixed(1)).join('L')+'Z').join('')}))}
  },[shapes])
  const c=by.get(at),first=calls[0]
  const list=[...shapes].map(s=>s.properties.district).sort()
  return <div className="districts"><svg viewBox={`-3 -3 506 ${map.h+6}`} role="img" aria-label={t('Calls to Rescue 1122, by district')}>
      {[...map.paths].sort((a,b)=>Number(a.name===at)-Number(b.name===at)).map(p=>{const x=by.get(p.name);return <path key={p.name} d={p.d} fill={x?shade(x.calls):'#1d1d20'} className={p.name===at?'on':x?'':'none'} onClick={()=>pick(p.name)}><title>{p.name}</title></path>})}</svg>
    <div className="district-said"><h3>{t('Calls to Rescue 1122, by district')}</h3>
      <label><span className="sr">{t('District')}</span><MapPin/><select value={at} onChange={e=>pick(e.target.value)}>{list.map(x=><option key={x}>{x}</option>)}</select></label>
      <div aria-live="polite">{c?<strong dir="ltr">{n(c.calls)}</strong>:<p className="no-figure">{t('The report has no separate number for this district.')}</p>}</div>
      <p>{t('All calls from {a} to {b}. Some districts started later.',{a:day(first.start),b:day(first.end)})}</p>
      <ul className="shades" dir="ltr">{shades.map((s,i)=><li key={s}><i style={{background:s}}/>{i===0?'< 250k':['250k+','500k+','1M+','2M+'][i-1]}</li>)}</ul>
      <p className="no-key"><i/>{t('No separate number')}</p>
      <p className="fine">{t('Totals only. Do not compare them per person: the borders differ.')}</p><p className="sources"><a className="source" href="https://www.rescue.gov.pk/performance.aspx" target="_blank" rel="noreferrer">{t('Rescue 1122 performance page')}</a><a className="source" dir="ltr" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p></div></div>
}

export default function RealNumbers(){
  const [data,set]=useState<Data>(),[failed,fail]=useState(false)
  useEffect(()=>{
    let gone=false
    void Promise.all([import('../../data/open/referrals.json'),import('../../data/open/annual.json'),import('../../data/open/calls.json'),import('../../data/open/districts.json')])
      .then(([a,b,c,d])=>{if(!gone)set({moved:a.default[0],years:b.default,calls:c.default,shapes:d.default as unknown as Shape[]})}).catch(()=>{if(!gone)fail(true)})
    return ()=>{gone=true}
  },[])
  const m=data?.moved,all=m?m.outOfDistrict+m.withinDistrict:1
  const kinds=[['emergencies','Emergencies',Phone],['medical','Medical',HeartPulse],['roadCrashes','Road crashes',Car]] as const
  const most=Math.max(1,...(data?.years??[]).map(y=>y.emergencies))
  return <section className="real" aria-labelledby="real-title">
    <header><h2 id="real-title">{t('Punjab in real numbers')}</h2><p>{t('Published by Rescue 1122. Not from this demo. Rescue 1122 is not connected to Zimma.')}</p></header>
    {failed?<Empty>{t('Could not load these numbers')}</Empty>:!data||!m?<div className="real-wait" aria-busy="true"/>:<>
      <div className="moved"><div><span>{t('About')}</span><strong dir="ltr">{n(Math.floor(all/1000)*1000)}</strong><b>{t('patients moved from one hospital to another in {year}',{year:m.year})}</b><p>{t('{n} every day, in Rescue 1122 vehicles',{n:m.perDay})}</p><Source year={m.year}/></div>
        <div className="moved-split">{([['far',m.outOfDistrict,'To another district',ArrowRight],['same',m.withinDistrict,'Inside the same district',Building2]] as const).map(([k,v,name,Icon])=><div key={k} className={k}><span><Icon/>{t(name)}</span><b dir="ltr">{n(v)}</b><div className="real-bar"><i style={{width:v/all*100+'%'}}/></div></div>)}</div></div>
      <div className="real-years"><h3>{t('What Rescue 1122 went to')}</h3>{kinds.map(([k,name,Icon])=><div key={k} className="real-kind"><span><Icon/>{t(name)}</span><div>{data.years.map((y,i)=><div key={y.year} className={i===data.years.length-1?'new':''}><small>{y.year}</small><div className="real-bar"><i style={{width:y[k]/most*100+'%'}}/></div><b dir="ltr">{n(y[k])}</b></div>)}</div></div>)}
        <p className="fine">{t('These are counted in different ways. Do not add them.')}</p><p className="sources">{data.years.map(y=><Source key={y.year} year={y.year}/>)}</p></div>
      <Districts calls={data.calls} shapes={data.shapes}/></>}
  </section>
}
