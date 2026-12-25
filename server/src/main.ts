import {addAllHospitals,database,root} from './db.ts'
import {build} from './server.ts'
import {osrm} from './roads.ts'
import {firstOf,gemini,whisper} from './ai/hear.ts'

const env=process.env
const csv=(v?:string)=>v?.split(',').map(s=>s.trim()).filter(Boolean)
async function main(){
 if(env.NODE_ENV==='production'&&!env.DEMO_PIN)throw new Error('Missing DEMO_PIN')
 const db=await database(env.DATABASE_URL,root+'server/.data')
 if(!env.DATABASE_URL)await addAllHospitals(db)
 const ears=[...(env.GEMINI_API_KEY?[gemini(env.GEMINI_API_KEY,env.GEMINI_MODEL||undefined)]:[]),...(env.VOICE_AI_URL?[whisper(env.VOICE_AI_URL)]:[])]
 const {app}=await build({db,pin:env.DEMO_PIN,origins:csv(env.CORS_ORIGINS),keys:csv(env.ZIMMA_KEYS??env.ZIMMA_KEY??env.PARTNER_KEY),
  gateway:{url:env.SMS_URL,user:env.SMS_USER,pass:env.SMS_PASS,key:env.SMS_WEBHOOK_KEY,number:env.SMS_NUMBER,
   dropTests:env.SMS_DROP_TESTS==='on',   // stage demo only: a drop test texts the family contact too
   twilio:env.TWILIO_SID&&env.TWILIO_TOKEN&&env.TWILIO_FROM?{sid:env.TWILIO_SID,token:env.TWILIO_TOKEN,from:env.TWILIO_FROM,call:env.TWILIO_CALL==='on'&&!env.TWILIO_FROM.startsWith('whatsapp:')}:undefined},
 demoPartner:env.PARTNER_DEMO_KEY&&env.PARTNER_DEMO_SECRET?{key:env.PARTNER_DEMO_KEY,secret:env.PARTNER_DEMO_SECRET}:undefined,
  router:env.ROUTES==='off'?undefined:osrm(),publicUrl:env.PUBLIC_URL||undefined,
  ears:ears.length?firstOf(...ears):undefined,
  onError:()=>console.error('Request failed.')})
 const port=Number(env.PORT??4200)
 for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>void app.close())
 try{await app.listen({host:'0.0.0.0',port});console.log('Zimma demo listening on port '+port)}
 catch(e){await app.close();throw e}
}
main().catch(e=>{console.error('Could not start Zimma: '+(e?.code==='EADDRINUSE'?`port ${env.PORT??4200} is already in use.`:e?.message??e));process.exitCode=1})
