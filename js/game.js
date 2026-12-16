(() => {
 const canvas=document.getElementById("gameCanvas"),ctx=canvas.getContext("2d");
 const W=1100,H=600, laneTop=120,laneBottom=510;
 const state={mode:"menu",level:0,time:65,score:0,distance:0,combo:0,bestCombo:0,bargeY:315,velocity:0,current:0,pullSide:"D",pullWindow:0,pullFlash:0,shake:0,obstacles:[],particles:[],gates:[],spawn:0,gateSpawn:0,frame:0,paused:false,last:0,raf:0,callout:"",calloutUntil:0, sound:true,high:0};
 let keys={}; let audioCtx=null;
 const cfg=()=>FJORD_CONFIG.levels[state.level];
 const rand=(a,b)=>a+Math.random()*(b-a);
 function sound(freq=440,dur=.07,type="sine",vol=.035){if(!state.sound)return;try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();let o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.value=freq;g.gain.value=vol;o.connect(g);g.connect(audioCtx.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+dur);o.stop(audioCtx.currentTime+dur)}catch(e){}}
 function setCallout(t){state.callout=t;state.calloutUntil=performance.now()+850;let el=document.getElementById("callout");el.textContent=t;el.classList.add("show");setTimeout(()=>{if(performance.now()>state.calloutUntil)el.classList.remove("show")},900)}
 function reset(level=state.level){state.level=level;state.mode="playing";state.time=cfg().time;state.score=0;state.distance=0;state.combo=0;state.bestCombo=0;state.bargeY=315;state.velocity=0;state.current=0;state.pullSide="D";state.pullWindow=0;state.pullFlash=0;state.shake=0;state.obstacles=[];state.particles=[];state.gates=[];state.spawn=0;state.gateSpawn=0;state.frame=0;state.last=performance.now();document.getElementById("screenTitle").textContent=cfg().name;document.getElementById("missionName").textContent=cfg().rank+" HAUL";document.getElementById("missionSub").textContent=`CHANNEL ${state.level+1} / 5`;document.getElementById("levelFooter").textContent=`CHANNEL 0${state.level+1} / 05`;document.getElementById("hud").style.display="block";uiLayer("startLayer",false);uiLayer("pauseLayer",false);uiLayer("resultLayer",false);if(state.raf)cancelAnimationFrame(state.raf);state.raf=requestAnimationFrame(loop);updateHUD()}
 function uiLayer(id,on){document.getElementById(id).classList.toggle("hidden",!on)}
 function start(){reset(0)}
 function pull(side){if(state.mode!=="playing")return;if(side===state.pullSide){state.combo=0;state.time=Math.max(0,state.time-1.4);state.score=Math.max(0,state.score-40);state.shake=7;setCallout("CHAIN TANGLE!");sound(110,.12,"sawtooth",.045);burst(330,state.bargeY,"#ff9b70",8);return}
   state.pullSide=side;state.pullFlash=1;state.pullWindow=1;
   let rhythm=state.combo===0?1:1;state.combo++;state.bestCombo=Math.max(state.bestCombo,state.combo);
   let bonus= Math.min(3.2,.55+state.combo*.13);state.time=Math.min(cfg().time+24,state.time+bonus);state.score+=100+state.combo*18;state.velocity=Math.min(4.4,state.velocity+0.62);setCallout(state.combo>1?`CLEAN PULL  ×${state.combo}`:"CLEAN PULL");sound(360+Math.min(600,state.combo*38),.08,"triangle",.04);burst(310,state.bargeY,"#a9f4f3",5);
 }
 function steer(dir){if(state.mode!=="playing")return;state.velocityY=(state.velocityY||0)+dir*2.2;state.bargeY=Math.max(laneTop+48,Math.min(laneBottom-40,state.bargeY+dir*22))}
 function burst(x,y,color,n){for(let i=0;i<n;i++)state.particles.push({x,y,vx:rand(-2.4,2.4),vy:rand(-2.5,2.5),life:rand(18,35),max:35,color,r:rand(1,3)})}
 function spawnObstacle(){let y=rand(laneTop+65,laneBottom-55),size=rand(24,48);state.obstacles.push({x:W+70,y,size,rot:rand(-.3,.3),speed:rand(2,3.2)*cfg().ice,kind:Math.random()<.22?"large":"ice",passed:false})}
 function spawnGate(){let y=rand(laneTop+95,laneBottom-90);state.gates.push({x:W+50,y,w:72,good:Math.random()<.5?1:-1,passed:false})}
 function collide(o){let dx=Math.abs(o.x-280),dy=Math.abs(o.y-state.bargeY);return dx<o.size+48&&dy<o.size*.7+24}
 function update(dt){if(state.mode!=="playing")return;state.frame++;let sec=dt/1000;
   state.time-=sec;state.distance+=sec*(10+state.velocity*3-cfg().current*1.8);state.current=Math.sin(state.frame*.012)*cfg().current;
   state.velocity=Math.max(0,state.velocity-sec*.32);state.bargeY+=state.current*1.5;
   if(keys.ArrowUp||keys.KeyW)state.bargeY-=150*sec;if(keys.ArrowDown||keys.KeyS)state.bargeY+=150*sec;state.bargeY=Math.max(laneTop+45,Math.min(laneBottom-38,state.bargeY));
   state.spawn-=sec; if(state.spawn<=0){spawnObstacle();state.spawn=rand(1.4,2.5)/cfg().ice}
   state.gateSpawn-=sec;if(state.gateSpawn<=0){spawnGate();state.gateSpawn=rand(3.8,5.5)}
   state.obstacles.forEach(o=>{o.x-=o.speed+cfg().current*.4;o.rot+=.004;if(!o.passed&&collide(o)){o.passed=true;state.time=Math.max(0,state.time-3.5);state.combo=0;state.score=Math.max(0,state.score-100);state.shake=13;setCallout("ICE IMPACT  −3.5s");sound(85,.2,"sawtooth",.06);burst(280,state.bargeY,"#d8f7ff",16)}});
   state.obstacles=state.obstacles.filter(o=>o.x>-100);
   state.gates.forEach(g=>{g.x-=(3.4+state.velocity*.25);if(!g.passed&&g.x<280){g.passed=true;let aligned=Math.abs(state.bargeY-g.y)<62;if(aligned){state.score+=250;state.time=Math.min(cfg().time+24,state.time+1.5);setCallout("MARKER CLEARED  +250");sound(680,.12,"sine",.035);burst(280,g.y,"#f6d18b",12)}else{state.time=Math.max(0,state.time-1);state.combo=0;setCallout("MISSED CHANNEL MARKER")}}});
   state.gates=state.gates.filter(g=>g.x>-100);
   state.particles.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.life--});state.particles=state.particles.filter(p=>p.life>0);
   if(state.shake>0)state.shake*=.86;
   if(state.distance>=cfg().distance){finish(true);return}if(state.time<=0){state.time=0;finish(false);return}
   updateHUD();
 }
 function updateHUD(){let pct=Math.min(100,state.distance/cfg().distance*100);document.getElementById("distance").innerHTML=`${String(Math.floor(state.distance)).padStart(3,"0")} <i>m</i>`;document.getElementById("distanceFill").style.width=pct+"%";document.getElementById("combo").textContent="x"+state.combo;document.getElementById("comboLabel").textContent=state.combo>=8?"CAPSTAN MASTER":state.combo>=4?"RHYTHM BUILDING":"BUILD YOUR RHYTHM";document.getElementById("timer").textContent=state.time.toFixed(1);document.getElementById("timerFill").style.width=Math.max(0,state.time/cfg().time*100)+"%";document.getElementById("score").textContent=String(state.score).padStart(6,"0")}
 function draw(){ctx.save();if(state.shake>1)ctx.translate(rand(-state.shake,state.shake),rand(-state.shake,state.shake));let t=state.frame;
   // sky and distant mountain silhouettes
   let sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,"#173b50");sky.addColorStop(.55,"#39758a");sky.addColorStop(1,"#0a2a3a");ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
   ctx.fillStyle="#b9e4e9";ctx.globalAlpha=.14;ctx.beginPath();ctx.arc(840,105,48,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
   drawMountain(0,240,330,"#183d51",.0006);drawMountain(260,220,300,"#24536a",.0009);drawMountain(620,250,330,"#173e54",.0007);drawMountain(850,220,300,"#2b5d70",.001);
   // channel banks and water
   ctx.fillStyle="#d5f3f2";ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W,105);ctx.quadraticCurveTo(850,135,700,115);ctx.quadraticCurveTo(430,85,260,132);ctx.quadraticCurveTo(100,160,0,125);ctx.closePath();ctx.fill();
   ctx.fillStyle="#c8edf0";ctx.beginPath();ctx.moveTo(0,H);ctx.lineTo(W,H);ctx.lineTo(W,530);ctx.quadraticCurveTo(800,490,620,515);ctx.quadraticCurveTo(350,560,180,510);ctx.quadraticCurveTo(70,490,0,525);ctx.closePath();ctx.fill();
   let water=ctx.createLinearGradient(0,110,0,540);water.addColorStop(0,"#27677c");water.addColorStop(.5,"#17495f");water.addColorStop(1,"#123b52");ctx.fillStyle=water;ctx.fillRect(0,115,W,415);
   // current streaks
   for(let i=0;i<34;i++){let x=((i*91-t*(1.5+(i%4)*.4))%(W+100)+W+100)%(W+100),y=145+(i*53)%370;ctx.strokeStyle=i%3?"#8bd4dd33":"#b5edf044";ctx.lineWidth=i%3?1:2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+35+(i%5)*12,y+Math.sin(t*.03+i)*3);ctx.stroke()}
   // channel edge buoys
   for(let i=0;i<10;i++){let x=((i*140-t*2.2)%(W+100)+W+100)%(W+100);drawBuoy(x,145+(i%2)*-8);drawBuoy(x+65,505+(i%2)*8)}
   // marker gate pylons
   state.gates.forEach(g=>{ctx.save();ctx.globalAlpha=.9;ctx.strokeStyle="#f3cb7c";ctx.lineWidth=3;ctx.setLineDash([7,6]);ctx.beginPath();ctx.moveTo(g.x,g.y-90);ctx.lineTo(g.x,g.y+90);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="#f3cb7c";ctx.fillRect(g.x-6,g.y-90,12,10);ctx.fillRect(g.x-6,g.y+80,12,10);ctx.fillStyle="#082435";ctx.font="bold 10px DM Sans";ctx.fillText("SAFE LINE",g.x-28,g.y-100);ctx.restore()});
   // obstacles
   state.obstacles.forEach(o=>drawIce(o));
   // chain rig & barge
   drawChain(t);drawBarge(t);
   // effects
   state.particles.forEach(p=>{ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill()});ctx.globalAlpha=1;
   // distance tick / vignette
   let vg=ctx.createLinearGradient(0,0,0,H);vg.addColorStop(0,"#04111b66");vg.addColorStop(.18,"#04111b00");vg.addColorStop(.82,"#04111b00");vg.addColorStop(1,"#04111b77");ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
   ctx.restore();
 }
 function drawMountain(x,y,h,color,rate){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x-50,115);for(let i=0;i<8;i++){let px=x+i*170,py=y+Math.sin(i*2.1+x*.001)*35;ctx.lineTo(px,py);ctx.lineTo(px+75,py-h*(.55+Math.sin(i*4)*.12));ctx.lineTo(px+150,py+10)}ctx.lineTo(x+1400,115);ctx.closePath();ctx.fill();ctx.fillStyle="#d8f1ef";ctx.globalAlpha=.55;for(let i=0;i<7;i++){let px=x+i*170+75,py=y+Math.sin(i*2.1+x*.001)*35;ctx.beginPath();ctx.moveTo(px,py-h*.55);ctx.lineTo(px-25,py-h*.35);ctx.lineTo(px+8,py-h*.39);ctx.lineTo(px+29,py-h*.3);ctx.closePath();ctx.fill()}ctx.globalAlpha=1}
 function drawBuoy(x,y){ctx.fillStyle="#e5bd73";ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fff0c7";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y-7);ctx.lineTo(x,y-17);ctx.stroke()}
 function drawIce(o){ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.rot);let s=o.size;ctx.fillStyle=o.kind==="large"?"#b9dfe7":"#d4f0f0";ctx.strokeStyle="#f3ffff";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-s,-s*.35);ctx.lineTo(-s*.35,-s);ctx.lineTo(s*.2,-s*.72);ctx.lineTo(s,s*.1);ctx.lineTo(s*.55,s*.78);ctx.lineTo(-s*.4,s*.7);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle="#8fc5d2";ctx.globalAlpha=.65;ctx.beginPath();ctx.moveTo(-s*.35,-s);ctx.lineTo(s*.2,-s*.72);ctx.lineTo(s*.05,-s*.1);ctx.lineTo(-s*.55,s*.15);ctx.closePath();ctx.fill();ctx.restore()}
 function drawChain(t){ctx.save();ctx.strokeStyle="#d5a85d";ctx.lineWidth=5;ctx.setLineDash([9,7]);ctx.lineDashOffset=-t*.8;ctx.beginPath();ctx.moveTo(195,295);ctx.quadraticCurveTo(240,270,280,state.bargeY+12);ctx.stroke();ctx.beginPath();ctx.moveTo(195,365);ctx.quadraticCurveTo(240,390,280,state.bargeY+25);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle="#d5a85d";ctx.fillRect(165,290,42,12);ctx.fillRect(165,360,42,12);ctx.fillStyle="#f5d18b";ctx.font="bold 10px DM Sans";ctx.fillText("CAPSTAN",145,280);ctx.restore()}
 function drawBarge(t){let y=state.bargeY;ctx.save();ctx.translate(280,y);ctx.fillStyle="#06192588";ctx.beginPath();ctx.ellipse(8,28,90,16,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#533d2d";ctx.beginPath();ctx.moveTo(-72,5);ctx.lineTo(72,5);ctx.lineTo(54,34);ctx.lineTo(-53,34);ctx.closePath();ctx.fill();ctx.fillStyle="#a97745";ctx.fillRect(-55,-8,105,16);ctx.fillStyle="#d4b17a";ctx.fillRect(-40,-22,68,14);ctx.fillStyle="#edf5e9";ctx.fillRect(-24,-37,36,16);ctx.fillStyle="#78b5c3";ctx.fillRect(-19,-34,13,9);ctx.fillStyle="#d4e6e3";ctx.fillRect(8,-34,10,9);ctx.strokeStyle="#f1d49c";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-65,6);ctx.lineTo(-80,-5);ctx.moveTo(65,6);ctx.lineTo(82,-5);ctx.stroke();ctx.fillStyle="#d7a85c";ctx.beginPath();ctx.arc(-74,-6,5,0,Math.PI*2);ctx.arc(76,-6,5,0,Math.PI*2);ctx.fill();if(state.pullFlash>0){ctx.globalAlpha=state.pullFlash;ctx.strokeStyle="#b5f4f3";ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(0,0,96,45,0,0,Math.PI*2);ctx.stroke();state.pullFlash*=.9}ctx.restore()}
 function loop(now){let dt=Math.min(35,now-state.last||16);state.last=now;update(dt);draw();if(state.mode==="playing")state.raf=requestAnimationFrame(loop)}
 function finish(win){state.mode="result";if(state.raf)cancelAnimationFrame(state.raf);let best=Number(localStorage.getItem("fhBest")||0);if(state.score>best){best=state.score;localStorage.setItem("fhBest",best)}document.getElementById("bestScore").textContent="BEST "+String(best).padStart(5,"0");document.getElementById("resultEyebrow").textContent=win?"SAFE HARBOUR REACHED":"EXPEDITION REPORT";document.getElementById("resultTitle").textContent=win?"HAUL COMPLETE":"TIME LOST";document.getElementById("resultText").textContent=win?"The barge made it through. The fjord yields to a steady hand.":"The current took control before the barge reached safe water. Reset and try a cleaner chain rhythm.";document.getElementById("finalScore").textContent=String(state.score).padStart(6,"0");document.getElementById("finalCombo").textContent="x"+state.bestCombo;document.getElementById("finalDistance").textContent=Math.floor(state.distance)+"m";let stars=win?(state.score>2200?"✦ ✦ ✦":state.score>1200?"✦ ✦ ☆":"✦ ☆ ☆"):"✦ ☆ ☆";document.getElementById("stars").textContent=stars;document.getElementById("nextBtn").textContent=state.level===4?"EXPEDITION COMPLETE ✓":"NEXT CHANNEL →";document.getElementById("nextBtn").disabled=!win;document.getElementById("nextBtn").style.opacity=win?1:.4;uiLayer("resultLayer",true);document.getElementById("hud").style.display="none";sound(win?760:130,.25,win?"sine":"sawtooth",.04)}
 function pause(){if(state.mode!=="playing")return;state.mode="paused";cancelAnimationFrame(state.raf);uiLayer("pauseLayer",true)}
 function resume(){if(state.mode!=="paused")return;state.mode="playing";state.last=performance.now();uiLayer("pauseLayer",false);state.raf=requestAnimationFrame(loop)}
 function bind(){window.addEventListener("keydown",e=>{if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code))e.preventDefault();if(keys[e.code])return;keys[e.code]=true;if(e.code==="KeyA"||e.code==="ArrowLeft")pull("A");if(e.code==="KeyD"||e.code==="ArrowRight")pull("D");if(e.code==="Escape"||e.code==="Space"){if(state.mode==="playing")pause();else if(state.mode==="paused")resume()}});window.addEventListener("keyup",e=>keys[e.code]=false);
   document.getElementById("pullLeft").addEventListener("pointerdown",()=>pull("A"));document.getElementById("pullRight").addEventListener("pointerdown",()=>pull("D"));document.getElementById("steerUp").addEventListener("pointerdown",()=>steer(-1));document.getElementById("steerDown").addEventListener("pointerdown",()=>steer(1));
 }
 function init(){bind();state.high=Number(localStorage.getItem("fhBest")||0);document.getElementById("bestScore").textContent="BEST "+String(state.high).padStart(5,"0");draw();return{start,reset,pause,resume,pull,finish,get state(){return state}}}
 window.FjordGame=init();
})();