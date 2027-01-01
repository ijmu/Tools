/**
 * 小六壬 · 六爻 | Egern generic，单入口，无网络、无外部依赖。
 * 算法与原组件 xiaoliuren.js / liuyao.js 同源；独立缓存，不调用原组件。
 * 默认每次执行重起六爻；可选按时辰或时长持卦。小六壬始终按本地时钟起课。
 */
// 1900–2100 农历编码表（16 位：闰月月份 + 12 个大小月 + 闰月天数）
const LUNAR_INFO = [
0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,
0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
0x92e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
0x0d520,
];

// 六宫：序 1→6 = 大安 留连 速喜 赤口 小吉 空亡
const PALACES = [
  { name: '大安', wuxing: '木', dir: '东方', num: 1,
    short: '诸事安稳，宜守成',
    brief: '事事昌泰，身不动、物未失。宜守成，不宜躁进。',
    ju: '大安事事昌，求财在坤方。失物去不远，宅舍保安康。行人身未动，病者主无妨。将军回田野，仔细更推详。' },
  { name: '留连', wuxing: '水', dir: '北方', num: 2,
    short: '事有反复，宜缓图',
    brief: '事多拖延，反复难决。变数在暗处，急则更滞。',
    ju: '留连事难成，求谋日未明。官事凡不宜，去者未回程。失物南方见，急讨方称心。更须防口舌，人事且和平。' },
  { name: '速喜', wuxing: '火', dir: '南方', num: 3,
    short: '喜讯将至，快办快成',
    brief: '喜讯将至，立见分晓。时机正在手上，迟则失机。',
    ju: '速喜喜来临，求财向南行。失物申未午，逢人路上寻。官事有福德，病者无祸侵。田宅六畜好，出行有吉音。' },
  { name: '赤口', wuxing: '金', dir: '西方', num: 4,
    short: '口舌是非，谨言慎行',
    brief: '口舌是非，争执官非。言多必失，遇冲突冷处理。',
    ju: '赤口主口舌，官非切宜防。失物速速讨，行人有惊慌。六畜多作怪，病者出西方。更须防咒怨，恐染祸灾殃。' },
  { name: '小吉', wuxing: '木', dir: '东方', num: 5,
    short: '和合顺遂，贵人相助',
    brief: '和合顺意，贵人相助。小事必成，宜结不宜断。',
    ju: '小吉最吉昌，路上好商量。阴人来报喜，失物在坤方。行人即便至，交关甚是强。凡事皆和合，病者叩穹苍。' },
  { name: '空亡', wuxing: '土', dir: '中央', num: 6,
    short: '落空无果，静待时机',
    brief: '音信落空，谋事难成。用力皆虚耗，宜静待时机。',
    ju: '空亡事不祥，阴人多乖张。求财无利益，行人有灾殃。失物寻不见，官事有刑伤。病人逢邪祟，斟酌更周详。' },
];

const MONTH_NAMES = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
const DAY_NAMES = ['初一','初二','初三','初四','初五','初六','初七','初八','初九','初十',
  '十一','十二','十三','十四','十五','十六','十七','十八','十九','二十',
  '廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'];
const ZHI = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
// ---------- 农历换算（1900–2100） ----------
const leapMonth = (y) => LUNAR_INFO[y - 1900] & 0xf;
const leapDays = (y) => (leapMonth(y) ? ((LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0);
const monthDays = (y, m) => ((LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29);
const yearDays = (y) => {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) sum += (LUNAR_INFO[y - 1900] & i) ? 1 : 0;
  return sum + leapDays(y);
};

// 从 LUNAR_INFO 派生的 8 年锚点（1900, 1908, …, 2100），不建立逐日/逐年缓存。
const YEAR8 = [0, 2923, 5846, 8770, 11693, 14617, 17541, 20465, 23388, 26312, 29235, 32158, 35082, 37976, 40899, 43823, 46746, 49670, 52594, 55518, 58441, 61364, 64288, 67211, 70134, 73058];

function solarToLunar(y, m, d) {
  let offset = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
  if (offset < 0) offset = 0;   // 早于农历表起点（1900-01-31）时按起点钳制，避免负日号
  let lo = 0, hi = YEAR8.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (YEAR8[mid] <= offset) lo = mid; else hi = mid;
  }
  offset -= YEAR8[lo];
  let ly = 1900 + lo * 8;
  while (ly <= 2100) {
    const n = yearDays(ly);
    if (!(offset >= n)) break;
    offset -= n; ly++;
  }
  const leap = leapMonth(ly);
  let lm = 1;
  for (; lm <= 12; lm++) {
    for (let pass = 0; pass < 2; pass++) {
      // 正常月 pass0 → 该月的闰月副本 pass1（只在本月之后出现一次）
      if (pass === 1 && lm !== leap) break;
      const isL = pass === 1;
      const dm = isL ? leapDays(ly) : monthDays(ly, lm);
      if (offset < dm) return { year: ly, month: lm, day: offset + 1, isLeap: isL };
      offset -= dm;
    }
  }
  return { year: ly, month: 12, day: offset + 1, isLeap: false };
}

function cast(date, ziRollover) {
  const ziHour = date.getHours() >= 23 || date.getHours() < 1;
  const dayDate = (ziRollover && ziHour) ? new Date(date.getTime() + 3600000) : date;
  const lunar = solarToLunar(dayDate.getFullYear(), dayDate.getMonth() + 1, dayDate.getDate());
  const zhi = Math.floor(((date.getHours() + 1) % 24) / 2);
  const monthIdx = (lunar.month - 1) % 6;
  const dayIdx = (monthIdx + lunar.day - 1) % 6;
  const hourIdx = (dayIdx + zhi) % 6;
  return { lunar, zhi, monthIdx, dayIdx, hourIdx };
}

function nextShichenTime(now) {
  const next = new Date(now.getTime());
  next.setSeconds(0, 0);
  next.setMinutes(0);
  const h = now.getHours();
  const boundary = h % 2 === 1 ? h : h + 1;
  next.setHours(boundary);
  if (next <= now) next.setHours(boundary + 2);
  return next;
}

// 文王卦序：先上卦再下卦。每卦一串，只拆本卦和需要的之卦。
const KING = [
  [1,10,13,25,44,6,33,12],
  [43,58,49,17,28,47,31,45],
  [14,38,30,21,50,64,56,35],
  [34,54,55,51,32,40,62,16],
  [9,61,37,42,57,59,53,20],
  [5,60,63,3,48,29,39,8],
  [26,41,22,27,18,4,52,23],
  [11,19,36,24,46,7,15,2]
];
const BOOK = [null,
  "乾为天|刚健进取|元亨利贞。|运势正盛，如日中天。宜主动进取、担当大事，但忌骄忌满，居高位更须自省，方能长久。|潜龙勿用。|见龙在田，利见大人。|君子终日乾乾，夕惕若，厉无咎。|或跃在渊，无咎。|飞龙在天，利见大人。|亢龙有悔。|见群龙无首，吉。",
  "坤为地|厚德载物|元亨，利牝马之贞。君子有攸往，先迷后得主，利。西南得朋，东北丧朋。安贞吉。|宜柔顺承载、跟随配合，不宜抢先主导。以静制动，以厚德基业，随顺正道则终有所成。|履霜，坚冰至。|直方大，不习无不利。|含章可贞，或从王事，无成有终。|括囊，无咎无誉。|黄裳，元吉。|龙战于野，其血玄黄。|利永贞。",
  "水雷屯|起步维艰|元亨利贞，勿用有攸往，利建侯。|万事开头难，如草木破土。不宜冒进，宜扎根蓄力、寻贤求助，守正待时，终能通达。|磐桓，利居贞，利建侯。|屯如邅如，乘马班如，匪寇婚媾，女子贞不字，十年乃字。|即鹿无虞，惟入于林中，君子几不如舍，往吝。|乘马班如，求婚媾，往吉，无不利。|屯其膏，小贞吉，大贞凶。|乘马班如，泣血涟如。",
  "山水蒙|启蒙求教|亨。匪我求童蒙，童蒙求我。初筮告，再三渎，渎则不告。利贞。|蒙昧待启之象。宜虚心求教、接受指点，忌自作聪明。心诚则灵，一事一问，渎则不告。|发蒙，利用刑人，用说桎梏，以往吝。|包蒙吉，纳妇吉，子克家。|勿用取女，见金夫，不有躬，无攸利。|困蒙，吝。|童蒙，吉。|击蒙，不利为寇，利御寇。",
  "水天需|守时待命|有孚，光亨，贞吉。利涉大川。|时机未到，如云聚待雨。宜安心等待、储备实力，饮食宴乐养精蓄锐，妄动反招险。|需于郊，利用恒，无咎。|需于沙，小有言，终吉。|需于泥，致寇至。|需于血，出自穴。|需于酒食，贞吉。|入于穴，有不速之客三人来，敬之终吉。",
  "天水讼|止争为善|有孚窒惕，中吉，终凶。利见大人，不利涉大川。|有争执官非之象。宜和解退让，争则中途或可小胜，终局必凶。求长辈调停，勿涉险境。|不永所事，小有言，终吉。|不克讼，归而逋，其邑人三百户，无眚。|食旧德，贞厉，终吉，或从王事，无成。|不克讼，复即命，渝，安贞吉。|讼元吉。|或锡之鞶带，终朝三褫之。",
  "地水师|师出有名|贞，丈人吉，无咎。|兴师动众之象。须名正言顺、纪律严明，托老成持重之人主事则吉，用人不当则败。|师出以律，否臧凶。|在师中吉，无咎，王三锡命。|师或舆尸，凶。|师左次，无咎。|田有禽，利执言，无咎，长子帅师，弟子舆尸，贞凶。|大君有命，开国承家，小人勿用。",
  "水地比|亲附团结|吉。原筮，元永贞，无咎。不宁方来，后夫凶。|亲附结盟之象。宜速择善而从、真诚相待，迟疑观望者凶。上下相亲，事可成。|有孚比之，无咎，有孚盈缶，终来有它吉。|比之自内，贞吉。|比之匪人。|外比之，贞吉。|显比，王用三驱，失前禽，邑人不诫，吉。|比之无首，凶。",
  "风天小畜|蓄小待时|亨。密云不雨，自我西郊。|小有积蓄，力量尚微。如密云不雨，事将成未成。宜继续积累、柔顺以行，勿强求大成。|复自道，何其咎，吉。|牵复，吉。|舆说辐，夫妻反目。|有孚，血去惕出，无咎。|有孚挛如，富以其邻。|既雨既处，尚德载，妇贞厉，月几望，君子征凶。",
  "天泽履|慎行履险|履虎尾，不咥人，亨。|如踩虎尾，险中求通。依礼而行、谨慎小心，虽临险境而不受伤，终得亨通。|素履，往无咎。|履道坦坦，幽人贞吉。|眇能视，跛能履，履虎尾，咥人，凶，武人为于大君。|履虎尾，愬愬，终吉。|夬履，贞厉。|视履考祥，其旋元吉。",
  "地天泰|通泰顺遂|小往大来，吉亨。|天地交泰，上下通达。诸事顺遂，小往大来。宜居安思危，持盈保泰，防盛极而衰。|拔茅茹，以其汇，征吉。|包荒，用冯河，不遐遗，朋亡，得尚于中行。|无平不陂，无往不复，艰贞无咎，勿恤其孚，于食有福。|翩翩，不富以其邻，不戒以孚。|帝乙归妹，以祉元吉。|城复于隍，勿用师，自邑告命，贞吝。",
  "天地否|闭塞守拙|否之匪人，不利君子贞，大往小来。|天地不交，闭塞不通。小人道长，君子宜收敛自守，勿强出头。否极自有泰来。|拔茅茹，以其汇，贞吉亨。|包承，小人吉，大人否亨。|包羞。|有命无咎，畴离祉。|休否，大人吉，其亡其亡，系于苞桑。|倾否，先否后喜。",
  "天火同人|和同于人|同人于野，亨。利涉大川，利君子贞。|与人同心之象。宜开诚布公、广结善缘，忌结党营私。同心者众，可涉险成事。|同人于门，无咎。|同人于宗，吝。|伏戎于莽，升其高陵，三岁不兴。|乘其墉，弗克攻，吉。|同人，先号咷而后笑，大师克相遇。|同人于郊，无悔。",
  "火天大有|盛大丰有|元亨。|盛大丰有之象。所获甚丰，宜顺天应人、抑恶扬善，富而能谦，则天佑长吉。|无交害，匪咎，艰则无咎。|大车以载，有攸往，无咎。|公用亨于天子，小人弗克。|匪其彭，无咎。|厥孚交如，威如，吉。|自天祐之，吉无不利。",
  "地山谦|谦受益|亨，君子有终。|谦谦君子之象。有实力而不张扬，卑以自牧，万事亨通，君子善始善终。|谦谦君子，用涉大川，吉。|鸣谦，贞吉。|劳谦，君子有终，吉。|无不利，撝谦。|不富以其邻，利用侵伐，无不利。|鸣谦，利用行师，征邑国。",
  "雷地豫|顺动豫乐|利建侯行师。|顺时而动，安乐和豫。宜顺势建事、鼓舞人心，但忌沉溺逸乐、得意忘形。|鸣豫，凶。|介于石，不终日，贞吉。|盱豫，悔，迟有悔。|由豫，大有得，勿疑，朋盍簪。|贞疾，恒不死。|冥豫，成有渝，无咎。",
  "泽雷随|随时而动|元亨利贞，无咎。|随时随势之象。宜择善而从、灵活应变，守正则无咎。所随非人，则失大得小。|官有渝，贞吉，出门交有功。|系小子，失丈夫。|系丈夫，失小子，随有求得，利居贞。|随有获，贞凶，有孚在道，以明，何咎。|孚于嘉，吉。|拘系之，乃从维之，王用亨于西山。",
  "山风蛊|整饬积弊|元亨，利涉大川。先甲三日，后甲三日。|积弊待治之象。宜大刀阔斧整顿旧弊，先谋后动，反复斟酌，拨乱反正则大亨。|干父之蛊，有子，考无咎，厉终吉。|干母之蛊，不可贞。|干父之蛊，小有悔，无大咎。|裕父之蛊，往见吝。|干父之蛊，用誉。|不事王侯，高尚其事。",
  "地泽临|居上临下|元亨利贞。至于八月有凶。|以上临下，督导渐盛。宜亲临其事、宽严相济。盛势有时，须防八月之衰，早做打算。|咸临，贞吉。|咸临，吉无不利。|甘临，无攸利，既忧之，无咎。|至临，无咎。|知临，大君之宜，吉。|敦临，吉无咎。",
  "风地观|观仰省察|盥而不荐，有孚颙若。|观察瞻仰之象。宜多看少动、审时度势，以诚敬之心观人观己，为人表率。|童观，小人无咎，君子吝。|窥观，利女贞。|观我生，进退。|观国之光，利用宾于王。|观我生，君子无咎。|观其生，君子无咎。",
  "火雷噬嗑|决断除梗|亨。利用狱。|咬合除梗之象。事有梗阻，宜果断处置、明正典刑，去除障碍则亨通。|屦校灭趾，无咎。|噬肤灭鼻，无咎。|噬腊肉，遇毒，小吝，无咎。|噬干胏，得金矢，利艰贞，吉。|噬干肉，得黄金，贞厉，无咎。|何校灭耳，凶。",
  "山火贲|文饰有度|亨。小利有攸往。|文饰修饰之象。小事可为，宜重实质轻浮华。文质彬彬则吉，过度包装终吝。|贲其趾，舍车而徒。|贲其须。|贲如濡如，永贞吉。|贲如皤如，白马翰如，匪寇婚媾。|贲于丘园，束帛戋戋，吝，终吉。|白贲，无咎。",
  "山地剥|剥落防损|不利有攸往。|剥落侵蚀之象。根基受损，不利行动。宜顺势止损、厚待下人，静待一阳来复。|剥床以足，蔑贞凶。|剥床以辨，蔑贞凶。|剥之，无咎。|剥床以肤，凶。|贯鱼，以宫人宠，无不利。|硕果不食，君子得舆，小人剥庐。",
  "地雷复|一阳来复|亨。出入无疾，朋来无咎。反复其道，七日来复，利有攸往。|一阳来复，生机初动。失而复得，去而复返。宜及时改过、顺势重启，七日来复。|不远复，无祗悔，元吉。|休复，吉。|频复，厉无咎。|中行独复。|敦复，无悔。|迷复，凶，有灾眚，用行师，终有大败，以其国君凶，至于十年不克征。",
  "天雷无妄|守正勿妄|元亨利贞。其匪正有眚，不利有攸往。|守正不妄之象。不存非分之想，脚踏实地则吉；动机不正，行必有灾。|无妄，往吉。|不耕获，不菑畬，则利有攸往。|无妄之灾，或系之牛，行人之得，邑人之灾。|可贞，无咎。|无妄之疾，勿药有喜。|无妄，行有眚，无攸利。",
  "山天大畜|厚积大蓄|利贞，不家食吉，利涉大川。|厚积大蓄之象。宜积蓄才德、待时而动，贤能外出施展则吉，可涉大川成大事。|有厉，利已。|舆说輹。|良马逐，利艰贞，曰闲舆卫，利有攸往。|童牛之牿，元吉。|豮豕之牙，吉。|何天之衢，亨。",
  "山雷颐|养正节欲|贞吉。观颐，自求口实。|颐养之象。宜节制饮食言语，自食其力，养正则吉。观其所养，可知其人。|舍尔灵龟，观我朵颐，凶。|颠颐，拂经，于丘颐，征凶。|拂颐，贞凶，十年勿用，无攸利。|颠颐吉，虎视眈眈，其欲逐逐，无咎。|拂经，居贞吉，不可涉大川。|由颐，厉吉，利涉大川。",
  "泽风大过|非常之时|栋桡，利有攸往，亨。|非常之时，栋梁承压。宜行非常之事、独立不惧，但须防过刚而折，刚柔相济。|藉用白茅，无咎。|枯杨生稊，老夫得其女妻，无不利。|栋桡，凶。|栋隆，吉，有它吝。|枯杨生华，老妇得其士夫，无咎无誉。|过涉灭顶，凶，无咎。",
  "坎为水|涉险守心|习坎，有孚，维心亨，行有尚。|重险在前之象。唯以诚信定心、临险不乱，步步为营，行则有功。忌慌乱妄动。|习坎，入于坎窞，凶。|坎有险，求小得。|来之坎坎，险且枕，入于坎窞，勿用。|樽酒簋贰，用缶，纳约自牖，终无咎。|坎不盈，祗既平，无咎。|系用徽纆，寘于丛棘，三岁不得，凶。",
  "离为火|附丽光明|利贞，亨。畜牝牛，吉。|附丽光明之象。宜依附正道、柔顺中正，如日月丽天。外明内柔，则万事亨通。|履错然，敬之无咎。|黄离，元吉。|日昃之离，不鼓缶而歌，则大耋之嗟，凶。|突如其来如，焚如，死如，弃如。|出涕沱若，戚嗟若，吉。|王用出征，有嘉折首，获匪其丑，无咎。",
  "泽山咸|感应相通|亨，利贞，取女吉。|两情相感之象。心意相通，感应而合。宜以诚相感，忌巧言令色。婚恋和合大吉。|咸其拇。|咸其腓，凶，居吉。|咸其股，执其随，往吝。|贞吉悔亡，憧憧往来，朋从尔思。|咸其脢，无悔。|咸其辅颊舌。",
  "雷风恒|恒久不易|亨，无咎，利贞，利有攸往。|恒久不易之象。宜守常持恒、久于其道，忌朝三暮四。恒其德则亨，不恒则羞。|浚恒，贞凶，无攸利。|悔亡。|不恒其德，或承之羞，贞吝。|田无禽。|恒其德，贞，妇人吉，夫子凶。|振恒，凶。",
  "天山遁|退避远害|亨，小利贞。|退避隐遁之象。小人渐长，宜急流勇退、远害全身。退得及时则亨，恋栈则危。|遁尾，厉，勿用有攸往。|执之用黄牛之革，莫之胜说。|系遁，有疾厉，畜臣妾吉。|好遁，君子吉，小人否。|嘉遁，贞吉。|肥遁，无不利。",
  "雷天大壮|壮而守正|利贞。|强壮盛势之象。力大而须守正，忌恃强妄动。如羊触藩，进退两难，唯礼可解。|壮于趾，征凶，有孚。|贞吉。|小人用壮，君子用罔，贞厉，羝羊触藩，羸其角。|贞吉悔亡，藩决不羸，壮于大舆之輹。|丧羊于易，无悔。|羝羊触藩，不能退，不能遂，无攸利，艰则吉。",
  "火地晋|晋升向上|康侯用锡马蕃庶，昼日三接。|晋升前进之象。如日出于地，光明渐盛。宜积极进取、柔顺上行，得上赏识。|晋如，摧如，贞吉，罔孚，裕无咎。|晋如，愁如，贞吉，受兹介福，于其王母。|众允，悔亡。|晋如鼫鼠，贞厉。|悔亡，失得勿恤，往吉，无不利。|晋其角，维用伐邑，厉吉无咎，贞吝。",
  "地火明夷|晦明自保|利艰贞。|光明受损之象。时局昏暗，宜外柔内明、韬光养晦，艰守正道，待时而明。|明夷于飞，垂其翼，君子于行，三日不食，有攸往，主人有言。|明夷，夷于左股，用拯马壮，吉。|明夷于南狩，得其大首，不可疾贞。|入于左腹，获明夷之心，于出门庭。|箕子之明夷，利贞。|不明晦，初登于天，后入于地。",
  "风火家人|齐家正内|利女贞。|齐家正内之象。宜各正其位、言行有物，家道正则天下定。女正位乎内则吉。|闲有家，悔亡。|无攸遂，在中馈，贞吉。|家人嗃嗃，悔厉吉，妇子嘻嘻，终吝。|富家，大吉。|王假有家，勿恤，吉。|有孚威如，终吉。",
  "火泽睽|异中求同|小事吉。|乖离背反之象。意见相左，小事可成，大事难合。宜异中求同、化疑为信。|悔亡，丧马勿逐，自复，见恶人，无咎。|遇主于巷，无咎。|见舆曳，其牛掣，其人天且劓，无初有终。|睽孤，遇元夫，交孚，厉无咎。|悔亡，厥宗噬肤，往何咎。|睽孤，见豕负涂，载鬼一车，先张之弧，后说之弧，匪寇婚媾，往遇雨则吉。",
  "水山蹇|知难而止|利西南，不利东北。利见大人，贞吉。|前路艰难之象。宜知难而止、反身修德，求助贤能。利西南平易，不利东北险阻。|往蹇，来誉。|王臣蹇蹇，匪躬之故。|往蹇来反。|往蹇来连。|大蹇朋来。|往蹇来硕，吉，利见大人。",
  "雷水解|解难舒困|利西南，无所往，其来复吉。有攸往，夙吉。|解除舒缓之象。险难初解，宜速决速行、赦过宥罪。无事宜静，有事宜早。|无咎。|田获三狐，得黄矢，贞吉。|负且乘，致寇至，贞吝。|解而拇，朋至斯孚。|君子维有解，吉，有孚于小人。|公用射隼于高墉之上，获之，无不利。",
  "山泽损|损下益上|有孚，元吉，无咎，可贞，利有攸往。曷之用？二簋可用享。|损下益上之象。宜减损浮费、克制私欲，以诚为本。损所当损，反得其益。|已事遄往，无咎，酌损之。|利贞，征凶，弗损益之。|三人行则损一人，一人行则得其友。|损其疾，使遄有喜，无咎。|或益之十朋之龟，弗克违，元吉。|弗损益之，无咎，贞吉，利有攸往，得臣无家。",
  "风雷益|损上益下|利有攸往，利涉大川。|损上益下之象。施惠于人，人亦益我。宜乘势进取、迁善改过，可涉大川。|利用为大作，元吉，无咎。|或益之十朋之龟，弗克违，永贞吉，王用享于帝，吉。|益之用凶事，无咎，有孚中行，告公用圭。|中行，告公从，利用为依迁国。|有孚惠心，勿问元吉，有孚惠我德。|莫益之，或击之，立心勿恒，凶。",
  "泽天夬|果决去邪|扬于王庭，孚号有厉。告自邑，不利即戎，利有攸往。|果决决断之象。宜公开决去奸邪，光明正大，忌诉诸武力。决而能和，方无后患。|壮于前趾，往不胜为咎。|惕号，莫夜有戎，勿恤。|壮于頄，有凶，君子夬夬，独行遇雨，若濡有愠，无咎。|臀无肤，其行次且，牵羊悔亡，闻言不信。|苋陆夬夬，中行无咎。|无号，终有凶。",
  "天风姤|不期而遇|女壮，勿用取女。|不期而遇之象。阴气初生，偶遇之缘须察其正。女壮勿娶，防微杜渐。|系于金柅，贞吉，有攸往，见凶，羸豕孚蹢躅。|包有鱼，无咎，不利宾。|臀无肤，其行次且，厉，无大咎。|包无鱼，起凶。|以杞包瓜，含章，有陨自天。|姤其角，吝，无咎。",
  "泽地萃|荟萃聚合|亨。王假有庙，利见大人，亨，利贞。用大牲吉，利有攸往。|荟萃聚合之象。人物汇聚，宜以诚聚众、共襄大事，须防聚而生乱，备豫不虞。|有孚不终，乃乱乃萃，若号，一握为笑，勿恤，往无咎。|引吉，无咎，孚乃利用禴。|萃如嗟如，无攸利，往无咎，小吝。|大吉，无咎。|萃有位，无咎，匪孚，元永贞，悔亡。|赍咨涕洟，无咎。",
  "地风升|积小升高|元亨，用见大人，勿恤，南征吉。|积小升高之象。如木生地中，节节向上。宜循序渐进、积小成大，南行则吉。|允升，大吉。|孚乃利用禴，无咎。|升虚邑。|王用亨于岐山，吉无咎。|贞吉，升阶。|冥升，利于不息之贞。",
  "泽水困|处困守正|亨，贞，大人吉，无咎，有言不信。|困顿受制之象。处困守正，致命遂志。言语难信，宜少说多做，静待转机。|臀困于株木，入于幽谷，三岁不觌。|困于酒食，朱绂方来，利用亨祀，征凶，无咎。|困于石，据于蒺藜，入于其宫，不见其妻，凶。|来徐徐，困于金车，吝，有终。|劓刖，困于赤绂，乃徐有说，利用祭祀。|困于葛藟，于臲卼，曰动悔，有悔，征吉。",
  "水风井|养人不穷|改邑不改井，无丧无得，往来井井。汔至，亦未繘井，羸其瓶，凶。|井养不穷之象。宜修德养人、恒守其位。井须淘治，功亏一篑则凶，善始善终。|井泥不食，旧井无禽。|井谷射鲋，瓮敝漏。|井渫不食，为我心恻，可用汲，王明，并受其福。|井甃，无咎。|井洌，寒泉食。|井收勿幕，有孚元吉。",
  "泽火革|顺天革故|巳日乃孚，元亨利贞，悔亡。|变革除旧之象。时机成熟方可革，先取信于人，顺天应人，悔亡而大亨。|巩用黄牛之革。|巳日乃革之，征吉，无咎。|征凶，贞厉，革言三就，有孚。|悔亡，有孚改命，吉。|大人虎变，未占有孚。|君子豹变，小人革面，征凶，居贞吉。",
  "火风鼎|取新成器|元吉，亨。|取新成器之象。革故之后鼎新，宜正位凝命、养贤任能，大吉而亨。|鼎颠趾，利出否，得妾以其子，无咎。|鼎有实，我仇有疾，不我能即，吉。|鼎耳革，其行塞，雉膏不食，方雨亏悔，终吉。|鼎折足，覆公餗，其形渥，凶。|鼎黄耳金铉，利贞。|鼎玉铉，大吉，无不利。",
  "震为雷|临震不惊|亨。震来虩虩，笑言哑哑。震惊百里，不丧匕鬯。|雷震惊惧之象。突发变故，宜临危不乱、处变不惊。惊而不失其守，终得安笑。|震来虩虩，后笑言哑哑，吉。|震来厉，亿丧贝，跻于九陵，勿逐，七日得。|震苏苏，震行无眚。|震遂泥。|震往来厉，亿无丧，有事。|震索索，视矍矍，征凶，震不于其躬，于其邻，无咎，婚媾有言。",
  "艮为山|止其所止|艮其背，不获其身，行其庭，不见其人，无咎。|止其所止之象。宜当止则止、安守本分，心不妄动。时止则止，时行则行。|艮其趾，无咎，利永贞。|艮其腓，不拯其随，其心不快。|艮其限，列其夤，厉薰心。|艮其身，无咎。|艮其辅，言有序，悔亡。|敦艮，吉。",
  "风山渐|循序渐进|女归吉，利贞。|循序渐进之象。如鸿雁渐进，女归待礼。宜按部就班、稳步前行，忌躁进。|鸿渐于干，小子厉，有言，无咎。|鸿渐于磐，饮食衎衎，吉。|鸿渐于陆，夫征不复，妇孕不育，凶，利御寇。|鸿渐于木，或得其桷，无咎。|鸿渐于陵，妇三岁不孕，终莫之胜，吉。|鸿渐于陆，其羽可用为仪，吉。",
  "雷泽归妹|名分须正|征凶，无攸利。|名分未正之象。急于求合，位置不当。征凶无利，宜正名分、守常道。|归妹以娣，跛能履，征吉。|眇能视，利幽人之贞。|归妹以须，反归以娣。|归妹愆期，迟归有时。|帝乙归妹，其君之袂，不如其娣之袂良，月几望，吉。|女承筐无实，士刲羊无血，无攸利。",
  "雷火丰|盛极防衰|亨，王假之，勿忧，宜日中。|丰盛光大之象。如日中天，宜乘盛大有为。盛极必衰，宜日中思昃，早备后路。|遇其配主，虽旬无咎，往有尚。|丰其蔀，日中见斗，往得疑疾，有孚发若，吉。|丰其沛，日中见沬，折其右肱，无咎。|丰其蔀，日中见斗，遇其夷主，吉。|来章，有庆誉，吉。|丰其屋，蔀其家，窥其户，阒其无人，三岁不觌，凶。",
  "火山旅|羁旅守柔|小亨，旅贞吉。|羁旅在外之象。寄人篱下，宜柔顺谦下、随遇而安。小亨而已，忌骄躁生事。|旅琐琐，斯其所取灾。|旅即次，怀其资，得童仆贞。|旅焚其次，丧其童仆，贞厉。|旅于处，得其资斧，我心不快。|射雉一矢亡，终以誉命。|鸟焚其巢，旅人先笑后号咷，丧牛于易，凶。",
  "巽为风|柔顺申命|小亨，利有攸往，利见大人。|柔顺申命之象。宜以柔行令、反复叮咛，谦逊深入则小亨。忌优柔寡断、进退失据。|进退，利武人之贞。|巽在床下，用史巫纷若，吉无咎。|频巽，吝。|悔亡，田获三品。|贞吉悔亡，无不利，无初有终，先庚三日，后庚三日，吉。|巽在床下，丧其资斧，贞凶。",
  "兑为泽|和悦相与|亨，利贞。|和悦相与之象。以诚相悦则吉，以谄相悦则凶。宜朋友讲习、和气生财。|和兑，吉。|孚兑，吉，悔亡。|来兑，凶。|商兑未宁，介疾有喜。|孚于剥，有厉。|引兑。",
  "风水涣|涣散重聚|亨。王假有庙，利涉大川，利贞。|涣散重聚之象。人心离散，宜以诚感格、凝聚人心，乘势济险，涣中有聚。|用拯马壮，吉。|涣奔其机，悔亡。|涣其躬，无悔。|涣其群，元吉，涣有丘，匪夷所思。|涣汗其大号，涣王居，无咎。|涣其血，去逖出，无咎。",
  "水泽节|节制有度|亨。苦节不可贞。|节制有度之象。宜量入为出、制数度议德行。节以甘则吉，节以苦则不可久。|不出户庭，无咎。|不出门庭，凶。|不节若，则嗟若，无咎。|安节，亨。|甘节，吉，往有尚。|苦节，贞凶，悔亡。",
  "风泽中孚|诚信感物|豚鱼吉，利涉大川，利贞。|诚信感物之象。信及豚鱼，至诚动人。宜以信立身、以诚应事，可涉大川。|虞吉，有它不燕。|鸣鹤在阴，其子和之，我有好爵，吾与尔靡之。|得敌，或鼓或罢，或泣或歌。|月几望，马匹亡，无咎。|有孚挛如，无咎。|翰音登于天，贞凶。",
  "雷山小过|小事可过|亨，利贞，可小事，不可大事。飞鸟遗之音，不宜上宜下，大吉。|小事可过之象。宜下不宜上，宜小不宜大。行过乎恭、丧过乎哀，矫枉须防过正。|飞鸟以凶。|过其祖，遇其妣，不及其君，遇其臣，无咎。|弗过防之，从或戕之，凶。|无咎，弗过遇之，往厉必戒，勿用永贞。|密云不雨，自我西郊，公弋取彼在穴。|弗遇过之，飞鸟离之，凶，是谓灾眚。",
  "水火既济|成而防乱|亨小，利贞，初吉终乱。|事已成之象。初吉终乱，成而须防。宜思患豫防、守成持重，勿因成而怠。|曳其轮，濡其尾，无咎。|妇丧其茀，勿逐，七日得。|高宗伐鬼方，三年克之，小人勿用。|繻有衣袽，终日戒。|东邻杀牛，不如西邻之禴祭，实受其福。|濡其首，厉。",
  "火水未济|未成待续|亨，小狐汔济，濡其尾，无攸利。|事未成之象。如小狐渡河濡尾，功败垂成。宜审慎辨物、续力前行，终可有济。|濡其尾，吝。|曳其轮，贞吉。|未济，征凶，利涉大川。|贞吉悔亡，震用伐鬼方，三年有赏于大国。|贞吉无悔，君子之光，有孚，吉。|有孚于饮酒，无咎，濡其首，有孚失是。"
];
function entry(n) {
  const a = BOOK[n].split('|');
  return [a[0], a[1], a[2], a[3], a.slice(4)];
}
const POS_NAME = ["初", "二", "三", "四", "五", "上"];

function coinLine() {
  let s = 0;
  for (let i = 0; i < 3; i++) s += Math.random() < 0.5 ? 2 : 3;
  return s;
}
function isYang(x) { return x === 7 || x === 9; }
function isMoving(x) { return x === 6 || x === 9; }
// 变爻取值：老阴 6→少阳 7，老阳 9→少阴 8，其余不变
function toBian(lines) { return lines.map(function (x) { return x === 6 ? 7 : x === 9 ? 8 : x; }); }

// 乾兑离震巽坎艮坤：从初爻向上取数，阴为 1，阳为 0。
function trigramIndex(lines, i) {
  return (isYang(lines[i]) ? 0 : 4) + (isYang(lines[i+1]) ? 0 : 2) + (isYang(lines[i+2]) ? 0 : 1);
}
function hexNumber(lines) {
  const lo = trigramIndex(lines, 0);
  const up = trigramIndex(lines, 3);
  return KING[up][lo];
}

function lineLabel(pos, yang) {
  const n = yang ? "九" : "六";
  if (pos === 0) return "初" + n;
  if (pos === 5) return "上" + n;
  return n + POS_NAME[pos];
}
function verdict(benN, bianN, moving, bianLines, benLines, ben, bian) {
  const m = moving.length;
  if (m === 0) return { rule: "六爻安静，以本卦卦辞断", lines: [ben[2]] };
  if (m === 1) {
    const i = moving[0];
    return { rule: "一爻动，以动爻爻辞断", lines: [lineLabel(i, isYang(benLines[i])) + "：" + ben[4][i]] };
  }
  if (m === 2) {
    const a = moving[1], b = moving[0];
    return { rule: "二爻动，取两动爻爻辞，上爻为主", lines: [lineLabel(a, isYang(benLines[a])) + "：" + ben[4][a], lineLabel(b, isYang(benLines[b])) + "：" + ben[4][b]] };
  }
  if (m === 3) return { rule: "三爻动，以本卦及之卦卦辞断，本卦为主", lines: ["本卦：" + ben[2], "之卦：" + bian[2]] };
  if (m === 6) {
    if (benN === 1) return { rule: "六爻皆动，乾卦用九", lines: ["用九：" + ben[4][6]] };
    if (benN === 2) return { rule: "六爻皆动，坤卦用六", lines: ["用六：" + ben[4][6]] };
    return { rule: "六爻皆动，以之卦卦辞断", lines: [bian[2]] };
  }
  const still = [];
  for (let i = 0; i < 6; i++) if (moving.indexOf(i) < 0) still.push(i);
  if (m === 5) {
    const i = still[0];
    return { rule: "五爻动，以之卦静爻爻辞断", lines: [lineLabel(i, isYang(bianLines[i])) + "：" + bian[4][i]] };
  }
  const a = still[0], b = still[1];
  return { rule: "四爻动，以之卦两静爻爻辞断，下爻为主", lines: [lineLabel(a, isYang(bianLines[a])) + "：" + bian[4][a], lineLabel(b, isYang(bianLines[b])) + "：" + bian[4][b]] };
}
// 只标主断原辞的显式吉凶，不拿卦名或白话作预测。
export function omenTone(line) {
  const s = String(line || '').replace(/^.*?：/, '').replace(/(?:无|無|不)[吉凶]/g, '');
  const good = s.includes('吉'), bad = s.includes('凶');
  return good && !bad ? '吉' : bad && !good ? '凶' : '平';
}

const KEY = 'liuren-liuyao.cast.v1';
const two = n => String(n).padStart(2, '0');
const timeOf = d => two(d.getHours()) + ':' + two(d.getMinutes());

function draw(ctx, now, boundary) {
  const env = ctx.env || {}, t = now.getTime();
  const pref = String(env.HOLD_HOURS ?? '0').trim().toLowerCase();
  const byWatch = pref === 'shichen';
  const hours = Number(pref);
  const duration = Number.isFinite(hours) && hours > 0 ? Math.max(1, Math.round(hours * 3600000)) : 0;
  const mode = byWatch ? 'shichen' : duration;
  // 默认不读写持卦缓存，也不让另一种持卦策略的旧记录覆盖新设置。
  let saved;
  if (mode) {
    try { saved = ctx.storage.getJSON(KEY); } catch (_) {}
    if (!saved || saved.mode !== mode || !Number.isFinite(saved.t) || saved.t > t ||
        !Array.isArray(saved.v) || saved.v.length !== 6 ||
        !saved.v.every(x => x === 6 || x === 7 || x === 8 || x === 9) ||
        (byWatch ? nextShichenTime(new Date(saved.t)).getTime() !== boundary : t >= saved.t + duration)) {
      saved = null;
    }
  }
  if (!saved) {
    saved = { t, v: Array.from({length: 6}, coinLine), mode };
    if (mode) {
      try { ctx.storage.setJSON(KEY, saved); } catch (_) {}
    }
  }
  let next = boundary;
  if (duration) next = Math.min(next, saved.t + duration);
  if (!mode) {
    const raw = String(env.REFRESH_MIN ?? '').trim();
    const mins = raw && Number.isFinite(Number(raw)) && Number(raw) >= 0 ? Number(raw) : 30;
    if (mins) next = Math.min(next, t + Math.max(5, mins) * 60000);
  }
  // 默认子时不换日，23 点与 0 点的月、日宫可能不同，但仍属同一个子时。
  if (now.getHours() === 23 && String(env.ZI_ROLLOVER) !== '1') {
    const midnight = new Date(t);
    midnight.setHours(24, 0, 0, 0);
    next = Math.min(next, midnight.getTime());
  }
  return { lines: saved.v, start: new Date(saved.t), refreshAfter: new Date(next).toISOString() };
}

function readHex(lines) {
  const moving = [];
  for (let i = 0; i < 6; i++) if (isMoving(lines[i])) moving.push(i);
  const after = moving.length ? toBian(lines) : lines;
  const n = hexNumber(lines), m = moving.length ? hexNumber(after) : n;
  const ben = entry(n), bian = n === m ? ben : entry(m);
  const vd = verdict(n, m, moving, after, lines, ben, bian);
  return { ben, bian, moving, vd, tone: omenTone(vd.lines[0]) };
}

const text = (s, size, color, weight = 'regular', maxLines = 1) => ({
  type: 'text', text: s, font: {size, weight}, textColor: color, maxLines, minScale: 0.75
});
const space = () => ({type: 'spacer', flex: 1});
const row = (children, gap = 0, props = {}) => ({type:'stack', direction:'row', alignItems:'center', gap, children, ...props});
const col = (children, gap = 0, props = {}) => ({type:'stack', direction:'column', alignItems:'center', gap, children, ...props});
const block = (width, height, backgroundColor) => row([], 0, {width, height, backgroundColor, borderRadius: 1});

// 原生线条随明暗切换，不加载位图或解码 SVG。金色标动爻，初爻在下。
function figure(lines, w, ink, gold) {
  const h = w / 10, half = w * 0.43, bars = [];
  for (let i = 5; i >= 0; --i) {
    const x = lines[i], color = isMoving(x) ? gold : ink;
    bars.push(isYang(x) ? block(w,h,color) : row([block(half,h,color),block(half,h,color)], w-2*half));
  }
  return col(bars, w * 0.077);
}

function theme(mode, idx, tone) {
  const c = (light,dark) => mode === 'ink' ? dark : mode === 'paper' ? light : {light,dark};
  const palaceColor = (i, opacity = '') => c(
    ['#228653','#1967C0','#BD5A15','#C13441','#7750BA','#63758C'][i] + opacity,
    ['#52D397','#76BAFF','#FFAE69','#FF7C80','#C39AFC','#B6BFCC'][i] + opacity);
  const tint = palaceColor(idx);
  const accent = tone === '吉' ? c('#107855','#7DE1BA') : tone === '凶' ? c('#A23836','#FFA49B') : c('#315D8A','#9DC9FF');
  return { palaceColor, inverse:c('#FFFFFF','#101327'), tint, accent, fg:c('#252331','#F5F4FA'), sub:c('#605D72','#C3BED0'),
    gold:c('#B3670A','#FFBC54'), line:c('#44304E2B','#E5DBFF38'), glass:c('#FFFFFF91','#FFFFFF12'),
    bg:mode === 'paper' ? ['#FBF6EB','#F4EDDD','#EAE2CF'] : mode === 'ink' ? ['#292532','#201D29','#14131A'] :
      [c('#FFF1F0','#2A0E10'),c('#F4F0FF','#140F26'),c('#EEF6FF','#07121F')] };
}

export default async function(ctx) {
  const env = ctx.env || {}, fam = ctx.widgetFamily || 'systemMedium', now = new Date();
  const {lunar, zhi, monthIdx, dayIdx, hourIdx} = cast(now, String(env.ZI_ROLLOVER) === '1');
  const {lines, start, refreshAfter} = draw(ctx, now, nextShichenTime(now).getTime());
  const {ben, bian, moving, vd, tone} = readHex(lines);
  const p = PALACES[hourIdx], watch = ZHI[zhi] + '时';
  const date = (lunar.isLeap ? '闰' : '') + MONTH_NAMES[lunar.month-1] + '月' + DAY_NAMES[lunar.day-1];
  const {palaceColor,inverse,fg,sub,tint,accent,gold,line,glass,bg} = theme(env.THEME, hourIdx, tone);
  const base = { type:'widget', refreshAfter, gap:0 };
  const change = moving.length ? '之' + bian[0] : '六爻安静';
  const motion = moving.length === 1 ? lineLabel(moving[0],isYang(lines[moving[0]])) + '动' :
    moving.length ? '一二三四五六'[moving.length-1] + '爻动' : '静卦';
  const pair = (left,right,h,gap) => row([col(left,gap,{flex:1}),block(1,h,line),col(right,gap,{flex:1})],gap);
  if (fam === 'accessoryInline' || fam === 'accessoryCircular') {
    const s = fam === 'accessoryInline' ? `${watch} ${p.name}  ·  ${ben[0]} ${tone}` : p.name + '·' + ben[0];
    return {...base, children:[{...text(s,12,fg,'semibold'),textAlign:'center',minScale:0.55}]};
  }
  if (fam === 'accessoryRectangular') return {...base, children:[pair(
    [text(p.name,16,tint,'bold'), text(watch,11,sub)],
    [text(ben[0],14,fg,'bold'),text(tone+' · '+motion,10,accent)],32,3)]};

  if (String(env.PLAINBG) === '1') base.backgroundColor = bg[1];
  else base.backgroundGradient = {type:'linear', colors:bg, stops:[0,0.55,1], startPoint:{x:0,y:0}, endPoint:{x:1,y:1}};
  if (fam === 'systemSmall') {
    return {...base, padding:9, children:[space(),pair(
      [text('小六壬',12,fg,'bold'),text(p.name,22,tint,'heavy'),text(watch,11,sub),text(p.wuxing+' · '+p.dir,10,tint)],
      [text('六爻 · '+tone,12,accent,'bold'),text(ben[0],14,fg,'heavy'),text(change,10,sub),text(motion,10,accent)],91,5),space()]};
  }

  const xl = fam === 'systemExtraLarge', large = xl || fam === 'systemLarge';
  const scale = xl ? 1.2 : 1;
  const t = (s,n,c=fg,w='medium',k=1) => text(s,n*scale,c,w,k);
  const symbol = zhi >= 4 && zhi <= 9 ? 'sun.max.fill' : 'moon.stars.fill';
  const headerL = row([{type:'image',src:'sf-symbol:'+symbol,width:13*scale,height:13*scale,color:gold},
    t('小六壬',14,fg,'bold'),space(),t(date,11,sub)],4);
  const stamp = row([t(tone,11,accent,'bold')],0,{padding:[1,4],backgroundColor:glass,borderRadius:5});
  const headerR = row([t('六爻',14,fg,'bold'),stamp,space(),t(timeOf(start),11,sub)],4);
  const heroL = row([t(p.name,large?30:26,tint,'heavy'),col([
    t(watch,13,fg,'semibold'),t(p.wuxing+' · '+p.dir,11,sub)],1,{alignItems:'start'})],8);
  const heroR = row([figure(lines,(large?42:37)*scale,fg,gold),col([
    t(ben[0],ben[0].length > 3 ? 17 : 19,fg,'bold'),t(change,12,accent,'semibold')],2,{alignItems:'start'})],10);
  const rings = row(PALACES.map((v,i) => {
    const active = i === hourIdx, d = (active ? 22 : 19) * scale;
    const style = {width:d,height:d,borderRadius:d/2,backgroundColor:active?tint:palaceColor(i,'24')};
    if (!active) { style.borderWidth = 0.6; style.borderColor = palaceColor(i,'59'); }
    const label = t(v.name,active?9.5:8.5,active?inverse:palaceColor(i),'semibold');
    label.textAlign = 'center';
    return row([label],0,style);
  }),2*scale);
  const hintR = t(ben[1]+' · '+motion,12,accent,'semibold');
  const center = (child,h) => row([space(),child,space()],0,{height:h*scale});
  const pill = (s,n) => row([t(s,n)],0,{padding:[3,8],backgroundColor:glass,borderRadius:20});
  // 单动爻已在卦名下方标注位置，胶囊不重复爻位；多动爻保留主断出处。
  const quote = moving.length === 1 ? vd.lines[0].replace(/^[^：]+：/, '') : vd.lines[0];
  const brief = quote.length > 14 ? quote.slice(0,13)+'…' : quote;
  const left = [headerL,center(rings,40),center(heroL,42),center(pill(p.short,11),28)];
  const right = [headerR,center(heroR,55),center(hintR,27),center(pill(brief,brief.length>12 ? 9.5 : 10.5),28)];
  if (large) {
    const panel = (kids) => col(kids,5,{padding:[9,8],alignItems:'start',backgroundColor:glass,borderRadius:12});
    const poem = String(env.SHOW_MEANING) !== '0';
    const detailL = [row([t('落宫断语',12,tint,'bold'),space(),t('第'+p.num+'宫',10,sub)]), t(p.brief,12,fg,'medium',3)];
    if (poem) detailL.push(t(p.ju,11,sub,'regular',5));
    const detailR = [row([t('占断',12,accent,'bold'),space(),t('金色为动爻',10,sub)]),t(vd.rule,11,sub,'medium',2)];
    for (const s of vd.lines) detailR.push(t(s,12,fg,'medium',vd.lines.length > 1 ? 3 : 5));
    const route = PALACES[monthIdx].name+' › '+PALACES[dayIdx].name+' › '+p.name;
    left[3] = center(pill(route,11),26);
    right[3] = center(pill(moving.length && moving.length <= 3 ? moving.map(i=>lineLabel(i,isYang(lines[i]))).join(' · ') : '第'+hexNumber(lines)+'卦',11),26);
    left.push(panel(detailL));
    right.push(panel(detailR));
    if (xl) right.push(t(ben[3],11,sub,'regular',3));
  }
  const gap = large ? 3 : 0;
  const body = row([col(left,gap,{flex:1}),block(0.7,large?265:122,line),col(right,gap,{flex:1})],large?9:8,{alignItems:large?'start':'center'});
  return {...base,padding:large?[12,12,12,12]:[6,11,6,11],children:[space(),body,space()]};
}
