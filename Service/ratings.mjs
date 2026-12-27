import {check} from './fields.mjs'
import {sourceOf} from './safety/portable.mjs'
import {articleID} from './feeds/parse.mjs'

const day=86400000
const validID=/^(?:feed-[a-f0-9]{24}|(?:post|link)-[a-f0-9-]{36})$/
function verifiedMedia(story){
  return story.review?.sourceStatus==='matched'&&story.review.safety==='passed'&&
    story.review.status!=='flagged'&&sourceOf(story)==='matched'
}

// Reader ratings are independent of fact checks. Triggers also cover deletes
// cascaded from a forgotten account. Acknowledgements never consume a newer edit.
export function setupRatings(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS nm_ratings(
      storyID TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      userID TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 10),
      updatedAt INTEGER NOT NULL, PRIMARY KEY(storyID,userID)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS nm_rater ON nm_ratings(userID);
    CREATE INDEX IF NOT EXISTS nm_recent_ratings ON nm_ratings(storyID,updatedAt);
    CREATE TABLE IF NOT EXISTS nm_rating_outbox(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, storyID TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS nm_rate_insert AFTER INSERT ON nm_ratings BEGIN
      INSERT INTO nm_rating_outbox(storyID) VALUES(NEW.storyID) ON CONFLICT(storyID) DO UPDATE SET seq=excluded.seq;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_rate_update AFTER UPDATE OF score ON nm_ratings BEGIN
      INSERT INTO nm_rating_outbox(storyID) VALUES(NEW.storyID) ON CONFLICT(storyID) DO UPDATE SET seq=excluded.seq;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_rate_delete AFTER DELETE ON nm_ratings BEGIN
      INSERT INTO nm_rating_outbox(storyID) VALUES(OLD.storyID) ON CONFLICT(storyID) DO UPDATE SET seq=excluded.seq;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_rate_withdraw AFTER UPDATE OF removed ON stories WHEN NEW.removed=1 BEGIN
      DELETE FROM nm_ratings WHERE storyID=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_rating_correct AFTER INSERT ON nm_adjustments WHEN NEW.verdict='no' BEGIN
      DELETE FROM nm_ratings WHERE storyID=NEW.storyID;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_rating_correct_update AFTER UPDATE OF verdict ON nm_adjustments WHEN NEW.verdict='no' BEGIN
      DELETE FROM nm_ratings WHERE storyID=NEW.storyID;
    END;
    CREATE TABLE IF NOT EXISTS nm_rating_media(
      storyID TEXT NOT NULL,userID TEXT NOT NULL,source TEXT NOT NULL,reportID TEXT NOT NULL,
      PRIMARY KEY(storyID,userID),
      FOREIGN KEY(storyID,userID) REFERENCES nm_ratings(storyID,userID) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS nm_rating_report ON nm_rating_media(reportID);
    CREATE INDEX IF NOT EXISTS nm_rating_time ON nm_ratings(updatedAt);
    CREATE TRIGGER IF NOT EXISTS nm_media_forget AFTER DELETE ON nm_rating_media BEGIN
      INSERT INTO nm_rating_outbox(storyID) VALUES(OLD.storyID) ON CONFLICT(storyID) DO UPDATE SET seq=excluded.seq;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_media_removed AFTER UPDATE OF removed ON stories WHEN NEW.removed=1 BEGIN
      DELETE FROM nm_rating_media WHERE reportID=NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_media_correct AFTER INSERT ON nm_adjustments WHEN NEW.verdict='no' BEGIN
      DELETE FROM nm_rating_media WHERE reportID=NEW.storyID;
    END;
    CREATE TRIGGER IF NOT EXISTS nm_media_correct_update AFTER UPDATE OF verdict ON nm_adjustments WHEN NEW.verdict='no' BEGIN
      DELETE FROM nm_rating_media WHERE reportID=NEW.storyID;
    END;`)
  // Run once in the store's setup transaction. Old clients did not record
  // the chosen article. Never infer an alternate from an archived summary.
  if(db.prepare("SELECT 1 FROM metadata WHERE key='ratingAttributionV1'").get())return
  const cutoff=Date.now()-7*day
  const backfill=db.prepare(`INSERT OR IGNORE INTO nm_rating_media
    SELECT storyID,userID,?,storyID FROM nm_ratings WHERE storyID=? AND updatedAt>?`)
  for(const {id,payload} of db.prepare(`SELECT id,payload FROM stories
    WHERE id IN (SELECT storyID FROM nm_ratings WHERE updatedAt>?) AND kind='media'
      AND rank>=0 AND removed=0`).all(cutoff)){
    const item=JSON.parse(payload)
    if(!item.readingSources?.length&&verifiedMedia(item))backfill.run(item.source,id,cutoff)
  }
  db.prepare(`INSERT INTO nm_rating_outbox(storyID)
    SELECT DISTINCT storyID FROM nm_ratings WHERE updatedAt>?
    ON CONFLICT(storyID) DO UPDATE SET seq=excluded.seq`).run(cutoff)
  db.exec("INSERT INTO metadata VALUES('ratingAttributionV1','1')")
}
export function attachRatings(db,reader,rows){
  if(!rows.length)return
  const ids=new Set(rows.map(r=>r.originalID??r.id))
  const ratings=db.prepare(`SELECT storyID, count(*) AS count, round(avg(score),2) AS average,
    max(CASE WHEN userID=? THEN score END) AS mine FROM nm_ratings
    WHERE storyID IN (SELECT value FROM json_each(?)) GROUP BY storyID`).all(reader,JSON.stringify([...ids]))
  const lookup=new Map(ratings.map(({storyID,...rating})=>[storyID,rating]))
  for(const row of rows)row.rating=lookup.get(row.originalID??row.id)??{average:0,count:0,mine:null}
}
// The client may select one currently visible, already verified report.
// It cannot invent a publisher, or rate an image donor, a byline or a poster.
function attribution(story,kind,target,readingSource){
  const trusted=kind==='media'&&verifiedMedia(story)
  if(readingSource===undefined)return trusted?{source:story.source,reportID:target}:null
  const alt=trusted&&story.readingSources?.find(r=>r.source===readingSource)
  check(alt,'This reading source is no longer available. Refresh the story.',409)
  return {source:alt.source,reportID:articleID(alt.url)}
}
export function rateStory(store,reader,id,score,readingSource){
  check(Number.isInteger(score)&&score>=1&&score<=10,'Select a score from 1 to 10.')
  store.limit?.('ratings',reader,60,60000)
  return store.atomic(()=>{
    const story=store.story(reader,id), target=story.originalID??id
    const meta=store.db.prepare(`SELECT owner,kind,verdict FROM stories LEFT JOIN nm_adjustments ON storyID=id
      WHERE id=? AND removed=0`).get(target)
    check(meta&&meta.verdict!=='no','Rating unavailable.',409)
    check(meta.owner!==reader,'You cannot rate your own work.',403)
    const credit=attribution(story,meta.kind,target,readingSource)
    const old=store.db.prepare(`SELECT r.score,m.reportID,m.source FROM nm_ratings r
      LEFT JOIN nm_rating_media m USING(storyID,userID) WHERE r.storyID=? AND r.userID=?`).get(target,reader)
    if(!old||old.score!==score||old.source!==(credit?.source??null)||old.reportID!==(credit?.reportID??null)){
      // A same-score edit that changes the source must also advance the outbox.
      store.db.prepare(`INSERT INTO nm_ratings(storyID,userID,score,updatedAt) VALUES (?,?,?,?)
        ON CONFLICT(storyID,userID) DO UPDATE SET score=excluded.score,updatedAt=excluded.updatedAt`)
        .run(target,reader,score,Date.now())
      if(credit)store.db.prepare(`INSERT INTO nm_rating_media VALUES(?,?,?,?)
        ON CONFLICT(storyID,userID) DO UPDATE SET source=excluded.source,reportID=excluded.reportID`)
        .run(target,reader,credit.source,credit.reportID)
      else if(old?.source)store.db.prepare('DELETE FROM nm_rating_media WHERE storyID=? AND userID=?').run(target,reader)
    }
    attachRatings(store.db,reader,[story])
    return story.rating
  })
}
export function pendingRatings(db){
  return !!db.prepare('SELECT 1 FROM nm_rating_outbox LIMIT 1').get()
}
export function publisherRatingStats(db){
  return db.prepare(`SELECT m.source, count(*) AS ratings, count(DISTINCT r.storyID) AS articles,
    round(avg(r.score),2) AS average FROM nm_ratings r JOIN nm_rating_media m USING(storyID,userID)
    WHERE r.updatedAt>? GROUP BY m.source ORDER BY m.source`).all(Date.now()-7*day)
}
export async function sendRatings(store,binding,stream='legacy'){
  if(!binding)return false
  const {db}=store
  // Keep the all-time public average in Community. The ranking service
  // receives anonymous hourly counts/sums only, never a reader or exact time.
  const grouped=db.prepare(`WITH batch AS (SELECT * FROM nm_rating_outbox ORDER BY seq LIMIT 64)
    SELECT b.storyID AS id,b.seq,m.source,json_extract(s.payload,'$.topic') AS topic,
      count(r.score) AS count,coalesce(sum(r.score),0) AS total,
      coalesce(r.updatedAt/3600000*3600000,0) AS at
    FROM batch b LEFT JOIN stories s ON s.id=b.storyID
    LEFT JOIN nm_ratings r ON r.storyID=b.storyID AND r.updatedAt>?
    LEFT JOIN nm_rating_media m ON m.storyID=r.storyID AND m.userID=r.userID
    GROUP BY b.storyID,coalesce(r.updatedAt/3600000,0),m.source ORDER BY b.seq,at,m.source`).all(Date.now()-7*day)
  const snapshots=new Map()
  for(const {id,seq,topic,count,total,at,source} of grouped){
    const entry=snapshots.get(id)??{id,seq,topic,count:0,total:0,at:0,windows:[]}
    entry.count+=count;entry.total+=total;entry.at=Math.max(entry.at,at)
    if(count){
      const last=entry.windows.at(-1)
      if(last?.[0]===at){last[1]+=count;last[2]+=total}
      else entry.windows.push([at,count,total])
      if(source)(entry.publishers??=[]).push([at,count,total,source])
    }
    snapshots.set(id,entry)
  }
  // Local-only legacy IDs have no counterpart in the ranking service.
  const batch=[...snapshots.values()].filter(row=>validID.test(row.id))
  if(batch.length&&await binding.ratings(batch,stream)!==true)return false
  store.atomic(()=>{
    const ack=db.prepare('DELETE FROM nm_rating_outbox WHERE storyID=? AND seq=?')
    for(const row of snapshots.values())ack.run(row.id,row.seq)
  })
  return true
}
