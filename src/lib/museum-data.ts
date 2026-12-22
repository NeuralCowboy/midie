export interface Relic {
  name: string;
  era: string;
  story: string;
  fact: string;
}
export interface MuseumRoute {
  name: string;
  duration: string;
  stops: string[];
}
export interface Museum {
  slug: string;
  name: string;
  city: string;
  intro: string;
  tags: string[];
  highlights: string[];
  relics: Relic[];
  routes: MuseumRoute[];
  tips: string[];
}

export const MUSEUMS: Museum[] = [
  {
    slug: "gugong",
    name: "故宫博物院",
    city: "北京",
    intro:
      "明清两代皇家宫殿，世界上现存规模最大、保存最完整的木质结构古建筑群。六百年宫阙里，藏着中轴线的庄严与红墙内部的温柔日常。",
    tags: ["宫殿建筑", "书画", "皇家历史"],
    highlights: ["太和殿中和殿保和殿三大殿", "珍宝馆与钟表馆", "角楼与筒子河", "武英殿书画馆"],
    relics: [
      {
        name: "《清明上河图》",
        era: "北宋 · 张择端",
        story:
          "一幅五米多的长卷，画满了十二世纪北宋都城汴京的市井烟火：漕船、虹桥、茶坊、轿夫。它不是风景，而是一部用笔触写成的城市纪录片。",
        fact: "故宫书画馆对国宝级书画轮换展出、展期有限，去看之前记得查当期展讯。",
      },
      {
        name: "金瓯永固杯",
        era: "清 · 乾隆",
        story:
          "皇帝每年元旦「明窗开笔」仪式所用酒杯，以金嵌珠，寓意江山永固。它见证的是一种被仪式凝固的时间。",
        fact: "同类现存仅数件，是故宫珍宝馆的人气担当。",
      },
    ],
    routes: [
      { name: "中轴线速览", duration: "2-3 小时", stops: ["午门", "太和殿", "中和殿", "保和殿", "乾清宫", "御花园", "神武门"] },
      { name: "深度半日", duration: "4-5 小时", stops: ["午门", "三大殿", "珍宝馆", "钟表馆", "武英殿书画馆", "角楼外景"] },
    ],
    tips: ["需提前 7 天在官方小程序实名预约，旺季秒空", "周一闭馆（法定节假日除外）", "从午门进、神武门出是经典动线"],
  },
  {
    slug: "guobo",
    name: "中国国家博物馆",
    city: "北京",
    intro:
      "以「古代中国」为时间主轴的文明通史馆。站在后母戊鼎面前，课本里的商周会突然有了重量。",
    tags: ["通史", "青铜器", "国宝"],
    highlights: ["古代中国基本陈列", "复兴大道", "近代中国展"],
    relics: [
      {
        name: "后母戊鼎",
        era: "商代晚期",
        story:
          "迄今出土最重的青铜器，832.84 公斤。鼎耳与鼎足的范铸痕迹，让人想象三千年前工匠的分工与协作——它曾称「司母戊」，后据铭文研究改称。",
        fact: "鼎身饕餮纹下的空白区域，是当年翻范时特意留出的垫片痕迹。",
      },
      {
        name: "四羊方尊",
        era: "商代晚期",
        story:
          "湖南宁乡出土，四只卷角羊肩与尊身浑然一体，把礼器的庄严与生命的温度铸在一起。它曾被炸碎成二十余块，后经修复重获完整。",
        fact: "修复过程动了大量心血，是青铜修复史上的著名案例。",
      },
    ],
    routes: [
      { name: "国宝速览", duration: "2 小时", stops: ["古代中国·商周展厅", "后母戊鼎", "四羊方尊", "复兴大道"] },
      { name: "通史半日", duration: "4 小时", stops: ["古代中国全展线", "陶瓷馆", "书画馆", "近代中国"] },
    ],
    tips: ["免费但需预约，节假日名额紧张", "周一闭馆", "地下一层文创店值得逛"],
  },
  {
    slug: "shanli",
    name: "陕西历史博物馆",
    city: "西安",
    intro:
      "十三朝古都的文物宇宙，周秦汉唐的奢侈品全在这里。「给朕看看唐朝」的赞叹，适合现场听。",
    tags: ["周秦汉唐", "大唐遗宝", "丝路"],
    highlights: ["大通周·秦汉·大唐三展线", "大唐遗宝专题馆（何家村窖藏）", "唐壁画馆"],
    relics: [
      {
        name: "镶金兽首玛瑙杯",
        era: "唐 · 何家村窖藏",
        story:
          "一整块缠丝玛瑙雕成的来通杯，兽首镶嵌金帽。来通是西方酒器形制，沿着丝路来到长安，被唐朝工匠用最贵重的材料重新诠释。",
        fact: "首批禁止出国（境）展览文物，何家村窖藏 1000 件文物中的 C 位。",
      },
      {
        name: "鎏金舞马衔杯纹银壶",
        era: "唐",
        story:
          "壶腹上的舞马衔杯图案，对应唐玄宗生日庆典上训练舞马为皇帝祝寿的记载——安史之乱后，这种盛景成了绝响，只留在银壶上。",
        fact: "造型仿北方游牧皮囊壶，是中原与草原审美合并的样本。",
      },
      {
        name: "葡萄花鸟纹银香囊",
        era: "唐",
        story:
          "内置陀螺仪式常平环，无论香囊如何滚动，香灰永不洒出。唐代贵族的「随身空气管理」，原理与现代航天姿态控制惊人相似。",
        fact: "与何家村窖藏同批出土，法门寺地宫也有类似香囊。",
      },
    ],
    routes: [
      { name: "必看速览", duration: "2-3 小时", stops: ["何家村窖藏大唐遗宝馆", "葡萄花鸟纹银香囊", "镶金兽首玛瑙杯", "古代中国·大唐厅"] },
      { name: "深度全日", duration: "5-6 小时", stops: ["古代中国全展", "大唐遗宝馆", "壁画馆", "文创盖章"] },
    ],
    tips: ["免费票需提前放票时抢约，大唐遗宝馆需另购 30 元展票", "周一闭馆", "请讲解或蹭官方定时公益讲解"],
  },
  {
    slug: "subo",
    name: "苏州博物馆",
    city: "苏州",
    intro:
      "贝聿铭的「中而新、苏而新」：以片石假山与水面把苏州的写意搬进建筑本身。看展之前，先读建筑。",
    tags: ["江南", "建筑", "秘色瓷"],
    highlights: ["贝聿铭封山之作", "片石假山与主庭院", "忠王府古建"],
    relics: [
      {
        name: "秘色瓷莲花碗",
        era: "五代 · 越窑",
        story:
          "碗身如莲花舒展，釉色青绿莹润。「秘色」二字千年成谜，直到法门寺地宫出土物对照，才确认它是越窑进贡秘色瓷的实录。",
        fact: "1956 年苏州塔基出土，苏博镇馆之宝。",
      },
      {
        name: "真珠舍利宝幢",
        era: "北宋",
        story:
          "以檀香木为轴，嵌珍珠数万颗、水晶玛瑙琥珀，八棱九层，是宋代工艺想象的极限——把一座须弥山缩进一件法器。",
        fact: "1978 年瑞光塔被发现藏于塔心，修复历时数年。",
      },
    ],
    routes: [
      { name: "建筑+文物半日", duration: "3 小时", stops: ["主庭院片石假山", "佛教艺术馆", "秘色瓷莲花碗", "吴门书画厅", "忠王府"] },
    ],
    tips: ["预约制，建筑本身就是展品，留足庭院时间", "周一闭馆", "出口文创的文徵明紫藤种子书签是人气款"],
  },
  {
    slug: "xiangbo",
    name: "湖南博物院",
    city: "长沙",
    intro:
      "马王堆汉墓的宇宙：两千一百年前的身体、服饰与想象力，完整躺在这里。辛追夫人、素纱襌衣、T 形帛画，一次看齐。",
    tags: ["马王堆", "汉文化", "湿尸"],
    highlights: ["马王堆汉墓陈列", "辛追夫人", "素纱襌衣", "T 形帛画"],
    relics: [
      {
        name: "素纱襌衣",
        era: "西汉",
        story:
          "整件衣服仅重 49 克，薄若烟雾，是西汉织造技术的天花板。它不是衣服，而是两千年前「轻纱」这个形容词的实物证据。",
        fact: "现存一件完整原件，复制品多次出访展览。",
      },
      {
        name: "T 形帛画",
        era: "西汉",
        story:
          "覆盖内棺的铭旌，从上到下画着天上、人间、地下三层宇宙：日金乌、月蟾蜍、交龙与巨人。汉代人用一幅画解释生死。",
        fact: "色彩两千多年不褪，靠的是朱砂、石青等矿物颜料。",
      },
    ],
    routes: [
      { name: "马王堆主线", duration: "3 小时", stops: ["墓坑原址", "辛追展厅", "素纱襌衣", "T 形帛画", "器物厅"] },
      { name: "湖南文明全览", duration: "5 小时", stops: ["马王堆", "湖南人文荟萃展", "青铜器厅", "文创馆"] },
    ],
    tips: ["免费预约，马王堆展厅是必去", "周一闭馆", "帛画展厅光线暗，注意保护视力也保护文物"],
  },
  {
    slug: "shangbo",
    name: "上海博物馆",
    city: "上海",
    intro:
      "「大而圆」的博物馆之城地标，青铜、书画、陶瓷三馆都是世界级收藏。人民广场的「白方」，藏着半部中国艺术史。",
    tags: ["青铜器", "书画", "陶瓷"],
    highlights: ["青铜馆", "书法馆·绘画馆", "陶瓷馆", "江南造物"],
    relics: [
      {
        name: "大克鼎",
        era: "西周晚期",
        story:
          "西周青铜器的教科书：28 行铭文记述克受周王册命，字口清晰如新刻。鼎是礼器，铭文是三千年前的档案。",
        fact: "与「小克鼎」原为一套，现分藏上海博物馆等地。",
      },
    ],
    routes: [
      { name: "青铜+书画半日", duration: "3-4 小时", stops: ["青铜馆", "大克鼎", "书法馆", "绘画馆", "陶瓷馆"] },
    ],
    tips: ["人民广场馆与东馆（考古博物馆）同期开放，注意区分预约", "周一闭馆（部分馆节假日常规开放，以公告为准）", "青铜馆灯光讲究，适合慢看"],
  },
];

/** 城市规划用的城市点位池 */
export const CITY_SPOTS: Record<string, { name: string; type: string; note: string; museum_slug?: string }[]> = {
  北京: [
    { name: "故宫博物院", type: "museum", note: "中轴线+珍宝馆", museum_slug: "gugong" },
    { name: "景山公园万春亭", type: "spot", note: "俯瞰故宫全景的日落机位" },
    { name: "国家博物馆", type: "museum", note: "后母戊鼎", museum_slug: "guobo" },
    { name: "天坛公园", type: "spot", note: "祈年殿+古柏林晨练人文" },
    { name: "什刹海·胡同", type: "experience", note: "胡同 citywalk+烟袋斜街夜景" },
    { name: "798 艺术区", type: "experience", note: "工业改造当代艺术" },
  ],
  西安: [
    { name: "陕西历史博物馆", type: "museum", note: "何家村窖藏必看", museum_slug: "shanli" },
    { name: "秦始皇帝陵博物院", type: "spot", note: "兵马俑全天，建议请讲解" },
    { name: "西安城墙", type: "experience", note: "傍晚骑行一圈 13.7 公里" },
    { name: "大雁塔·大唐不夜城", type: "spot", note: "夜景+喷泉，人多但值" },
    { name: "回民街·小南门早市", type: "food", note: "肉夹馍、胡辣汤、冰峰" },
  ],
  苏州: [
    { name: "苏州博物馆", type: "museum", note: "贝聿铭建筑本身是展品", museum_slug: "subo" },
    { name: "拙政园", type: "spot", note: "早场人少，听园史" },
    { name: "平江路", type: "experience", note: "水陆并行街坊+评弹" },
    { name: "虎丘", type: "spot", note: "斜塔+剑池" },
    { name: "双塔市集", type: "food", note: "市井改造菜场，苏式面" },
  ],
  长沙: [
    { name: "湖南博物院", type: "museum", note: "马王堆主线", museum_slug: "xiangbo" },
    { name: "橘子洲", type: "spot", note: "傍晚焰火（周末）+伟人雕像" },
    { name: "岳麓山·爱晚亭", type: "spot", note: "岳麓书院+红叶季" },
    { name: "太平老街", type: "food", note: "茶颜悦色浓度最高" },
  ],
  上海: [
    { name: "上海博物馆", type: "museum", note: "青铜+书画", museum_slug: "shangbo" },
    { name: "外滩·陆家嘴", type: "spot", note: "万国建筑 vs 天际线" },
    { name: "豫园·城隍庙", type: "spot", note: "江南园林+九曲桥" },
    { name: "苏州河步道", type: "experience", note: "四行仓库→外白渡桥 citywalk" },
    { name: "M50/西岸", type: "experience", note: "当代艺术滨江线" },
  ],
};

export function getMuseum(slug: string): Museum | undefined {
  return MUSEUMS.find((m) => m.slug === slug);
}
