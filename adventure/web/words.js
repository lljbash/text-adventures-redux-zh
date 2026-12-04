// Display words only. Rule numbers and accepted five-letter input come from glorkz.
globalThis.CaveWords = (() => {
  'use strict';
  const motions = {}, verbs = {};
  function index(table, rows) {
    for (const row of rows.trim().split('\n')) {
      const [id, ...tokens] = row.trim().split(/\s+/);
      table[id] = tokens.map(t => { const [word, label] = t.split(':'); return {word, label, command:word}; });
    }
  }
  index(motions, `
2 road:道路 hill:小山
3 enter:进入
4 upstream:往上游
5 downstream:往下游
6 forest:树林
7 forward:向前
8 back:尝试返回
9 valley:山谷
10 stairs:阶梯
11 out:出去 exit:离开
12 building:小屋
13 gully:沟谷
14 stream:沿溪走
15 rock:岩石
16 bed:河床
17 crawl:爬行
18 cobbles:卵石
19 in:向里
20 surface:地面
21 null:留在原地
22 dark:暗处
23 passage:通道 tunnel:隧道
24 low:低处
25 canyon:岩峡
26 awkward:险径
27 giant:巨人厅
28 view:观景处
29 up:向上
30 down:向下
31 pit:小坑
32 outdoors:到户外
33 crack:裂缝
34 steps:石阶
35 dome:穹顶
36 left:向左
37 right:向右
38 hall:大厅
39 jump:跳跃
40 barren:荒室
41 over:越过
42 across:穿过
43 east:向东
44 west:向西
45 north:向北
46 south:向南
47 ne:东北
48 se:东南
49 sw:西南
50 nw:西北
51 debris:碎屑室
52 hole:洞口
53 wall:石壁
54 broken:碎岩
55 y2:Y2
56 climb:攀爬
57 look:仔细观察
58 floor:地板
59 room:石室
60 slit:岩缝
61 slab:石板
62 xyzzy:念咒
63 depression:洼地
64 entrance:入口
65 plugh:念咒
66 secret:隐道
67 cave:洞穴
69 cross:横渡
70 bedquilt:拼布被通道
71 plover:鸻鸟
72 oriental:东方室
73 cavern:洞窟
74 shell:贝壳室
75 reservoir:储水湖
76 office:办公室
77 fork:岔路`);
  index(verbs, `
1 take:拿起
2 drop:放下
3 say:说出
4 open:打开
5 nothing:等一回合
6 lock:锁上
7 light:点亮
8 extinguish:熄灭
9 wave:挥动
10 calm:安抚
11 go:前进
12 attack:攻击
13 pour:倒出
14 eat:吃
15 drink:喝
16 rub:摩擦
17 throw:扔出
18 quit:结束冒险
19 find:寻找
20 inventory:查看行囊
21 feed:喂食
22 fill:装满
23 blast:引爆
24 score:查看分数
25 fee:念咒
26 brief:简述
27 read:阅读
28 break:打破
29 wake:唤醒`);
  const nouns = ('_ keys lamp grate cage rod rod steps bird door pillow snake fissure tablet clam oyster magazine dwarf knife food bottle water oil mirror plant plant stalactite shadow axe drawings pirate dragon chasm troll troll bear message volcano machine batteries carpet').split(' ');
  Object.assign(nouns, Object.fromEntries('gold diamonds silver jewelry coins chest eggs trident vase emerald pyramid pearl rug spices chain'.split(' ').map((w,i)=>[50+i,w])));
  const names = {1:'林间道路',2:'林中小山',3:'砖砌井房',4:'溪水山谷',5:'开阔树林',6:'林间深处',7:'溪床岩缝',8:'栅门外的洼地',9:'栅门下的石室',10:'卵石通道',11:'碎屑室',12:'险峻岩峡',27:'裂隙西岸',28:'低矮通道',29:'南侧石室',30:'西侧石室',34:'乱石堆',37:'小坑边',38:'小坑底',40:'雾厅旁的通道',57:'深坑边缘',59:'雾厅旁的通道',62:'交叉通道',65:'拼布被通道',69:'石室上方的岩峡',70:'通道上方的岩峡',71:'三峡交汇处',72:'低矮石室',74:'隐蔽的东西岩峡',75:'狭窄岩峡',76:'岩峡尽头',77:'高岩峡',78:'堵塞的岩峡',94:'巨大通道北端',104:'斜坡走廊',105:'死胡同',111:'钟乳石顶端',115:'储藏库东北端',116:'储藏库西南端',119:'隐蔽岩峡',120:'隐蔽岩峡',121:'隐蔽岩峡'};
  const art = 'none road hill house valley forest woods streambed depression chamber cobbles debris'.split(' ');
  function title(id) {
    if (names[id]) return names[id];
    const text = (CaveData.short[id] || CaveData.long[id])?.[0] || '洞穴';
    return text.replace(/（[^）]*）/g,'').replace(/^你(?:又)?(?:在|到了?|来到了?|走到了?)/,'').split(/[，。\n]/)[0].replace(/里$/,'');
  }
  return {motions, verbs, nouns, title, art};
})();
