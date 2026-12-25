import {useEffect,useState,type FormEvent} from 'react'
import {Ambulance as Truck, ArrowRight, Building2, Eye, EyeOff, Headset, Hospital as Clinic, MapPin, Siren, Landmark, Smartphone} from 'lucide-react'
import {api, isMock, errorText, type Account,type Session} from './api'
import {Brand,Demo,LangButton,Signal} from './ui'
import {t} from './strings'
import {demoName,words} from './model'

const roles=[['control','Control room',Headset],['ambulance','Ambulance',Truck],['hospital','Hospital',Building2],['signals','Signal desk',Signal],['overseer','Oversight',Landmark]] as const
function Illustration(){
  return <aside className="illustration" aria-label={t('Lahore map')}>
    <div className="map-caption"><MapPin size={16}/> {t('Lahore, Pakistan')}</div>
    <div className="diagram" aria-hidden>
      <svg viewBox="0 0 100 100" className="w-full">
        <path d="M22 69 L30 64 L38 64 L46 55 L51 45 L58 38 L67 38 L75 30 L75 24" fill="none" stroke="#93b8dc" strokeWidth=".48" strokeDasharray="1.15 1.1" strokeLinecap="round"/>
      </svg>
      <div className="pin moving"><Truck/><strong>{t('Ambulance')}</strong></div>
      <div className="pin help"><Siren/><strong>{t('Emergency')}</strong></div>
      <div className="pin safe"><Clinic/><strong>{t('Hospital')}</strong></div>
    </div>
    <a className="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenFreeMap · © OpenStreetMap contributors</a>
  </aside>
}

export default function Login({onLogin,message}:{onLogin:(v:Session)=>void;message:string}){
  const [accounts,setAccounts]=useState<Account[]>()
  const [role,choose]=useState<Account['role']>(()=>roles.find(([r])=>r===localStorage.getItem('zimma.role'))?.[0]??'control')
  const [selected,select]=useState('')
  const [pin,setPin]=useState('')
  const [show,reveal]=useState(false)
  const [error,fail]=useState(message)
  const [busy,setBusy]=useState(false)
  const [attempt,retry]=useState(0)
  const choices=accounts?.filter(a=>a.role===role)
  const account=choices?.find(a=>a.account===selected)??choices?.[0]
  useEffect(()=>{
    let active=true
    api.call<Account[]>('/accounts').then(list=>{if(active)setAccounts(list)}).catch(e=>{if(active){fail(errorText(e));setAccounts([])}})
    return ()=>{active=false}
  },[attempt])
  async function login(ev:FormEvent){
    ev.preventDefault()
    if(!account)return
    setBusy(true);fail('')
    try{onLogin(await api.call<Session>('/login',undefined,{account:account.account,pin}))}
    catch(e){fail(errorText(e));setBusy(false)}
  }
  return <main className="login">
    <div className="signin">
      <div className="row between"><Brand/><LangButton/></div>
      <form onSubmit={login} className="stack">
        <h1>{t('Where do you work?')}</h1>
        <fieldset disabled={busy}><legend className="sr">{t('Your role')}</legend>
          <div className="roles">{roles.filter(([v])=>v==='control'||v==='ambulance'||v==='hospital'||accounts?.some(a=>a.role===v)).map(([v,label,Icon])=><button key={v} type="button" aria-pressed={role===v} onClick={()=>{choose(v);select('');localStorage.setItem('zimma.role',v)}}><Icon/><span>{t(label)}</span></button>)}</div>
        </fieldset>
        {choices&&choices.length>1&&<label><span className="sr">{words(role)}</span><select value={account?.account} onChange={ev=>select(ev.target.value)} disabled={busy}>
          {choices.map(a=><option key={a.account} value={a.account}>{role==='hospital'?demoName(a.label):a.label}</option>)}
        </select></label>}
        <label><span className="sr">PIN</span><span className="password"><input type={show?'text':'password'} autoComplete="current-password" placeholder={t('Enter your PIN')} value={pin} onChange={ev=>setPin(ev.target.value)} required/>
        <button type="button" aria-label={show?t('Hide PIN'):t('Show PIN')} onClick={()=>reveal(!show)}>{show?<EyeOff/>:<Eye/>}</button></span></label>
        {error&&<p className="alert" role="alert">{error}</p>}
        {accounts&&!account?<button type="button" onClick={()=>{setAccounts(undefined);fail('');retry(attempt+1)}}>{t('No accounts available. Retry')}</button>:
          <button className="primary" disabled={!account||busy}>{busy?t('Signing in…'):accounts?t('Sign in'):t('Loading accounts…')} <ArrowRight className="flip"/></button>}
        {isMock&&<p>{t('Local demo, PIN')} <b>demo</b></p>}
      </form>
      <a className="button" href="?join"><Smartphone/>{t('Add a phone')}</a>
      <Demo/>
    </div><Illustration/>
  </main>
}

