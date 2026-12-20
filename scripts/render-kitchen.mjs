// Render the 12-second original drawing sequence. Supply the matching 4:20 WAV as argv[2].
// No network or external textures. Each pose uses the song clock at 120 BPM.
import sharp from "sharp";
import { spawn } from "node:child_process";
import { once } from "node:events";
const black="#112739",gold="#ffcb25",red="#f64b29",teal="#27bfaa",milk="#fff1cc";
const tau=2*Math.PI, sin=Math.sin;
const sat=x=>Math.min(1,Math.max(0,x)), ease=x=>sat(x)**2*(3-2*sat(x));
const rep=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join("");
const group=(x,y,angle,s,body)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${body}</g>`;
const p=(d,f=black,w=0,c=black)=>`<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}"/>`;
const e=(x,y,rx,ry,f,w=0,c=black)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${c}" stroke-width="${w}"/>`;
const box=(x,y,w,h,f,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}"/>`;
const letter=(s,x,y,size,c=black)=>`<text x="${x}" y="${y}" font-size="${size}" font-family="Impact, sans-serif" font-weight="900" text-anchor="middle" fill="${c}">${s}</text>`;
const burst=(r,n,f,a=0)=>group(0,0,a,1,p(rep(n*2,i=>(i?"L":"M")+(i%2?r*.78:r)*Math.cos(i*tau/(n*2))+" "+(i%2?r*.78:r)*sin(i*tau/(n*2)))+"Z",f));
const rings=(t,x,y,s)=>group(x,y,t*4,s,rep(23,i=>group(0,0,i*360/23,1,p("M-17 -155L-30 -900H47L13 -155Z","#ffffff2b"))));
function pizza(t,s,vinyl=false){
  return group(0,0,t*123,s,e(0,0,190,190,vinyl?black:milk,9)+
    e(0,0,168,168,vinyl?black:gold,5,vinyl?milk:red)+
    (vinyl?rep(7,i=>e(0,0,85+i*10,85+i*10,"none",1.6,"#d0dac5"))+e(0,0,63,63,red)+e(0,0,11,11,milk):rep(8,i=>group(0,0,i*45,1,p("M0 0L0 -166","none",4)+e(46,-115,24,24,red,3)+e(45,-121,4,4,milk)+e(50,-108,3,3,black)))+e(0,0,39,39,red)));
}
function face(t,look,grin=false){
  const blink=Math.max(.05,1-Math.pow(Math.max(0,Math.cos(t*4.91)),64));
  const jaw=grin?7+21*Math.abs(sin(19*t)):0;
  return p("M-320 360Q-294 151 -137 134L-55 118Q53 173 80 360Z",teal,11)
    +p("M-160 140L-70 173L-98 266L-204 175Z",milk,7)
    +p("M-146 106L-179 156Q-147 209 -61 196L-34 138Z",red,9)
    +p("M-174 -116Q-40 -221 115 -133Q149 -114 147 -71L141 -24Q208 33 155 39L136 40Q162 175 39 181Q-43 181 -130 83L-191 -7Z",gold,10)
    +p("M-122 46Q-23 129 63 80L143 61Q163 188 29 176Q-51 166 -122 46Z","url(#dots)")
    +p("M-170 34L-208 -35Q-241 -165 -132 -181L-19 -142L-66 -97L-33 -94L-85 0L-126 -32Z")
    +e(-143,8,74,92,red,10)+p("M-179 17C-202 -74 -67 -63 -128 26Q-159 2 -160 49","none",10)
    +rep(2,i=>{const x=i?105:14;return group(x,-30,i?12:-4,1,e(0,0,38,46*blink,milk,7)+e(10+look*12,4,12,22*blink,black)+p("M-43 -64Q0 -91 43 -57Q18 -58 -44 -47Z"))})
    +p("M68 -19Q67 7 46 28Q48 48 106 32","none",7)
    +p("M16 62Q57 29 125 48L142 74Q119 59 82 70Q46 57 16 77Z")
    +(grin?e(77,93,36,jaw,black)+e(73,94+jaw*.45,19,jaw*.35,red):p("M53 109Q80 79 113 106","none",7))
    +p("M-235 -105Q-212 -244 -28 -237Q69 -243 183 -130L117 -116Q-98 -114 -198 -82Z",black,8)
    +p("M-210 -127Q-149 -216 -45 -218Q63 -221 125 -149Z","url(#tweed)")
    +p("M-147 -104L170 -143Q260 -138 202 -109L64 -85Z",teal,9)+e(-43,-239,16,10,black);
}
function oven(t,on){
 return box(-257,-214,514,539,black,32)+box(-246,-203,492,510,milk,22)
 +box(-223,-103,446,368,black,22)+box(-195,-75,390,313,on?"#a52219":"#295058",15)
 +box(-218,-108,436,23,teal,11)
 +rep(4,i=>group(-158+105*i,-156,0,1,e(0,0,33,33,black)+group(0,0,on?128:0,1,box(-4,-27,8,23,gold,4))))
 +(on?rep(6,i=>group(-160+65*i,-52,0,1,p("M-19 0Q0 50 19 0","none",9,gold))):"")
 +group(0,88,0,.83,`<g transform="scale(1 .42)">${pizza(t*.04,1)}</g>`)
 +box(-195,157,390,10,milk)+p("M-195 -70L-88 -70L-166 100H-195Z","#ffffff33");
}
function dial(t){
 const rotation=ease((t-5.65)/.72)*86;
 return group(656,350,0,1,burst(330,25,red,t*5)+e(0,0,272,272,milk,12)
   +rep(25,i=>group(0,0,10*i-120,1,box(-4,-235,8,i%4?23:41,black)))
   +group(0,0,rotation,1,e(0,0,174,174,black)+e(0,0,141,141,teal,7,milk)+box(-44,-160,88,317,black,28)+box(-8,-129,16,95,gold,6)
   +p("M-68 29Q-105 -47 -141 -39Q-187 -33 -139 57L-84 156L-76 560H134L140 134Q249 -115 138 -159Q78 -181 68 -121L41 -24Q53 51 -68 29Z",gold,10)
   +p("M147 -143L103 -42M177 -75L141 6M-124 80L-76 111","none",7)));
}
function page(t) {
 const beat=Math.exp(-7*(t%.5)), bob=6*sin(t*tau*2);
 let art;
 if(t<2.1){
   art=box(0,0,1280,720,gold)+rings(t,310,333,1)
     +group(307,348+bob,-9,1.25,pizza(t,1)+group(144,-115,0,.56,burst(113,12,teal)+letter("!",0,59,151)))
     +group(888,332,-7,1+.04*beat,letter("WE’RE",0,-21,153)+letter("COOKED!",0,151,166,red))
     +group(887,328,-7,1+.04*beat,letter("COOKED!",-5,142,166));
 } else if(t<4.1){
   art=box(0,0,1280,720,teal)+box(0,502,1280,218,milk)+rep(10,i=>box(i*151,507,76,83,gold)+box(i*151+76,590,75,83,gold))
   +group(906,396,0,.97,oven(t,false))+group(289+64*ease((t-2.1)*3),341+bob,3+6*sin(5*t),1.4,face(t,1))
   +group(624,181,-12,1+.12*beat,letter("?",0,41,120,red));
 } else if(t<5.65){
   art=box(0,0,1280,720,black)+group(922,341,10,1+.07*beat,burst(307,19,gold,t*6)+letter("COOK",0,48,164))
   +group(350,370,-8,1,letter("LET",0,-12,194,teal)+letter("HIM",0,177,194,milk));
 } else if(t<7.97){
   art=box(0,0,1280,720,t<6.33?milk:gold)+rings(t,650,358,1)+dial(t)
   +group(161,372,-7,1,letter(t<6.33?"OFF":"ON",0,0,114))
   +group(1120,320,10,1,letter(t<6.33?"?":"!",0,0,181));
 } else if(t<10.15){
   art=box(0,0,1280,720,red)+group(619,401+bob,-6*sin(8*t),1.2,face(t,sin(11*t),true))
      +rep(3,i=>{const u=t-7.98-i*.19;return u<0?"":group([223,1008,1017][i],[218,201,529][i],[-15,12,-8][i],ease(u*7)*(.96+.06*sin(u*16)),burst(163,13,i===1?teal:milk)+letter("HA",0,42,119))});
 } else {
   art=box(0,0,1280,720,gold)+box(0,558,1280,162,teal)+group(301,350,4,1.37,face(t,1))
    +group(892,531,0,1,box(-124,-180,248,286,milk,8)+box(-105,-156,210,242,red)+burst(90,11,gold,t*9)+pizza(t,.32))
    +group(888,200,-3*sin(7*t),1,box(-105,-164,210,328,black,25)+box(-92,-142,184,263,teal,11)+e(0,142,10,10,milk)
    +group(0,-11,12*sin(9*t),1,e(0,-78,25,25,black)+box(-21,-51,42,78,red,13)
    +p(`M-12 -35L-64 ${-27+42*sin(15*t)}M16 -39L65 ${-25-43*sin(15*t)}M-11 23L-40 47L-48 ${78+17*sin(14*t)}M11 23L39 52L55 ${85-17*sin(14*t)}`,"none",15)))
    +group(1127,150,13,1+.05*beat,letter("DAD!",0,0,84));
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" stroke-linecap="round" stroke-linejoin="round"><defs><pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(25)"><circle r="2.2" cx="5" cy="5" fill="${black}"/></pattern><pattern id="tweed" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M0 0L7 9L14 0" fill="none" stroke="${milk}" stroke-width="2"/></pattern></defs>${art}</svg>`;
}
if (process.argv[2]==="--sheet") {
  await sharp({create:{width:960,height:540,channels:3,background:black}}).composite(await Promise.all([1,3,4.5,5.8,6.6,7.7,8.7,10.5,11.85].map(async(t,i)=>({left:i%3*320,top:Math.floor(i/3)*180,input:await sharp(Buffer.from(page(t))).resize(320).png().toBuffer()})))).png().toFile(process.argv[3]);
} else {
 const ff=spawn("ffmpeg",["-hide_banner","-loglevel","error","-nostdin","-n","-f","rawvideo","-pixel_format","rgb24","-video_size","1280x720","-framerate","24","-i","pipe:0","-ss","39.5","-t","12","-i",process.argv[2],"-map","0:v","-map","1:a","-af","afade=t=in:d=0.055,afade=t=out:st=11.83:d=0.17","-c:a","aac","-b:a","192k","-c:v","libx264","-threads","8","-preset","medium","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",process.argv[3]],{windowsHide:true,stdio:["pipe","ignore","inherit"]});
 const done=once(ff,"exit");
 for(let i=0;i<288;i+=6){
   const frames=await Promise.all(Array.from({length:6},(_,j)=>sharp(Buffer.from(page((i+j)/24))).removeAlpha().raw().toBuffer()));
   for(const frame of frames) if(!ff.stdin.write(frame)) await once(ff.stdin,"drain");
 }
 ff.stdin.end();
 if((await done)[0]!==0) throw Error("Could not encode clip");
}
