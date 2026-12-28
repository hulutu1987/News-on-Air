// A presentation group links articles, never their bodies, licenses, votes or
// bylines. Work only on already screened publisher rows from the same edition.
import {keywords} from './rank.mjs'
import {comparableHeadline} from './parse.mjs'
import {primaryPage} from './reading.mjs'

const feedID=/^feed-[a-f0-9]{24}$/
const hour=3600000
const generic=new Set('after years people amid live latest report reports first last next new world breaking international official global state say said government news today cidade agora anos mais para sobre com por das dos the and for has its tells press former death case one two three four five six seven eight nine ten'.split(' '))
// Match concepts in the languages carried by publisher feeds. Other proper
// names, acronyms and model codes pass through without a list of event names.
const tokens=[
  ['departmentstore',/百货(?:商店|公司|店|商场)?|\b(?:department stores?|grands? magasins?|loja de departamentos|grandes almacenes)\b/g],
  ['paris',/巴黎/g],['london',/伦敦|\blondres\b/g],['tokyo',/东京|\btoquio\b/g],['osaka',/大阪/g],
  ['newyork',/纽约|\b(?:new york|nova iorque)\b/g],['berlin',/柏林|\bberlim\b/g],
  ['sydney',/悉尼|雪梨/g],['taipei',/台北/g],['shanghai',/上海/g],
  ['hongkong',/香港|\bhong kong\b/g],['california',/加州|加利福尼亚州?/g],
  ['texas',/得克萨斯州?|德克萨斯州?|德州/g],['florida',/佛罗里达州?/g],
  ['gurdwara',/锡克教?(?:寺庙|寺院|神庙|寺)|\b(?:sikh (?:temple|shrine)|gurdwara)s?\b/g],
  ['church',/教堂|\bchurches\b/g],['mosque',/清真寺|\bmosques\b/g],
  ['synagogue',/犹太会堂|\bsynagogues\b/g],['mall',/商场|购物中心|\bshopping mall\b/g],
  ['tour',/巡演|巡回演出|\btours?\b/g],['hamilton',/咸美顿|汉密尔顿|汉弥尔顿/g],
  ['beijing',/北京|\b(?:pequim|pekin)\b/g],['brasil',/巴西(?!利亚)|\bbrazil(?:ian)?\b/g],
  ['saopaulo',/圣保罗|\bsao paulo\b/g],['brasilia',/巴西利亚/g],['lula',/卢拉/g],
  ['unitedstates',/\b(?:estados unidos|eua)\b/g],['japan',/\b(?:japao|japon)\b/g],
  ['portugal',/葡萄牙/g],['nepal',/尼泊尔/g],['chile',/智利/g],['seoul',/首尔/g],
  ['indonesia',/印度尼西亚|印尼/g],['philippines',/菲律宾/g],['mexico',/墨西哥/g],
  ['syria',/叙利亚|\bsyrian\b/g],['hezbollah',/真主党|\bhezbollah\b/g],['commander',/参谋长|指挥官|司令|\b(?:commanders?|military chief)\b/g],
  ['fed',/美联储|美联准会|联准会|\bfederal reserve\b/g],
  ['interestrate',/\b(?:taxa de juros|juros|rates?)\b/g],['centralbank',/\bbanco central\b/g],
  ['helicopter',/直升机|直升飞机|\bhelicopteros?\b/g],['airport',/机场|\baeroporto\b/g],
  ['plane',/客机|飞机|\b(?:jet|airplane|aviao)\b/g],['airline',/航空公司|\bairlines?\b/g],
  ['railway',/铁路|高铁|\b(?:rail|railway|ferrovia)\b/g],['train',/列车|火车|\btrem\b/g],
  ['apple',/苹果(?=公司|发布|推出|手机|\s*iphone)/g],['tesla',/特斯拉/g],
  ['byd',/比亚迪/g],['google',/谷歌/g],['microsoft',/微软/g],['spacex',/太空探索技术公司/g],
  ['rocket',/火箭|\bfoguete\b/g],['satellite',/卫星|\bsatelite\b/g],['typhoon',/台风/g],
  ['iss',/国际空间站|\binternational space station\b/g],['astronaut',/宇航员|航天员|\b(?:astronaut|cosmonaut)s?\b/g],
  ['pump',/(?:冷却)?泵|\bpumps?\b/g],['battery',/电池|\bbatteries\b/g],['antenna',/天线|\bantennas\b/g],
  ['magnitude',/震级|\bmagnitude\b/g]
]
const actions=[
  ['reopen',/重新开放|恢复营业|重开|\b(?:reopen\w*|reabre\w*|reouverture)\b/],
  ['close',/关门|闭店|停业|关闭|歇业|结业|倒闭|\b(?:clos(?:es?|ed|ing|ure)|shut(?:s|ting|down)?|fech(?:a|ou|amento)|ferme\w*|cierra|cierre)\b/],
  ['open',/开幕|开业|开通|\b(?:opens?|opened|opening|inaugur\w*|abre|abertura)\b/],
  ['launch',/发射|首发|推出|发布|\b(?:launch\w*|unveil\w*|lanc(?:a|ou|amento)|debut\w*)\b/],
  ['delay',/推迟|延后|延期|\b(?:delays?|delayed|postpon\w*|adia\w*)\b/],
  ['cancel',/取消|撤回|\b(?:cancel\w*|withdraws?|called off)\b/],
  ['shooting',/枪击|枪响|枪声|\b(?:shootings?|gunfire|shots fired)\b/],
  ['replace',/拆换|更换|替换|\breplac(?:es?|ed|ing|ements?)\b/],
  ['resign',/辞职|辞任|下台|\b(?:resign\w*|steps? down|stepped down|renuncia\w*|demission\w*)\b/],
  ['appoint',/任命|提名|\b(?:appoint\w*|nominat\w*|nomeia)\b/],
  ['quake',/地震|\b(?:earthquake|quake|terremoto|sismo|seisme)\b/],
  ['crash',/坠毁|坠机|坠落|\b(?:crash\w*|queda|caiu|cai)\b/],
  ['rescue',/获救|营救|救出|\b(?:rescue\w*|resgata\w*)\b/],
  ['flood',/水灾|洪灾|洪水|\b(?:flood\w*|enchente\w*)\b/],
  ['fire',/火灾|起火|大火|\b(?:wildfire\w*|fire|blaze|incendio)\b/],
  ['kill',/打死|身亡|击毙|炸死|死亡|丧生|遇难|\b(?:kills?|killed|killing|dead|morto\w*|mata)\b/],
  ['strike',/空袭|袭击|轰炸|\b(?:airstrikes?|strikes?|attacks?|bombs?|ataque\w*)\b/],
  ['ceasefire',/停火|休战|\b(?:cease[ -]?fire|truce|cessar-fogo)\b/],
  ['arrest',/逮捕|被捕|拘捕|\b(?:arrest\w*|detain\w*|preso|prende)\b/],
  ['release',/获释|释放|\b(?:released|frees?|freed|liberta\w*)\b/],
  ['cut',/降息|下调|削减|\b(?:cuts?|cutting|reduces?|lowers?|corta|reduz)\b/],
  ['raise',/加息|上调|提高|\b(?:raises?|raised|hikes?|eleva)\b/],
  ['hold',/维持|不变|\b(?:holds?|unchanged|steady|mantem)\b/],
  ['approval',/批准|通过法案|\b(?:approv\w*|passes|aprova\w*)\b/],
  ['reject',/否决|驳回|拒绝|\b(?:reject\w*|veto\w*)\b/],
  ['win',/获胜|胜选|夺冠|赢得|\b(?:wins?|won|vence|ganha)\b/]
]
const broad=new Set('china unitedstates israel uk palestine russia iran europe international economic japan market sanctions ai ukraine trump putin gaza lebanon france germany india brasil government president war taiwan'.split(' '))
const weak=new Set('attack arrest death explosion incident case investigation probe rescue commander crash quake earthquake fire flood ceasefire release open close launch russian official when magnitude airport train plane departmentstore interestrate centralbank suspect police trial court'.split(' '))
const regions=new Set('unitedstates china japan russia israel iran ukraine germany india france brasil serbia lebanon uk taiwan nepal chile indonesia philippines mexico portugal cuba pakistan southkorea northkorea iraq egypt iceland syria gaza'.split(' '))
const cities=new Set('paris london tokyo osaka newyork berlin sydney taipei shanghai hongkong beijing saopaulo brasilia seoul kyiv moscow beirut california texas florida'.split(' '))
const venues=new Set(['gurdwara','church','mosque','synagogue','mall'])
const parts=new Set(['pump','battery','antenna'])
const amounts='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
function casualtyCounts(title){
  const counts=new Set()
  // Only count quantities attached to people or casualties. Avoid the
  // last digit of a compound number like "twenty-six" or "十六".
  for(const [,word] of title.matchAll(/(?<![-\w])(?<!(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) )([a-z]+|\d+) (?=people|persons?|injured|hospitali[sz]ed|wounded|hurt|dead|killed)/g)){
    const count=/^\d+$/.test(word)?Number(word):amounts.indexOf(word)
    if(count>=0)counts.add(String(count))
  }
  for(const [,word] of title.matchAll(/(?<![\d十百千万一二三四五六七八九])(\d+|[一二三四五六七八九十])\s*(?=人|名)/g))
    counts.add(/^\d+$/.test(word)?word:String('零一二三四五六七八九十'.indexOf(word)))
  return counts
}
const peripheral=/回应|批评|谴责|引发|后续|最新进展|反应|否认|辟谣|计划|预计|考虑|将于|可能|拟将|或将|传言|\b(?:den(?:ies|ied)|may|could|plans?|proposes?|reaction|reacts?|condemns?|criticizes?|explainer|aftermath|toll rises|reportedly|rumou?rs?|nega|planeja)\b/
const negated=/不会|不再|没有|并未|尚未|未曾|从未|排除|不打算|未(?:关闭|关门|降息|加息|重开)|\b(?:not|never|no longer|rules? out|ruled out|ruling out|nao|nunca|descarta)\b|n['’]t\b/
const shared=(a,b)=>[...a].filter(x=>b.has(x))
const inconsistent=(a,b)=>a.size>0 && b.size>0 && !shared(a,b).length

// A confirmation by a national news service is a separate development
// from the initial announcement, a condemnation or a damage assessment.
// Parse the attributed statement in full, including the direction of the
// attack. Never infer the speaker, city or facility from a related link.
const siteNames=new Map(Object.entries({
  哈瓦那:'havana',贝鲁特:'beirut',敖德萨:'odesa',odessa:'odesa',基辅:'kyiv',kiev:'kyiv',
  莫斯科:'moscow',德黑兰:'tehran',大马士革:'damascus',上海:'shanghai',台北:'taipei',
  特拉维夫:'tel aviv',伊斯兰堡:'islamabad',釜山:'busan',东京:'tokyo'
}))
const facilities=new Map(Object.entries({
  港:'port',港口:'port',海港:'port',harbour:'port',harbor:'port',机场:'airport',
  空军基地:'air base',海军基地:'naval base',军事基地:'military base'
}))
const countries=new Map()
for(const [key,names] of Object.entries({
  cuba:['古共','古巴','cuban'],unitedstates:['美国','美军','美国军队','us','u.s.','united states','american'],
  russia:['俄罗斯','俄军','russian'],ukraine:['乌克兰','乌军','ukrainian'],
  israel:['以色列','以军','israeli'],lebanon:['黎巴嫩','lebanese'],iran:['伊朗','iranian'],
  syria:['叙利亚','syrian'],pakistan:['巴基斯坦','pakistani'],india:['印度','indian'],
  china:['中国','中方','chinese'],japan:['日本','japanese'],taiwan:['台湾','taiwanese']
}))for(const name of [key,...names])countries.set(name,key)
function confirmation(title) {
  if(!/确认|证实|\bconfirm(?:s|ed)?\b/.test(title))return
  const english=/^([a-z. ]+?) (?:state(?:-run)? media|state(?:-run)? newspaper|official news agency) confirm(?:s|ed)? (?:the )?([a-z. ]+?) (?:attacks?|airstrikes?|strikes?) (?:on|against) (?:the )?([a-z ]+?) (port|harbour|harbor|airport|air base|naval base|military base)[.]?$/.exec(title)
  const chinese=/^([\p{Script=Han}]{1,12}?)(?:中央机关报|官媒|官方媒体|国家通讯社)(?:确认|证实)([\p{Script=Han}]{1,12}?)(港口|港|海港|机场|空军基地|海军基地|军事基地)(?:遭到?|受到|被)([\p{Script=Han}]{1,12}?)(?:空袭|袭击|轰炸|打击|攻击)。?$/u.exec(title)
  if(!english&&!chinese)return
  const issuer=countries.get((english||chinese)[1])
  const actor=countries.get(english?english[2]:chinese[4])
  const city=english?english[3]:chinese[2],facility=english?english[4]:chinese[3]
  const site=siteNames.get(city)??(english?city:null)
  const speaker=/official news agency|国家通讯社/.test(title)?'agency':'state-media'
  if(issuer&&actor&&actor!==issuer&&site)return [issuer,speaker,actor,site,facilities.get(facility)??facility].join(':')
}

// Only an identity-checked newsroom with a first-party article may join
// the confirmation group. Keep ordinary platform posts separate.
function eventPublisher(row){
  if(row.kind && row.kind!=='media')return false
  if(row.platform==='Sina'){
    if(row.handle||row.source!=='Sina News')return false
  }else if(row.platform==='Bluesky'){
    if(typeof row.handle!=='string'||!row.handle.startsWith('@')||!Array.isArray(row.related))return false
    const originals=row.related.filter(r=>r?.original===true)
    if(originals.length!==1||originals[0].source!==row.source||originals[0].title!==row.title)return false
  }else return false
  return !!primaryPage({...row,kind:undefined})
}

function describe(row) {
  const {id,review}=row
  if(!feedID.test(id)||row.owner||row.author||row.originalID||row.submittedBy||row.forwardedBy||row.linkShared||row.userID||
    (row.kind&&row.kind!=='media')||row.correction?.verdict==='no'||row.oversight?.correction?.verdict==='no'||review?.sourceStatus!=='matched'||
    review.safety!=='passed'||review.status==='flagged'||typeof row.title!=='string'||!row.title||!row.source||typeof row.url!=='string'||!row.url.startsWith('https://'))return
  const date=Date.parse(row.publishedAt)
  if(!Number.isFinite(date))return
  const title=comparableHeadline(row.title.normalize('NFKC')).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  if(peripheral.test(title)||negated.test(title))return
  const lang=/\p{Script=Han}/u.test(title)?'zh':row.ranking?.language||row.language||'en'
  const statement=confirmation(title)
  if((row.platform||row.handle)&&(!statement||!eventPublisher(row)))return
  if(statement)return {row,lang,date,statement,title}
  // “重新开业” and “re-opening” each contain a second, spurious open
  // match. Keep independent actions, especially delays and cancellations.
  const actionText=title.replace(/重新开业/g,'重新开放').replace(/\bre-open/g,'reopen')
  const events=actions.filter(([,rx])=>rx.test(actionText)).map(([key])=>key)
  let text=title.replace(/中港(?=.{0,8}(?:巡演|巡回演出))/g,'中国香港')
  for(const [word,re] of tokens)text=text.replace(re,' '+word+' ')
  if(/加息|降息/.test(title))text+=' interestrate'
  const terms=keywords(text)
  const names=new Set([...terms].filter(w=>/^[a-z][a-z0-9]+$/.test(w)&&!generic.has(w)))
  const places=new Set([...names].filter(w=>cities.has(w)))
  const areas=new Set([...names].filter(w=>regions.has(w)))
  // Single-letter model names are discarded by the keyword tokenizer.
  const models=new Set([...title.matchAll(/\bmodel[\s-]+([a-z]\d*|\d+[a-z]?)(?![a-z0-9])/g)].map(m=>m[1]))
  const codes=new Set((row.title.normalize('NFKC').match(/(?<![A-Za-z0-9])[A-Z]{3,}(?:[- ]?\d+)?(?![A-Za-z0-9])/g)??[])
    .filter(w=>!['THE','FOR','AND','USA','USD','CEO','PM','FM'].includes(w)))
  const figures=new Set((title.match(/\d+(?:[.,]\d+)?/g)??[]).map(n=>n.replace(',','.')))
  const casualties=events.includes('shooting')?casualtyCounts(title):new Set()
  for(const n of casualties)figures.add(n)
  const refs=new Set([...(row.readingSources??[]),...(row.related??[])].filter(r=>!r.platform&&!r.original&&r.url).map(r=>r.url))
  const completed=/(?:成功|完成|已)(?:拆换|更换|替换)|\b(?:completes?|completed|finished|replaced)\b/.test(title)&&
    !/开始|即将|\b(?:begins?|starts?|will|to complete|to finish)\b/.test(title)
  return {row,lang,date,names,figures,places,areas,models,codes,refs,events,completed,casualties}
}

function matches(a,b){
  if(a.statement||b.statement){
    if(a.statement!==b.statement||Math.abs(a.date-b.date)>hour)return false
    if(a.lang!==b.lang)return true
    // Local syndications may add a short channel credit to the same lead.
    const lead=r=>String(r.summary??'').trim().replace(/^.{1,12} · /u,'')
    const summary=lead(a.row)
    return a.title===b.title && summary.length>=24 && summary===lead(b.row)
  }
  if(a.lang===b.lang||Math.abs(a.date-b.date)>12*hour||inconsistent(a.places,b.places)||
    inconsistent(a.codes,b.codes)||inconsistent(a.models,b.models))return false
  // A shared actor alone does not identify the target of a strike. Allow
  // one headline to omit a region but reject two conflicting locations.
  if(shared(a.areas,b.areas).length<Math.min(a.areas.size,b.areas.size))return false
  // A different figure, stage of a disaster or policy decision can be an update.
  if(a.figures.size&&b.figures.size&&(a.figures.size!==b.figures.size||
    shared(a.figures,b.figures).length!==a.figures.size))return false
  const linked=a.refs.has(b.row.url)||b.refs.has(a.row.url)
  if(a.events.join()!==b.events.join())return false
  const common=shared(a.names,b.names)
  const fact=shared(a.figures,b.figures).length>0
  // For recurring incidents require more than an action and a place.
  // A different venue, touring production, component or stage is separate.
  if(a.events.includes('shooting')&&
    !(shared(a.casualties,b.casualties).length&&common.some(w=>cities.has(w))&&common.some(w=>venues.has(w))))return false
  if(a.names.has('tour')||b.names.has('tour')){
    const subject=common.some(w=>w!=='tour'&&!weak.has(w)&&!broad.has(w)&&!cities.has(w)&&!regions.has(w))
    if(!common.includes('tour')||!common.some(w=>cities.has(w))||!subject)return false
  }
  if(a.events.includes('replace')&&
    !(a.completed&&b.completed&&common.includes('iss')&&common.includes('astronaut')&&common.some(w=>parts.has(w))))return false
  if(linked)return true
  if(!a.events.length)return false
  const anchors=common.filter(w=>!weak.has(w))
  // A casualty count and a single country can recur across unrelated
  // attacks. A reported earthquake magnitude is a stronger numeric signal.
  if(!anchors.some(w=>!broad.has(w))){
    const locations=anchors.filter(w=>regions.has(w))
    if(!fact||locations.length<(a.events.includes('quake')?1:2))return false
  }
  if(!fact&&anchors.every(w=>cities.has(w)||regions.has(w))&&
      !a.events.some(e=>['quake','flood','rescue','crash','fire'].includes(e))&&
      !common.includes('airport'))return false
  if(common.length>=3)return true
  if(common.length===2)return fact||common.every(w=>!broad.has(w)) && Math.abs(a.date-b.date)<=3*hour
  // A shared, specific proper name and the same numerical fact can suffice
  // for e.g. a magnitude and place, but not generic words like "market".
  return fact&&anchors.length===1&&Math.abs(a.date-b.date)<=2*hour
}

export function markEvents(rows) {
  const result=rows.map(({eventID:ignored,...item})=>item)
  const facts=result.map(describe).filter(Boolean).sort((a,b)=>a.row.id.localeCompare(b.row.id))
  const groups=[]
  for(const fact of facts){
    // Require direct evidence with every member. One broad story cannot
    // transitively connect two separate developments.
    const group=groups.find(g=>g.every(other=>matches(fact,other)))
    if(group)group.push(fact)
    else groups.push([fact])
  }
  for(const g of groups)if(g.length>1)for(const {row} of g)row.eventID=g[0].row.id
  return result
}

// Attach only the visible alternatives for this reader. Never use these
// links to replace article text, photo credit or the original publisher.
export function linkEvents(rows) {
  const groups=new Map()
  for(const row of rows)if(row.eventID&&(!row.kind||row.kind==='media')&&row.correction?.verdict!=='no'){
    if(!groups.has(row.eventID))groups.set(row.eventID,[])
    groups.get(row.eventID).push(row)
  }
  for(const entries of groups.values())for(const row of entries){
    const urls=new Set([row.url,...(row.related??[]).map(ref=>ref.url)])
    const other=[]
    const append=({source,title,url,publishedAt,platform,handle})=>{
      if(!urls.has(url)){
        urls.add(url)
        other.push({source,title,url,publishedAt,...(platform&&{platform}),...(handle&&{handle})})
      }
    }
    for(const item of entries)if(item!==row)append(item)
    // Preserve independently attributed syndications of the exact headline.
    // Do not traverse a chain of merely related articles or social posts.
    for(const item of entries)if(item!==row)for(const ref of item.related??[]){
      if(!ref.original&&!ref.platform&&ref.title===item.title&&ref.publishedAt&&ref.url?.startsWith('https://'))append(ref)
    }
    if(other.length)row.related=[...(row.related??[]),...other]
  }
  return rows
}

// A two-hour hold may already contain translations in two slots. Preserve
// the first occurrence and replace only the redundant slot with another
// reviewed, illustrated lead from the other chart. No new photo attribution
// or reading route can be inferred from an event match.
export function groupEdition(stories) {
  const rows=markEvents(stories)
  const key=r=>r.eventID??r.id
  const seen=new Set()
  const reserves=rows.filter(r=>!r.ranking?.home&&r.englishRank&&r.imageURL&&r.review?.safety==='passed'&&
      r.review.sourceStatus==='matched'&&r.review.status!=='flagged'&&r.correction?.verdict!=='no')
    .sort((a,b)=>a.englishRank-b.englishRank)
  const home=new Set(rows.filter(r=>r.ranking?.home).map(key))
  for(const [i,row] of rows.entries()){
    if(!row.ranking?.home)continue
    if(!seen.has(key(row))){ seen.add(key(row)); continue }
    const donor=reserves.find(r=>!home.has(key(r)))
    if(!donor)continue
    home.add(key(donor))
    const j=rows.indexOf(donor)
    rows[i]={...donor,ranking:{...donor.ranking,home:true}}
    rows[j]={...row,ranking:{...row.ranking,home:false}}
  }
  return rows
}
