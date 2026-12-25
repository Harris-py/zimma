// Reads lines of a printed English report. It only suggests; the person says Yes, Edit or No to each one.
// When a line is unclear it is left out. It never suggests "none", blood group, watch tags or phone numbers.
import type {List} from './medical'
export interface Suggestion{field:List|'hospitalFileNo';value:string;line:string}
export interface Reading{found:Suggestion[];name?:string;date?:string;blood?:string}
const heads:[List|'skip',RegExp][]=[
 ['skip',/^(family|social|surgical|travel) (medical )?history\b|^f\/h\b|^(investigations?|lab(oratory)?|results?|test|plan|advice|follow[- ]?up|instructions?|address|contact|emergency contact|insurance|consultant|doctor|examination|vitals?|impression|differentials?)\b/i],
 ['allergies',/^(known |drug |food )*allerg(y|ies)\b( history| status)?|^allergic to\b/i],
 ['conditions',/^(final |primary |known |working )?diagnos(is|es)\b|^(past )?medical history\b|^(known case of|k\/c\/o|kco)\b|^(chronic )?(conditions|illnesses)\b|^h\/o(?=\s*:)/i],
 ['medicines',/^(current |regular |home |discharge )*(medicines?|medications?|drugs|treatment)\b|^rx\b/i]
]
// One of these anywhere in the line and nothing is taken from it.
const doubt=/\b(no|not|nil|none|nka|nkda|never|denie[sd]|without|negative|absent|unlikely|ruled? out|r\/o|excluded?|suspected|suspicion|possible|probable|query|likely|family|father|mother|brother|sister|parents?|stopped|discontinued?|avoid|previously|resolved|unknown|if|screening|risk|pending|test|n\/a|nad)\b|\?/i
const lab=/\b(mg\/dl|g\/dl|gm\/dl|mmol|µ?umol|miu|iu\/l|u\/l|ng\/ml|pg|fl|mm\/hr|mmhg|bpm|cells|x?10\^?\d|ref(erence)?|range|hba1c|glucose|cholesterol|creatinine|h(a)?emoglobin|wbc|rbc|platelets|urea|bilirubin|sodium|potassium|tsh)\b|%|\d+(\.\d+)?\s*-\s*\d+(\.\d+)?/i
const drug=/^(?:\d+[.)]\s*)?(?:tab(?:let)?|cap(?:sule)?|inj(?:ection)?|syp|syrup|inh(?:aler)?|drops?)\b[.:]?\s+/i
// Common medicines here, by plain name or brand. A line with one of these and a dose is a medicine even without "Tab." or a heading.
const known=/^(?:\d+[.)]\s*)?((?:panadol|paracetamol|brufen|ibuprofen|aspirin|disprin|loprin|ascard|augmentin|amoxicillin|azithromycin|ciprofloxacin|cefixime|ceftriaxone|flagyl|metronidazole|glucophage|metformin|glimepiride|sitagliptin|empagliflozin|insulin|humulin|mixtard|lantus|novorapid|amlodipine|norvasc|bisoprolol|concor|atenolol|metoprolol|losartan|valsartan|ramipril|lisinopril|enalapril|furosemide|lasix|spironolactone|atorvastatin|rosuvastatin|simvastatin|clopidogrel|plavix|warfarin|rivaroxaban|xarelto|apixaban|heparin|omeprazole|risek|esomeprazole|pantoprazole|ventolin|salbutamol|montelukast|budesonide|prednisolone|dexamethasone|levothyroxine|thyroxine|carbamazepine|tegretol|valproate|epival|levetiracetam|phenytoin|sertraline|escitalopram|fluoxetine|olanzapine|risperidone|tramadol|morphine|digoxin|isosorbide|nitroglycerin|allopurinol|methotrexate|hydroxychloroquine)\b.*\d.*)$/i
const clean=(x:string)=>x.replace(/^[\s\-•*·:.,\d)]+(?=[A-Za-z])/,'').replace(/[\s;,.:]+$/,'').trim()
const good=(x:string)=>/[A-Za-z]{3}/.test(x)&&x.length<=80&&!/\d{6,}/.test(x)&&!doubt.test(x)
export function read(lines:string[]):Reading{
 const out:Reading={found:[]}
 let section:List|'skip'|undefined
 const add=(field:Suggestion['field'],value:string,line:string)=>{if(!out.found.some(f=>f.field===field&&f.value.toLowerCase()===value.toLowerCase()))out.found.push({field,value,line})}
 for(const raw of lines.flatMap(l=>l.split('\n'))){
  const line=raw.replace(/\s+/g,' ').trim()
  if(!line){section=undefined;continue}
  const bare=line.replace(/^[\s\-•*]+/,'')
  const name=bare.match(/^(?:patient(?:'s)? name|patient|name)\s*[:\-]\s*([A-Za-z .]{3,40})$/i);if(name){out.name??=name[1].trim();section=undefined;continue}
  const date=bare.match(/\bdate\b[^\d]*(\d{1,2}[-/ .](?:\d{1,2}|[A-Za-z]{3,9})[-/ .]\d{2,4})/i);if(date){out.date??=date[1];section=undefined;continue}
  if(/\b(blood|bl\.?) ?(group|type|gp|grp)\b|^blood\s*:?\s*(a|b|ab|o)\s?[+-]/i.test(bare)){out.blood??=line;section=undefined;continue} // shown to the person, who picks it by hand
  const file=bare.match(/^(?:mr|mrn|m\.r\.?|file|hospital|reg(?:istration)?)\.?\s*(?:no|number|#)?\.?\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9\-/]{2,20})$/i)
  if(file)section=undefined
  if(file&&!/^\d{5}-?\d{7}-?\d$/.test(file[1])&&!/^(\+?92|0)3\d{2}-?\d{7}$/.test(file[1])){add('hospitalFileNo',file[1],line);continue}
  // A phone number or contact line is not part of the previous medical list.
  if(/\b(phone|mobile|tel|contact)\b|(?:\d[ ().+-]*){10}/i.test(bare)){section=undefined;continue}
  // A letter: "Please note an allergy to codeine and eggs." Only after "allergy to", and never with a word of doubt.
  const told=!doubt.test(bare)&&bare.match(/\ban? (?:known |severe |serious )*allergy to ([A-Za-z][A-Za-z ,\-]{2,60}?)\.?$/i)
  if(told){for(const part of told[1].split(/,| and /i)){const v=clean(part);if(good(v))add('allergies',v,line)};section=undefined;continue}
  const head=heads.find(([,re])=>re.test(bare))
  let text=bare
  if(head){
   const after=bare.replace(head[1],'').trim(),direct=/allergic to|known case of|k\/c\/o|kco/i.test(bare)
   // "Allergies: x" or a line with only the heading. "Allergy clinic review" is neither.
   if(after&&!/^[:\-.]/.test(after)&&!direct){section=head[0]==='skip'?'skip':undefined;continue}
   section=head[0];text=after.replace(/^[:\-.\s]+/,'')
   if(!text)continue
  }else if(/^[A-Z][A-Za-z ]{2,30}:/.test(bare)&&!drug.test(bare)){section=undefined;continue} // some other heading
  if(section==='skip'||doubt.test(bare))continue
  const pill=drug.test(text)
  if(pill&&(section===undefined||section==='medicines')){const v=clean(text.replace(drug,''));if(good(v))add('medicines',v,line);continue}
  const plain=!section&&!lab.test(text)&&bare.match(known)
  if(plain&&good(clean(plain[1]))){add('medicines',clean(plain[1]),line);continue}
  if(!section||pill||lab.test(text))continue
  for(const part of text.split(/[,;•]| and /i)){const v=clean(part);if(good(v))add(section,v,line)}
 }
 return out
}
