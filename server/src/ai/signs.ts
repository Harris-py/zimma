// Finds a few danger words in what was said. Plain rules, so everybody can see why something was suggested.
// A caller's note only ever suggests bad news. "No fire" suggests nothing, and never "safe".
import type {Sign} from '../../../shared/types.ts'
const no=/(^|\s)(نہیں|نہ|مت|not|no|never|\S*n't)(\s|$)/
// The spellings are the ones the model really writes for these sounds.
const blood='(?:خون|خن|کھن|بلی[ڈد]نگ|bleeding)',breath='(?:سانس|سنس|بری(?:د|تھ)نگ|breathing)',end='(?=\\s|$)'
const rx=(s:string)=>new RegExp(s)
const plain:[Sign['k'],RegExp][]=[
 ['crash',/ٹکر|تککر|ایکسیڈنٹ|ایکسیڈینٹ|حادث|accident|crash/],
 // The model often writes a near miss, like "آتھ لگ گئی" for "آگ لگ گئی".
 ['fire',/(^|\s)(آگ|آنگ|fire)(?=\s|$)|(^|\s)آ(ت|تھ|ک|کھ) لگ(ی| گئی)/],
 ['trapped',/پھنس|پھس|فسے|فنس|trapped|stuck/],
 ['electric',/کرنٹ|کرینٹ|بجلی کا جھٹکا|electric shock/],
 ['awake',/بے ?ہوش|ان ?ک[او]نشس|unconscious|passed out/],
 ['breathing',rx(breath+' (\\S+ ){0,2}(رک|بند) (گیا|گئی|ہے|ہو)|'+breath+' .*مشکل|stopped breathing|breathing (has )?stopped|(difficulty|trouble) breathing|short of breath')],
 ['bleeding',rx('(خون|خن|کھن).*(بہہ|بہ |بہ$|نکل|زیادہ)|بہت (خون|خن|کھن)|بلی[ڈد]نگ|bleeding')]]
// Here "not" is the bad news, so it must stand right beside the word. The model often leaves out commas.
const turned:[Sign['k'],RegExp][]=[
 ['awake',/(?<!بے ?)ہوش (میں )?نہیں|(not|\S*n't) (awake|conscious)/],
 ['breathing',rx(breath+' (\\S+ ){0,3}نہیں|(not|\\S*n\'t) (\\S+ )?breathing|(can\'t|cannot|can not) breathe|breathing is(n\'t| not)')],
 ['bleeding',rx(blood+' (\\S+ ){0,3}((بند|رک|رکا|رکی) نہیں|نہیں (\\S+ )?(بند|رک|رکا|رکی|رکتا)'+end+')|bleeding (\\S+ ){0,2}(not|never|\\S*n\'t) (\\S+ )?(stop|control)|(not|cannot|\\S*n\'t) (\\S+ )?(stop|control)\\S* (\\S+ )?bleeding')]]
// "Bleeding stopped" has the word bleeding in it, but it is not bad news. "Stopped, then started again" is.
const ended=rx(blood+' (\\S+ ){0,3}(رک|رکا|بند|کنٹرول|کانٹرول)'+end+'|(stopped|controlled|under control)'),again=/دو ?بارہ|پھر (سے|بہ|نکل|شروع)|again|restarted|started bleeding/

// "Stopped, then started again": the second half has no word for blood, so it stays with the first.
const parts=(text:string)=>split(text).reduce<string[]>((all,s)=>{
 if(again.test(s)&&ended.test(all.at(-1)??'')&&!asks.some(a=>a.about.test(s)))all[all.length-1]+='، '+s;else all.push(s)
 return all
},[])
const split=(text:string)=>text.normalize('NFC').toLowerCase().replace(/[\u064b-\u0652\u200b-\u200f]/g,'').replace(/[’‘]/g,"'").replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/ه/g,'ہ').replace(/حوش/g,'ہوش').replace(/تھیک/g,'ٹھیک').replace(/(خون|خن|کھن)بند/g,'$1 بند')
 // A question stays marked: "awake?" is not an answer.
 .replace(/[؟?]/g,' ؟.').split(/[۔.،,!;؛\n]+|\s(?:اور|لیکن|مگر|and|but)\s|(?<=\s(?:ہے|ہیں))\s(?!؟)/).map(s=>s.trim()).filter(Boolean)
const quote=(s:string)=>s.replace(/ ؟$/,'').slice(0,160)
// The model sometimes adds a letter to "blood". "Blood … stopped" must never suggest that it still bleeds.
const halted=/(خون|خن|کھن|بلی[ڈد]نگ)\S*( \S+){0,2} (رک|بند ہو) ?(گیا|گئی|گئے|چکا|چکی)/
function bad(said:string){
 const over=(ended.test(said)||halted.test(said))&&!again.test(said)
 return [...turned,...no.test(said)?[]:plain.filter(([k])=>k!=='bleeding'||!over)].filter(([,re])=>re.test(said)).map(([k])=>k)
}
export function signs(text:string):Sign[]{
 const found=new Map<Sign['k'],string>()
 for(const said of parts(text))for(const k of bad(said))if(!found.has(k))found.set(k,quote(said))
 return [...found].map(([k,said])=>({k,said}))
}

// The crew also says good news. It is suggested only when every part of the note about it is plainly good.
type Ask='awake'|'breathing'|'bleeding'
const went='(گیا|گئی|گئے|چکا|چکی)'
const asks:{k:Ask;about:RegExp;good:RegExp}[]=[
 {k:'awake',about:/ہوش|ک[او]نشس|awake|conscious|passed out|جواب نہیں|unresponsive|not respond/,
  good:rx('(?<!بے ?)ہوش (میں )?(ہے|ہیں|تھا|تھی|تھے|(آ|ا) ?'+went+')'+end+'|(?<!بے ?)ہوش میں$|(^|\\s)ک[او]نشس'+end+'|(^|\\s)(awake|conscious)(\\s|$)')},
 {k:'breathing',about:/سانس|سنس|بری(د|تھ)نگ|breath/,
  good:rx(breath+' (بالکل |اب |کی رفتار )?(ٹھیک|ن[او]رمل|صحیح)|breathing (is |now |still )*(normal|fine|ok|okay|well)')},
 {k:'bleeding',about:rx('خون|خن|کھن|بلی[ڈد]نگ|bleed'),
  good:rx(blood+' (نکلنا |بہنا |بہنہ |آنا |اب )*(رک|بند ہو) ?'+went+end+'|'+blood+' (بند|روک) (کر )?(دیا|دی|لیا|لی)'+end+'|'+blood+' نہیں (بہ|بہہ|نکل|آ)'+end+'|bleeding (has |is |now )*stopped|stopped the bleeding|(^|\\s)(no|not) (heavy |more )?bleeding')}]
// Not how the patient is now: said about before, asked, wished or guessed.
const past=/(^|\s)(تھا|تھی|تھے|پہلے|پہلی|was|were|had|earlier|before)(\s|$)/
const asked=/؟|(^|\s)(اگر|if|when|unless|keep|try|trying)(\s|$)/
const unsure=/(^|\s)(شاید|لگتا|لگ|پتا|پتہ|معلوم|کوشش|تقریبا|نیم|کم|تھوڑا|تھوڑی|جب|تک|maybe|think|check|almost|nearly|barely|semi|half|semi-\S+|stay|until|sure)(\s|$)/
const stopped=/^(اب |ابھی )?(بند|رک)(?=\s)|^(it |now |has |is )*stopped/
export function crewSigns(text:string):Sign[]{
 const all=parts(text)
 return asks.flatMap(({k,about,good})=>{
  const list=all.filter(s=>about.test(s)).map(said=>{
   const isBad=bad(said).includes(k),isGood=!isBad&&good.test(said)&&(k==='bleeding'&&/نہیں|no|not/.test(said)||!no.test(said))&&!again.test(said)
   return {said,isBad,isGood,now:!past.test(said)&&!asked.test(said)&&(isBad||!unsure.test(said))}})
  // Both were said: a person must sort it out, not a rule.
  const g=list.some(x=>x.isGood)||k==='bleeding'&&all.some(s=>stopped.test(s)||ended.test(s)&&again.test(s)),b=list.some(x=>x.isBad),pick=list.find(x=>x.now&&(g?x.isGood:x.isBad))
  if(g&&b||!pick||g&&!list.every(x=>x.isGood&&x.now))return []
  return [{k,v:g===(k!=='bleeding')?'yes' as const:'no' as const,said:quote(pick.said)}]
 })
}
