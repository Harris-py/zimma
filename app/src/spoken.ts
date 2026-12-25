// What to say out loud during an emergency. No phone code here, so it can be tested.
import type {Emergency} from '../../shared/types'
import type {Saved} from './session'
import {cards,nextCard,nextQuestion} from './signals'
import type {Pending} from './domain'
import {say,type Lang} from './words'
// On by itself for a person who says they cannot see well. Their own choice in Settings always wins.
export const wantsVoice=(d:Pick<Saved,'aloud'|'profile'>)=>d.aloud??!!d.profile.support?.includes('blind')
export function news(p:Pending,e:Emergency):{id:string;say:(lang:Lang)=>string}{
 const card=nextCard(p,e),question=card?undefined:nextQuestion(p,e),unit=e.unit
 const state=(lang:Lang)=>{
  const t=say(lang)
  if(e.status==='assigned')return [t('An ambulance is coming')+'.',unit&&(unit.etaMin<1?t('Arriving now'):t('About {n} min',{n:unit.etaMin}))+'.',unit&&t('Look for')+': '+unit.label+'.'].filter(Boolean).join(' ')
  return t(e.status==='on_scene'?'The crew has arrived':e.status==='to_hospital'?'Going to hospital':'Help is asked for')+'.'
 }
 // The team's question comes first. It is the only thing that needs an answer now.
 const step=e.status+(unit?.id??'')
 if(card)return {id:step+card.id,say:l=>say(l)(cards[card.card])}
 return {id:step+(question?.id??''),say:l=>state(l)+(question?' '+say(l)(question.text):'')}
}
