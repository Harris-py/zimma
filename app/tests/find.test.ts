import test from 'node:test'
import assert from 'node:assert/strict'
import {aim,bearing,calibrate,facing,glide,metres,near,norm,pose,turn,weak,wind} from '../src/find'
const r=Math.PI/180,W=360,H=740,close=(a:number,b:number,by=1e-6)=>assert.ok(Math.abs(a-b)<by,a+' is not '+b)
// Upright phone whose back camera looks at compass direction `to`.
const upright=(to:number,tilt=90)=>pose(-to*r,tilt*r,0)
test('bearing and shortest turn',()=>{
 close(bearing({lat:31.5,lng:74.3},{lat:31.6,lng:74.3}),0);close(bearing({lat:31.5,lng:74.3},{lat:31.5,lng:74.4}),90,.1);close(bearing({lat:31.5,lng:74.3},{lat:31.4,lng:74.3}),180);close(bearing({lat:31.5,lng:74.3},{lat:31.5,lng:74.2}),270,.1)
 assert.equal(turn(350,10),20);assert.equal(turn(10,350),-20);assert.equal(turn(0,180),-180);assert.equal(norm(-90),270)
 assert.equal(wind(359),'north');assert.equal(wind(225),'south-west')
})
test('flat phone faces its top edge, upright phone faces its camera',()=>{
 for(const to of [0,45,90,200,359]){close(turn(facing(pose(-to*r,0,0),0),to),0);close(turn(facing(upright(to),0),to),0);close(turn(facing(upright(to,45),0),to),0)}
})
test('the flag is in the middle when the camera looks at the place, and moves the right way',()=>{
 for(const to of [0,90,181,300]){
  const a=aim(upright(to),0,to,W,H);assert.ok(a.inside);close(a.x,W/2,.001);close(a.y,H/2,.001)
  const right=aim(upright(to),0,to+10,W,H);assert.ok(right.inside&&right.x>W/2+50&&right.turn>9)
  const left=aim(upright(to),0,to-10,W,H);assert.ok(left.inside&&left.x<W/2-50&&left.turn<-9)
 }
 // Camera pointed a little down: the horizon goes up the screen.
 assert.ok(aim(upright(0,75),0,0,W,H).y<H/2-100)
 assert.ok(aim(upright(0,89),0,0,W,H).y<H/2)
 // Turning the phone left to right moves the flag steadily from right to left.
 let last=Infinity;for(let to=-14;to<=14;to+=2){const a=aim(upright(to),0,0,W,H);assert.ok(a.inside&&a.x<last);last=a.x}
})
test('outside the picture it waits at the edge to turn to, also when behind',()=>{
 for(const [to,side] of [[60,'right'],[100,'right'],[170,'right'],[-60,'left'],[-100,'left'],[-170,'left']] as const){
  const a=aim(upright(20),0,20+to,W,H);assert.equal(a.inside,false);assert.equal(a.side,side);assert.equal(a.x,side==='right'?W-60:60);assert.ok(a.y>=60&&a.y<=H-60);close(a.turn,to,.001)
 }
})
test('holding the phone tilted sideways keeps the flag on the place',()=>{
 // Roll about the camera direction: the point 10 degrees right goes up or down by the same distance.
 const flat=aim(upright(0),0,10,W,H),d=flat.x-W/2
 const p=upright(0),k=Math.SQRT1_2
 const rolled={ahead:p.ahead,right:p.right.map((v,i)=>k*v+k*p.top[i]) as typeof p.right,top:p.top.map((v,i)=>k*v-k*p.right[i]) as typeof p.top}
 const a=aim(rolled,0,10,W,H);close(Math.hypot(a.x-W/2,a.y-H/2),d,.001);assert.ok(a.x>W/2&&a.y>H/2)
})
test('the compass corrects the motion sensor while tilted, and is ignored when upright',()=>{
 let o=calibrate(undefined,120,pose(-30*r,20*r,0));close(o!,90)
 o=calibrate(o,122,pose(-30*r,20*r,0));close(o!,90.3,.001)
 assert.equal(calibrate(90,200,upright(30)),90);assert.equal(calibrate(undefined,200,upright(30)),undefined)
 close(calibrate(359,2,pose(0,0,0))!,359.45,.001)
 // iPhone: zero is magnetic north on the right edge. With offset 270 a phone facing north reads north.
 close(turn(facing(pose(-90*r,0,0),270),0),0);close(facing(pose(0,0,0),270),270)
})
test('distance words, weak compass, smooth marker',()=>{
 assert.deepEqual([.012,.087,.4349,2].map(metres),[10,85,430,2000]);assert.ok(near(.014));assert.ok(!near(.05,8));assert.ok(near(.05,55));assert.ok(!near(.2,500))
 assert.deepEqual([undefined,0,1,2,3].map(weak),[true,true,true,false,false])
 const a={lat:1,lng:1},b={lat:2,lng:3};assert.deepEqual(glide(a,b,0),a);assert.deepEqual(glide(a,b,1),b);assert.deepEqual(glide(a,b,9),b);assert.deepEqual(glide(a,b,.5),{lat:1.5,lng:2})
})
