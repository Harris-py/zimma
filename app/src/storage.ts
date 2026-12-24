export interface Store {
 getItemAsync(key:string):Promise<string|null>
 setItemAsync(key:string,value:string):Promise<void>
 deleteItemAsync(key:string):Promise<void>
}

// Alternate slots so a restart during a multi-part write leaves the last committed value intact.
export function vault(store:Store,key:string){
 let writes=Promise.resolve()
 const count=async(slot:string)=>Number(await store.getItemAsync(slot))
 async function clear(slot:string){
   const n=await count(slot)
   await Promise.all(Array.from({length:n},(_,i)=>store.deleteItemAsync(slot+'.'+i)))
   await store.deleteItemAsync(slot)
 }
 return {
 async read<T>():Promise<T|null>{
   await writes
   const slot=await store.getItemAsync(key)
   if(!slot)return null
   const parts=await Promise.all(Array.from({length:await count(slot)},(_,i)=>store.getItemAsync(slot+'.'+i)))
   if(parts.some(x=>x===null))throw Error('Incomplete saved data')
   return JSON.parse(parts.join(''))
 },
 write(value:unknown){
   const next=writes.then(async()=>{
     const old=await store.getItemAsync(key)
     if(value===null){
       await store.deleteItemAsync(key)
       await Promise.all([clear(key+'.a'),clear(key+'.b')])
       return
     }
     const slot=key+(old===key+'.a'?'.b':'.a')
     await clear(slot)
     const chars=Array.from(JSON.stringify(value))
     const n=Math.ceil(chars.length/450)
     await store.setItemAsync(slot,String(n))
     for(let i=0;i<n;i++)await store.setItemAsync(slot+'.'+i,chars.slice(450*i,450*i+450).join(''))
     await store.setItemAsync(key,slot)
     if(old)await clear(old)
   })
   writes=next.catch(()=>{})
   return next
 }
 }
}
