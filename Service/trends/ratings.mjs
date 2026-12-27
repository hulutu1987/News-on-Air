import {topicSlugs} from '../topics.mjs'
import {sources} from '../feeds/sources.mjs'
const publishers=new Set(['Reuters','AP',...sources.map(s=>s.source)])
const streams=new Set(['legacy','live-v1','store-v1'])
const day=86400000
function setup(db){
  db.exec(`CREATE TABLE IF NOT EXISTS audience(
    id TEXT PRIMARY KEY,seq INTEGER NOT NULL,topic TEXT,n INTEGER NOT NULL,total INTEGER NOT NULL,
    at INTEGER NOT NULL,received INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS audience_time ON audience(at);
    CREATE INDEX IF NOT EXISTS audience_cleanup ON audience(received);
    CREATE TABLE IF NOT EXISTS audience_windows(id TEXT PRIMARY KEY REFERENCES audience(id) ON DELETE CASCADE,samples TEXT NOT NULL) STRICT;`)
}
// Only the private community binding can send snapshots. A retry or an older
// in-flight response cannot double count a score or revive a deleted vote.
function validPublishers(row){
  if(row.publishers===undefined)return true
  if(!row.id.startsWith('feed-')||!Array.isArray(row.publishers)||!row.windows||
     row.publishers.length>row.windows.length*publishers.size)return false
  const remaining=new Map(row.windows.map(([at,n,total])=>[at,{n,total}]))
  const used=new Set()
  for(const sample of row.publishers){
    if(!Array.isArray(sample)||sample.length!==4)return false
    const [at,n,total,name]=sample
    const hour=remaining.get(at)
    if(!hour||!publishers.has(name)||![n,total].every(Number.isSafeInteger)||
       n<1||total<n||total>10*n||used.has(at+'|'+name))return false
    used.add(at+'|'+name)
    hour.n-=n;hour.total-=total
    if(hour.n<0||hour.total<hour.n||hour.total>10*hour.n)return false
  }
  return true
}
export function acceptRatings(db,batch,now=Date.now(),stream='legacy'){
  if(!streams.has(stream)||!Array.isArray(batch)||batch.some(row=>!row||typeof row.id!=='string'))return false
  if(!batch.length||batch.length>64)return false
  for(const {id,seq,topic,count,total,at,windows} of batch){
    if(!/^(?:feed-[a-f0-9]{24}|(?:post|link)-[a-f0-9-]{36})$/.test(id)||
      ![seq,count,total,at].every(Number.isSafeInteger)||seq<1||count<0||total<count||total>10*count||
      at<0||at>now+60000||count>0&&(!at||!Object.hasOwn(topicSlugs,topic)))return false
    if(windows!==undefined){
      if(!Array.isArray(windows)||windows.length>169)return false
      let n=0,sum=0,latest=0
      for(const bucket of windows){
        if(!Array.isArray(bucket)||bucket.length!==3||!bucket.every(Number.isSafeInteger))return false
        const [time,size,points]=bucket
        if(time<=0||time%3600000||size<1||points<size||points>size*10)return false
        n+=size;sum+=points;latest=Math.max(latest,time)
      }
      if(n!==count||sum!==total||at!==latest)return false
    }
  }
  if(!batch.every(validPublishers))return false
  setup(db)
  const write=db.prepare(`INSERT INTO audience VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET seq=excluded.seq,topic=excluded.topic,n=excluded.n,
      total=excluded.total,at=excluded.at,received=excluded.received WHERE excluded.seq>audience.seq`)
  const save=db.prepare('INSERT OR REPLACE INTO audience_windows VALUES(?,?)')
  // Sequences belong to independent community databases. Retire a legacy
  // (unscoped) snapshot once a named stream has replayed that story.
  const retire=db.prepare('DELETE FROM audience WHERE id=?')
  const scoped=db.prepare('SELECT 1 FROM audience WHERE id IN (?,?) LIMIT 1')
  for(const {id,seq,topic,count,total,at,windows,publishers} of batch){
    const key=stream==='legacy'?id:stream+':'+id
    if(stream==='legacy'){
      if(scoped.get('live-v1:'+id,'store-v1:'+id))continue
    }else retire.run(id)
    if(write.run(key,seq,count?topic:null,count,total,at,now).changes){
      const hours=windows??(count?[[at,count,total]]:[])
      save.run(key,JSON.stringify(publishers?{windows:hours,publishers}:hours))
    }
  }
  return true
}
export function recentRatings(db,now){
  setup(db)
  db.prepare('DELETE FROM audience WHERE received<?').run(now-30*day)
  const stories=new Map()
  const data=db.prepare(`SELECT id,topic,n,total,at,samples FROM audience LEFT JOIN audience_windows USING(id)
    WHERE at>? AND n>0 ORDER BY at DESC,id LIMIT 5000`).all(now-7*day)
  for(const row of data){
    const id=row.id.split(':').at(-1)
    const snapshot=row.samples?JSON.parse(row.samples):[[row.at,row.n,row.total]]
    const item=stories.get(id)??{id,topic:row.topic,n:0,total:0,at:row.at,windows:[]}
    item.n+=row.n;item.total+=row.total
    item.windows.push(...(Array.isArray(snapshot)?snapshot:snapshot.windows))
    if(snapshot.publishers)(item.publishers??=[]).push(...snapshot.publishers)
    stories.set(id,item)
  }
  return [...stories.values()]
}

// One contribution per publisher and canonical story, across all reposts,
// hour buckets and community streams. Two different readers must have rated
// that publisher on this story. Tiny samples remain article-only evidence.
function publisherSignals(rows,now){
  const scores=new Map()
  for(const {id,publishers} of rows){
    if(!publishers?.length)continue
    const bySource=new Map()
    for(const [at,n,total,name] of publishers){
      if(at<=now-7*day)continue
      const sample=bySource.get(name)??{n:0,signal:0}
      sample.n+=n
      sample.signal+=(total-5.5*n)/4.5*2**(-Math.max(0,now-at)/(2*day))
      bySource.set(name,sample)
    }
    for(const [name,sample] of bySource){
      if(sample.n<2)continue
      const source=scores.get(name)??{value:0,weight:0,stories:new Map()}
      const weight=Math.min(5,sample.n),value=weight*sample.signal/sample.n
      source.stories.set(id,{value,weight})
      source.value+=value;source.weight+=weight
      scores.set(name,source)
    }
  }
  return scores
}
export function readerScores(rows,now){
  const topics=new Map(),direct=new Map(),media=publisherSignals(rows,now)
  for(const row of rows){
    const {id,topic}=row
    let n=0,weighted=0,signal=0
    for(const [at,count,total] of row.windows??[[row.at,row.n,row.total]]){
      if(at<=now-7*day)continue
      const decay=2**(-Math.max(0,now-at)/(2*day))
      n+=count;weighted+=count*decay;signal+=(total-5.5*count)*decay/4.5
    }
    if(!n)continue
    // Prior mean 5.5. A single vote is worth at most 2/3 of a ranking
    // point on its own story. Personal posts also contribute to the desk.
    direct.set(id,6*signal/(n+8))
    const bucket=topics.get(topic)??{value:0,weight:0}
    const weight=Math.min(12,n)*weighted/n
    bucket.value+=weight*signal/weighted
    bucket.weight+=weight
    topics.set(topic,bucket)
  }
  const adjust=({id,topic,source})=>{
    const bucket=topics.get(topic)
    const article=direct.get(id)??0
    const desk=bucket?bucket.value/(24+bucket.weight):0
    const publisher=media.get(source)
    // Exclude this article's own signal. Require multiple independent
    // stories and shrink toward neutral before allowing any transfer.
    const self=publisher?.stories.get(id)
    const spread=publisher&&publisher.stories.size-Number(!!self)>=2
      ? 1.25*(publisher.value-(self?.value??0))/(16+publisher.weight-(self?.weight??0)) : 0
    return Math.round(100*Math.max(-7,Math.min(7,article+desk+spread)))/100
  }
  adjust.ratedPublishers=new Set(rows.flatMap(r=>(r.publishers??[]).filter(s=>s[0]>now-7*day).map(s=>s[3]))).size
  adjust.eligiblePublishers=[...media.values()].filter(v=>v.stories.size>=2).length
  return adjust
}
