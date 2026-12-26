import {test} from 'node:test'
import assert from 'node:assert/strict'
import {places,type FoundPlace} from '../src/ai/where.ts'
import {start} from './help.ts'

test('finds Lahore places in Urdu, Roman Urdu and English, keeping the matched words',()=>{
 const a=places('Mozang Chungi ke paas accident ho gaya')
 assert.equal(a.length,1)
 assert.equal(a[0].name,'Mozang Chungi');assert.equal(a[0].said,'Mozang Chungi')
 assert.equal(a[0].lat,31.5488);assert.equal(a[0].lng,74.315)

 const b=places('مزنگ چونگی کے پاس حادثہ ہو گیا')
 assert.equal(b.length,1)
 assert.equal(b[0].name,'Mozang Chungi');assert.equal(b[0].said,'مزنگ چونگی')

 const kUr=places('کلمہ چوک کے قریب')
 assert.equal(kUr.length,1)
 assert.match(kUr[0].name,/^Kalma Chowk/i);assert.equal(kUr[0].said,'کلمہ چوک')
 assert.ok(kUr[0].lat>31.49&&kUr[0].lat<31.52&&kUr[0].lng>74.32&&kUr[0].lng<74.35)
 assert.equal(places('Kalma Chowk ke paas')[0]?.said,'Kalma Chowk')

 const th=places('ٹھوکر نیاز بیگ کے پاس بس الٹ گئی')
 assert.equal(th.length,1)
 assert.match(th[0].name,/^Thokar Niaz Baig/i);assert.equal(th[0].said,'ٹھوکر نیاز بیگ')
 assert.match(places('Thokar Niaz Baig par accident')[0]?.name??'',/^Thokar Niaz Baig/i)

 const jt=places('جوہر ٹاؤن میں آگ لگ گئی ہے')
 assert.equal(jt.length,1)
 assert.equal(jt[0].name,'Johar Town');assert.equal(jt[0].ur,'جوہر ٹاؤن');assert.equal(jt[0].said,'جوہر ٹاؤن')
 // Longer area name beats its shorter prefix.
 const jtl=places('Johar Town L Block ke paas')
 assert.equal(jtl.length,1);assert.equal(jtl[0].name,'Johar Town L Block');assert.equal(jtl[0].said,'Johar Town L Block')

 const gs=places('گڑھی شاہو میں کرنٹ لگ گیا')
 assert.equal(gs.length,1);assert.equal(gs[0].name,'Garhi Shahu');assert.equal(gs[0].said,'گڑھی شاہو')
 assert.equal(places('Garhi Shahu near the bridge')[0]?.name,'Garhi Shahu')

 const sm=places('سمن آباد میں مریض بے ہوش ہے')
 assert.equal(sm.length,1);assert.equal(sm[0].name,'Samanabad');assert.equal(sm[0].ur,'سمن آباد');assert.equal(sm[0].said,'سمن آباد')

 const bt=places('بحریہ ٹاؤن میں ایمبولینس بھیجیں')
 assert.equal(bt.length,1);assert.equal(bt[0].name,'Bahria Town');assert.equal(bt[0].ur,'بحریہ ٹاؤن')

 assert.equal(places('ڈی ایچ اے فیز 6 میں مدد چاہیے')[0]?.name,'DHA Phase 6')
 assert.equal(places('DHA Phase 5 emergency')[0]?.name,'DHA Phase V')
 assert.equal(places('عسکری ۱۰ کے قریب')[0]?.name,'Askari X')
 assert.equal(places('Askari 10 ke paas')[0]?.name,'Askari X')

 // Hospitals from data/lahore.json, including Urdu and spoken short forms.
 assert.equal(places('جناح ہسپتال کے سامنے')[0]?.name,'Jinnah Hospital Lahore')
 assert.equal(places('شوکت خانم کے پاس')[0]?.name,'Shaukat Khanum Memorial Cancer Hospital & Research Center')
 assert.equal(places('میو ہسپتال جلدی آئیں')[0]?.name,'Mayo Hospital')
 assert.equal(places('سی ایم ایچ لاہور کے قریب')[0]?.name,'CMH Lahore')
 assert.equal(places('ڈاکٹرز اسپتال کے پاس')[0]?.name,'Doctors Hospital')
 assert.equal(places('سروسز ہسپتال کے باہر')[0]?.name,'Services Hospital')

 // At most 3 results, best (longest) first.
 const many=places('Mozang Chungi, Johar Town, Model Town, Gulberg')
 assert.equal(many.length,3)
 assert.equal(many[0].name,'Mozang Chungi')
})

test('bare long roads are silent; road with area or flyover returns the pin',()=>{
 for(const s of [
  'فیروز پور روڈ پر حادثہ ہو گیا',
  'Ferozpur Road par accident ho gaya',
  'Firozpur ke paas crash hai',
  'Multan Road par car crash hua',
  'Ring Road par aag lag gayi',
  'Canal Road par gari ulti hai',
  'Mall Road par traffic jam hai',
  'Defence Road par hadsa hua hai'
 ])assert.deepEqual(places(s),[],s)

 const areaUr=places('فیروز پور روڈ ماڈل ٹاؤن کے قریب')
 assert.equal(areaUr.length,1);assert.equal(areaUr[0].name,'Model Town');assert.equal(areaUr[0].said,'ماڈل ٹاؤن')
 const areaEn=places('Ferozpur Road par Ichhra ke paas')
 assert.equal(areaEn.length,1);assert.equal(areaEn[0].name,'Ichhra');assert.equal(areaEn[0].said,'Ichhra')
 const areaF=places('Firozpur Road Model Town accident')
 assert.equal(areaF.length,1);assert.equal(areaF[0].name,'Model Town');assert.equal(areaF[0].said,'Model Town')

 const flyUr=places('فیروز پور روڈ فلائی اوور پر گاڑی خراب ہے')
 assert.equal(flyUr.length,1);assert.match(flyUr[0].name,/Feroz.*Fly\s*Over/i);assert.equal(flyUr[0].said,'فیروز پور روڈ فلائی اوور')
 const flyEn=places('Ferozpur Road Flyover accident')
 assert.equal(flyEn.length,1);assert.match(flyEn[0].name,/Feroz.*Fly\s*Over/i);assert.equal(flyEn[0].said,'Ferozpur Road Flyover')
})

test('tolerates one small spelling slip in long names only, never in numbers or short sounds',()=>{
 assert.equal(places('Mozang Chugi ke paas')[0]?.name,'Mozang Chungi')
 assert.equal(places('Gulberk mein aag hai')[0]?.name,'Gulberg')
 assert.equal(places('گلبرک میں حادثہ')[0]?.name,'Gulberg')
 assert.equal(places('Calvary Ground accident')[0]?.name,'Cavalry Ground')
 // Too short to guess. Silence is safer than a wrong place.
 assert.deepEqual(places('Joar Town ke paas'),[])
 assert.match(places('Qaddafi Stadium ke paas')[0]?.name??'',/^Gaddafi Stadium/i)

 // Numbers and very short names never slip to a nearby match.
 assert.deepEqual(places('Askari 9 ke paas'),[])
 assert.deepEqual(places('DHA Phase 3 accident'),[])
 assert.deepEqual(places('Send ambulance now'),[])
 assert.deepEqual(places('Ghar mein aag lagi hai'),[])
})

test('same name far apart (> 2 km) returns both; close duplicates return one',()=>{
 for(const s of ['Rehman Park ke paas','رحمان پارک کے قریب']){
  const got=places(s)
  assert.equal(got.length,2,s)
  assert.ok(Math.hypot(got[0].lat-got[1].lat,got[0].lng-got[1].lng)*111>2,s)
 }
 for(const s of ['Islampura mein accident hai','اسلام پورہ میں حادثہ']){
  const got=places(s)
  assert.equal(got.length,2,s)
  assert.ok(Math.hypot(got[0].lat-got[1].lat,got[0].lng-got[1].lng)*111>2,s)
 }
 assert.equal(places('Mominpura ke paas').length,2)
 // Two Gulberg points (~1.97 km) and two Shad Bagh points (~0.4 km) collapse to one.
 assert.equal(places('گلبرگ میں حادثہ ہوا ہے').length,1)
 assert.equal(places('Shad Bagh mein aag hai').length,1)
})

test('ordinary emergency sentences with no Lahore place return []',()=>{
 const silent=[
  '',
  '   ',
  'My father is not breathing, send an ambulance quickly',
  'There is heavy bleeding and he is not awake',
  'Here is a bad road crash, two people are trapped inside',
  'Someone fell off a ladder near the hospital',
  'Please send help to the main road near the park',
  'Fire in a house near the school in our colony',
  'Take him to my hospital quickly',
  'A child got an electric shock in block four',
  'Car crash at the chowk near the bazaar',
  'We are waiting by the railway crossing near the police station',
  'یہاں سڑک پر گاڑی کی ٹکر ہو گئی ہے، دو لوگ زخمی ہیں، ایک آدمی بے ہوش ہے۔',
  'میرے بھائی کا بہت خون بہہ رہا ہے جلدی ایمبولینس بھیجیں',
  'گھر میں آگ لگ گئی ہے اندر تین لوگ پھنسے ہوئے ہیں',
  'ابو کے سینے میں درد ہے اور سانس نہیں آ رہی',
  'بچے کو کرنٹ لگ گیا ہے جلدی مدد بھیجیں',
  'یہاں دھماکہ ہوا ہے، بجلی کے کھمبے گر گئے ہیں',
  'مریض بے ہوش ہے، دل کی دھڑکن تیز ہے، جلدی آئیں',
  'آگ لگنے سے ہاتھ جل گیا ہے، سر پر چوٹ آئی ہے',
  'ابھی تک کوئی نہیں آیا، دیر ہو رہی ہے، کچھ کریں',
  'ہمیں پتا نہیں ہم کہاں ہیں، بس مین روڈ پر کھڑے ہیں',
  'کوئی ٹاؤن یا کالونی کا نام نہیں پتا، پارک کے پاس ہیں',
  'بھائی کو سانس لینے میں مشکل ہو رہی ہے، ہسپتال لے جانا ہے',
  'Bhaai ko bohat khoon beh raha hai, jaldi ambulance bhejen',
  'Ghar mein aag lag gayi hai, log phanse hue hain',
  'Asal baat yeh hai ke woh kuch bole nahi aur behosh hain',
  'Hospital town chowk park colony block school main road'
 ]
 assert.ok(silent.length>=20)
 for(const s of silent)assert.deepEqual(places(s),[],s)
})

test('POST /api/place/find is control-only, validates input, and changes nothing in the database',async t=>{
 const x=await start()
 t.after(()=>x.app.close())
 const [c,amb,hosp]=await Promise.all(['control','amb1','hosp1'].map(x.login)),person=await x.device()
 const e=await x.create(person,{note:'Location unknown. Phone the sender.'})

 assert.equal((await x.req('place/find','',{text:'Mozang Chungi'})).statusCode,401)
 assert.equal((await x.req('place/find',amb.token,{text:'Mozang Chungi'})).statusCode,403)
 assert.equal((await x.req('place/find',hosp.token,{text:'Mozang Chungi'})).statusCode,403)
 assert.equal((await x.req('place/find',person,{text:'Mozang Chungi'})).statusCode,403)

 assert.equal((await x.req('place/find',c.token,{})).statusCode,400)
 assert.equal((await x.req('place/find',c.token,{text:'a'.repeat(4001)})).statusCode,400)
 assert.equal((await x.req('place/find',c.token,{text:'Mozang\0Chungi'})).statusCode,400)

 const counts=()=>x.db.query<{t:string;n:string}>(
  "select 'incidents' t,count(*)::text n from incidents union all select 'timeline',count(*)::text from timeline union all select 'hearings',count(*)::text from hearings order by 1"
 )
 const row=()=>x.db.query('select lat,lng,landmark,note,status,unknown_location from incidents where id=$1',[e.id])
 const before=await x.state(c.token),c0=await counts(),r0=await row()

 const res=await x.call<{places:FoundPlace[]}>('place/find',c.token,{text:'مزنگ چونگی کے پاس حادثہ ہو گیا'})
 assert.equal(res.places.length,1)
 assert.equal(res.places[0].name,'Mozang Chungi')
 assert.equal(res.places[0].said,'مزنگ چونگی')
 assert.deepEqual((await x.call<{places:FoundPlace[]}>('place/find',c.token,{text:'Ferozpur Road par accident'})).places,[])
 assert.deepEqual((await x.call<{places:FoundPlace[]}>('place/find',c.token,{text:'   '})).places,[])

 const after=await x.state(c.token)
 assert.equal(after.v,before.v)
 assert.deepEqual(after.emergencies,before.emergencies)
 assert.deepEqual(await counts(),c0)
 assert.deepEqual(await row(),r0)
})

test('everyday Urdu that only sounds like a Lahore place stays silent',()=>{
 for(const s of ['بہت خون نکل رہا ہے ہم گھر پر ہیں','فون کرنے والے سے دوبارہ پوچھیں','بھیجنے والا ڈاکٹر','آواز دوبارہ کھولیں','ایئرپلین موڈ کھولیں','رفتار 25 سے اوپر، پھر رک گئی','ہر بار یہی ہوتا ہے','کوئی نہیں چن سکتا'])assert.deepEqual(places(s),[],s)
})
