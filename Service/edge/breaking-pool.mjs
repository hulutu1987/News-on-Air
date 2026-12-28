import {rankNews} from '../feeds/rank.mjs'
import {breakingEvents,eventKey} from './breaking.mjs'
import {reviewEdition} from './safety.mjs'

// A newer live blog or reaction can become the representative of a cluster.
// Recover the current publisher's direct account for lead consideration only.
// Never turn a wire snippet into an article or copy the live blog's signals.
export async function breakingPool({stories,candidates,bulletins,scores,now}) {
  const known=new Set(stories.map(row=>row.id))
  const original=new Map()
  for(const row of candidates) {
    if(!row || known.has(row.id) || !scores.has(row.id) || row.platform || row.kind ||
      row.owner || row.author || row.submittedBy || row.originalID || row.linkShared || row.forwardedBy ||
      row.scope==='reading' || row.headlineOnly || row.review?.status==='flagged' ||
      !(row.date<=now && now-row.date<90*60000) || typeof row.title!=='string' || !eventKey(row.title))continue
    if(!original.has(row.id))original.set(row.id,[])
    original.get(row.id).push(row)
  }
  // A conflicting edit, including one that fails the event or safety
  // filter, must invalidate the older copy rather than being ignored.
  for(const row of candidates) {
    const first=original.get(row?.id)?.[0]
    if(first && (first.url!==row.url || first.title!==row.title || first.source!==row.source ||
      first.summary!==row.summary || row.imageRestricted || row.review?.status==='flagged' ||
      row.review&&row.review.safety!=='passed'))original.delete(row.id)
  }
  // Use the same canonicalisation, article fields and publisher review that
  // apply to the main edition.
  const extra=[]
  for(const group of original.values()){
    const [item]=rankNews(group,now,1,scores)
    if(!item)continue
    delete item.englishRank
    item.ranking.home=false
    extra.push(item)
  }
  const reviewed=await reviewEdition(extra)
  const events=breakingEvents([...stories,...reviewed],bulletins,now)
  const byID=new Map(reviewed.map(row=>[row.id,row]))
  const reserve=events.flatMap(event=>event.ids.map(id=>byID.get(id)).filter(Boolean)).slice(0,8)
  return {events,reserve}
}
