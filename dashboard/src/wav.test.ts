import {it,expect} from 'vitest'
import {LONGEST,RATE,wavOf} from './wav'

const text=(b:ArrayBuffer,at:number,n:number)=>String.fromCharCode(...new Uint8Array(b,at,n))
it('writes a plain 16 kHz WAV',()=>{
  const b=wavOf(new Float32Array([0,1,-1,.5,2])),v=new DataView(b)
  expect([text(b,0,4),text(b,8,8),text(b,36,4)]).toEqual(['RIFF','WAVEfmt ','data'])
  expect([v.getUint32(4,true),v.getUint16(20,true),v.getUint16(22,true),v.getUint32(24,true),v.getUint32(28,true),v.getUint16(34,true),v.getUint32(40,true)]).toEqual([b.byteLength-8,1,1,16000,32000,16,10])
  expect([0,1,2,3,4].map(i=>v.getInt16(44+i*2,true))).toEqual([0,32767,-32767,16384,32767])
})
it('stops at 30 seconds, under 1 MB',()=>{
  expect(wavOf(new Float32Array(RATE*(LONGEST+5))).byteLength).toBe(44+RATE*LONGEST*2)
})
