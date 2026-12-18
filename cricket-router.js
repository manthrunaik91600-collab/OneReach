const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');

const router = express.Router();
const pool = process.env.DATABASE_URL ? new Pool({connectionString:process.env.DATABASE_URL, max:5, connectionTimeoutMillis:8000, ssl:process.env.DATABASE_URL.includes('render.com') ? {rejectUnauthorized:false} : undefined}) : null;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const SESSION_SECRET = process.env.CRICKET_SESSION_SECRET || process.env.ADMIN_PASSWORD || '';
const API_KEY = process.env.CRICKET_API_KEY || '';
let schemaReady;

function ready() {
  if (!pool) throw new Error('DATABASE_URL is not configured. Persistent cricket storage is unavailable.');
  if (!schemaReady) schemaReady = pool.query(`
    CREATE TABLE IF NOT EXISTS cricket_users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      google_sub text UNIQUE NOT NULL,
      email text UNIQUE NOT NULL,
      display_name text NOT NULL,
      avatar_url text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS cricket_slots (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      code text UNIQUE NOT NULL,
      match_id text NOT NULL,
      match_name text NOT NULL,
      match_type text NOT NULL DEFAULT 't20',
      match_date text NOT NULL DEFAULT '',
      roster jsonb NOT NULL DEFAULT '[]'::jsonb,
      owner_id uuid NOT NULL REFERENCES cricket_users(id),
      guest_id uuid REFERENCES cricket_users(id),
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','locked','completed')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS cricket_teams (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      slot_id uuid NOT NULL REFERENCES cricket_slots(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES cricket_users(id),
      player_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
      captain_id text NOT NULL,
      vice_captain_id text NOT NULL,
      total_points numeric NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(slot_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS cricket_slots_owner_idx ON cricket_slots(owner_id);
    CREATE INDEX IF NOT EXISTS cricket_teams_slot_idx ON cricket_teams(slot_id);
    ALTER TABLE cricket_slots ADD COLUMN IF NOT EXISTS match_venue text NOT NULL DEFAULT '';
  `);
  return schemaReady;
}
function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}
function setSession(res, userId) {
  const payload = Buffer.from(JSON.stringify({uid:userId, exp:Date.now()+30*24*60*60*1000})).toString('base64url');
  const value = payload+'.'+sign(payload);
  res.cookie('or_cricket_session', value, {httpOnly:true,secure:true,sameSite:'lax',path:'/api/cricket',maxAge:30*24*60*60*1000});
}
function currentUser(req) {
  if (!SESSION_SECRET) return null;
  const cookieHeader=String(req.headers.cookie||'');
  const raw=(cookieHeader.split(';').map(x=>x.trim()).find(x=>x.startsWith('or_cricket_session='))||'').slice('or_cricket_session='.length);
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const expected = sign(parts[0]);
  const a=Buffer.from(parts[1]), b=Buffer.from(expected);
  if(a.length!==b.length || !crypto.timingSafeEqual(a,b)) return null;
  try {
    const p=JSON.parse(Buffer.from(parts[0],'base64url').toString());
    return p.exp>Date.now() ? p.uid : null;
  } catch { return null; }
}
async function auth(req,res,next) {
  try {
    await ready();
    const uid=currentUser(req);
    if(!uid) return res.status(401).json({error:'Please sign in with Google first.'});
    const r=await pool.query('SELECT id,email,display_name,avatar_url FROM cricket_users WHERE id=$1',[uid]);
    if(!r.rowCount) return res.status(401).json({error:'Your login session is invalid. Please sign in again.'});
    await pool.query('UPDATE cricket_users SET last_seen_at=now() WHERE id=$1',[uid]);
    req.cricketUser=r.rows[0]; next();
  } catch(e) { next(e); }
}
function safeCode(){ return crypto.randomBytes(4).toString('hex').toUpperCase(); }
async function cricketApi(endpoint, params={}) {
  if(!API_KEY) throw new Error('CRICKET_API_KEY is not configured. Live match data is not connected yet.');
  const url=new URL('https://api.cricapi.com/v1/'+endpoint);
  url.searchParams.set('apikey',API_KEY);
  for(const [k,v] of Object.entries(params)) if(v!==undefined && v!==null) url.searchParams.set(k,String(v));
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw new Error('Cricket data provider returned HTTP '+response.status);
  const body=await response.json();
  if(body.status!=='success') throw new Error(body.reason || 'Cricket data is temporarily unavailable.');
  return body.data;
}
router.get('/health',async(_req,res)=>{try{await ready();await pool.query('SELECT 1');res.json({ok:true,database:'connected',persistentStorage:true});}catch(e){res.status(503).json({ok:false,database:'unavailable',error:e.message});}});
router.get('/config',(_req,res)=>res.json({googleConfigured:!!GOOGLE_CLIENT_ID,googleClientId:GOOGLE_CLIENT_ID,cricketApiConfigured:!!API_KEY,storageConfigured:!!pool}));
router.post('/auth/google',async(req,res,next)=>{
  try {
    await ready();
    if(!GOOGLE_CLIENT_ID || !SESSION_SECRET) return res.status(503).json({error:'Google sign-in is not fully configured yet.'});
    const credential=String(req.body?.credential||'');
    if(!credential || credential.length>10000) return res.status(400).json({error:'Google sign-in token is missing.'});
    const verifyUrl=new URL('https://oauth2.googleapis.com/tokeninfo');
    verifyUrl.searchParams.set('id_token',credential);
    const response=await fetch(verifyUrl,{signal:AbortSignal.timeout(10000)});
    if(!response.ok) return res.status(401).json({error:'Google sign-in verification failed.'});
    const claims=await response.json();
    if(claims.aud!==GOOGLE_CLIENT_ID || claims.email_verified!=='true' || !claims.sub || !claims.email) return res.status(401).json({error:'Google account could not be verified.'});
    const saved=await pool.query(`
      INSERT INTO cricket_users(google_sub,email,display_name,avatar_url)
      VALUES($1,lower($2),$3,$4)
      ON CONFLICT(google_sub) DO UPDATE SET email=lower(EXCLUDED.email),display_name=EXCLUDED.display_name,avatar_url=EXCLUDED.avatar_url,last_seen_at=now()
      RETURNING id,email,display_name,avatar_url
    `,[claims.sub,claims.email,String(claims.name||claims.email).slice(0,120),String(claims.picture||'').slice(0,1000)]);
    setSession(res,saved.rows[0].id);
    res.json({ok:true,user:saved.rows[0]});
  } catch(e){next(e);}
});
router.post('/auth/logout',(req,res)=>{res.clearCookie('or_cricket_session',{httpOnly:true,secure:true,sameSite:'lax',path:'/api/cricket'});res.json({ok:true});});
router.get('/me',auth,(req,res)=>res.json({ok:true,user:req.cricketUser}));
router.get('/matches',auth,async(_req,res,next)=>{
  try {
    const results=await Promise.allSettled([
      cricketApi('matches',{offset:0}),cricketApi('matches',{offset:25}),
      cricketApi('matches',{offset:50}),cricketApi('matches',{offset:75}),cricketApi('matches',{offset:100}),
      cricketApi('matches',{offset:125}),cricketApi('matches',{offset:150}),
      cricketApi('matches',{offset:175}),cricketApi('matches',{offset:200}),
      cricketApi('currentMatches',{offset:0}),
      cricketApi('series',{offset:0,search:'Big Bash League 2026-27'})
    ]);
    const all=[],seen=new Set();
    for(const result of results){
      if(result.status!=='fulfilled'||!Array.isArray(result.value))continue;
      for(const m of result.value){if(!m?.id||!Array.isArray(m.teams)||seen.has(String(m.id)))continue;seen.add(String(m.id));all.push(m);}
    }
    for(const result of results){if(result.status!=='fulfilled'||!Array.isArray(result.value))continue;for(const series of result.value){if(!/big bash league.*2026.?27/i.test(String(series.name||''))||!series.id)continue;try{const info=await cricketApi('series_info',{id:series.id,offset:0});for(const m of (info?.matchList||[])){if(!m?.id||!Array.isArray(m.teams)||seen.has(String(m.id)))continue;seen.add(String(m.id));all.push(m);}}catch(e){console.warn('BBL series fixtures unavailable:',e.message);}}}if(!all.length&&results.every(x=>x.status==='rejected'))throw results.find(x=>x.status==='rejected').reason;
    const now=Date.now(),horizon=now+7*24*60*60*1000;
    const endedStatus=/\b(won by|lost by|tied|drawn|no result|abandoned|cancelled|match completed|completed)\b/i;
    const matches=all.map(m=>{
      const teams=m.teams.map(x=>String(x||'').trim()).filter(Boolean);
      const name=teams.length>=2?teams.slice(0,2).join(' vs '):String(m.name||'Cricket Match');
      let raw=String(m.dateTimeGMT||'');
      if(raw&&!/(Z|[+-]\d{2}:?\d{2})$/i.test(raw))raw+='Z';
      const start=Date.parse(raw||m.date||'');
      const status=String(m.status||'').trim(),ended=m.matchEnded===true||endedStatus.test(status);
      const live=m.matchStarted===true&&!ended;
      const upcoming=Number.isFinite(start)&&start>now&&start<=horizon&&!ended;
      if(ended||(!live&&!upcoming))return null;
      return {id:String(m.id),name,teams,venue:String(m.venue||''),date:m.date||'',dateTimeGMT:raw,matchType:m.matchType||'t20',status:status||(live?'Live':'Upcoming'),fantasyEnabled:m.fantasyEnabled===true,matchStarted:live,matchEnded:ended};
    }).filter(Boolean).sort((a,b)=>{if(a.matchStarted!==b.matchStarted)return a.matchStarted?-1:1;return Date.parse(a.dateTimeGMT)-Date.parse(b.dateTimeGMT);});
    res.set('Cache-Control','private, max-age=30');res.json({ok:true,matches});
  }catch(e){next(e);}
});
router.get('/matches/:id/squad',auth,async(req,res,next)=>{
  try {
    const id=String(req.params.id||'').slice(0,100);
    const data=await cricketApi('match_squad',{id,offset:0});
    const raw=Array.isArray(data)?data:(Array.isArray(data?.teams)?data.teams:(Array.isArray(data?.team)?data.team:[]));
    const teams=raw.map(t=>{
      const teamName=String(t.teamName||t.name||'');
      const players=(Array.isArray(t.players)?t.players:[]).map(p=>({id:String(p.id||p.pid||p.playerId||p.name||''),name:String(p.name||p.fullName||''),role:String(p.role||p.playingRole||'Player'),team:teamName})).filter(p=>p.id&&p.name);
      return {teamName,players};
    }).filter(t=>t.players.length);
    const count=teams.reduce((n,t)=>n+t.players.length,0);
    res.json({ok:true,teams,playerCount:count,playersAvailable:count>=11,reason:count<11?'The cricket data provider has not published a complete fantasy squad for this fixture yet.': ''});
  }catch(e){
    const message=/fantasy|squad|not available|not found|plan|subscription/i.test(e.message)?'The cricket data provider has not published a fantasy squad for this fixture yet. Please choose another fantasy-enabled match.':e.message;
    res.status(502).json({error:message});
  }
});
router.get('/slots',auth,async(req,res,next)=>{
  try{
    const r=await pool.query(`SELECT s.code,s.match_name,s.match_date,s.status,s.created_at,
      CASE WHEN s.owner_id=$1 THEN 'owner' ELSE 'guest' END AS my_role,
      u1.display_name AS owner_name,u2.display_name AS guest_name
      FROM cricket_slots s JOIN cricket_users u1 ON u1.id=s.owner_id LEFT JOIN cricket_users u2 ON u2.id=s.guest_id
      WHERE s.owner_id=$1 OR s.guest_id=$1 ORDER BY s.created_at DESC LIMIT 30`,[req.cricketUser.id]);
    res.json({ok:true,slots:r.rows});
  }catch(e){next(e);}
});
router.post('/slots',auth,async(req,res,next)=>{
  try {
    const {matchId,matchName,matchType,matchDate,matchVenue,roster}=req.body||{};
    if(!matchId||!matchName||!Array.isArray(roster)) return res.status(400).json({error:'Match details are required.'});
    if(roster.length>60) return res.status(400).json({error:'Player list exceeds the allowed limit.'});
    const players=roster.filter(p=>p&&p.id&&p.name).map(p=>({id:String(p.id).slice(0,100),name:String(p.name).slice(0,120),role:String(p.role||'Player').slice(0,40),team:String(p.team||'').slice(0,100)}));
    if((players.length!==0&&players.length<11) || new Set(players.map(p=>p.id)).size!==players.length) return res.status(400).json({error:'The player list is invalid.'});
    let code;
    for(let i=0;i<5;i++){code=safeCode();try{const r=await pool.query('INSERT INTO cricket_slots(code,match_id,match_name,match_type,match_date,match_venue,roster,owner_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,code,match_id,match_name,match_type,match_date,status,created_at',[code,String(matchId).slice(0,120),String(matchName).slice(0,200),String(matchType||'t20').slice(0,20),String(matchDate||'').slice(0,30),String(matchVenue||'').slice(0,200),JSON.stringify(players),req.cricketUser.id]);return res.status(201).json({ok:true,slot:r.rows[0]});}catch(e){if(e.code!=='23505')throw e;}}
    throw new Error('Could not create a private invite code. Please try again.');
  }catch(e){next(e);}
});
router.post('/slots/:code/join',auth,async(req,res,next)=>{
  try {
    const code=String(req.params.code||'').toUpperCase().replace(/[^A-F0-9]/g,'').slice(0,8);
    const r=await pool.query(`UPDATE cricket_slots SET guest_id=$1,status='locked',updated_at=now() WHERE code=$2 AND owner_id<>$1 AND guest_id IS NULL AND status='open' RETURNING id,code,match_id,match_name,match_type,match_date,roster,owner_id,guest_id,status`,[req.cricketUser.id,code]);
    if(!r.rowCount) return res.status(409).json({error:'This code is invalid or the match already has two players.'});
    res.json({ok:true,slot:r.rows[0]});
  }catch(e){next(e);}
});
router.get('/slots/:code/squad',auth,async(req,res,next)=>{
  try{
    const code=String(req.params.code||'').toUpperCase().slice(0,8);
    const sr=await pool.query('SELECT id,match_id,roster FROM cricket_slots WHERE code=$1 AND (owner_id=$2 OR guest_id=$2)',[code,req.cricketUser.id]);
    if(!sr.rowCount)return res.status(404).json({error:'Match not found or you do not have access.'});
    const data=await cricketApi('match_squad',{id:sr.rows[0].match_id,offset:0});
    const raw=Array.isArray(data)?data:(Array.isArray(data?.teams)?data.teams:(Array.isArray(data?.team)?data.team:[]));
    const teams=raw.map(t=>{
      const teamName=String(t.teamName||t.name||'');
      const players=(Array.isArray(t.players)?t.players:[]).map(p=>({id:String(p.id||p.pid||p.playerId||p.name||''),name:String(p.name||p.fullName||''),role:String(p.role||p.playingRole||'Player'),team:teamName})).filter(p=>p.id&&p.name);
      return {teamName,players};
    }).filter(t=>t.players.length);
    const roster=teams.flatMap(t=>t.players);
    if(roster.length>=11)await pool.query('UPDATE cricket_slots SET roster=$1,updated_at=now() WHERE id=$2',[JSON.stringify(roster),sr.rows[0].id]);
    res.json({ok:true,teams,roster:roster.length>=11?roster:(sr.rows[0].roster||[]),playersAvailable:roster.length>=11,playerCount:roster.length});
  }catch(e){res.status(502).json({error:'The provider has not published a fantasy squad for this match yet. The private room is ready; player selection will open when the official squad is available.'});}
});
router.get('/slots/:code',auth,async(req,res,next)=>{
  try{
    const code=String(req.params.code||'').toUpperCase().slice(0,8);
    const r=await pool.query(`SELECT s.id,s.code,s.match_id,s.match_name,s.match_type,s.match_date,s.match_venue,s.roster,s.owner_id,s.guest_id,s.status,s.created_at,
      u1.display_name AS owner_name,u2.display_name AS guest_name
      FROM cricket_slots s JOIN cricket_users u1 ON u1.id=s.owner_id LEFT JOIN cricket_users u2 ON u2.id=s.guest_id
      WHERE s.code=$1 AND (s.owner_id=$2 OR s.guest_id=$2)`,[code,req.cricketUser.id]);
    if(!r.rowCount)return res.status(404).json({error:'Match not found or you do not have access.'});
    const slot=r.rows[0],teams=await pool.query('SELECT user_id,player_ids,captain_id,vice_captain_id,total_points,updated_at FROM cricket_teams WHERE slot_id=$1',[slot.id]);
    res.json({ok:true,slot,teams:teams.rows});
  }catch(e){next(e);}
});
router.put('/slots/:code/team',auth,async(req,res,next)=>{
  try{
    const code=String(req.params.code||'').toUpperCase().slice(0,8),{playerIds,captainId,viceCaptainId}=req.body||{};
    const slotResult=await pool.query('SELECT * FROM cricket_slots WHERE code=$1 AND (owner_id=$2 OR guest_id=$2)',[code,req.cricketUser.id]);
    if(!slotResult.rowCount)return res.status(404).json({error:'Match not found.'});
    const slot=slotResult.rows[0],roster=slot.roster||[],ids=Array.isArray(playerIds)?playerIds.map(String):[];
    if(ids.length!==11||new Set(ids).size!==11||ids.some(id=>!roster.some(p=>p.id===id)))return res.status(400).json({error:'Please select exactly 11 players.'});
    if(!ids.includes(String(captainId))||!ids.includes(String(viceCaptainId))||captainId===viceCaptainId)return res.status(400).json({error:'Captain and Vice-Captain must be different players.'});
    if(slot.status==='completed')return res.status(409).json({error:'This match room has been completed.'});
    const result=await pool.query(`INSERT INTO cricket_teams(slot_id,user_id,player_ids,captain_id,vice_captain_id)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(slot_id,user_id) DO UPDATE SET player_ids=EXCLUDED.player_ids,captain_id=EXCLUDED.captain_id,vice_captain_id=EXCLUDED.vice_captain_id,updated_at=now()
      RETURNING player_ids,captain_id,vice_captain_id,updated_at`,[slot.id,req.cricketUser.id,JSON.stringify(ids),String(captainId),String(viceCaptainId)]);
    res.json({ok:true,team:result.rows[0]});
  }catch(e){next(e);}
});
router.get('/slots/:code/points',auth,async(req,res,next)=>{
  try{
    const code=String(req.params.code||'').toUpperCase().slice(0,8);
    const sr=await pool.query('SELECT * FROM cricket_slots WHERE code=$1 AND (owner_id=$2 OR guest_id=$2)',[code,req.cricketUser.id]);
    if(!sr.rowCount)return res.status(404).json({error:'Match not found.'});
    const slot=sr.rows[0], data=await cricketApi('match_points',{id:slot.match_id,offset:0});
    const byName=new Map();
    for(const inn of (data?.innings||[])){
      for(const kind of ['batting','bowling','catching']){
        for(const p of (inn[kind]||[])){
          const key=String(p.name||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
          if(!key)continue;
          byName.set(key,(byName.get(key)||0)+(Number(p.points)||0));
        }
      }
    }
    const teams=await pool.query('SELECT t.user_id,t.player_ids,t.captain_id,t.vice_captain_id,u.display_name FROM cricket_teams t JOIN cricket_users u ON u.id=t.user_id WHERE t.slot_id=$1',[slot.id]);
    const scored=teams.rows.map(t=>{
      let total=0;
      for(const id of (t.player_ids||[])){
        const player=(slot.roster||[]).find(p=>p.id===id);
        const key=String(player?.name||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
        const points=byName.get(key)||0;
        total+=points*(id===t.captain_id?2:id===t.vice_captain_id?1.5:1);
      }
      return {userId:t.user_id,name:t.display_name,totalPoints:Math.round(total*100)/100};
    });
    for(const t of scored)await pool.query('UPDATE cricket_teams SET total_points=$1,updated_at=now() WHERE slot_id=$2 AND user_id=$3',[t.totalPoints,slot.id,t.userId]);
    res.json({ok:true,matchStatus:data?.status||'',scored,updatedAt:new Date().toISOString()});
  }catch(e){next(e);}
});

router.get('/admin/overview',async(req,res,next)=>{
  try{
    const expected=process.env.ADMIN_PASSWORD||'';
    const supplied=String(req.headers['x-admin-password']||'');
    if(!expected) return res.status(503).json({error:'Admin access is not configured.'});
    const a=Buffer.from(supplied),b=Buffer.from(expected);
    if(a.length!==b.length||!crypto.timingSafeEqual(a,b)) return res.status(401).json({error:'Incorrect admin password.'});
    await ready();
    const [users,slots]=await Promise.all([
      pool.query(`SELECT u.id,u.email,u.display_name,u.avatar_url,u.created_at,u.last_seen_at,
        COUNT(DISTINCT s.id)::int AS match_rooms
        FROM cricket_users u LEFT JOIN cricket_slots s ON s.owner_id=u.id OR s.guest_id=u.id
        GROUP BY u.id ORDER BY u.last_seen_at DESC`),
      pool.query(`SELECT s.id,s.code,s.match_id,s.match_name,s.match_type,s.match_date,s.status,s.created_at,
        owner.email AS owner_email,owner.display_name AS owner_name,
        guest.email AS guest_email,guest.display_name AS guest_name,
        COUNT(DISTINCT t.user_id)::int AS teams_saved
        FROM cricket_slots s JOIN cricket_users owner ON owner.id=s.owner_id
        LEFT JOIN cricket_users guest ON guest.id=s.guest_id
        LEFT JOIN cricket_teams t ON t.slot_id=s.id
        GROUP BY s.id,owner.email,owner.display_name,guest.email,guest.display_name
        ORDER BY s.created_at DESC LIMIT 500`)
    ]);
    res.set('Cache-Control','no-store');
    res.json({ok:true,users:users.rows,slots:slots.rows,totals:{users:users.rowCount,rooms:slots.rowCount,openRooms:slots.rows.filter(x=>x.status==='open').length}});
  }catch(e){next(e);}
});
router.use((err,_req,res,_next)=>{console.error('Cricket Club API:',err.message);res.status(500).json({error:err.message||'Server error. Please try again.'});});
module.exports=router;
