import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,createReport,center} from '../src/domain'
import {listState,person,put,remove,tidy} from '../src/medical'
import {read} from '../src/report'
import {Session} from '../src/session'
import {fake} from './fake'
const pairs=(text:string)=>read(text.split('\n')).found.map(f=>f.field+': '+f.value)
test('an empty list is "not filled", never "none"',()=>{
 assert.equal(listState(blank,'allergies'),'empty');assert.equal(listState({...blank,noneKnown:['allergies']},'allergies'),'none')
 assert.equal(listState({...blank,noneKnown:['allergies'],allergies:['Dust']},'allergies'),'filled')
 const p=tidy({...blank,allergies:[' Dust ',''],noneKnown:['allergies','medicines'],blood:'O+'})
 assert.deepEqual(p.allergies,['Dust']);assert.deepEqual(p.noneKnown,['medicines']);assert.equal(p.bloodFrom,'self')
 const old=tidy({...blank,allergies:[' ']});assert.equal('noneKnown' in old,false);assert.equal('bloodFrom' in old,false);assert.equal(listState(old,'allergies'),'empty')
})
test('family cards stay separate and follow one sharing switch',()=>{
 let me=put({...blank,name:'Me',share:true},0,{...blank,name:'Ami',allergies:['Penicillin'],family:[blank]})
 assert.equal(me.family?.[0].share,true);assert.equal('family' in me.family![0],false);assert.equal(person(me).name,'Me');assert.equal(person(me,0).name,'Ami');assert.equal(person(me,1).name,'')
 me=put(me,undefined,{...me,share:false});assert.equal(me.family?.[0].share,false);assert.equal(me.family?.[0].name,'Ami')
 assert.equal('family' in remove(me,0),false)
})
test('a family card is sent only when the server has the same list',async()=>{
 for(const ok of [true,false]){
  const srv=await fake();srv.state.noProfile=!ok
  const s=new Session({deviceId:'d',base:srv.base,welcomed:true,dirty:true,profile:{...blank,share:true,family:[{...blank,name:'Ami',share:true}]}},async()=>{})
  await s.refresh()
  s.start(createReport('c','other_person',{...center,locationAt:new Date().toISOString()},{forFamily:0,forFamilyName:'Ami'}))
  for(let i=0;i<100&&!s.data.last;i++)await new Promise(r=>setTimeout(r,20))
  assert.equal(srv.calls.find(c=>c.path==='emergencies')!.body.forFamily,ok?0:undefined);assert.equal(srv.calls.find(c=>c.path==='emergencies')!.body.forFamilyName,ok?'Ami':undefined);assert.equal(!!s.data.pending?.noCard,!ok);s.stop();await srv.stop()
 }
})
test('report: clear headings become suggestions',()=>{
 const r=read(['Mayo Hospital Lahore','Patient Name: Ayesha Khan','MR No: 44-1203','Date: 12/03/2026','Blood Group: B Positive','Allergies: Penicillin, Peanuts','Diagnosis: Asthma','','Medications:','1. Tab. Montelukast 10 mg once daily','- Salbutamol inhaler'])
 assert.equal(r.name,'Ayesha Khan');assert.equal(r.date,'12/03/2026');assert.match(r.blood!,/B Positive/)
 assert.deepEqual(r.found.map(f=>f.field+': '+f.value),['hospitalFileNo: 44-1203','allergies: Penicillin','allergies: Peanuts','conditions: Asthma','medicines: Montelukast 10 mg once daily','medicines: Salbutamol inhaler'])
 assert.deepEqual(pairs('Allergic to sulfa drugs\nK/C/O Hypertension'),['allergies: sulfa drugs','conditions: Hypertension'])
})
test('report: nothing doubtful becomes a fact',()=>{
 for(const text of ['No known allergies','Allergies: No known drug allergies','Allergies: None','Allergies: Nil','NKDA','Allergies: NKDA','Allergies:\nNone known','Allergies: not known','Allergies:',
  'Family history of diabetes','Family History: Diabetes, Asthma','Family history:\nDiabetes\nHypertension','Diagnosis: mother has diabetes','F/H: Cancer',
  'Glucose Fasting 186 mg/dL','HbA1c 9.1 %','Diagnosis:\nGlucose 220 mg/dL (70-110)','Hemoglobin: 9.2 g/dL','Serum Creatinine 2.1','Diagnosis: HbA1c 8',
  'Diagnosis: Suspected dengue','Diagnosis: ? pneumonia','Diagnosis: Malaria ruled out','Diagnosis: r/o TB','Impression: Diabetes','No history of asthma','Diagnosis: not diabetic',
  'Medicines: stopped Aspirin','Medications: None','Avoid Tab. Aspirin','Patient takes insulin','Pregnant','Pacemaker in place','Blood Group: O+','Phone: 03001234567','MR No: 35202-1234567-1','Reg No: 03001234567','Diabetes screening camp','Allergy clinic review on Monday','Allergy Test: Dust 3.2'])
  assert.deepEqual(pairs(text),[],text)
})
test('report: a heading ends the one before it',()=>{
 assert.deepEqual(pairs('Allergies: Penicillin\nFamily History:\nDiabetes\nLab Results:\nSugar 200\nMedicines:\nTab Metformin 500 mg'),['allergies: Penicillin','medicines: Metformin 500 mg'])
 assert.deepEqual(pairs('Diagnosis: Asthma\nRemarks: Diabetes diet sheet given\nHeart failure'),['conditions: Asthma'])
})
test('a card the server did not match is said out loud',async()=>{
 const srv=await fake(),s=new Session({deviceId:'d',base:srv.base,welcomed:true,dirty:true,profile:{...blank,share:true,family:[{...blank,name:'Ami',share:true}]}},async()=>{})
 s.start(createReport('c','other_person',{...center,locationAt:new Date().toISOString()},{forFamily:0,forFamilyName:'Abbu'}))
 for(let i=0;i<100&&!s.data.pending?.noCard;i++)await new Promise(r=>setTimeout(r,20))
 assert.equal(s.data.pending?.noCard,true);s.stop();await srv.stop()
})
test('report headings and spaced phone numbers end the previous medical list',()=>{
 for(const line of ['Date: 12/03/2026','Blood group: O+','MR No: 44-1203','Phone 0300 123 4567','0300 123 4567']){
  const suggestions=read(['Allergies:',line,'Asthma']).found
  assert.equal(suggestions.some(x=>x.field==='allergies'),false,line)
 }
 assert.deepEqual(pairs('Diagnosis: Asthma 0300 123 4567'),[])
})

test('report: a letter and a slip, and nothing from a sentence with doubt',()=>{
 const of=(...l:string[])=>read(l).found.map(f=>f.field+' '+f.value)
 assert.deepEqual(of('Please note an allergy to Codeine and Bee stings.'),['allergies Codeine','allergies Bee stings'])
 assert.deepEqual(of('Allergy status: Shellfish','H/O: Migraine; COPD'),['allergies Shellfish','conditions Migraine','conditions COPD'])
 for(const l of ['There is no known allergy.','She does not have an allergy to penicillin.','Her mother has an allergy to eggs.','An allergy to latex was ruled out','Possible allergy to iodine','H/O fall from stairs'])assert.deepEqual(of(l),[],l)
 assert.ok(read(['Pt. Hina Saleem   Bl. Gp. B+']).blood);assert.ok(read(['Blood        O-']).blood);assert.equal(read(['Blood pressure 120/80']).blood,undefined)
})
