/**
 * 文旅地图图谱数据：
 * 节点五类（城市/博物馆/景点/文物/主题）+ 人物；关系七类；
 * 城市带真实经纬度；STORY_LINKS 是城市之间动态的故事线（文物 journey / 运河 / 回归 / 对话）。
 */
export type NodeType = "city" | "museum" | "spot" | "relic" | "theme" | "figure";
export type RelType = "located" | "houses" | "belongs" | "route" | "theme" | "origin" | "person";

export interface AtlasNode {
  id: string;
  type: NodeType;
  name: string;
  city?: string;
  desc: string;
  /** 动态城市节点的经纬度（真实地图落点） */
  lng?: number;
  lat?: number;
}
export interface AtlasEdge {
  from: string;
  to: string;
  rel: RelType;
  label: string;
}

export const REL_META: Record<RelType, { label: string; color: string }> = {
  located: { label: "所在", color: "#8b96ad" },
  houses: { label: "馆藏", color: "#2b4c9b" },
  belongs: { label: "归属", color: "#a8863f" },
  route: { label: "同线", color: "#4f7d70" },
  theme: { label: "主题呼应", color: "#b05cae" },
  origin: { label: "出处流散", color: "#b3543f" },
  person: { label: "人物", color: "#6b5ca8" },
};

export const TYPE_META: Record<NodeType, { label: string }> = {
  city: { label: "城市" },
  museum: { label: "博物馆" },
  spot: { label: "景点" },
  relic: { label: "文物" },
  theme: { label: "主题" },
  figure: { label: "人物" },
};

export interface CityInfo {
  id: string;
  name: string;
  lng: number;
  lat: number;
  seal: string;
  cls: string;
  tagline: string;
  season: string;
}

export const CITIES: CityInfo[] = [
  {
    id: "beijing",
    name: "北京",
    lng: 116.4,
    lat: 39.9,
    seal: "京",
    cls: "city-beijing",
    tagline: "中轴线是骨架，胡同是烟火",
    season: "十月末–十一月 · 银杏与红墙",
  },
  {
    id: "xian",
    name: "西安",
    lng: 108.94,
    lat: 34.34,
    seal: "秦",
    cls: "city-xian",
    tagline: "十三朝古都，一座城半部中国史",
    season: "三–四月 · 雁塔晨钟与城墙花",
  },
  {
    id: "suzhou",
    name: "苏州",
    lng: 120.58,
    lat: 31.3,
    seal: "蘇",
    cls: "city-suzhou",
    tagline: "白墙黛瓦，水陆并行的写意",
    season: "十月–十一月 · 桂花与微凉",
  },
  {
    id: "changsha",
    name: "长沙",
    lng: 112.94,
    lat: 28.23,
    seal: "湘",
    cls: "city-changsha",
    tagline: "星城：汉代宇宙与湘江烟火",
    season: "十月–十一月 · 岳麓红叶",
  },
  {
    id: "shanghai",
    name: "上海",
    lng: 121.47,
    lat: 31.23,
    seal: "滬",
    cls: "city-shanghai",
    tagline: "海派：天际线与水湾的对望",
    season: "三–五月 · 海棠与江风",
  },
];

/** 城市之间的动态故事线：from===to 表示原地脉冲（如回归） */
export interface StoryLink {
  id: string;
  from: string;
  to: string;
  title: string;
  story: string;
  kind: "relic" | "route" | "idea" | "home";
  year?: string;
}

export const STORY_LINKS: StoryLink[] = [
  {
    id: "s-siyang",
    from: "changsha",
    to: "beijing",
    title: "四羊方尊 · 北上之路",
    story: "1938 年出土于湖南宁乡，战火中拆运北上，如今安放在中国国家博物馆。一件尊走了两千年。",
    kind: "relic",
    year: "1938",
  },
  {
    id: "s-dake",
    from: "xian",
    to: "shanghai",
    title: "大克鼎 · 从岐山到黄浦江",
    story: "清末出土于陕西扶风，经收藏家潘祖荫辗转保管，今为上海博物馆镇馆之宝。28 行铭文如新刻。",
    kind: "relic",
    year: "1890",
  },
  {
    id: "s-canal-1",
    from: "beijing",
    to: "suzhou",
    title: "南北大运河 · 一线贯通",
    story: "一条水道把江南的米、丝与评弹运到京都。盘门的水波，至今还顺着运河的流向。",
    kind: "route",
  },
  {
    id: "s-canal-2",
    from: "suzhou",
    to: "shanghai",
    title: "运河入沪 · 青浦水巷",
    story: "大运河水经苏州、过青浦而入上海——运河的尾闾，最终流进海里。",
    kind: "route",
  },
  {
    id: "s-shouz",
    from: "beijing",
    to: "beijing",
    title: "兽首 · 回家",
    story: "圆明园鼠首兔首铜首 1860 年后流散海外，经回购与捐赠，2013 年终于回到国家博物馆。",
    kind: "home",
    year: "2013",
  },
  {
    id: "s-dialog",
    from: "xian",
    to: "beijing",
    title: "两馆对话 · 唐宝与宫藏",
    story: "陕历博的大唐遗宝与故宫的明清宫藏，隔着千年对望：一座是丝路的长安，一座是宫阙的北京。",
    kind: "idea",
  },
];

export const ATLAS_NODES: AtlasNode[] = [
  // ===== 城市 =====
  { id: "beijing", type: "city", name: "北京", desc: "六百年宫阙与胡同烟火并存的首都，中轴线是它的骨架。" },
  { id: "xian", type: "city", name: "西安", desc: "十三朝古都，周秦汉唐的奢侈品与城墙骑行同在。" },
  { id: "suzhou", type: "city", name: "苏州", desc: "白墙黛瓦、水陆并行，园林与博物馆共享一种写意。" },
  { id: "changsha", type: "city", name: "长沙", desc: "星城：马王堆的汉代宇宙与湘江的烟火气。" },
  { id: "shanghai", type: "city", name: "上海", desc: "海派之城：万国建筑与天际线、艺术滨江线对话。" },
  // ===== 博物馆 =====
  {
    id: "gugong",
    type: "museum",
    name: "故宫博物院",
    city: "北京",
    desc: "明清皇家宫殿，世界现存最大木质古建筑群。",
  },
  {
    id: "guobo",
    type: "museum",
    name: "国家博物馆",
    city: "北京",
    desc: "以「古代中国」为时间主轴的文明通史馆。",
  },
  {
    id: "shanli",
    type: "museum",
    name: "陕西历史博物馆",
    city: "西安",
    desc: "周秦汉唐文物宇宙，何家村窖藏是它的奢侈品柜。",
  },
  {
    id: "subo",
    type: "museum",
    name: "苏州博物馆",
    city: "苏州",
    desc: "贝聿铭的中而新：建筑本身就是展品。",
  },
  {
    id: "xiangbo",
    type: "museum",
    name: "湖南博物院",
    city: "长沙",
    desc: "马王堆汉墓宇宙：身体、服饰与汉代想象力。",
  },
  {
    id: "shangbo",
    type: "museum",
    name: "上海博物馆",
    city: "上海",
    desc: "青铜、书画、陶瓷三馆皆世界级收藏。",
  },
  // ===== 景点 · 北京 =====
  { id: "jingshan", type: "spot", name: "景山万春亭", city: "北京", desc: "俯瞰故宫全景的公认日落机位。" },
  { id: "tiantan", type: "spot", name: "天坛", city: "北京", desc: "祈年殿与古柏林，中轴线上的祭天序列。" },
  { id: "shichahai", type: "spot", name: "什刹海胡同", city: "北京", desc: "胡同 citywalk 与烟袋斜街夜景。" },
  { id: "art798", type: "spot", name: "798 艺术区", city: "北京", desc: "工业改造的当代艺术聚落。" },
  {
    id: "yiheyuan",
    type: "spot",
    name: "颐和园",
    city: "北京",
    desc: "昆明湖与万寿山，皇家园林的半壁江山。",
  },
  {
    id: "yonghegong",
    type: "spot",
    name: "雍和宫",
    city: "北京",
    desc: "香火极盛的藏传佛教宫殿，雍正的潜龙之地。",
  },
  { id: "qianmen", type: "spot", name: "前门·大栅栏", city: "北京", desc: "老商业街区，老字号与戏楼并存。" },
  {
    id: "guozijian",
    type: "spot",
    name: "国子监",
    city: "北京",
    desc: "元明清最高学府，琉璃牌坊与古柏参天。",
  },
  // ===== 景点 · 西安 =====
  {
    id: "bingmayong",
    type: "spot",
    name: "秦始皇帝陵博物院",
    city: "西安",
    desc: "兵马俑体量极大，建议整天并请讲解。",
  },
  {
    id: "chengqiang",
    type: "spot",
    name: "西安城墙",
    city: "西安",
    desc: "傍晚骑行一圈 13.7 公里的古都墙顶。",
  },
  { id: "dayanta", type: "spot", name: "大雁塔·不夜城", city: "西安", desc: "唐风夜景与喷泉，人多但值。" },
  { id: "huimin", type: "spot", name: "回民街早市", city: "西安", desc: "肉夹馍、胡辣汤、冰峰的市井早晨。" },
  { id: "belltower", type: "spot", name: "钟鼓楼", city: "西安", desc: "晨钟暮鼓的中点， citywalk 的起点。" },
  { id: "yongning", type: "spot", name: "永宁门", city: "西安", desc: "南门瓮城，入城仪式与灯影。" },
  {
    id: "daminggong",
    type: "spot",
    name: "大明宫国家遗址公园",
    city: "西安",
    desc: "唐代长安的大明宫，遗址上的含元殿想象。",
  },
  // ===== 景点 · 苏州 =====
  { id: "zhuozheng", type: "spot", name: "拙政园", city: "苏州", desc: "早场人少，听园史胜过拍照。" },
  { id: "pingjiang", type: "spot", name: "平江路", city: "苏州", desc: "水陆并行街坊，评弹声里的一段慢。" },
  { id: "huqiu", type: "spot", name: "虎丘", city: "苏州", desc: "斜塔与剑池，姑苏的老传说。" },
  { id: "shuangta", type: "spot", name: "双塔市集", city: "苏州", desc: "市井改造菜场里的苏式面。" },
  { id: "liuyuan", type: "spot", name: "留园", city: "苏州", desc: "四大名园之一，冠云峰与曲线走廊。" },
  { id: "shantang", type: "spot", name: "山塘街", city: "苏州", desc: "七里山塘，姑苏古城的北水道。" },
  { id: "panmen", type: "spot", name: "盘门", city: "苏州", desc: "水陆并列古城门，大运河的苏州段。" },
  // ===== 景点 · 长沙 =====
  { id: "juzizhou", type: "spot", name: "橘子洲", city: "长沙", desc: "湘江中的沙洲，傍晚焰火与伟人雕像。" },
  { id: "yuelu", type: "spot", name: "岳麓山·爱晚亭", city: "长沙", desc: "岳麓书院与红叶季的山水洲城。" },
  { id: "taiping", type: "spot", name: "太平老街", city: "长沙", desc: "星城烟火，茶颜悦色浓度最高。" },
  { id: "tianxin", type: "spot", name: "天心阁", city: "长沙", desc: "长沙仅存的古城墙楼，星城地标。" },
  {
    id: "xiangjiang",
    type: "spot",
    name: "湘江风光带",
    city: "长沙",
    desc: "江风、焰火与橘子洲对望的夜游线。",
  },
  // ===== 景点 · 上海 =====
  { id: "waitan", type: "spot", name: "外滩·陆家嘴", city: "上海", desc: "万国建筑与天际线的一对望。" },
  { id: "yuyuan", type: "spot", name: "豫园·城隍庙", city: "上海", desc: "江南园林与九曲桥的旧城记忆。" },
  {
    id: "suzhouhe",
    type: "spot",
    name: "苏州河步道",
    city: "上海",
    desc: "四行仓库到外白渡桥的工业记忆线。",
  },
  { id: "m50", type: "spot", name: "M50·西岸", city: "上海", desc: "当代艺术的滨江线。" },
  { id: "longhua", type: "spot", name: "龙华寺", city: "上海", desc: "上海最古老的古刹，桃花处的晚钟。" },
  { id: "wukang", type: "spot", name: "武康路", city: "上海", desc: "梧桐区的花园洋房与武康大楼。" },
  // ===== 文物 =====
  { id: "qingming", type: "relic", name: "清明上河图", desc: "北宋汴京的市井纪录片，五米长卷。" },
  { id: "qianli", type: "relic", name: "千里江山图", desc: "王希孟 18 岁的青绿山水，一寸千里。" },
  { id: "jinou", type: "relic", name: "金瓯永固杯", desc: "乾隆元旦明窗开笔的金杯，江山永固。" },
  { id: "houmuwu", type: "relic", name: "后母戊鼎", desc: "迄今出土最重青铜器，832.84 公斤。" },
  { id: "siyang", type: "relic", name: "四羊方尊", desc: "出土于湖南宁乡的商代青铜极致。" },
  { id: "shouz", type: "relic", name: "圆明园兽首", desc: "鼠首兔首铜首，流散海外后回归的宫园记忆。" },
  { id: "naomaobei", type: "relic", name: "镶金兽首玛瑙杯", desc: "丝路来通杯在长安的华丽转身。" },
  { id: "wuma", type: "relic", name: "舞马衔杯银壶", desc: "盛唐舞马祝寿的绝响，留在银壶上。" },
  { id: "xiangnang", type: "relic", name: "葡萄花鸟纹银香囊", desc: "陀螺仪常平环，唐代随身空气管理。" },
  { id: "sancai", type: "relic", name: "三彩载乐骆驼", desc: "驼背上的乐队，丝路流动的盛唐。" },
  { id: "mise", type: "relic", name: "秘色瓷莲花碗", desc: "千年秘色之谜的实物答案。" },
  { id: "baochuang", type: "relic", name: "真珠舍利宝幢", desc: "数万颗珍珠嵌出的宋代须弥山。" },
  { id: "suyi", type: "relic", name: "素纱襌衣", desc: "49 克，两千年前轻纱的实物证据。" },
  { id: "bohua", type: "relic", name: "T 形帛画", desc: "汉代人用一幅画解释天上人间地下。" },
  { id: "dakeding", type: "relic", name: "大克鼎", desc: "西周青铜教科书，28 行铭文如新刻。" },
  { id: "shangyang", type: "relic", name: "商鞅方升", desc: "战国秦的标准量器，统一度量的凭证。" },
  // ===== 主题 =====
  { id: "shangzhou", type: "theme", name: "商周青铜", desc: "礼器与铭文，三代之重。" },
  { id: "tang", type: "theme", name: "大唐气象", desc: "丝路上的长安，世界的唐。" },
  { id: "han", type: "theme", name: "大汉想象", desc: "帛画与漆器里的汉代宇宙观。" },
  { id: "jiangnan", type: "theme", name: "江南文人美学", desc: "白墙黛瓦、园林与秘色瓷。" },
  { id: "palace", type: "theme", name: "宫廷秩序", desc: "中轴线的庄严与红墙内的日常。" },
  { id: "silkroad", type: "theme", name: "丝路交流", desc: "驼铃与来通杯，东西互照。" },
  { id: "mawangdui", type: "theme", name: "马王堆汉墓", desc: "两千一百年前的身体宇宙。" },
  { id: "citywalk", type: "theme", name: "城市漫步", desc: "胡同、平江路与市集的烟火不断线。" },
  { id: "canal", type: "theme", name: "大运河", desc: "南北水线：米、丝与曲调的移动。" },
  { id: "chu", type: "theme", name: "楚辞骚境", desc: "沅澧之间的巫鬼想象与香草美人。" },
  { id: "industry", type: "theme", name: "工业遗产", desc: "厂房变艺术区：798、M50 与苏州河。" },
  // ===== 人物 =====
  { id: "pei", type: "figure", name: "贝聿铭", desc: "苏州出生，贝聿铭把江南的白与光带进了苏博。" },
  { id: "xuanzang", type: "figure", name: "玄奘", desc: "取经十七年，在长安译经，大雁塔为他而建。" },
  { id: "quyuan", type: "figure", name: "屈原", desc: "上下求索的诗人，楚辞的开山。" },
  { id: "zhangze", type: "figure", name: "张择端", desc: "一个画家画出了汴京的一天。" },
];

export const ATLAS_EDGES: AtlasEdge[] = [
  // ===== 所在（城市 → 馆/景点）=====
  { from: "beijing", to: "gugong", rel: "located", label: "宫城在北京" },
  { from: "beijing", to: "guobo", rel: "located", label: "国博在北京" },
  { from: "beijing", to: "jingshan", rel: "located", label: "景山在北京" },
  { from: "beijing", to: "tiantan", rel: "located", label: "天坛在北京" },
  { from: "beijing", to: "shichahai", rel: "located", label: "胡同在北京" },
  { from: "beijing", to: "art798", rel: "located", label: "798 在北京" },
  { from: "beijing", to: "yiheyuan", rel: "located", label: "颐和园在北京" },
  { from: "beijing", to: "yonghegong", rel: "located", label: "雍和宫在北京" },
  { from: "beijing", to: "qianmen", rel: "located", label: "前门在北京" },
  { from: "beijing", to: "guozijian", rel: "located", label: "国子监在北京" },
  { from: "xian", to: "shanli", rel: "located", label: "陕历博在西安" },
  { from: "xian", to: "bingmayong", rel: "located", label: "兵马俑在西安" },
  { from: "xian", to: "chengqiang", rel: "located", label: "城墙在西安" },
  { from: "xian", to: "dayanta", rel: "located", label: "大雁塔在西安" },
  { from: "xian", to: "huimin", rel: "located", label: "早市在西安" },
  { from: "xian", to: "belltower", rel: "located", label: "钟鼓楼在西安" },
  { from: "xian", to: "yongning", rel: "located", label: "永宁门在西安" },
  { from: "xian", to: "daminggong", rel: "located", label: "大明宫在西安" },
  { from: "suzhou", to: "subo", rel: "located", label: "苏博在苏州" },
  { from: "suzhou", to: "zhuozheng", rel: "located", label: "拙政园在苏州" },
  { from: "suzhou", to: "pingjiang", rel: "located", label: "平江路在苏州" },
  { from: "suzhou", to: "huqiu", rel: "located", label: "虎丘在苏州" },
  { from: "suzhou", to: "shuangta", rel: "located", label: "双塔在苏州" },
  { from: "suzhou", to: "liuyuan", rel: "located", label: "留园在苏州" },
  { from: "suzhou", to: "shantang", rel: "located", label: "山塘街在苏州" },
  { from: "suzhou", to: "panmen", rel: "located", label: "盘门在苏州" },
  { from: "changsha", to: "xiangbo", rel: "located", label: "湘博在长沙" },
  { from: "changsha", to: "juzizhou", rel: "located", label: "橘子洲在长沙" },
  { from: "changsha", to: "yuelu", rel: "located", label: "岳麓山在长沙" },
  { from: "changsha", to: "taiping", rel: "located", label: "老街在长沙" },
  { from: "changsha", to: "tianxin", rel: "located", label: "天心阁在长沙" },
  { from: "changsha", to: "xiangjiang", rel: "located", label: "湘江在长沙" },
  { from: "shanghai", to: "shangbo", rel: "located", label: "上博在上海" },
  { from: "shanghai", to: "waitan", rel: "located", label: "外滩在上海" },
  { from: "shanghai", to: "yuyuan", rel: "located", label: "豫园在上海" },
  { from: "shanghai", to: "suzhouhe", rel: "located", label: "苏州河在上海" },
  { from: "shanghai", to: "m50", rel: "located", label: "西岸在上海" },
  { from: "shanghai", to: "longhua", rel: "located", label: "龙华寺在上海" },
  { from: "shanghai", to: "wukang", rel: "located", label: "武康路在上海" },
  // ===== 馆藏 =====
  { from: "gugong", to: "qingming", rel: "houses", label: "故宫藏《清明上河图》" },
  { from: "gugong", to: "qianli", rel: "houses", label: "故宫藏《千里江山图》" },
  { from: "gugong", to: "jinou", rel: "houses", label: "故宫藏金瓯永固杯" },
  { from: "guobo", to: "houmuwu", rel: "houses", label: "国博藏后母戊鼎" },
  { from: "guobo", to: "siyang", rel: "houses", label: "国博藏四羊方尊" },
  { from: "guobo", to: "shouz", rel: "houses", label: "国博藏圆明园兽首" },
  { from: "shanli", to: "naomaobei", rel: "houses", label: "陕历博藏玛瑙杯" },
  { from: "shanli", to: "wuma", rel: "houses", label: "陕历博藏舞马银壶" },
  { from: "shanli", to: "xiangnang", rel: "houses", label: "陕历博藏银香囊" },
  { from: "shanli", to: "sancai", rel: "houses", label: "陕历博藏三彩载乐驼" },
  { from: "subo", to: "mise", rel: "houses", label: "苏博藏秘色瓷碗" },
  { from: "subo", to: "baochuang", rel: "houses", label: "苏博藏宝幢" },
  { from: "xiangbo", to: "suyi", rel: "houses", label: "湘博藏素纱襌衣" },
  { from: "xiangbo", to: "bohua", rel: "houses", label: "湘博藏 T 形帛画" },
  { from: "shangbo", to: "dakeding", rel: "houses", label: "上博藏大克鼎" },
  { from: "shangbo", to: "shangyang", rel: "houses", label: "上博藏商鞅方升" },
  // ===== 归属（文物/馆 → 主题）=====
  { from: "houmuwu", to: "shangzhou", rel: "belongs", label: "商周青铜重器" },
  { from: "siyang", to: "shangzhou", rel: "belongs", label: "商周青铜重器" },
  { from: "dakeding", to: "shangzhou", rel: "belongs", label: "西周青铜教科书" },
  { from: "naomaobei", to: "tang", rel: "belongs", label: "盛唐奢侈品" },
  { from: "wuma", to: "tang", rel: "belongs", label: "盛唐庆典记忆" },
  { from: "xiangnang", to: "tang", rel: "belongs", label: "唐代工艺巅峰" },
  { from: "sancai", to: "tang", rel: "belongs", label: "丝路流动之美" },
  { from: "jinou", to: "palace", rel: "belongs", label: "宫廷仪式之器" },
  { from: "qianli", to: "palace", rel: "belongs", label: "宣和画院入禁中" },
  { from: "shouz", to: "palace", rel: "belongs", label: "宫园流散的记忆" },
  { from: "shangyang", to: "palace", rel: "belongs", label: "秦制一度，帝国之基" },
  { from: "suyi", to: "han", rel: "belongs", label: "汉代织造天花板" },
  { from: "suyi", to: "mawangdui", rel: "belongs", label: "马王堆出土" },
  { from: "bohua", to: "han", rel: "belongs", label: "汉代宇宙观" },
  { from: "bohua", to: "mawangdui", rel: "belongs", label: "马王堆出土" },
  { from: "mise", to: "jiangnan", rel: "belongs", label: "越窑秘色" },
  { from: "baochuang", to: "jiangnan", rel: "belongs", label: "吴门佛艺" },
  { from: "qingming", to: "citywalk", rel: "belongs", label: "千年前的市井漫步" },
  // ===== 主题呼应 =====
  { from: "guobo", to: "shangzhou", rel: "theme", label: "通史馆的青铜厅" },
  { from: "shangbo", to: "shangzhou", rel: "theme", label: "青铜馆世界级" },
  { from: "gugong", to: "palace", rel: "theme", label: "宫城秩序" },
  { from: "shanli", to: "tang", rel: "theme", label: "大唐遗宝馆" },
  { from: "dayanta", to: "tang", rel: "theme", label: "唐风夜游" },
  { from: "xiangbo", to: "han", rel: "theme", label: "汉代宇宙" },
  { from: "xiangbo", to: "mawangdui", rel: "theme", label: "马王堆原址" },
  { from: "subo", to: "jiangnan", rel: "theme", label: "江南写意建筑" },
  { from: "zhuozheng", to: "jiangnan", rel: "theme", label: "园林美学" },
  { from: "liuyuan", to: "jiangnan", rel: "theme", label: "四大名园" },
  { from: "silkroad", to: "shanli", rel: "theme", label: "丝路交汇的长安" },
  { from: "silkroad", to: "naomaobei", rel: "theme", label: "来通杯西来" },
  { from: "silkroad", to: "sancai", rel: "theme", label: "驼铃上的乐队" },
  { from: "citywalk", to: "shichahai", rel: "theme", label: "胡同烟火" },
  { from: "citywalk", to: "pingjiang", rel: "theme", label: "水巷街坊" },
  { from: "citywalk", to: "huimin", rel: "theme", label: "市井味道" },
  { from: "canal", to: "beijing", rel: "theme", label: "大运河北端" },
  { from: "canal", to: "suzhou", rel: "theme", label: "运河穿城" },
  { from: "canal", to: "panmen", rel: "theme", label: "盘门是运河水码頭" },
  { from: "chu", to: "changsha", rel: "theme", label: "楚文化腹地" },
  { from: "industry", to: "art798", rel: "theme", label: "厂房变艺术区" },
  { from: "industry", to: "m50", rel: "theme", label: "纺织厂变当代艺术" },
  { from: "industry", to: "suzhouhe", rel: "theme", label: "苏州河工业记忆" },
  // ===== 同线 =====
  { from: "shanli", to: "bingmayong", rel: "route", label: "秦唐双宝一日线" },
  { from: "shanli", to: "chengqiang", rel: "route", label: "博物馆与墙顶骑行同日" },
  { from: "dayanta", to: "huimin", rel: "route", label: "夜游与早市相接" },
  { from: "chengqiang", to: "dayanta", rel: "route", label: "古城南北呼应" },
  { from: "belltower", to: "huimin", rel: "route", label: "鼓楼步行到回民街" },
  { from: "yongning", to: "dayanta", rel: "route", label: "永宁门与大雁塔同方" },
  { from: "huqiu", to: "zhuozheng", rel: "route", label: "姑苏胜迹一线" },
  { from: "pingjiang", to: "shuangta", rel: "route", label: "老城街坊与市集" },
  { from: "liuyuan", to: "zhuozheng", rel: "route", label: "双园并称" },
  { from: "shantang", to: "panmen", rel: "route", label: "山塘到盘门，古城水线" },
  { from: "juzizhou", to: "yuelu", rel: "route", label: "山水洲城半日" },
  { from: "taiping", to: "juzizhou", rel: "route", label: "星城烟火与江景" },
  { from: "tianxin", to: "taiping", rel: "route", label: "天心阁与老街相邻" },
  { from: "xiangjiang", to: "juzizhou", rel: "route", label: "湘江夜游与焰火" },
  { from: "waitan", to: "yuyuan", rel: "route", label: "上海今与旧" },
  { from: "suzhouhe", to: "m50", rel: "route", label: "苏州河艺术带" },
  { from: "suzhouhe", to: "waitan", rel: "route", label: "苏州河汇入外滩" },
  { from: "jingshan", to: "gugong", rel: "route", label: "万春亭望宫城日落" },
  { from: "gugong", to: "tiantan", rel: "route", label: "中轴线祭天序列" },
  { from: "art798", to: "shichahai", rel: "route", label: "北京文艺双面" },
  { from: "qianmen", to: "shichahai", rel: "route", label: "大栅栏到胡同" },
  { from: "yonghegong", to: "guozijian", rel: "route", label: "雍和宫与国子监一街之隔" },
  // ===== 出处流散 =====
  { from: "siyang", to: "changsha", rel: "origin", label: "出土于湖南宁乡 · 现藏国博" },
  { from: "baochuang", to: "suzhou", rel: "origin", label: "瑞光塔塔心出土" },
  { from: "qingming", to: "beijing", rel: "origin", label: "入藏紫禁城，六百年流转" },
  { from: "dakeding", to: "xian", rel: "origin", label: "出土于陕西扶风 · 现藏上博" },
  { from: "shouz", to: "beijing", rel: "origin", label: "圆明园流散 · 2013 回归" },
  // ===== 人物 =====
  { from: "pei", to: "subo", rel: "person", label: "贝聿铭设计" },
  { from: "pei", to: "suzhou", rel: "person", label: "苏州祖籍" },
  { from: "xuanzang", to: "dayanta", rel: "person", label: "为存经卷而建塔" },
  { from: "xuanzang", to: "silkroad", rel: "person", label: "西行取经归来" },
  { from: "quyuan", to: "chu", rel: "person", label: "楚辞开山" },
  { from: "quyuan", to: "changsha", rel: "person", label: "楚辞与湘地" },
  { from: "zhangze", to: "qingming", rel: "person", label: "绘《清明上河图》" },
];

/** 城市子图：取该城的馆/景点/文物/人物/主题及内部边（可传入合并后的动态数据） */
export function citySubgraph(
  cityId: string,
  nodes: AtlasNode[] = ATLAS_NODES,
  edges: AtlasEdge[] = ATLAS_EDGES
): { nodes: AtlasNode[]; edges: AtlasEdge[] } {
  const ids = new Set<string>([cityId]);
  // city 字段兼容中文名（"北京"）与节点 id（"beijing"/"city-xxx"）
  const nameToId = new Map(nodes.filter((n) => n.type === "city").map((n) => [n.name, n.id]));
  for (const n of nodes) {
    if (n.type !== "city" && (n.city === cityId || nameToId.get(n.city || "") === cityId)) ids.add(n.id);
  }
  // 文物：经由馆藏边归属到该城的博物馆
  for (const e of edges) {
    if (e.rel === "houses" && ids.has(e.from)) ids.add(e.to);
  }
  const subNodes = nodes.filter((n) => ids.has(n.id));
  const subEdges = edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  return { nodes: subNodes, edges: subEdges };
}
