(() => {
 const $=id=>document.getElementById(id), G=FjordGame;
 $("startBtn").addEventListener("click",()=>G.start());
 $("howBtn").addEventListener("click",()=>{ $("howLayer").classList.remove("hidden");});
 $("closeHowBtn").addEventListener("click",()=>{$("howLayer").classList.add("hidden");});
 $("pauseBtn").addEventListener("click",()=>G.pause());
 $("resumeBtn").addEventListener("click",()=>G.resume());
 $("restartBtn").addEventListener("click",()=>G.reset(G.state.level));
 $("quitBtn").addEventListener("click",()=>{G.state.mode="menu";$("pauseLayer").classList.add("hidden");$("resultLayer").classList.add("hidden");$("startLayer").classList.remove("hidden");$("hud").style.display="none";});
 $("againBtn").addEventListener("click",()=>G.reset(G.state.level));
 $("nextBtn").addEventListener("click",()=>{if(G.state.level<4)G.reset(G.state.level+1);else{$("resultLayer").classList.add("hidden");$("startLayer").classList.remove("hidden");$("hud").style.display="none";G.state.mode="menu";}});
 $("soundBtn").addEventListener("click",()=>{G.state.sound=!G.state.sound;$("soundBtn").textContent=G.state.sound?"♫":"♪";$("soundBtn").style.opacity=G.state.sound?"1":".45"});
 $("hud").style.display="none";
})();