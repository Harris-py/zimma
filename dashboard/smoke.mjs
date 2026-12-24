import {chromium} from 'playwright-core'
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
const c=await browser.newContext({viewport:{width:1350,height:820}})
const p=await c.newPage()
p.on('pageerror',e=>console.log('ERROR',e.message))
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,180))})
try{
await p.goto('http://localhost:5173/?mock=1')
await p.getByPlaceholder('Enter your PIN').fill('demo',{timeout:15000})
await p.screenshot({path:'login.png'})
await p.getByRole('button',{name:'Sign in'}).click()
await p.waitForTimeout(4200)
console.log((await p.locator('body').innerText()).slice(0,700))
await p.screenshot({path:'desk.png'})
}finally{await browser.close()}
