// Finds Lahore place names inside voice-note text (Urdu, Roman Urdu or English). Pure code, no outside service.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export interface FoundPlace {name:string;ur?:string;lat:number;lng:number;said:string}
interface RawArea {n:string;u?:string;lat:number;lng:number}
interface RawRoad {n:string;u?:string;p:[number,number][]}
interface RawHospital {name:string;lat:number;lng:number}
interface Entry {id:number;name:string;ur?:string;lat:number;lng:number;kind:0|1|2|3;roadSpan?:number;pts?:[number,number][]}
interface Tok {start:number;end:number;key:string;exact:string;ur:boolean;stop:boolean}
interface Pat {entry:Entry;words:string[];exact:string[];ur:boolean;len:number;short:boolean;nonGeneric:number;first:string}
interface Hit {entry:Entry;start:number;end:number;slips:number;exact:boolean;spanLen:number;matchedLen:number}

const root=fileURLToPath(new URL('../../../',import.meta.url))
const bidi=/[\u200b-\u200f\u202a-\u202e\u061c\ufeff]/g
const cleanDisplay=(s?:string)=>s?.replace(bidi,'').trim()||undefined
const digits=(s:string)=>s.replace(/[\u06f0-\u06f9\u0660-\u0669]/g,c=>String(c.charCodeAt(0)&15))

// Letter-spelled acronyms stay separate from ordinary consonant sounds (so G.O.R. never matches "ghar").
const acronyms=new Set(['dha','paf','cmh','gor','nfc','pia','pechs','pcsir','aimc','bor','cbd','uet','eme'])
const letterUr:Record<string,string>={
 اے:'a',بی:'b',سی:'c',ڈی:'d',ای:'e',ایف:'f',جی:'g',ایچ:'h',آئی:'i',جے:'j',کے:'k',ایل:'l',
 ایم:'m',این:'n',او:'o',پی:'p',کیو:'q',آر:'r',ایس:'s',ٹی:'t',یو:'u',وی:'v',ڈبلیو:'w',ایکس:'x',وائی:'y',زی:'z',زیڈ:'z'
}
const romanNum:Record<string,string>={i:'1',ii:'2',iii:'3',iv:'4',v:'5',vi:'6',vii:'7',viii:'8',ix:'9',x:'10'}

const stops=new Set([
 // English
 'a','an','and','are','as','at','be','been','but','by','can','did','do','for','from','get','go','got','had','has','have',
 'he','her','here','him','his','how','i','if','in','is','it','its','just','me','more','my','no','not','now','of','off',
 'on','one','or','our','out','she','so','some','that','the','their','them','then','there','they','this','to','too','up',
 'us','very','was','we','were','what','when','where','who','will','with','you','your',
 // Roman Urdu
 'ab','abhi','agar','aur','bhi','bohat','bahut','de','gaya','gayi','gaye','hai','hain','ham','hum','ho','hua','hui','huye',
 'ja','jab','jaldi','jo','ka','kar','ke','ki','ko','koi','kuch','kya','le','lekin','lo','magar','main','mein','mera','mere',
 'meri','na','nahi','nahin','ne','paas','par','pas','pe','phir','qareeb','raha','rahi','rahe','sab','se','tak','tha','thi',
 'tum','un','wahan','woh','ya','yahan','yeh',
 // Urdu (after cleanUr)
 'اب','ابھی','دوبارہ','دوبارا','اگر','اور','بہت','بھی','پر','پاس','پھر','تک','تھا','تھی','تھے','تو','تم','جا','جب','جلدی','جو','حال','خود',
 'دے','دو','رہا','رہی','رہے','سب','سے','قریب','کا','کر','کو','کوی','کچھ','کی','کیا','کے','گیا','گی','گے','لے','لو','لیکن',
 'مگر','میں','میرا','میرے','میری','نہ','نہیں','نے','ہم','ہو','ہوا','ہوی','ہوئے','ہے','ہیں','وہاں','وہ','یا','یہاں','یہ'
])
// Place suffixes that often split into a second word in Urdu (سمن آباد, فیروز پور, فلائی اوور, انڈر پاس).
const suffixes=new Set([
 'abad','pur','pura','garh','wala','wali','town','ship','over','pass','mandi','bagh','kali','nagar','kot','ganj','zar',
 'اباد','پور','پورہ','گڑھ','والا','والہ','والی','ٹان','ٹاون','شپ','اوور','پاس','منڈی','باغ','کلی','نگر','کوٹ','گنج','زار'
])
// Common place words can never match on their own.
const commonRaw=[
 'سکیم','کالونی','سوسائٹی',
 'road','rd','town','chowk','chawk','park','colony','hospital','block','school','main','street','st','avenue','ave',
 'boulevard','blvd','bulevard','lane','bypass','flyover','underpass','bridge','pull','pul','roundabout','mor','bazaar',
 'bazar','market','mandi','mohallah','mohalla','kucha','katra','gali','sector','sec','phase','ph','city','village',
 'garden','gardens','villas','villa','flats','scheme','society','housing','estate','centre','center','complex','medical',
 'memorial','teaching','branch','gate','new','old','upper','lower','north','south','east','west','link','lnk','service',
 'servivce','sarak','qarters','quarters','lahore','punjab','pakistan','double','triple','central','factory','depot',
 'college','university','police','railway','airport','canal','motorway','highway','ground','route','path','plot','plots'
]
const everyday=new Set(['asal','bole','heir','thela','kacha','charr'])
const fluffRaw=[
 'road','rd','street','st','avenue','ave','boulevard','blvd','bulevard','lane','main','link','lnk','service','servivce',
 'sector','sec','phase','ph','block','bazaar','bazar','market','number','no','1st','2nd','3rd','sarak','route','path',
 'plot','plots','to','from','frm','feet','ft','double','triple','central','north','south','east','west','new','old',
 'upper','lower','روڈ','روڑ','سڑک','اسٹریٹ','سٹریٹ','ایونیو','بلیوارڈ','مین','لنک','سروس','سیکٹر','فیز','بلاک','بازار',
 'مارکیٹ','نمبر','پہلا','دوسری','مرکزی'
]

const urMap:Record<string,string>={
 ب:'b',پ:'p',ت:'t',ٹ:'t',ط:'t',س:'s',ص:'s',ث:'s',ز:'z',ذ:'z',ض:'z',ظ:'z',ج:'j',چ:'C',ش:'S',
 ک:'k',ق:'k',خ:'k',گ:'g',غ:'g',د:'d',ڈ:'d',ر:'r',ڑ:'r',ف:'f',ل:'l',م:'m',ن:'n',ں:'n',ہ:'h',ح:'h'
}
const rawUr=(s:string)=>s.replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/g,'').replace(/[يىې]/g,'ی').replace(/ك/g,'ک').replace(/[ةۀه]/g,'ہ')
const cleanUr=(s:string)=>rawUr(s).replace(/[\u0621\u0624\u0626]/g,'').replace(/[ےۓ]/g,'ی').replace(/[أإآ]/g,'ا')

function normWord(raw:string):{key:string;exact:string;ur:boolean;stop:boolean}{
 const s=digits(raw.normalize('NFC').replace(bidi,''))
 if(/[\u0600-\u06ff]/.test(s)){
  let u=cleanUr(s)
  const exact=u
  // "اسپتال" drops the initial h of "ہسپتال"; unify both to the same sound.
  if(u==='اسپتال')u='ہسپتال'
  // English plurals in Urdu end in ز right after a consonant (ڈاکٹرز, گارڈنز, سروسز, لمز); native words have a vowel before ز.
  u=u.replace(/([^\u0627\u0648\u06cc])ز$/,'$1س')
  if(u.length>1)u=u.replace(/[ہح]$/,'')
  let out=''
  for(let i=0;i<u.length;i++){
   const c=u[i]
   if(c>='0'&&c<='9'){out+=c;continue}
   if(i===0&&(c==='ا'||c==='ع')){out+='A';continue}
   if(i===0&&c==='ی'){out+='y';continue}
   if(c==='و'){
    // Waw is a consonant at word start, before ا/ی, or after ی/و (not at word end). Elsewhere it is a vowel.
    const prev=u[i-1],next=u[i+1]
    if(i===0||next==='ا'||next==='ی'||((prev==='ی'||prev==='و')&&i<u.length-1))out+='w'
    continue
   }
   if(c==='ا'||c==='ع'||c==='ی'||c==='ھ')continue
   out+=urMap[c]??''
  }
  const key=out.replace(/(.)\1+/g,'$1')
  return {key,exact,ur:true,stop:stops.has(exact)||stops.has(rawUr(s))}
 }
 const low=s.toLowerCase().replace(/[.']/g,'').replace(/’/g,'')
 const exact=low.replace(/chh/g,'ch').replace(/(.)\1+/g,'$1')
 if(acronyms.has(low))return {key:'#'+low,exact:low,ur:false,stop:false}
 let w=low
 w=w.replace(/^uni/,'yn').replace(/tion$/,'Sn').replace(/dge/g,'j').replace(/ge(s?)$/,'j$1').replace(/^gen/,'jn').replace(/^eng/,'Anj')
 w=w.replace(/^phase$/,'fz').replace(/chh?/g,'C').replace(/sh/g,'S').replace(/ph/g,'f')
 w=w.replace(/([btdkgjr])h/g,'$1').replace(/wh/g,'w').replace(/h$/,'')
 w=w.replace(/c(?=[eiy])/g,'s').replace(/[cq]/g,'k').replace(/x/g,'ks')
 w=w.replace(/w(?![aeiou])/g,'').replace(/v/g,'w')
 w=w.replace(/^[aeiou]/,'A').replace(/^y/,'Y').replace(/[aeiouy]/g,'').replace(/^Y/,'y').replace(/(.)\1+/g,'$1')
 return {key:w,exact,ur:false,stop:stops.has(low)}
}

const commonKeys=new Set(commonRaw.map(w=>normWord(w).key).filter(Boolean))
const commonExact=new Set(commonRaw)
const fluffKeys=new Set(fluffRaw.map(w=>normWord(w).key).filter(Boolean))
// Non-initial words lose their leading vowel marker when joined into one compound sound.
const joinKeys=(ks:string[])=>ks.map((k,i)=>i?k.replace(/^A/,''):k).join('').replace(/(.)\1+/g,'$1')

const tokenRx=/[A-Za-z](?:\.[A-Za-z])+\.?|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu
function tokenize(text:string):Tok[]{
 const raw:{start:number;end:number;text:string;urRaw?:string}[]=[]
 for(const m of text.matchAll(tokenRx)){
  const t=m[0]
  if(!/[\p{L}\p{N}]/u.test(t))continue
  raw.push({start:m.index!,end:m.index!+t.length,text:t,urRaw:/[\u0600-\u06ff]/.test(t)?rawUr(t.normalize('NFC')):undefined})
 }
 const out:Tok[]=[]
 for(let i=0;i<raw.length;i++){
  // Fold consecutive Urdu English-letter names into an acronym when that acronym exists in Lahore places (ڈی ایچ اے -> #dha).
  if(raw[i].urRaw&&letterUr[raw[i].urRaw!]){
   let bestLen=0,bestAcr='',acc=''
   for(let j=i;j<raw.length&&j<i+6;j++){
    const ch=raw[j].urRaw?letterUr[raw[j].urRaw!]:undefined
    if(!ch)break
    acc+=ch
    if(j>i&&acronyms.has(acc)){bestLen=j-i+1;bestAcr=acc}
   }
   if(bestLen){
    out.push({start:raw[i].start,end:raw[i+bestLen-1].end,key:'#'+bestAcr,exact:bestAcr,ur:false,stop:false})
    i+=bestLen-1
    continue
   }
  }
  const r=raw[i],low=r.text.toLowerCase()
  // Drop izafat "e" between words (Gulshan-e-Ravi <-> گلشن راوی).
  if(low==='e'&&out.length&&i+1<raw.length&&!['blk','sktr','sk','fz'].includes(out.at(-1)!.key))continue
  // Roman numerals right after Phase or Askari (DHA Phase V <-> DHA Phase 5, Askari X <-> عسکری ۱۰).
  const prev=out.at(-1)?.key
  if((prev==='fz'||prev==='Askr')&&romanNum[low]){
   const d=romanNum[low]
   out.push({start:r.start,end:r.end,key:d,exact:d,ur:false,stop:false})
   continue
  }
  const n=normWord(r.text)
  if(n.key)out.push({start:r.start,end:r.end,...n})
 }
 return out
}

const km=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>{
 const wide=Math.cos(((a.lat+b.lat)/2)*Math.PI/180)
 return Math.hypot(a.lat-b.lat,(a.lng-b.lng)*wide)*111.195
}
const kmToLine=(a:{lat:number;lng:number},pts:[number,number][])=>{
 let best=Infinity
 for(const [lat,lng] of pts){const d=km(a,{lat,lng});if(d<best)best=d}
 return best
}
function spanOf(pts:[number,number][]){
 let minLat=90,maxLat=-90,minLng=180,maxLng=-180
 for(const [lat,lng] of pts){
  if(lat<minLat)minLat=lat;if(lat>maxLat)maxLat=lat
  if(lng<minLng)minLng=lng;if(lng>maxLng)maxLng=lng
 }
 return km({lat:minLat,lng:minLng},{lat:maxLat,lng:maxLng})
}
function midOf(pts:[number,number][]){
 let lat=0,lng=0
 for(const [y,x] of pts){lat+=y;lng+=x}
 return {lat:+(lat/pts.length).toFixed(5),lng:+(lng/pts.length).toFixed(5)}
}

const landmarkWord=/\b(flyover|fly\s*over|underpass|under\s*pass|bridge|pull|roundabout|chowk|chawk|chaker|mor|bazaar|bazar|mandi|market)\b|فلائی\s*اوور|انڈر\s*پاس|چوک|پل|موڑ|بازار|منڈی/i
const endsRoad=/(?:\b(?:road|rd|street|st|avenue|ave|boulevard|blvd|bulevard|lane|bypass|motorway|highway)|روڈ|روڑ|سڑک|اسٹریٹ|سٹریٹ|ایونیو|بلیوارڈ|بائی\s*پاس|موٹروے|شاہراہ)\s*$/i
const anyRoadWord=/\b(road|rd|street|st|avenue|ave|boulevard|blvd|bulevard|lane|bypass|motorway|highway|link|lnk|sarak|route|path|plot|plots|sec|sector|to|from|frm|broadway|mall|guzargah|service|servivce|quarters|qarters|feet|ft)\b|روڈ|روڑ|سڑک|اسٹریٹ|سٹریٹ|ایونیو|بلیوارڈ|بائی\s*پاس|موٹروے|شاہراہ|مرکزی|لنک/i
const isLandmarkRoad=(r:RawRoad)=>{
 const both=r.n+' '+(r.u??'')
 if(landmarkWord.test(both)&&!endsRoad.test(r.n)&&(!r.u||!endsRoad.test(r.u)))return true
 return !anyRoadWord.test(both)&&spanOf(r.p)<=3.5
}

// Damerau-Levenshtein distance === 1 (one insertion, deletion, substitution or adjacent swap).
function damerau1(a:string,b:string):boolean{
 const da=a.length,db=b.length
 if(a===b||Math.abs(da-db)>1)return false
 if(da===db){
  let i=0
  while(i<da&&a[i]===b[i])i++
  return a.slice(i+1)===b.slice(i+1)||(i+1<da&&a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))
 }
 const s=da<db?a:b,l=da<db?b:a
 let i=0
 while(i<s.length&&s[i]===l[i])i++
 return s.slice(i)===l.slice(i+1)
}

// Precompute the whole index once at load.
const byWord=new Map<string,Pat[]>()
const byFirst=new Map<string,Pat[]>()
const bySecond=new Map<string,Pat[]>()
const push=(map:Map<string,Pat[]>,k:string,p:Pat)=>{
 if(!k)return
 const list=map.get(k)
 if(list)list.push(p);else map.set(k,[p])
}

function addPattern(entry:Entry,text:string){
 const toks=tokenize(text)
 if(!toks.length)return
 const words=toks.map(t=>t.key),exact=toks.map(t=>t.exact),ur=toks.every(t=>t.ur)
 if(words.length===1){
  const w=words[0],e=exact[0]
  if(!w.startsWith('#')&&(commonKeys.has(w)||commonExact.has(e)||(!ur&&everyday.has(e))))return
 }else if(words.every((w,i)=>fluffKeys.has(w)||/^\d+$/.test(w)||(w.length===1&&!ur&&exact[i].length===1))){
  return
 }
 const joined=joinKeys(words),rawLen=joined.replace(/#/g,'').length,len=words.every(w=>w.startsWith('#'))?4:rawLen
 const nonGeneric=words.filter((w,i)=>w.startsWith('#')||(!commonKeys.has(w)&&!commonExact.has(exact[i])&&!/^\d+$/.test(w))).length
 const pat:Pat={entry,words,exact,ur,len,short:!words[0].startsWith('#')&&len<=3,nonGeneric,first:words[0][0]??''}
 push(byWord,words[0],pat)
 if(words.length>=2&&!words[0].startsWith('#')&&!words[1].startsWith('#')&&words[0].length>=2&&words[1].length>=2){
  const cat=joinKeys([words[0],words[1]])
  if(cat.length>=4)push(byWord,cat,pat)
 }
 if(!pat.short&&len>=5&&!words[0].startsWith('#'))push(byFirst,pat.first,pat)
 if(words.length>=2&&len>=7&&nonGeneric>=2&&!words[1].startsWith('#'))push(bySecond,words[1],pat)
}

function hospitalAliases(name:string):string[]{
 const out=[name]
 const noLahore=name.replace(/^Lahore\s+|\s+Lahore$/gi,'').trim()
 if(noLahore!==name)out.push(noLahore)
 const noGov=noLahore.replace(/^Government\s+/i,'').trim()
 if(noGov!==noLahore)out.push(noGov)
 // Short spoken forms like "Shaukat Khanum", "Gulab Devi Hospital", "Shaikh Zayed", "Fatima Memorial".
 const cut=noGov.replace(/\s+(?:Memorial|Teaching|Cancer|Medical\s+Complex)\b.*$/i,'').trim()
 if(cut&&cut!==noGov){
  if(!/\bHospital$/i.test(cut))out.push(cut+' Hospital')
  const cutToks=tokenize(cut)
  if(cutToks.length>=2&&cutToks.every(t=>!commonKeys.has(t.key)))out.push(cut)
  else if(/\bMemorial\b/i.test(noGov)&&cutToks.length===1)out.push(cut+' Memorial')
 }
 return [...new Set(out)]
}

function landmarkAliases(name:string):string[]{
 const out=[name]
 // The map writes Gaddafi, people write Qaddafi or قذافی.
 if(/^Gaddafi Stadium/i.test(name))out.push('Qaddafi Stadium','قذافی سٹیڈیم','قذافی اسٹیڈیم')
 const par=name.match(/^(.+?)\s*\((.+?)\)\s*$/)
 if(par)out.push(par[1].trim(),par[2].trim())
 const fly=name.match(/^(.+?)\s+fly\s*over$/i)
 if(fly){
  const base=fly[1].trim()
  // "Kalma Chowk Flyover" -> "Kalma Chowk", never stripping a bare road like "Ferozepur Road".
  if(tokenize(base).length>=2&&!endsRoad.test(base))out.push(base)
  const noRd=base.replace(/\s+(?:road|rd)$/i,'').trim()
  if(noRd!==base)out.push(noRd+' Flyover')
 }
 const rnd=name.match(/^(.+?)\s+roundabout$/i)
 if(rnd){
  const base=rnd[1].trim(),bt=tokenize(base)
  out.push(base+' Chowk')
  if(bt.length>=2||(bt.length===1&&bt[0].key.length>=4))out.push(base)
 }
 return [...new Set(out)]
}

(()=>{
 const namesFile=JSON.parse(readFileSync(root+'data/places-names.json','utf8')) as {areas:RawArea[];roads:RawRoad[]}
 const lahoreFile=JSON.parse(readFileSync(root+'data/lahore.json','utf8')) as {hospitals:RawHospital[]}
 let nextId=0
 const areaEntries:Entry[]=[]

 for(const h of lahoreFile.hospitals){
  const entry:Entry={id:nextId++,name:h.name,lat:h.lat,lng:h.lng,kind:0}
  for(const alias of hospitalAliases(h.name))addPattern(entry,alias)
 }

 for(const a of namesFile.areas){
  const name=cleanDisplay(a.n)??a.n,ur=cleanDisplay(a.u)
  const entry:Entry={id:nextId++,name,ur,lat:a.lat,lng:a.lng,kind:1}
  areaEntries.push(entry)
  addPattern(entry,name)
  if(ur&&ur!==name)addPattern(entry,ur)
 }

 // Share Urdu names between same-named areas so ambiguous places (like two Tibbas or Islampura/Islam Pura) both match Urdu.
 const areasByKey=new Map<string,Entry[]>()
 for(const a of areaEntries){
  const k=joinKeys(tokenize(a.name).map(t=>t.key))
  if(!k)continue
  const list=areasByKey.get(k)
  if(list)list.push(a);else areasByKey.set(k,[a])
 }
 for(const list of areasByKey.values()){
  const ur=list.find(e=>e.ur)?.ur
  if(!ur)continue
  for(const e of list)if(!e.ur){e.ur=ur;addPattern(e,ur)}
 }

 for(const r of namesFile.roads){
  if(!r.p.length)continue
  const name=cleanDisplay(r.n)??r.n,ur=cleanDisplay(r.u)
  // Harvest Urdu area names from "<Area> Road" (e.g. Sanda Road -> ساندہ روڈ gives Sanda its Urdu name).
  const roadPrefix=name.match(/^(.+?)\s+road$/i)?.[1],urPrefix=ur?.match(/^(.+?)\s+روڈ$/)?.[1]
  if(roadPrefix&&urPrefix){
   const k=joinKeys(tokenize(roadPrefix).map(t=>t.key))
   for(const a of areasByKey.get(k)??[])if(!a.ur&&kmToLine(a,r.p)<=3){a.ur=urPrefix;addPattern(a,urPrefix)}
  }
  const mid=midOf(r.p),span=spanOf(r.p)
  if(isLandmarkRoad(r)){
   const rk=joinKeys(tokenize(name).map(t=>t.key))
   const near=rk?(areasByKey.get(rk)??[]).find(a=>km(a,mid)<=2):undefined
   if(near){
    const roadUr=ur??(/[\u0600-\u06ff]/.test(name)?name:undefined)
    if(!near.ur&&roadUr){near.ur=roadUr;addPattern(near,roadUr)}
    continue
   }
   const entry:Entry={id:nextId++,name,ur,lat:mid.lat,lng:mid.lng,kind:2}
   for(const alias of landmarkAliases(name))addPattern(entry,alias)
   if(ur&&ur!==name)addPattern(entry,ur)
  }else{
   const entry:Entry={id:nextId++,name,ur,lat:mid.lat,lng:mid.lng,kind:3,roadSpan:span,pts:r.p}
   addPattern(entry,name)
   if(ur&&ur!==name)addPattern(entry,ur)
  }
 }
})()

function matchAt(pat:Pat,toks:Tok[],start:number):{end:number;slips:number;exact:boolean}|undefined{
 const pw=pat.words,n=pw.length,m=toks.length
 const allowSlip=!pat.short&&pat.len>=5&&(pat.nonGeneric>0||pat.entry.kind===0)
 let best:{end:number;slips:number;exact:boolean}|undefined
 function step(a:number,j:number,slips:number,exact:boolean){
  if(a===n){
   let anyReal=false
   for(let k=start;k<j;k++)if(!toks[k].stop){anyReal=true;break}
   if(!anyReal)return
   if(!best||slips<best.slips||(slips===best.slips&&exact&&!best.exact))best={end:j-1,slips,exact}
   return
  }
  if(j>=m)return
  const p=pw[a],t=toks[j]
  if(p.startsWith('#')){
   if(t.key===p)step(a+1,j+1,slips,exact)
  }else if(pat.short){
   if(t.ur===pat.ur&&t.exact===pat.exact[a])step(a+1,j+1,slips,exact)
  }else if(p.length===1&&!/\d/.test(p)){
   if((!t.stop||stops.has(pat.exact[a]))&&t.key===p&&(t.ur!==pat.ur||t.exact===pat.exact[a]))step(a+1,j+1,slips,exact&&t.ur===pat.ur&&t.exact===pat.exact[a])
  // "گھر پر" (at home) sounds like "Gujjar Pura". A small word counts only when the name has that same small word.
  }else if(t.key===p&&(!t.stop||stops.has(pat.exact[a])||suffixes.has(t.exact))){
   step(a+1,j+1,slips,exact&&t.ur===pat.ur&&t.exact===pat.exact[a])
  }else if(allowSlip&&slips===0&&!t.stop&&!/\d/.test(p)&&!/\d/.test(t.key)&&!t.key.startsWith('#')){
   const minW=n>=3&&pat.len>=7?2:3
   const sameHead=p[0]===t.key[0]||(n>=2&&pat.len>=7&&pat.nonGeneric>=2&&a===0)
   // In a word of three sounds one wrong sound makes another word ("کرنے والے" is not "Qureshi Wala"). Forgiven only for an extra sound, or after a word that matched.
   const near=(a>0&&!commonKeys.has(p))||p.length>=4||t.key.length>p.length||minW===2
   if(near&&p.length>=minW&&t.key.length>=2&&sameHead&&damerau1(p,t.key))step(a+1,j+1,1,false)
  }
  // Compound split in input (e.g. "Samanabad" vs "سمن آباد", "Ferozepur" vs "فیروز پور").
  if(!pat.short&&!p.startsWith('#')&&!/\d/.test(p)&&p.length>=4&&j+1<m){
   const t2=toks[j+1]
   if(!t.stop&&(!t2.stop||suffixes.has(t2.exact))&&t.key.length>=2&&t2.key.length>=2&&!t.key.startsWith('#')&&!t2.key.startsWith('#')&&!/\d/.test(t.key)&&!/\d/.test(t2.key)){
    const cat=joinKeys([t.key,t2.key])
    if(cat.length>=4){
     if(cat===p)step(a+1,j+2,slips,false)
     else if(allowSlip&&slips===0&&p.length>=6&&p[0]===cat[0]&&damerau1(p,cat))step(a+1,j+2,1,false)
    }
   }
  }
  // Compound join in input (e.g. "Islam Pura" vs "Islampura", "Fly Over" vs "flyover").
  if(!pat.short&&a+1<n&&!p.startsWith('#')&&!pw[a+1].startsWith('#')&&!/\d/.test(p)&&!/\d/.test(pw[a+1])&&p.length>=2&&pw[a+1].length>=2){
   const cat=joinKeys([p,pw[a+1]])
   if(cat.length>=4&&!t.stop&&!t.key.startsWith('#')&&!/\d/.test(t.key)){
    if(t.key===cat)step(a+2,j+1,slips,false)
    else if(allowSlip&&slips===0&&cat.length>=6&&cat[0]===t.key[0]&&damerau1(cat,t.key))step(a+2,j+1,1,false)
   }
  }
 }
 step(0,start,0,true)
 return best
}

export function places(text:string):FoundPlace[]{
 if(!text||!text.trim())return []
 const toks=tokenize(text)
 if(!toks.length)return []
 const hits:Hit[]=[]
 const bestByKey=new Map<string,Hit>()
 for(let i=0;i<toks.length;i++){
  const seen=new Set<Pat>(),t=toks[i]
  const tryList=(list?:Pat[])=>{
   if(!list)return
   for(const pat of list){
    if(seen.has(pat))continue
    seen.add(pat)
    const m=matchAt(pat,toks,i)
    if(!m)continue
    const spanLen=m.end-i+1,k=`${pat.entry.id}:${i}:${m.end}`,prev=bestByKey.get(k)
    const h:Hit={entry:pat.entry,start:i,end:m.end,slips:m.slips,exact:m.exact,spanLen,matchedLen:pat.len}
    if(!prev||h.slips<prev.slips||(h.slips===prev.slips&&h.exact&&!prev.exact))bestByKey.set(k,h)
   }
  }
  tryList(byWord.get(t.key))
  if(i+1<toks.length&&!t.key.startsWith('#')&&!toks[i+1].key.startsWith('#'))tryList(byWord.get(joinKeys([t.key,toks[i+1].key])))
  if(!t.key.startsWith('#'))tryList(byFirst.get(t.key[0]))
  if(i+1<toks.length&&!toks[i+1].key.startsWith('#'))tryList(bySecond.get(toks[i+1].key))
 }
 for(const h of bestByKey.values())hits.push(h)

 // Long bare roads are not single pins; suppress them (and any unrelated area strictly inside a long road's name like "Defence Road").
 const bareRoads=hits.filter(h=>h.entry.kind===3)
 const pins=hits.filter(h=>{
  if(h.entry.kind===3)return false
  for(const r of bareRoads)if(h.start>=r.start&&h.end<=r.end&&(r.entry.roadSpan??0)>6&&kmToLine(h.entry,r.entry.pts!)>2)return false
  return true
 })
 if(!pins.length)return []

 const roadDist=(e:Entry)=>bareRoads.length?Math.min(...bareRoads.map(r=>kmToLine(e,r.entry.pts!))):0
 const isLatin=(s:string)=>/[A-Za-z]/.test(s)
 pins.sort((a,b)=>
  b.spanLen-a.spanLen||
  a.slips-b.slips||
  b.matchedLen-a.matchedLen||
  Number(b.exact)-Number(a.exact)||
  a.entry.kind-b.entry.kind||
  roadDist(a.entry)-roadDist(b.entry)||
  Number(isLatin(b.entry.name))-Number(isLatin(a.entry.name))||
  a.entry.name.length-b.entry.name.length||
  a.start-b.start||
  a.entry.id-b.entry.id
 )

 const kept:Hit[]=[]
 for(const h of pins){
  let drop=false
  for(const k of kept){
   const sameSpan=h.start===k.start&&h.end===k.end
   const overlaps=h.start<=k.end&&k.start<=h.end
   if(overlaps&&!sameSpan){drop=true;break}
   if(sameSpan){
    if(h.slips>k.slips||km(h.entry,k.entry)<=2){drop=true;break}
   }else if(km(h.entry,k.entry)<=2&&h.entry.name.toLowerCase()===k.entry.name.toLowerCase()){
    drop=true;break
   }
  }
  if(!drop){
   kept.push(h)
   if(kept.length>=3)break
  }
 }
 return kept.map(h=>({
  name:h.entry.name,
  ...(h.entry.ur?{ur:h.entry.ur}:{}),
  lat:h.entry.lat,
  lng:h.entry.lng,
  said:text.slice(toks[h.start].start,toks[h.end].end)
 }))
}
