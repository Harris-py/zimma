import type {FastifyRequest} from 'fastify'
import {z} from 'zod'
import type {Me,Media} from '../../shared/types.ts'
import type {Tx} from './db.ts'
import {check} from './view.ts'
import {log} from './rescue.ts'
export const maxSize=8*1024*1024
function mime(b:Buffer){
 const prefix=b.subarray(0,8).toString('hex')
 if(prefix.startsWith('ffd8ff'))return 'image/jpeg'
 if(prefix==='89504e470d0a1a0a')return 'image/png'
 if(prefix.startsWith('1a45dfa3')&&b.includes('webm')&&!b.includes('V_VP')&&!b.includes('V_AV1'))return 'audio/webm'
 if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE')return 'audio/wav'
 if(b.toString('ascii',4,8)==='ftyp'&&['M4A ','isom','iso2','mp41','mp42','M4B '].includes(b.toString('ascii',8,12))&&!b.includes('vide'))return 'audio/mp4'
}
export async function upload(req:FastifyRequest,audioOnly=false){
 let file:Buffer|undefined
 const fields:Record<string,unknown>={}
 for await(const p of req.parts()){
   if(p.type==='file'){
    check(p.fieldname==='file'&&!file,'Choose one file.',400)
    file=await p.toBuffer()
    check(!p.file.truncated,'File too large.',413)
   }else if(p.fieldname==='kind'||p.fieldname==='seconds'||p.fieldname==='clientId'||p.fieldname==='body_part')fields[p.fieldname]=p.value
 }
 if(audioOnly&&fields.kind===undefined)fields.kind='voice'
 const {kind,seconds,clientId,body_part}=z.object({clientId:z.string().trim().min(1).max(160).optional(),kind:z.enum(['photo_back','photo_front','photo','voice','injury']),body_part:z.string().trim().max(40).regex(/^[^<>\p{Cc}]*$/u).optional(),seconds:z.coerce.number().min(0).max(3600).optional()}).parse(fields)
 if(audioOnly)check(kind==='voice','Choose an M4A, MP4, WebM or WAV audio file.',415)
 const type=file&&mime(file)
 check(file&&type&&type.startsWith(kind==='voice'?'audio':'image'),'Choose a JPEG, PNG, M4A, MP4, WebM or WAV audio file.',415)
 return {kind,seconds,clientId,file,type,bodyPart:kind==='injury'?body_part:undefined}
}
const cols=`id,kind,at,'/api/media/'||id url,seconds,body_part "bodyPart"`
export async function save(tx:Tx,id:string,owner:string,u:Awaited<ReturnType<typeof upload>>){
 const [added]=await tx.query<Media>(`insert into media(incident_id,owner_id,kind,mime,content,seconds,client_id,body_part)
   values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning ${cols}`,[id,owner,u.kind,u.type,u.file,u.seconds??null,u.clientId??null,u.bodyPart||null])
 const media=added??(await tx.query<Media>(`select ${cols} from media where incident_id=$1 and owner_id=$2 and client_id=$3`,[id,owner,u.clientId]))[0]
 return Object.fromEntries(Object.entries(media).filter(([,v])=>v!==null))
}
// Injury photos open for an asked hospital only while its answer is waiting or yes. Every look by staff is written down.
export async function read(tx:Tx,id:string,me:Me){
 const [m]=await tx.query<{mime:string;content:Uint8Array;incident:string;injury:boolean}>(`select m.mime,m.content,m.incident_id incident,m.kind='injury' injury from media m
  join incidents i on i.id=m.incident_id left join requests r on i.request_id=r.id where m.id=$1 and
  ($2 or ($6 and m.owner_id=$3) or (i.unit_id=$4 and i.status not in ('closed','false_alarm'))
   or case when m.kind='injury' then injury_open(m.id,$5) else r.accepted_by_facility=$5 and r.status<>'cancelled' end)`,
  [id,me.role==='control',me.id,me.unitId??null,me.hospitalId??null,me.role==='person'])
 check(m,'File not found.',404)
 if(me.role!=='person'){
  const [seen]=await tx.query('select 1 from media_views where media_id=$1 and account_id=$2',[id,me.id])
  await tx.query('insert into media_views(media_id,account_id) values($1,$2)',[id,me.id])
  if(m.injury&&!seen)await log(tx,m.incident,'Injury photo opened by '+me.label+'.','Zimma',true)
 }
 return m
}
