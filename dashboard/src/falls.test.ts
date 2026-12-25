import {describe,it,expect} from 'vitest'
import {Falls,Trees,run,type Hit} from './falls'

type FallCase={fall:boolean;name:string;n:number;margin:number;a:number[]}

const fsMod='node:fs'
const {readFileSync}=await import(/* @vite-ignore */ fsMod) as {readFileSync:(p:URL,enc:'utf8')=>string}
const trees=new Trees(readFileSync(new URL('../../app/modules/zimma-guard/android/src/main/res/raw/zimma_falls.txt',import.meta.url),'utf8'))
const cases=JSON.parse(readFileSync(new URL('../../app/modules/zimma-guard/android/src/test/resources/falls.json',import.meta.url),'utf8')) as FallCase[]

describe('fall model',()=>{
  it('reaches the same answer as training for every recording',()=>{
    for(const c of cases){
      const result=run(trees,c.a)
      expect(result.asked,`${c.name} ${c.margin}`).toBe(c.margin>trees.limit)
    }
    expect(cases.filter(c=>c.fall).length).toBeGreaterThanOrEqual(10)
    expect(cases.filter(c=>!c.fall).length).toBeGreaterThanOrEqual(10)
  })

  it('works at any sensor reading speed',()=>{
    for(const c of cases){
      if(!c.fall||c.margin<=trees.limit+2)continue
      const f=new Falls(trees)
      let hit:Hit|null=null
      let ms=1000
      const count=Math.floor(c.a.length/3)
      for(let i=0;i<count;i++){
        const x=c.a[i*3],y=c.a[i*3+1],z=c.a[i*3+2]
        for(let k=0;k<=3;k++)hit=f.add(ms+k*5,x,y,z)??hit
        ms+=20
      }
      const lx=c.a[(count-1)*3],ly=c.a[(count-1)*3+1],lz=c.a[(count-1)*3+2]
      for(let i=0;i<200;i++){hit=f.add(ms,lx,ly,lz)??hit;ms+=20}
      expect(hit?.kind,c.name).toBe('fall')
    }
  })

  it('asks nothing on a quiet phone or after pauses',()=>{
    const f=new Falls(trees)
    for(let i=0;i<5000;i++)expect(f.add(1000+i*20,0,0,1)).toBeNull()
    expect(f.add(200_000,0,0,6)).toBeNull()
    expect(f.add(300_000,0,0,1)).toBeNull()
  })
})
