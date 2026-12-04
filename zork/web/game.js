// UI state observes the VM at input boundaries; it never moves objects or awards points.
(() => {
  'use strict';
  const catalog = globalThis.ZorkChinese;
  const phrase = s => Object.hasOwn(catalog, s) ? catalog[s] : s;
  const punctuation = {'.':'。', ', ': '，', '!':'！', '?':'？', ':':'：', ': ':'：', '"':'“', ' here.':'在这里。'};
  function translate(parts) {
    // The parser sometimes echoes a noun one character per Glk call. Rejoin only
    // these runs so known names translate and a player's unknown word survives.
    let result = '', word = '';
    for (const part of parts) {
      if (/^[a-z]$/i.test(part)) { word += part; continue; }
      if (word) { result += phrase(word); word = ''; }
      result += Object.hasOwn(catalog,part) ? catalog[part] : (punctuation[part] ?? part);
    }
    return (result + phrase(word)).replace(/\s*>\s*$/, '').replace(/([。！？，：])[.。]/g,'$1')
      .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, '$1').trim();
  }
  const clues = {
    'West of House':['从手边的小邮箱开始；也可以绕着房子看看。','点小邮箱，再点「打开」。不必从正门进房子。'],
    'Behind House':['窗户不一定像正门那样牢固。','打开厨房窗户后，可以从窗户进入。'],
    'Kitchen':['桌上还有可以打开的容器。','装好补给，向西可以前往客厅。'],
    'Living Room':['留意陈列柜、照明用具和地上的摆设。','把找到的宝物放进陈列柜。试着挪动地毯，看看下面有什么。'],
    'Attic':['盘好的绳子值得带走。','看到上方有栏杆、下方有落差的地方时，再想想绳子的用处。'],
    'Forest Path':['那些垂得很低的树枝是可以够到的。','试着向上走，再检查鸟巢。'],
    'Up a Tree':['有些精巧的东西不适合硬撬。','先保留整枚蛋；以后可能会碰上擅长开锁的人。'],
    'The Troll Room':['留意你的装备和对手的状态；对方倒下时，出口可能已畅通。','用组合指令选择「攻击」和巨魔，再选「用」和剑。'],
    'Maze':['这里同名的房间不一定是同一处，回头也不一定回到原地。','放下一件认得的东西当路标；路线手记用不同编号区分同名地点。'],
    'Cyclops Room':['墙上的故事和这位守门人的家世可能有关。','如果读过《奥德赛》，可以试着说出曾经骗过独眼巨人的英雄名字。'],
    'Dome Room':['栏杆也可以当作固定点。','试试把绳子系在栏杆上，再往下走。'],
    'Loud Room':['这里有样东西会模仿你说话。','试试让回声模仿它自己：ECHO。'],
    'Entrance to Hades':['这里更像一场仪式，不是普通的门锁。','铃、书和点着的蜡烛各有作用；先摇铃，再照亮书页，最后读书。'],
    'Altar':['这里除了脚下的小洞，还有一种非步行的离开方式。','可以尝试祈祷（PRAY）。'],
    'Dam':['水位取决于闸门，不只取决于你在哪一侧。','留意面板上的指示，再考虑用什么工具转动螺栓。'],
    'Maintenance Room':['按钮不是同一个开关的四种写法。','黄色和棕色影响闸门控制；别把刚漏出的水当成布景。'],
    'Dam Base':['那堆塑料上有个可以充气的阀门。','用打气筒给塑料充气。带尖锐物品上船之前请三思。'],
    'Sandy Beach':['沙滩附近有样挖掘用的工具。','把它带到有大量松沙的地方，分次挖掘，留意沙壁的变化。'],
    'Shaft Room':['竖井有两种用途：人走的一条路，物品走的另一条。','试着把物品放入篮子，再把篮子降下去。'],
    'Machine Room':['先看看机器内部，再考虑怎么启动它。','把煤放进去，盖好盖子，再找能转动开关的工具。'],
    'Stone Barrow':['眼前的石门就是邀请。','走进石冢（ENTER BARROW），而不是只查看地图或分数。']
  };
  const defaultClues=['先环顾四周。可展开英文原文，对照地点、出口和物品名称。','想试两个物品的关系？用「组合指令」选动作、物品、连接词与第二件物品。'];
  const darkClues=['看不见的东西不会出现在手记里。','若随身有可用的灯，先点亮它，再看四周。'];
  const abbreviations={n:'north',s:'south',e:'east',w:'west',nw:'northwest',ne:'northeast',sw:'southwest',se:'southeast',u:'up',d:'down'};
  function travelWord(command) {
    const word=command.trim().toLowerCase().replace(/^go /,'');
    if(abbreviations[word]) return abbreviations[word];
    if(ZorkControls.directions.some(d=>d.word===word))return word;
    return /^(enter|climb|cross|launch|board|go through|get out of)\b/.test(word) ? word : '随剧情移动';
  }
  function unpack(text) {
    if(typeof text!=='string'||text.length>2*1024*1024)throw Error('Invalid save');
    const data=JSON.parse(text);
    if(data?.format==='zork-replay-v1'||data?.format==='zork-replay-v2')return {replay:data,relaxed:false,assisted:data.format==='zork-replay-v2',canUndo:false};
    if(data?.format!=='zork-web-v1'||!data.replay||['relaxed','assisted','canUndo'].some(k=>typeof data[k]!=='boolean') || (data.relaxed&&!data.assisted) || (data.canUndo&&!data.relaxed))throw Error('Invalid save');
    return data;
  }
  function create(onTurn,options,saved) {
    let nodes,edges,walked,sightings,history,previous,previousTurn,darkArrival,last,view,vm;
    let guidedCommand='';
    let relaxed=saved?.relaxed??false,assisted=saved?.assisted??false,canUndo=saved?.canUndo??false;
    function observe(t,command) {
      // A confirmed native RESTART is a new expedition, not a route home.
      if (t.parts.includes('Restarting.')) {
        nodes.clear(); edges.clear(); walked.clear(); sightings.clear(); previous=null; darkArrival=null;
      }
      // The ending is printed at the final parser prompt without changing HERE.
      const finale=t.text.includes('Inside the Barrow\n'), info=t.info;
      const id=finale?'barrow-ending':info.dark?null:info.roomId;
      // If the player lights up the same room after arriving in darkness, its
      // entrance becomes identifiable too. Never join two stops across a dark walk.
      if(darkArrival && darkArrival.room!==info.roomId) darkArrival=null;
      const from=darkArrival?.from ?? previous;
      const input=darkArrival?.input ?? command;
      const normalInput=Boolean(ZorkTravel.command(command) && previousTurn && !previousTurn.ended &&
        !previousTurn.text.trimEnd().replace(/>$/, '').trimEnd().endsWith('?'));
      if(id===null && previous!==null && previous!==info.roomId && normalInput) {
        darkArrival={from:previous,room:info.roomId,input:command};
      }
      if(id!==null && !nodes.has(id)) {
        const label=phrase(finale?'Inside the Barrow':info.room);
        const n=Array.from(nodes.values()).filter(node=>node.base===label).length+1;
        const cell=ZorkTravel.nextCell(nodes,from,ZorkTravel.command(input));
        nodes.set(id,{id,label:n===1?label:`${label} · ${n}`,base:label,...cell});
      }
      if(id!==null && from!==null && id!==from && input) {
        const word=travelWord(input);
        // Delayed identifications are map notes, not verified instructions for
        // the guide. A forced story relocation is not a compass bearing either.
        const routable=!darkArrival && !finale && normalInput && t.text.trimStart().startsWith(info.room+'\n');
        const edge={from,to:id,word,spatial:!!routable};
        const key=JSON.stringify([from,id,word]);
        if(!edges.has(key) || routable) edges.set(key,edge);
        if(routable) {
          const leg={from,to:id,word:ZorkTravel.command(input)};
          walked.set(JSON.stringify(leg),leg);
        }
      }
      if(id!==null) darkArrival=null;
      const room=id===null?null:nodes.get(id).label;
      const visible=ZorkControls.view(info,phrase);
      for(const item of [...visible.inventory,...(id===null?[]:visible.nearby)]) {
        sightings.set(item.id,{id:item.id,word:item.word,label:item.label,room:room??sightings.get(item.id)?.room??null});
      }
      history.push({index:history.length,command,moves:info.moves,room:room??'黑暗中'});
      previous=id;
      previousTurn=t;
    }
    function output() {
      const {text,info,ended}=last;
      const finale=/Inside the Barrow\n/.test(text), dark=info.dark && !finale;
      const choices=ZorkControls.view(info,phrase);
      let answers=[];
      if(/\(Type RESTART, RESTORE, or QUIT\)/i.test(text)) answers=[{word:'restart',label:'重新开始'},{word:'restore',label:'读取存档'},{word:'quit',label:'结束游戏'}];
      else if(/\(Y is affirmative\)|\(Y\/N\)|\(yes or no\)/i.test(text))answers=[{word:'yes',label:'是'},{word:'no',label:'否'}];
      const room=finale?'Inside the Barrow':dark?'Darkness':info.room;
      const held=new Set(choices.inventory.map(i=>i.id)),here=new Set(choices.nearby.map(i=>i.id));
      view={...choices,room,roomZh:dark?'黑暗中':phrase(room),dark,score:info.score,moves:info.moves,text,chinese:translate(last.parts),ready:!ended,answers,relaxed,assisted,canUndo,guidedCommand,
        history:history.slice(),notebook:Array.from(sightings.values(),i=>({...i,held:held.has(i.id),here:here.has(i.id)})),
        hints:ended||finale?[]:dark?darkClues:clues[room]||defaultClues,
        atlas:{current:previous,nodes:Array.from(nodes.values(),({id,label,x,y})=>({id,label,x,y})),edges:Array.from(edges.values()),destinations:[]}};
      if(!ZorkTravel.startBlocked(view)) view.atlas.destinations=Array.from(routes(),([id,path])=>({id,steps:path.length}));
      onTurn(view);
    }
    function routes() {return ZorkTravel.paths(previous,Array.from(walked.values()));}
    function attach(replay) {
      nodes=new Map();edges=new Map();walked=new Map();sightings=new Map();history=[];
      previous=null;previousTurn=null;darkArrival=null;
      // importSave calls observe only after fully validating/replaying the candidate.
      let restoring=Boolean(replay);
      function received(t) {
        last=t;
        if(!restoring)observe(t,t.command??'');
        output();
      }
      vm=replay ? ZorkRuntime.importSave(ZorkStory,JSON.stringify(replay),received,observe) : ZorkRuntime.start(ZorkStory,received,options);
      restoring=false;
    }
    attach(saved?.replay);
    function send(command) {
      const prior=canUndo;
      if(relaxed)canUndo=true;
      try {const ok=vm.send(command,{infiniteLamp:relaxed});if(!ok)canUndo=prior;return ok;} catch(e){canUndo=prior;throw e;}
    }
    function rewind(index) {
      if(!Number.isInteger(index)||index<0||index>=history.length-1)return false;
      const replay=JSON.parse(vm.exportSave());
      replay.commands.length=index;
      canUndo=false;assisted=true;
      attach(replay);return true;
    }
    function walkTo(id) {
      const path=!ZorkTravel.startBlocked(view) && routes().get(id);
      if(!path?.length)return {steps:0,reason:'目前没有可以自动行走的已知路线。'};
      let steps=0;
      try {
        for(const leg of path) {
          if(previous!==leg.from || ZorkTravel.startBlocked(view)) break;
          guidedCommand=leg.word;
          if(!send(leg.word)) break;
          steps++;
          if(previous!==leg.to) return {steps,reason:'路况与记录不符，已停步。请看游戏记录。'};
          if(ZorkTravel.stop(view)) return {steps,reason:'已停步，请先查看这一回合的游戏记录。'};
        }
        return {steps,reason:previous===id?'已抵达目的地。':'已停步，请查看游戏记录。'};
      } finally {guidedCommand='';}
    }
    return Object.freeze({send,rewind,walkTo,
      setRelaxed(value){if(relaxed===Boolean(value))return;relaxed=Boolean(value);if(relaxed)assisted=true;canUndo=false;output();},
      undo(){return relaxed && canUndo && rewind(history.length-2);},
      exportSave(){return JSON.stringify({format:'zork-web-v1',replay:JSON.parse(vm.exportSave()),relaxed,assisted,canUndo});}
    });
  }
  globalThis.ZorkGame=Object.freeze({start:(onTurn,options)=>create(onTurn,options),importSave:(text,onTurn)=>create(onTurn,{},unpack(text))});
})();
