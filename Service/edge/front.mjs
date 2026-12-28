import {attributedCover,dropCover} from '../feeds/covers.mjs'
import {isVoice} from '../feeds/voices.mjs'
import {articleID} from '../feeds/parse.mjs'
import {picturedLeads,replaceLeads} from '../feeds/rank.mjs'
import {deniesImages} from '../feeds/publisher-images.mjs'
import {sample,screenPublisherText} from '../safety/portable.mjs'
import {retainedRoutes,trendCandidates} from './coverage.mjs'
import {sameEventReports} from './event-match.mjs'

export const holdMs=2*3600_000
const day=24*3600_000
const lead=row=>!!(row.englishRank || row.ranking?.home)

// Only public, previously screened articles go into the private hold. The
// rest of the news, wire and publication clock are independent of this list.
export function snapshot(feed) {
  const since=feed.editionStatus.homeSince
  if(!since)return
  const routes=retainedRoutes(feed.stories)
  const breakingLead=feed.editionStatus.breakingLead
  return {since,...(breakingLead&&{breakingLead}),...(Object.keys(routes).length&&{routes}),rows:feed.stories.filter(lead).map(row=>({
    ...row,...(row.related&&{related:row.related.filter(ref=>!isVoice(ref))})
  })),...(feed.readingChecks&&{checks:feed.readingChecks})}
}

export function completeFront(rows) {
  if(!Array.isArray(rows) || rows.length<10 || rows.length>20 ||
     rows.filter(row=>row.ranking?.home).length!==10 ||
     rows.filter(row=>row.englishRank).map(row=>row.englishRank).sort((a,b)=>a-b).join(',')!=='1,2,3,4,5,6,7,8,9,10')return false
  return new Set(rows.map(row=>row.id)).size===rows.length &&
    new Set(rows.map(row=>row.imageURL)).size===rows.length &&
    rows.every(row=>lead(row) && row.id===articleID(row.url) && row.review?.safety==='passed' &&
      row.review.sourceStatus==='matched' && /^\/media\/safe-[a-f0-9]{64}$/.test(row.imageURL) &&
      !deniesImages(row.imageCredit) && attributedCover(row))
}

function usable(previous,photos,raw,now) {
  return completeFront(previous?.rows) && reusable(previous,photos,raw,now)
}

function reusable(previous,photos,raw,now) {
  const rows=previous.rows
  if(!(Date.parse(previous.since)<=now) ||
     !rows.every(row=>photos.approved(row) && Date.parse(row.publishedAt)<=now &&
       now-Date.parse(row.publishedAt)<day) ||
     screenPublisherText(rows).length!==rows.length)return false
  const used=new Set(rows.map(row=>row.imageSourceURL))
  const urls=new Set([...used,...rows.map(row=>row.url)])
  const current=raw.filter(row=>urls.has(row.url))
  if(current.some(row=>used.has(row.url) && (row.imageRestricted || deniesImages(row.imageCredit))))return false
  const checked=screenPublisherText(current)
  if(checked.length!==current.length)return false
  for(const row of rows.filter(s=>s.imagePublisher)) {
    const article=checked.find(c=>c.url===row.imageSourceURL)
    if(article && !sameEventReports(row,[article]).length)return false
  }
  return true
}

function unrank(row) {
  const {englishRank,...other}=row
  return {...other,ranking:{...row.ranking,home:false}}
}

function combine(front,stories,urgent) {
  const ids=new Set(front.map(row=>row.id))
  const rest=stories.filter(row=>!ids.has(row.id)).map(unrank)
  // Never expose the same photo in an unrelated channel, including a donor
  // article still present in the interests pool.
  const used=new Set(front.map(row=>row.imageURL))
  for(const row of rest)if(used.has(row.imageURL))dropCover(row)
  // Held leaders can displace the oldest items in the topic pool. Preserve
  // the publisher-diverse video reserve without changing either top ten.
  const clips=new Set(),keep=new Set()
  for(const item of rest){
    if(clips.size===8)break
    if(item.video && !clips.has(item.video.url)){
      clips.add(item.video.url)
      keep.add(item)
    }
  }
  // Reserve the candidates before clipping a full topic pool. Keep the
  // video reserve above and the original topic order in the returned list.
  if(urgent.length && front.length+rest.length>160){
    const byID=new Map(rest.map(row=>[row.id,row]))
    for(const id of urgent){
      if(front.length+keep.size>=160)break
      if(byID.has(id))keep.add(byID.get(id))
    }
  }
  for(const item of rest){
    if(front.length+keep.size>=160)break
    keep.add(item)
  }
  return [...front,...rest.filter(item=>keep.has(item))]
}

// Retain the exact report URL even when the attachment came from a
// domain-verified social account. Its credits are separate from the byline.
function credit(target,donor) {
  if(!donor?.imageURL || !attributedCover(donor) || donor.imageRestricted ||
      donor.imageSourceURL!==donor.url || donor.source===target.source)return false
  const {title,source,url,publishedAt,platform,handle,imageURL,imageCredit}=donor
  const reference={title,source,url,publishedAt,...(platform && {platform}),...(handle && {handle})}
  const existing=target.related.filter(ref=>ref.url!==url)
  if(existing.length>=4)return false
  const next={...target,related:[...existing,reference],imagePublisher:source,imageSourceURL:url,imageURL,imageCredit}
  if(!attributedCover(next) || !sample(next,true))return false
  Object.assign(target,next)
  dropCover(donor)
  return true
}

async function illustrate(stories,candidates,photos,env,now,ready,urgent) {
  const primary=stories.filter(row=>lead(row)&&ready(row))
  const rest=stories.filter(s=>!lead(s)&&ready(s))
  const preferred=new Set(urgent.filter(id=>rest.some(r=>r.id===id)).slice(0,3))
  if(preferred.size)rest.sort((a,b)=>Number(preferred.has(b.id))-Number(preferred.has(a.id)))
  const options=[...primary,...rest.slice(0,24)]
  const restricted=new Set(candidates.filter(c=>c.imageRestricted || deniesImages(c.imageCredit)).map(c=>c.url))
  for(const row of stories)if(restricted.has(row.url))row.imageRestricted=true
  const pool=screenPublisherText(candidates.filter(c=>!restricted.has(c.url) && c.date<=now && now-c.date<day))
  const byID=new Map(stories.map(row=>[row.id,row]))
  const important=new Set(preferred), matches=new Map(), eventLinks=new Map()
  // Clustering can absorb the best picture source into a text-only lead.
  // Look at raw, screened reports too, not just the visible 160 headlines.
  for(const row of options) {
    const others=[]
    const reports=sameEventReports(row,pool)
    if(reports.length)eventLinks.set(row.id,reports.map(c=>c.url))
    for(const candidate of reports) {
      const donor=byID.get(candidate.id)??candidate
      if(lead(donor) || donor.imageRestricted || (important.size>=12 && !important.has(donor.id)))continue
      // Recheck the actual edition record when two feeds syndicate
      // different revisions at the same canonical URL.
      if(donor!==candidate && !sameEventReports(row,[donor]).length)continue
      if(!lead(row) && stories.includes(donor) && stories.indexOf(donor)<stories.indexOf(row))continue
      byID.set(donor.id,donor)
      others.push(donor)
      important.add(donor.id)
      if(others.length>=2)break
    }
    matches.set(row,others)
  }
  // Include replacement candidates during a rotation, even after the small
  // background budget runs out. The global moderation ceiling still applies.
  for(const row of stories.filter(s=>!lead(s) && ready(s) && !s.imageRestricted && s.imageURL).slice(0,16))important.add(row.id)
  for(const row of options.filter(s=>!s.imageURL&&!s.imageRestricted).slice(0,6))important.add(row.id)
  // The initial ranking predates the page checks. A rejected lead would
  // otherwise jump back to the front of the download queue via byID.
  const priority=[...new Set([...primary,...[...matches.values()].flat(),...options,...byID.values()])].filter(row=>{
    if(!lead(row)||ready(row))return true
    dropCover(row)
    delete row.imageAlternatives
    return false
  })
  await photos.attach(priority,env,undefined,undefined,important)
  for(const row of options) {
    if(row.imageURL)continue
    for(const donor of matches.get(row))if(credit(row,donor))break
  }
  return eventLinks
}

// Lock both selections to the actual publication time, never to even hours
// on a wall clock. A late job cannot shorten the next edition's two hours.
async function ordinaryHome({stories,candidates,photos,env,previous,now,reading,urgent,events}) {
  const ready=reading?.ready??(()=>true)
  const available=usable(previous,photos,candidates,now)
  const elapsed=now-Date.parse(previous?.since)
  // A replacement can be newer than the original board. Keep the original
  // clock and repair revoked slots individually without rotating the rest.
  if(elapsed>=0 && elapsed<holdMs && completeFront(previous?.rows)) {
    const conflicts=photos.conflicts(previous.rows)
    for(const row of previous.rows)if(!ready(row) ||
      (!available && !reusable({since:previous.since,rows:[row]},photos,candidates,now)))conflicts.add(row.id)
    photos.pin(previous.rows.filter(row=>!conflicts.has(row.id)))
    const merged=combine(previous.rows,stories,urgent)
    // Keep candidate covers warm at a bounded rate before the next rotation.
    const other=merged.slice(previous.rows.length)
    // Give clear, multi-market developments the existing prefetch slots
    // even early in a hold. No extra image budget and no unreviewed photos.
    const warm=new Set(urgent.filter(id=>other.some(r=>r.id===id && ready(r))).slice(0,3))
    if(conflicts.size || Date.parse(previous.since)+holdMs-now<=20*60_000){
      // A trend may have a readable article but no RSS image. Try its
      // publisher metadata within the same three-slot prefetch budget.
      for(const row of trendCandidates(other.filter(ready),now).slice(0,2)){
        if(warm.size>=3)break
        warm.add(row.id)
      }
      for(const row of other) {
        if(warm.size===3)break
        if(row.imageURL && !row.imageRestricted && ready(row))warm.add(row.id)
      }
    }
    if(reading&&conflicts.size){
      // Keep each unaffected slot and its photo. Use the same reviewed photo
      // acquisition and donor checks as a normal rotation for replacements.
      await illustrate(other,candidates,photos,env,now,ready,urgent)
    }else {
      const queue=urgent.length ? other.toSorted((a,b)=>Number(warm.has(b.id))-Number(warm.has(a.id))) : other
      await photos.attach(queue,env,undefined,undefined,warm)
    }
    if(conflicts.size) {
      const repaired=replaceLeads(previous.rows,conflicts,other.filter(ready),now)
      if(!completeFront(repaired) || photos.conflicts(repaired).size)throw Error('No verified replacement for a missing front-page route or cover')
      // Keep current, screened items in the topic list after a repair. Do
      // not reintroduce a previous cover or unmoderated image from the feed.
      const displaced=stories.filter(row=>conflicts.has(row.id)).map(row=>{
        const item=unrank(row)
        dropCover(item)
        return item
      })
      return {items:combine(repaired,[...displaced,...other],urgent),since:previous.since}
    }
    return {since:previous.since,items:merged}
  }
  const eventLinks=await illustrate(stories,candidates,photos,env,now,ready,urgent)
  // A normal rotation can coincide with the emergency. Share a selection
  // key only within this ranking pass, never for borrowing text or photos.
  for(const event of events){
    for(const id of event.ids)eventLinks.set(id,[...eventLinks.get(id)??[],'event:'+event.key])
  }
  const next=picturedLeads(stories.filter(ready),now,eventLinks)
  if(completeFront(next) && next.some(row=>row.ranking.home && now-Date.parse(row.publishedAt)<holdMs))
    return {items:combine(next,stories,urgent)}
  // Reuse individual still-current articles when the fresh set alone has
  // fewer than ten. A changed headline, revoked credit, missing picture,
  // duplicate event or unavailable text still excludes that specific row.
  if(reading && completeFront(previous?.rows)){
    const eligible=stories.filter(row=>ready(row)&&row.imageURL)
    const ids=new Set(eligible.map(row=>row.id))
    const reserve=[]
    for(const row of previous.rows){
      if(ids.has(row.id)||!ready(row)||!reusable({since:previous.since,rows:[row]},photos,candidates,now))continue
      if(photos.conflicts([...eligible,...reserve,row]).has(row.id))continue
      reserve.push(unrank(row))
    }
    const mixed=picturedLeads([...eligible,...reserve],now,eventLinks)
    if(completeFront(mixed)&&!photos.conflicts(mixed).size&&
        mixed.some(row=>row.ranking.home&&now-Date.parse(row.publishedAt)<holdMs)){
      photos.pin(mixed)
      return {items:combine(mixed,stories,urgent)}
    }
  }
  if(available && previous.rows.every(ready) && previous.rows.every(photos.approved) && !photos.conflicts(previous.rows).size) {
    photos.pin(previous.rows)
    return {since:previous.since,items:combine(previous.rows,stories,urgent)}
  }
  throw Error('No complete reviewed front page')
}

// Exchange the lead with the event's existing slot, even if this chart
// carries another publisher's report. Leave all other positions alone.
function first(chart,row,eventIDs) {
  const result=chart.slice()
  const i=chart.includes(row)?chart.indexOf(row):chart.findIndex(r=>eventIDs.includes(r.id))
  if(i>0)result[i]=chart[0]
  result[0]=row
  return result
}

// A high scoring event gives the reading and photo queues a hint, never a
// waiver. At this point we have the exact covers and page verdicts we will
// publish, including any mandatory repairs of the held edition.
export function promoteBreaking(board,events,{previous,reading,photos,now}) {
  const {items,since}=board
  const global=items.filter(r=>r.ranking?.home)
  const english=items.filter(r=>r.englishRank).sort((a,b)=>a.englishRank-b.englishRank)
  const prior=since&&since===previous?.since&&previous.breakingLead
  if(prior && prior.id===global[0]?.id) {
    // Keep a stable lead on repeated refreshes. A new alert must have
    // fresh evidence after the previous intervention to displace it.
    board={...board,breakingLead:prior}
    events=events.filter(event=>event.key!==prior.key && event.latest>Date.parse(prior.at))
  }
  if(!events.length||!reading||global.length!==10||english.length!==10)return board
  const byID=new Map(items.map(r=>[r.id,r]))
  for(const event of events) {
    const candidates=event.ids.map(id=>byID.get(id)).filter(r=>r &&
      !r.platform&&!r.owner&&!r.author&&!r.kind&&!r.submittedBy&&!r.originalID&&!r.linkShared&&
      r.review?.sourceStatus==='matched'&&r.review.safety==='passed'&&r.review.status!=='flagged'&&
      r.correction?.verdict!=='no'&&r.oversight?.correction?.verdict!=='no'&&
      !r.ranking?.headlineOnly&&!r.imageRestricted&&attributedCover(r)&&!deniesImages(r.imageCredit)&&
      Date.parse(r.publishedAt)<=now && now-Date.parse(r.publishedAt)<90*60000 &&
      photos.approved(r)&&reading.ready(r))
    if(!candidates.length)continue
    // A shared English lead can be carried by both public charts. Prefer
    // its existing English slot when the two charts cover different URLs.
    const active=chart=>chart.find(r=>candidates.includes(r))
    const isEnglish=r=>r.ranking?.language==='en'&&/[a-z]{3}/i.test(r.title)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]/u.test(r.title)
    const head=active(english.filter(isEnglish))??active(global.filter(isEnglish))??
      candidates.find(isEnglish)??active(global)??candidates[0]
    const worldwide=first(global,head,event.ids)
    const local=isEnglish(head)?first(english,head,event.ids):english
    const homeIDs=new Set(worldwide.map(r=>r.id))
    const ranks=new Map(local.map((r,i)=>[r.id,i+1]))
    const selected=[...new Set([...worldwide,...local])].map(row=>({
      ...unrank(row),ranking:{...row.ranking,home:homeIDs.has(row.id)},
      ...(ranks.has(row.id)&&{englishRank:ranks.get(row.id)})
    }))
    if(!completeFront(selected)||photos.conflicts(selected).size)continue
    // Keep displaced reports in the ordinary pool. They retain the same
    // URLs and are still reachable from bookmarks, history and sharing.
    const ids=new Set(selected.map(r=>r.id))
    const rest=items.filter(r=>!ids.has(r.id)).map(unrank)
    return {...board,items:[...selected,...rest],
      breakingLead:{id:head.id,key:event.key,at:new Date(now).toISOString()}}
  }
  return board
}

export async function prepareHome(options) {
  const {now=Date.now(),events=[]}=options
  const urgent=events.flatMap(event=>event.ids)
  // These reports were absorbed in a cluster. Give readable originals
  // access to the normal photo queue, but never add duplicate topic cards.
  const reserve=(options.reserve??[]).filter(r=>!r.imageRestricted && options.reading?.ready(r)).slice(0,3)
  const stories=reserve.length?[...options.stories,...reserve]:options.stories
  const board=await ordinaryHome({...options,stories,now,urgent,events})
  const result=promoteBreaking(board,events,{...options,now})
  if(!reserve.length)return result
  const temporary=new Set(reserve.map(r=>r.id))
  return {...result,items:result.items.filter(r=>lead(r)||!temporary.has(r.id))}
}
