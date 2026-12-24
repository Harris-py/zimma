import {z} from 'zod'
import {Problem} from './view.ts'
const rules=new Set(['No bed is available for this request.','not asked','not offered','name who confirmed',
  'a reason is required','choose 1 to 5 other hospitals','not a safety-net hospital','step not allowed',
  'only the crew at the scene','already asked','choose a safety-net hospital','too late, call the control room','call the control room',
  'choose 1 to 5 hospitals','not enough bags in your own stock'])
// The only place an internal error becomes text for somebody outside.
export function explain(e:unknown):{code:number;error:string}{
 const err=e as Error & {code?:string;statusCode?:number}
 if(err instanceof Problem)return {code:err.statusCode,error:err.message}
 if(err instanceof z.ZodError)return {code:400,error:'Check the required fields.'}
 if(err.code==='P0001')return {code:409,error:rules.has(err.message)?err.message:'That action is not allowed.'}
 if(err.code?.startsWith('23'))return {code:409,error:'That change conflicts with the current record.'}
 if(err.statusCode===413)return {code:413,error:'File or message too large.'}
 if(err.statusCode&&err.statusCode<500)return {code:err.statusCode,error:'Check the information and try again.'}
 return {code:500,error:'Could not complete the request.'}
}
