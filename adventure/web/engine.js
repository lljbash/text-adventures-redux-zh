// Offline Adventure rules. See LICENSE.txt. Numeric identifiers match glorkz.
globalThis.CaveGame = (() => {
  'use strict';
  const D = CaveData, W = CaveWords, E = CaveEvents, V = CaveVerbs;
  const range = n => Array(n).fill(0);
  const ids = W.nouns.map((word,id) => word && id).filter(Boolean);
  const compass = [45,43,46,44,47,48,49,50,29,30];
  const spells = {62:'xyzzy',65:'plugh',71:'plover'};
  const basename = w => w.toLowerCase().slice(0,5);
  function codes(word) { return D.vocab[basename(word)] || []; }
  function typed(word, kind) { return codes(word).find(code => Math.floor(code/1000) === kind) % 1000 || 0; }
  const forced = id => D.cond[id] === 2;
  const rules = id => D.travel[id] || [];
  const first = (loc,motion) => rules(loc).findIndex(r => r.v.includes(motion) || r.v.includes(1));
  const maxHistory = 50000;

  const localExits = new Map();
  function exits(loc) {
    if (!localExits.has(loc)) {
      const local = new Set(rules(loc).flatMap(r => r.v));
      const ordered = [...new Set([...compass, ...local])];
      localExits.set(loc, ordered.filter(m => local.has(m) && !spells[m] && m !== 21)
        .flatMap(motion => (W.motions[motion] || []).map(option => ({...option, motion}))));
    }
    return localExits.get(loc);
  }

  // Geographical commands name a landmark, not necessarily their actual stop:
  // e.g. Y2 from the Hall of Mists lands one room short. Values identify the
  // place the player must recognize; only the native travel table decides where to go.
  const landmarks = {giant:92, view:126, barren:129, debris:11, y2:33, slab:68,
    depression:8, entrance:9, secret:74, bedquilt:65, oriental:97, shell:103, reservoir:113, fork:124};
  function landmark(loc, word) {
    if (word === 'pit') return (loc >= 9 && loc <= 13) || loc === 15 ? 14 : 0; // visible local pit elsewhere
    if (word === 'barren' && loc === 129) return 0; // visible room beyond the sign
    if (word === 'building' && [4,7,8].includes(loc)) return 3; // heads towards the well house
    return landmarks[word] || 0;
  }

  // A conditional row has its own identity even when its destination happens
  // to coincide with another row today. Only unconditional targets can merge.
  function wayKey(loc, motion) {
    const i = first(loc, motion), rule = rules(loc)[i];
    return !rule ? null : rule.c ? `row:${i}` : `target:${rule.d}`;
  }
  // In the dark room, “plover” is also a place name on the ordinary south exit.
  // Only spell-specific travel rows are portals; don't relabel that passage.
  function portal(from, motion) {
    if (!spells[motion]) return null;
    const rule = rules(from)[first(from,motion)];
    return rule?.v.length === 1 && rule.v[0] === motion ? spells[motion] : null;
  }
  function tripWords({from, word, motion, direct}) {
    const used = W.motions[motion].find(w => w.word === word);
    if (!direct || portal(from,motion)) return [used];
    const key = wayKey(from, motion);
    const aliases = exits(from).filter(option => wayKey(from, option.motion) === key);
    return aliases.some(w => w.word === word) ? aliases : [...aliases, used];
  }

  // Same additive generator as the Linux reference build's rand(), with an
  // explicit seed so a portable save replays encounters as well as commands.
  function random(seed) {
    const a = new Uint32Array(344); a[0] = seed || 1;
    for (let i=1;i<31;i++) { const x = (16807*(a[i-1]|0)) % 2147483647; a[i] = x < 0 ? x+2147483647 : x; }
    for (let i=31;i<34;i++) a[i] = a[i-31];
    for (let i=34;i<344;i++) a[i] = a[i-31] + a[i-3];
    let i=0;
    return n => { a[i] = a[(i+313)%344] + a[(i+341)%344]; const x=a[i]>>>1; i=(i+1)%344; return x%n; };
  }

  class Game {
    constructor(seed) {
      this.seed = seed; this.rand = random(seed); this.history = [];
      this.relaxed = false; this.assisted = false; this.undoAt = null;
      this.s = {loc:1,oldloc:0,oldlc2:0,place:range(101),fixed:range(101),prop:range(101),abb:range(141),
        turns:0,tally:0,tally2:0,abbnum:5,detail:0,ended:false,seen:new Set(),learned:{},routes:{},notes:{}};
      this.feedback = []; this.pending = null;
      this.sightings = new Map();
      this.itemNotes = new Map();
      this.seenObjects = new Set(); // Unlike a room snapshot, a handbook discovery survives leaving the room.
      this.steps = [{index:0,command:'出发',turns:0,room:W.title(1)}];
      this.messageIds = [];
      this.heardMessages = new Set(); // Rebuilt by replay, including observations made before a save.
      this.obstacles = new Map();
      this.clueLevels = new Map();
      this.attempts = new Map();
      for (const [id,[p,f]] of Object.entries(D.start)) { this.s.place[id]=p; this.s.fixed[id]=f; }
      for (const id of ids.filter(i=>i>=50)) { this.s.prop[id]=-1; this.s.tally++; }
      E.init(this); this.describe(); E.hints(this); this.observeRoom();
    }
    at(id) { return this.s.place[id]===this.s.loc || this.s.fixed[id]===this.s.loc; }
    held(id) { return this.s.place[id]===-1; }
    here(id) { return this.s.place[id]===this.s.loc || this.held(id); }
    holding() { return ids.filter(i=>i!==21 && i!==22 && this.held(i)).length; }
    liq() { const n=this.s.prop[20]; return [21,0,22][n<0 ? -1-n : n] || 0; }
    liquid(loc) { return (D.cond[loc]&4) ? (D.cond[loc]&2 ? 22 : 21) : 0; }
    dark() { return !(D.cond[this.s.loc]&1) && (!this.here(2) || !this.s.prop[2]); }
    drop(id,loc) { if (id>100) this.s.fixed[id-100]=loc; else this.s.place[id]=loc; }
    carry(id) { this.drop(id,-1); }
    destroy(id) { this.drop(id,0); }
    put(id,loc,p) { this.drop(id,loc); return -1-p; }
    juggle() { /* Native linked-list ordering only; display is sorted by id. */ }
    print(zh,en) { if (zh || en) this.feedback.push([zh||'',en||'']); }
    msg(id) {
      this.messageIds.push(id);
      if (D.messages[id]) { this.heardMessages.add(id); this.print(...D.messages[id]); }
      if (id===8) this.s.learned.plugh=true;
    }
    object(id,state) { const p=D.objects[id]?.[state+1]; if(p) this.print(...p); }
    ask(id,reply) { this.msg(id); this.pending=reply; }
    score() { return E.score(this); }
    die(entry=99) { E.die(this,entry); }
    finish(entry=2) { E.finish(this,entry); }
    arrive(loc) {
      this.unlitArrival = null; // Resurrection or relocation is not a walked route.
      this.s.loc=loc;
      if (loc===120) this.move(21); // Defeating the dragon reconnects both sides through march(null).
      else this.describe();
    }
    describe() {
      const s=this.s, loc=s.loc;
      if (!loc || forced(loc) || this.dark()) return;
      s.seen.add(loc); s.abb[loc]++;
      if (this.unlitArrival?.to === loc) {
        this.rememberTrip(this.unlitArrival);
        this.unlitArrival = null;
      }
      if(loc===11) s.learned.xyzzy=true;
      if(loc===100) s.learned.plover=true;
      if(loc===92) for (const w of ['fee','fie','foe','foo']) s.learned[w]=true;
      for (const i of ids) if(this.at(i) && s.prop[i]<0 && !s.closed) {
        s.prop[i]=(i===62 || i===64) ? 1 : 0; s.tally--;
        if (!this.relaxed && s.tally===s.tally2 && s.tally) s.limit=Math.min(s.limit,35);
      }
    }
    condition(c,probe) {
      if (!c) return true;
      if (c<=100) return probe ? (c===100 ? true : null) : this.rand(100)<c;
      const id=c%100;
      if(c<=300) return this.held(id) || (c>200 && this.at(id));
      return this.s.prop[id]!==Math.floor(c/100)-3;
    }
    // A failed condition falls through to the NEXT distinct encoded rule,
    // even when that row does not list the motion just entered (march/l12).
    resolve(loc,motion,probe=false,travel=null) {
      const table=rules(loc); let i=first(loc,motion);
      if(i<0) return null;
      while(i<table.length) {
        const {c,d}=table[i]; const ok=this.condition(c,probe);
        if(ok===null) return null;
        if(ok) {
          if(d===301) return !this.holding() || (this.holding()===1 && this.held(59)) ? 199-loc : 617;
          if(d===302) { if (!probe) this.drop(59,loc); }
          else if(d===303) {
            const s=this.s;
            if(s.prop[33]===1) {
              if(!probe) { this.object(33,1); s.prop[33]=0; this.destroy(34);this.destroy(134); this.drop(33,D.start[33][0]);this.drop(133,D.start[33][1]); }
              return loc;
            }
            const to=D.start[33][0]+D.start[33][1]-loc;
            if(!probe) {
              if(!s.prop[33]) s.prop[33]=1;
              if(this.held(35)) { this.msg(162);s.prop[32]=1;s.prop[33]=2;this.drop(35,to);s.fixed[35]=-1;s.prop[35]=3;
                if(s.prop[63]<0)s.tally2++;s.oldlc2=to;this.die();return null; }
            }
            return to;
          } else {
            if (travel) travel.loop = d === loc; // A real table exit, not a refusal or a blocked troll.
            return d;
          }
        }
        do {i++;} while(i<table.length && table[i].c===c && table[i].d===d);
      }
      return null;
    }
    expectedStop(loc, motion) {
      let stop = this.resolve(loc, motion, true);
      // Forced rooms narrate an intermediate step; they are not map stops.
      for (let n=0; forced(stop) && n<12; n++) stop = this.resolve(stop, 1, true);
      return stop;
    }
    rememberTrip(trip) {
      this.s.routes[`${trip.from}:${trip.word}:${trip.to}`] = trip;
    }
    move(motion,word,depth=0) {
      if(depth>12) throw new Error('Invalid forced travel chain');
      const s=this.s,loc=s.loc; let d=loc;
      const requested=word; let actual=motion;
      const visibleDeparture = requested && !this.dark() && s.seen.has(loc);
      if(motion===8) {
        const previous=forced(s.oldloc) ? s.oldlc2 : s.oldloc;
        s.oldlc2=s.oldloc;s.oldloc=loc;
        const rule=rules(loc).find(r=>r.d===previous);
        if(previous===loc || !rule) { this.msg(previous===loc ? 91 : 140); actual=0; }
        else actual=rule.v[0];
      } else if(motion===57) { if(s.detail++<3)this.msg(15);s.wzdark=false;s.abb[loc]=0;actual=0; }
      else if(motion===67) { this.msg(loc<8?57:58);actual=0; }
      else if(motion===21) actual=0;
      else { s.oldlc2=s.oldloc;s.oldloc=loc; }
      const predicted=actual ? this.expectedStop(loc,actual) : null;
      const travel = {};
      const way = visibleDeparture && actual ? wayKey(loc,actual) : null;
      if (way) {
        if (!this.attempts.has(loc)) this.attempts.set(loc,new Map());
        this.attempts.get(loc).set(way,null); // Tried, even if darkness conceals the arrival.
      }
      if(actual) {
        d=this.resolve(loc,actual,false,travel);
        if(this.pending || s.ended) return;
        if(d===null) { this.msg(compass.includes(actual)?9:[7,36,37].includes(actual)?10:[11,19].includes(actual)?11:[62,65].includes(actual)?42:actual===17?80:12);d=loc; }
        if(d>500) {this.msg(d-500);d=loc;}
      }
      if(d>0 && d<9 && s.closing) {this.msg(130);d=loc;if(!s.panic)s.clock2=15;s.panic=true;}
      const arrived=E.dwarves(this,d);
      if(s.loc !== loc) this.unlitArrival = null;
      if(arrived==null || s.ended || this.pending) return;
      s.loc=arrived;
      if(forced(arrived)) {
        this.travelClue = CaveHintRules.forForcedRoom(arrived) ?? this.travelClue;
        const text=D.long[arrived];if(text)this.print(...text);
        this.move(1,undefined,depth+1);
      } else if(this.dark() && s.wzdark && this.rand(100)<35) {this.die(90);return;}
      else {
        if(this.held(35))this.msg(141);
        if(arrived===33 && this.rand(100)<25 && !s.closing)this.msg(8);
        this.describe();
      }
      if(visibleDeparture && !s.ended && !this.pending) {
        const key=`${loc}:${requested}`;
        if(s.loc===loc && !travel.loop) {
          const text=this.feedback.find(p=>p[0]);
          s.notes[key]=text ? '上次：'+text[0].split(/[。\n]/)[0] : '上次绕回了原地';
          if (way) this.attempts.get(loc).set(way,s.notes[key]);
        } else {
          if (travel.loop) s.notes[key]='上次绕回了原地';
          else delete s.notes[key];
          const via = motion === 8 ? W.motions[actual]?.[0]?.word : requested;
          const spell = portal(loc,actual);
          if (actual && via && (!spell || s.learned[spell])) {
            const trip = {from:loc,to:s.loc,word:via,motion:actual,direct:predicted===s.loc};
            if (this.dark()) this.unlitArrival = trip;
            else this.rememberTrip(trip);
          }
        }
      }
    }
    // All inputs, including replies and save replay, use the same turn boundary.
    command(input) {
      if(typeof input!=='string' || !/^[a-z0-9?]+(?: [a-z0-9?]+)?$/i.test(input) || input.length>50 || this.s.ended) return false;
      input=input.toLowerCase();
      if(this.pending && !['y','n','yes','no'].includes(input))return false;
      // A question and all its replies belong to the action that raised it.
      if (!this.pending) this.undoAt = this.history.length;
      const s=this.s; this.history.push(input);this.feedback=[];this.messageIds=[];
      const wasReply=!!this.pending, startedInLight=!this.dark();
      this.travelClue=null;
      if(this.pending) {
        const reply=this.pending;this.pending=null;reply(input[0]==='y');
        if(!this.pending && !s.ended && !this.inHint) E.hints(this);
        if(!this.pending)this.inHint=false;
      } else if(input==='instructions' && !s.turns) {
        s.hinted[3]=true;s.limit=1000;this.msg(1);
      } else {
        s.turns++;s.obj=0;
        if(!E.tick(this)) this.dispatch(input);
        if(!this.pending && !s.ended) {E.hints(this);this.inHint=!!this.pending;}
      }
      this.observeRoom();
      if (!wasReply && !this.dark() && !s.ended) {
        const clue = (startedInLight && CaveHintRules.applicable(this,this.travelClue) && this.travelClue) ||
          CaveHintRules.match(this,this.messageIds,input);
        if (clue) this.obstacles.set(s.loc, clue);
      }
      this.steps.push({index:this.history.length,command:input,turns:s.turns,
        room:this.dark() || !s.seen.has(s.loc) ? '黑暗中' : W.title(s.loc)});
      return true;
    }
    dispatch(input) {
      let [a,b='']=input.split(' ');const s=this.s;
      if(a==='wait')a='nothing';
      if(a==='go' || (a==='enter' && b && !['stream','water'].includes(b))) {a=b;b='';}
      if(a==='enter' && b) {this.msg(this.liquid(s.loc)===21?70:43);return;}
      if(['water','oil'].includes(a) && ['plant','door'].includes(b)) {b=a;a='pour';}
      let verb=typed(a,2),motion=typed(a,0),obj=typed(b,1),word=b;
      if(motion && !verb) {if(spells[motion] && !s.learned[spells[motion]]){this.msg(42);return;} this.move(motion,W.motions[motion]?.find(x=>x.word===a)?.word || W.motions[motion]?.[0]?.word);return;}
      if(!verb && typed(a,1) && typed(b,2)) {verb=typed(b,2);obj=typed(a,1);word=a;}
      if(!verb) {this.msg(typed(a,3) || 60);return;}
      if(verb===3 && b && (spells[typed(b,0)] || typed(b,2)===25)) {this.dispatch(b);return;}
      if(verb===25 && !s.learned[a]) {this.msg(42);return;}
      if(verb===18 || verb===24) {
        if(verb===24){s.scorng=true;const n=this.score();s.scorng=false;this.print(`如果现在退出，你将获得 ${n} 分，满分为 ${s.mxscor} 分。`,`If you were to quit now, you would score ${n} out of a possible ${s.mxscor}.`);}
        this.ask(verb===18?22:143,yes=>{this.msg(54);if(yes){s.gaveup=true;this.finish();}});return;
      }
      if(verb===20 && !b){const bag=this.entities(true);this.msg(bag.length?99:98);for(const item of bag)this.object(item.id,-1);return;}
      if(verb===26){s.abbnum=10000;s.detail=3;this.msg(156);return;}
      if(verb===5){this.msg(54);return;}
      if(verb===7 || verb===8) obj=obj||2;
      if(verb===14 && !b && this.here(19))obj=19;
      if(obj===5 && !this.here(5) && this.here(6))obj=6;
      if(obj===24 && !this.at(24) && this.at(25))obj=25;
      if(obj===33 && !this.at(33) && this.at(34))obj=34;
      if(obj && !this.at(obj) && !this.here(obj) && !(obj===17 && this.dwarfHere()) &&
          !(obj===18 && s.knfloc===s.loc) && !(obj===this.liq() && this.here(20)) && obj!==this.liquid(s.loc) && ![19,20].includes(verb)) {
        this.print(`这里没有${word}。`,`I see no ${word} here.`);return;
      }
      if(obj===18 && s.knfloc===s.loc){s.knfloc=-1;this.msg(116);return;}
      s.obj=obj;V.perform(this,verb,obj,verb===25?a:word);
    }
    dwarfHere() {return this.s.dflag>=2 && this.s.dloc.slice(1,6).includes(this.s.loc);}
    entities(bag) {
      const s=this.s, loc=s.loc, list=[];const dark=this.dark();
      for(const id of ids) {
        const bottled=this.liq()===id && this.here(20), liquid=id===21 || id===22;
        if(bag ? !this.held(id) : (this.held(id) && !liquid)) continue;
        if(!bag && (dark ? (id!==2 || !this.here(2)) : !(this.at(id) || (liquid && this.liquid(loc)===id) ||
          (bottled && this.at(20)) || (id===17 && this.dwarfHere()) || (id===18 && s.knfloc===loc))))continue;
        if(!bag && id===7 && this.held(50))continue;
        let p=s.prop[id];if(p<0)p=-1-p;
        if(id===7 && loc===s.fixed[7])p=1;
        const name=(!bag && liquid && this.liquid(loc)===id ? (id===21?'水':'油') : null) ||
          D.objects[id]?.[0]?.[0]?.replace(/^\*/,'').split('（')[0] || ({17:'矮人',18:'飞刀',35:'洞熊'}[id]) || W.nouns[id];
        let text=bag ? D.objects[id]?.[0] : D.objects[id]?.[1+p];
        // Silent fixed objects are named in the room prose. Do not expose
        // an invisible alteration (e.g. troll double) as a second creature.
        if(!bag && id===25 && !s.prop[id])continue;
        if(!bag && s.closed && s.prop[id]<0)text=null;
        if(!bag && id===34){if(text)list.push({id,name:'深壑',word:'chasm',text});continue;}
        list.push({id,name,word:W.nouns[id],text:text||['','']});
      }
      return list;
    }
    choices(id) {
      if(this.pending || this.s.ended || id===34)return [];
      const choices=V.choices(this,id).map(n=>W.verbs[n]?.[0]).filter(Boolean).map(v=>({...v,command:`${v.word} ${W.nouns[id]}`}));
      // Preserve the direct affordances of the opening; each still executes a native command.
      const add=(verb,noun) => choices.push({...W.verbs[verb][0],command:`${W.verbs[verb][0].word} ${noun}`});
      if(id===1 && this.at(3)) for(const v of choices.filter(v=>v.word==='open'||v.word==='lock'))v.command=`${v.word} grate`;
      if(id===20 && this.liq()===21)add(15,'water');
      if((id===21 || id===22) && this.here(20) && !this.liq())add(22,'bottle');
      if(id===3 && this.s.prop[3])choices.push(W.motions[this.s.loc===8?19:11][0]);
      return choices;
    }
    routeGroups(from) {
      const groups = new Map();
      for (const trip of Object.values(this.s.routes)) {
        if (from !== undefined && trip.from !== from) continue;
        const spell = portal(trip.from, trip.motion);
        const key = `${trip.from}:${trip.to}:${trip.direct}:${spell || ''}`;
        if (!groups.has(key)) groups.set(key, {from:trip.from, to:trip.to, chance:!trip.direct, spell, trips:[], words:new Map()});
        const group = groups.get(key);
        group.trips.push(trip);
        for (const {word,label} of tripWords(trip)) {
          const place = landmark(trip.from,word);
          if (!place || this.s.seen.has(place)) group.words.set(word,label);
        }
      }
      return [...groups.values()];
    }
    // Capture what was visible at a turn boundary. Inspecting a remote room
    // must not observe offscreen changes (or depend on the UI having rendered).
    observeRoom() {
      const {loc, seen, ended, fixed} = this.s;
      const dark = this.dark();
      if (!ended && dark) this.heardMessages.add(16); // view() presents this warning as the room description.
      const visible = !ended && seen.has(loc) && !dark;
      const ground = visible ? this.entities(false) : [];
      const visibleIds = new Set(ground.map(item => item.id));
      // A pirate, a lost life or a drop in darkness doesn't tell us where a
      // missing possession ended up. Only a new sighting can put it on the map.
      for (const note of this.itemNotes.values()) {
        if (note.held && !this.held(note.id)) Object.assign(note,{held:false,roomId:null});
        if (visible && note.roomId===loc && !visibleIds.has(note.id)) note.absent=true;
      }
      const record = ({id,name,word}, held) => this.itemNotes.set(id,{id,name,word,held,
        roomId:held ? null : loc,absent:false});
      for (const item of this.entities(true)) if (![21,22].includes(item.id)) record(item,true);
      if (!visible) return;
      for (const id of visibleIds) this.seenObjects.add(id);
      const items = [], features = [];
      for (const {id,name,word} of ground) {
        // A thrown knife vanishes on touch; liquids and the chasm are scenery,
        // even without a fixed location. A shattered vase is now just pottery.
        if (id === 58 && this.s.prop[id] === 2) {
          features.push({name:'碎瓷片', word:'shards'});
          if (this.itemNotes.has(id)) Object.assign(this.itemNotes.get(id),{roomId:loc,absent:true});
        } else if (fixed[id] || [18,21,22,34].includes(id)) {
          features.push({name,word});
          if (id>=50 || id===35) record({id,name,word},false);
        } else {
          items.push({name,word}); record({id,name,word},false);
        }
      }
      this.sightings.set(loc, {items, features});
    }
    notebook() {
      const current = !this.dark() && !this.s.ended ? this.s.loc : null;
      return Array.from(this.itemNotes.values(), n => ({...n,
        room:n.roomId ? W.title(n.roomId) : '', here:!!current && n.roomId===current && !n.absent}));
    }
    timeline() { return this.steps; }
    rewind(index) {
      if (!Number.isInteger(index) || index===this.steps.at(-1).index || !this.steps.some(step=>step.index===index)) return null;
      const previous = replay(this.seed,this.history.slice(0,index),3);
      previous.markBranch();
      return previous;
    }
    markBranch() {
      this.history.push('@branch'); this.assisted=true; this.undoAt=null;
    }
    walkOptions() {return CaveGuide.options(this);}
    walkTo(id) {return CaveGuide.walk(this,id);}
    hint() {
      const id=this.obstacles.get(this.s.loc);
      if (!id || this.pending || this.s.ended || this.dark() || !CaveHintRules.applicable(this,id)) return null;
      return this.article(id);
    }
    articles(query='') {
      const words = query.normalize('NFKC').toLowerCase().split(/[\s，、,。？！?!/]+/).filter(Boolean);
      // Search the index, not the answers: an unrevealed clue must not be a synonym.
      return Object.entries(CaveHandbook).filter(([id, {title, aliases}]) =>
        CaveHintRules.discovered(this, id) && words.every(w => (title+' '+aliases).toLowerCase().includes(w))
      ).map(([id, {title}]) => ({id, title}));
    }
    article(id) {
      if (!CaveHintRules.discovered(this, id)) return null;
      const {title, intro='', lines} = CaveHandbook[id];
      return {id, title, intro, itemId:CaveHintRules.itemId(id), total:lines.length,
        lines:lines.slice(0, this.clueLevels.get(id) || 0)};
    }
    revealHint() { return this.revealArticle(this.hint()?.id); }
    revealArticle(id) {
      const page=this.article(id);
      if (!page || page.lines.length>=page.total) return false;
      this.history.push('@clue:'+id); this.clueLevels.set(id,page.lines.length+1);
      this.assisted=true;
      return true;
    }
    roomNotes(loc) {
      const seenWays = new Set(), attempts = this.attempts.get(loc);
      const untried = [], triedBlocked = [];
      for (const {motion,label,word} of exits(loc)) {
        // A named shortcut is not a clue to an unexplored passage. Ordinary
        // aliases (north, down, etc.) still count, even on the same rule row.
        if (landmark(loc,word)) continue;
        const key = wayKey(loc,motion);
        if (seenWays.has(key)) continue;
        seenWays.add(key);
        if (!attempts?.has(key)) untried.push({label,word});
        else if (attempts.get(key)) triedBlocked.push({label,word,note:attempts.get(key)});
      }
      return {id:loc, title:W.title(loc), ...this.sightings.get(loc), untried, triedBlocked};
    }
    map() {
      const {seen,loc} = this.s;
      return {
        current: !this.dark() && seen.has(loc) ? loc : null,
        nodes: [...seen].map(id => this.roomNotes(id)),
        edges: this.routeGroups().map(({from,to,chance,spell,words}) =>
          ({from, to, chance, ...(spell && {spell}), words:Array.from(words, ([word,label]) => ({word,label}))}))
      };
    }
    travelView() {
      const s=this.s, loc=s.loc, dark=this.dark();
      const options = dark ? compass.flatMap(m => W.motions[m]) : exits(loc);
      const all = options.filter(x => !landmark(loc,x.word)).map(x => ({...x, note:s.notes[`${loc}:${x.word}`]}));
      if (dark) return {known:[], moves:all};
      const known = [];
      for (const {to,chance,words,trips} of this.routeGroups(loc)) {
        // Named shortcuts are added below for their *current* stop, not a stop
        // reached with the same word while a grate or another condition differed.
        const ordinary = [...words].filter(([word]) => !landmark(loc,word));
        if (!ordinary.length) continue;
        const aliases = ordinary.map(([word]) => word);
        const observed = trips.find(t => aliases.includes(t.word) && this.expectedStop(loc,t.motion) === to);
        const via = !chance && !(s.closing && to<9) && (observed?.word || aliases.find(w => this.expectedStop(loc,typed(w,0)) === to));
        known.push({to, title:W.title(to), words:aliases, labels:ordinary.map(([,label]) => label),
          command:chance ? null : (via || aliases[0]), locked:!chance && !via});
      }
      for (const {word,label,motion} of options) {
        if (!s.seen.has(landmark(loc,word))) continue;
        const to = this.expectedStop(loc,motion);
        if (to === loc || !s.seen.has(to) || (s.closing && to<9)) continue;
        let route = known.find(r => r.to === to && r.command && !r.locked);
        if (!route) {
          route = {to,title:W.title(to),words:[],labels:[],command:word,locked:false};
          known.push(route);
        }
        route.words.push(word); route.labels.push(label);
      }
      // A conditional exit can lead somewhere different after a puzzle. Keep the
      // raw motion available even when its previously discovered destination is locked.
      const learned=new Set(known.filter(r=>r.command && !r.locked).flatMap(r=>r.words));
      return {known,moves:all.filter(x=>!learned.has(x.word))};
    }
    setRelaxed(enabled) {
      if (typeof enabled !== 'boolean' || this.relaxed === enabled) return false;
      this.history.push(enabled ? '@relaxed' : '@classic');
      this.relaxed = enabled;
      this.assisted = true; // Returning to classic rules doesn't erase the score label.
      if (!enabled && this.s.limit < 0 && this.s.prop[2] === 1) {
        this.s.prop[2] = 0; // A spent lamp works only while assistance is on.
        this.s.wzdark = this.dark();
      }
      return true;
    }
    undo() {
      if (!this.relaxed || this.undoAt === null) return null;
      // Replaying also restores RNG, observations and closures for pending prompts.
      const previous = replay(this.seed, this.history.slice(0, this.undoAt), 3);
      previous.setRelaxed(true);
      previous.undoAt = null;
      return previous;
    }
    view() {
      const s=this.s,dark=this.dark(),loc=s.loc;
      const tools=[W.motions[8][0],...Object.keys(s.learned).map(word=>({label:'念',word,command:word,note:s.notes[`${loc}:${word}`]})),W.motions[57][0],W.verbs[5][0],W.verbs[24][0],W.verbs[18][0]];
      tools.push({label:'帮助',word:'help',command:'help'},{label:'探险须知',word:'info',command:'info'});
      if(!s.turns && !s.hinted[3])tools.push({label:'原版说明（扣 5 分，加长灯时）',word:'instructions',command:'instructions'});
      if(s.closed)tools.push(W.verbs[23][0]);
      return {loc:dark?null:loc,title:dark?'黑暗中':W.title(loc),subtitle:dark?'Darkness':(D.short[loc]?.[1]||''),
        art:dark?'dark':W.art[loc]||'cave',dark,turns:s.turns,description:dark?D.messages[16]:D.long[loc]||['',''],
        ground:this.entities(false),bag:this.entities(true),tools,...this.travelView(),feedback:this.feedback,
        prompt:!!this.pending,ended:s.ended,score:s.ended?s.finalScore:null,
        relaxed:this.relaxed,assisted:this.assisted,canUndo:this.relaxed && this.undoAt !== null};
    }
    exportSave() {
      if(this.history.length>maxHistory)throw new Error('冒险记录太长，无法导出。');
      const extended = this.history.some(x => x==='@branch' || x.startsWith('@clue:'));
      const save = {format:'bsd-adventure',version:extended ? 3 : this.assisted ? 2 : 1,seed:this.seed,commands:this.history};
      if (this.assisted) save.undoSpent = this.undoAt === null;
      return JSON.stringify(save);
    }
  }
  function create(seed=Math.floor(Math.random()*0x7fffffff)+1) {return new Game(seed);}
  function replay(seed, entries, version) {
    const g = create(seed);
    for (const entry of entries) {
      let ok;
      if (version>=2 && (entry==='@relaxed' || entry==='@classic')) ok=g.setRelaxed(entry==='@relaxed');
      else if (version===3 && entry==='@branch') {g.markBranch(); ok=true;}
      else if (version===3 && typeof entry==='string' && entry.startsWith('@clue:')) ok=g.revealArticle(entry.slice(6));
      else ok=g.command(entry);
      if (!ok) throw new Error('存档的行动记录无效');
    }
    return g;
  }
  function importSave(text) {
    if(typeof text!=='string'||text.length>4000000) throw new Error('无效的存档大小');
    const r=JSON.parse(text);
    if(r?.format!=='bsd-adventure'||![1,2,3].includes(r.version)||!Number.isInteger(r.seed)||r.seed<0||r.seed>0xffffffff||!Array.isArray(r.commands)||r.commands.length>maxHistory)throw new Error('无法识别这个存档版本');
    const g = replay(r.seed, r.commands, r.version);
    if (r.version >= 2) {
      if (!g.assisted || typeof r.undoSpent !== 'boolean') throw new Error('无效的辅助模式记录');
      if (r.undoSpent) g.undoAt = null;
    }
    return g;
  }
  return {create,importSave};
})();
