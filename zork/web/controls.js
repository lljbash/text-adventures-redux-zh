// Zork I release 119: read the room's own exit properties and local scenery list.
// No target locations are needed by the interface (especially not in the maze).
(() => {
  'use strict';
  const bytes = Uint8Array.from(atob(globalThis.ZorkStory), c => c.charCodeAt(0));
  const u16 = p => bytes[p] * 256 + bytes[p + 1];
  const table = u16(10) + 62;
  function properties(id) {
    let p = u16(table + (id - 1) * 9 + 7);
    p += 1 + 2 * bytes[p];
    const result = {};
    while (bytes[p]) {
      const len = 1 + (bytes[p] >> 5);
      result[bytes[p] & 31] = bytes.slice(p + 1, p + 1 + len);
      p += len + 1;
    }
    return result;
  }
  const dirWords = ['north','east','west','south','northeast','northwest','southeast','southwest','up','down','in','out','land'];
  const dirLabels = ['北','东','西','南','东北','西北','东南','西南','上','下','进入','出去','靠岸'];
  const directions = dirWords.map((word,i) => ({word,label:dirLabels[i]}));
  // Full parser spellings, not the often truncated 6-byte dictionary words.
  const nouns = Object.fromEntries(`1 forest;6 water;7 hands;9 panel;10 figurine;12 torch;14 lunch;17 match;20 me;23 trident;24 map;26 candles;28 granite wall;29 grating;35 altar;36 axe;41 manual;43 chimney;49 leak;55 rug;56 songbird;57 railing;58 rope;59 rainbow;60 coal;63 yellow button;65 house;68 punctured boat;70 bat;71 prayer;73 path;76 leaflet;77 board;79 pedestal;80 canary;83 bell;84 engravings;88 ladder;91 burned-out lantern;92 painting;94 large bag;96 key;97 coins;98 cliff;99 sack;100 wooden door;101 switch;103 cliffs;105 egg;107 tree;108 basket;109 pump;113 barrow;114 screwdriver;115 broken egg;118 mountain;119 emerald;121 door;124 sailor;126 scarab;131 sand;132 shovel;133 bauble;135 nest;136 gunk;138 bottle;140 skull;142 slag;144 bodies;146 lamp;149 broken canary;150 troll;151 brown button;154 pot;157 leaves;159 air;163 broken lantern;164 thief;165 knife;168 hot bell;169 table;172 grue;177 stairs;179 coffin;180 label;181 timber;183 mirror;185 buoy;186 water;189 ground;190 stone door;192 diamond;195 tube;196 book;197 case;199 cyclops;200 bubble;201 bar;203 basket;204 sceptre;206 skeleton;207 machine;208 boat;210 bolt;211 ghosts;212 red button;213 window;214 bracelet;215 guidebook;217 garlic;219 plastic;222 crack;223 dam;225 blue button;226 river;227 sword;229 trunk;230 mailbox;231 slide;232 rusty knife;233 teeth;234 mirror;236 wrench;237 tool chests;239 wall;240 trap door;242 chalice;243 window;246 stiletto;250 table`.split(';').map(pair => {const i=pair.indexOf(' '); return [pair.slice(0,i),pair.slice(i+1)];}));
  const verbs = `examine:查看;take:拿起;drop:放下;open:打开;close:关上;look in:查看里面;look under:查看下方;read:阅读;move:移动;turn on:点亮;turn off:熄灭;put:放置:in;give:交给:to;throw:投掷:at;enter:进入;get out of:离开;climb:攀爬;tie:系住:to;untie:解开;unlock:开锁:with;lock:上锁:with;turn:转动:with;press:按下;pull:拉;push:推;raise:升起;lower:降下;light:点燃:with;extinguish:熄灭;ring:摇响;wave:挥动;wind:上发条;inflate:充气:with;deflate:放气;fill:装满:with;pour:倒出:on;dig:挖掘:with;rub:擦拭;touch:触碰;kill:攻击:with;break:打破:with;cut:切开:with;burn:烧:with;repair:修补:with;brush:刷:with;eat:吃;drink:喝;listen to:倾听;smell:闻;shake:摇动;cross:穿过;board:登上;wear:穿戴;remove:脱下;squeeze:挤压`.split(';').map(s => {const [word,label,prep]=s.split(':');return {word,label,prep};});
  const byWord = new Map(verbs.map(v=>[v.word,v]));
  const actionsFor = (o,held) => {
    const a = ['examine'];
    if (held) a.push('drop'); else if (o.hasAttribute(17)) a.push('take');
    if (o.hasAttribute(18)||o.hasAttribute(22)) a.push(o.hasAttribute(11)?'close':'open','look in');
    if (o.hasAttribute(16)) a.push('read');
    if (o.hasAttribute(31)) a.push(o.hasAttribute(19)?'turn off':'turn on');
    if (o.hasAttribute(23)) a.push('climb');
    const more={55:'move',57:'examine',58:'untie',63:'press',80:'wind',83:'ring',101:'turn',113:'enter',121:'open',131:'dig',150:'kill',151:'press',157:'move',183:'touch',199:'examine',203:'raise',204:'wave',207:o.hasAttribute(11)?'close':'open',208:'enter',212:'press',225:'press',234:'touch',243:'enter',108:'lower'};
    if(more[o.id] && !['dig','kill','turn'].includes(more[o.id])) a.push(more[o.id]);
    return [...new Set(a)].map(word=>byWord.get(word));
  };
  function view(info,zh) {
    const room=info.roomId, player=info.playerId, props=properties(room), scenery=new Set(props[5] || []);
    const held=[], nearby=[], bagParent=info.object(player).parentId;
    function location(o,visited) {
      if(o.hasAttribute(7) || visited.has(o.id)) return null;
      if(o.parentId===player) return held;
      if(info.dark) return null;
      if(o.parentId===room || scenery.has(o.id)) return nearby;
      const parent=info.object(o.parentId);
      // Transparent, open or surface: contents may be seen. NPCs' concealed
      // inventories must not masquerade as objects the player can pick up.
      if(!parent||parent.hasAttribute(30)||(!parent.hasAttribute(12)&&!parent.hasAttribute(10)&&!parent.hasAttribute(11))) return null;
      visited.add(o.id); return location(parent,visited);
    }
    for(let i=1;i<=info.objectCount;i++) {
      const word=nouns[i]; if(!word)continue;
      const o=info.object(i),group=location(o,new Set()); if(!group)continue;
      group.push({id:i,word,label:zh(o.name),actions:actionsFor(o,group===held)});
    }
    const quick=[{word:'look',label:'环顾四周'},{word:'inventory',label:'清点行囊'},{word:'wait',label:'等待'},{word:'score',label:'查看得分'}];
    if(bagParent===208) quick.push({word:'launch',label:'下水'},{word:'get out of boat',label:'下船'});
    if(room===129||room===2)quick.push({word:'pray',label:'祈祷'});
    // ECHO is a response to what the player can already hear, not a destination.
    if(room===205)quick.push({word:'echo',label:'回应回声'});
    return {nearby,inventory:held,directions:directions.filter((d,i)=>info.dark?i<10:props[31-i]),verbs:[...byWord.values()],quick};
  }
  globalThis.ZorkControls = Object.freeze({view,directions});
})();
