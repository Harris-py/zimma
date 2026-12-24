// Browsers record in formats this computer cannot always open, so the browser itself makes a plain WAV: 16-bit, one channel, 16 kHz.
export const RATE=16000,LONGEST=30
export function wavOf(sound:Float32Array){
  const n=Math.min(sound.length,RATE*LONGEST),b=new DataView(new ArrayBuffer(44+n*2))
  const word=(at:number,s:string)=>[...s].forEach((c,i)=>b.setUint8(at+i,c.charCodeAt(0)))
  word(0,'RIFF');b.setUint32(4,36+n*2,true);word(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true)
  b.setUint32(24,RATE,true);b.setUint32(28,RATE*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);word(36,'data');b.setUint32(40,n*2,true)
  for(let i=0;i<n;i++){const v=Math.max(-1,Math.min(1,sound[i]));b.setInt16(44+i*2,Math.round(v*32767),true)}
  return b.buffer
}
export async function toWav(recording:Blob){
  const ctx=new AudioContext()
  try{
    const sound=await ctx.decodeAudioData(await recording.arrayBuffer())
    const seconds=Math.min(sound.duration,LONGEST),off=new OfflineAudioContext(1,Math.max(1,Math.ceil(seconds*RATE)),RATE),from=off.createBufferSource()
    from.buffer=sound;from.connect(off.destination);from.start()
    return {file:new Blob([wavOf((await off.startRendering()).getChannelData(0))],{type:'audio/wav'}),seconds}
  }finally{void ctx.close()}
}
// A browser gives the microphone only to https pages and to this computer itself.
export const canRecord=()=>!!navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined'
