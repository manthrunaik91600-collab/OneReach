const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const analyticsDb = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 8000 }) : null;
const analyticsDbReady = analyticsDb ? analyticsDb.query("CREATE TABLE IF NOT EXISTS daily_analytics (day date PRIMARY KEY, page_views integer NOT NULL DEFAULT 0, visitor_hashes jsonb NOT NULL DEFAULT '[]'::jsonb)") : Promise.resolve();
if (analyticsDb) analyticsDb.on('error', err => console.error('Analytics database pool error:', err.message));

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'site-data.json');
const ANALYTICS_FILE = path.join(DATA_DIR, 'daily-visits.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const WA_NUMBER = (process.env.WHATSAPP_NUMBER || '919160086793').replace(/\D/g, '');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { if (req.originalUrl.startsWith('/webhooks/whatsapp')) req.rawBody = Buffer.from(buf); } }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/api/cricket', require('./cricket-router'));
app.get('/cricket', (_req, res) => res.sendFile(path.join(__dirname, 'cricket.html')));
app.get('/cricket/admin', (_req, res) => res.sendFile(path.join(__dirname, 'cricket-admin.html')));
app.use(express.static(__dirname, { index: 'index.html', dotfiles: 'ignore', setHeaders: (res, filePath) => {
  const blocked = ['server.js', 'package.json', 'render.yaml', 'README.md', '.gitignore'];
  if (blocked.includes(path.basename(filePath))) res.status(404);
}}));

const defaults = {
  brand: 'One Reach',
  tagline: 'One trusted reach. Multiple business solutions.',
  aboutTitle: 'Business gets easier when everything connects.',
  aboutText: 'One Reach brings useful services and business opportunities together in one place. We help individuals, families, retailers and businesses connect with the right service and move forward with confidence.',
  ownerName: 'Mantru',
  ownerPhoto: '/mantru.jpg',
  contactNote: 'Tell us what you need. We will connect with you directly.',
  services: [
     {id:'bus-ticket-booking', title:'Bus Ticket Booking', subtitle:'Book bus tickets for your journey', description:'Enquire about bus options for your route. Share your travel date, passenger count and preferred bus type to check availability and fares with the operator. Ticket confirmation and final fare are subject to operator availability.', image:'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I need help with bus ticket booking. From: __ To: __ Travel date: __ Passengers: __ Preferred bus type: __ Please share available options and fares.'},
 {id:'ezzygo', title:'EzzyGo Bidding For All Your Needs On Your Budget', subtitle:'Bidding for all your needs on your budget', description:'Share your requirement and budget to explore suitable options through EzzyGo.', image:'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in EzzyGo Bidding for my needs and budget.'},
    {id:'loans', title:'Home Loan | Mortgage Loan | NRI Mortgage Loan | Loan Against Property', subtitle:'Home Loan • Mortgage Loan • NRI Mortgage Loan • Loan Against Property', description:'Enquire about home loans, mortgage loans, NRI mortgage loans and loan against property.', image:'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in Home Loan / Mortgage Loan / NRI Mortgage Loan / Loan Against Property. Please contact me.'},
    {id:'act-fibernet', title:'ACT Fibernet New Connections', subtitle:'New ACT Fibernet connections', description:'Request information about a new ACT Fibernet connection and available plans in your area.', image:'https://static.toiimg.com/thumb/msid-125814947,width-1280,height-720,resizemode-4/125814947.jpg', message:'Hi One Reach, I am interested in a new ACT Fibernet connection. Please contact me.'},
    {id:'kotak', title:'Kotak Bank 0 Balance Account', subtitle:'Zero-balance account enquiry', description:'Ask for current eligibility, account features and the official account-opening process.', image:'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/09/f9/7f/09f97f48-d7a9-2435-8a5a-6ebd36a600df/AppIcon-1x_U007emarketing-0-7-0-85-220-0.png/1200x630wa.png', message:'Hi One Reach, I am interested in a Kotak Bank zero-balance account. Please share details.'},
    {id:'credit-cards', title:'Credit Cards', subtitle:'Credit card enquiry', description:'Enquire about credit-card options, eligibility criteria, fees and application requirements.', image:'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in Credit Cards. Please contact me with available options.'},
    {id:'plots', title:'Plots Buying & Selling', subtitle:'Plot buying and selling enquiries', description:'Tell us whether you want to buy or sell a plot, your preferred location and budget.', image:'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in buying or selling plots. Please contact me.'},
    {id:'flats-buy-sell', title:'Flats Buying & Selling', subtitle:'Buy or sell residential flats', description:'Enquire about buying or selling a flat. Share your preferred location, budget or property details to get started.', image:'https://images.unsplash.com/photo-1460317442991-0ec209397118?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in buying or selling a flat. Please contact me.'},
    {id:'tata-aia-life-insurance', title:'Tata AIA Life Insurance', subtitle:'Life insurance plan enquiries', description:'Request information about Tata AIA Life Insurance plans, features and eligibility, and confirm policy details directly with the insurer or an authorised representative. Terms and eligibility apply.', image:'https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I would like information about Tata AIA Life Insurance plans. Please connect me with the appropriate authorised representative.'},
    {id:'villas-buy-sell', title:'Villas Buying & Selling', subtitle:'Buy or sell residential villas', description:'Enquire about buying or selling a villa. Share your preferred location, budget or property details to get started.', image:'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in buying or selling a villa. Please contact me.'},
    {id:'bricks', title:'Red Clay Bricks', subtitle:'Red clay brick supply enquiries', description:'Share your project location and quantity requirement to enquire about red clay bricks.', image:'https://solusipasir.com/asset_img/jual-batu-bata-merah-siap-kirim-24-jam-jabodetabek.webp', message:'Hi One Reach, I am interested in Red Clay Bricks. Please share pricing and availability.'},
    {id:'precast', title:'Pre Casting Walls', subtitle:'Pre-cast walls for plots and farming lands', description:'Enquire about pre-cast wall options for your plot, home, farm or commercial property.', image:'https://www.mohiraprecast.com/images/img/index6.jpg', message:'Hi One Reach, I am interested in Pre-Casting / Pre-Cast Compound Walls. Please contact me.'},
    {id:'gold-loan', title:'Gold Loan', subtitle:'Gold loan enquiry', description:'Enquire about gold loan options, eligible loan amounts, interest rates, fees and repayment terms. Final eligibility and terms depend on the lender.', image:'https://images.unsplash.com/photo-1610375461246-83df859d849d?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in a Gold Loan. Please share available options, eligibility and terms.'},
    {id:'transport-service', title:'Transport Service', subtitle:'Transport and goods movement enquiries', description:'Share your pickup and delivery locations, goods type and approximate load to enquire about suitable transport options and pricing.', image:'https://images.unsplash.com/photo-1519003722824-194d4455a60c?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in Transport Services. Please contact me to discuss my pickup, delivery and load requirements.'},
    {id:'vyapar-software', title:'Vyapar Billing & Accounting Software', subtitle:'GST billing, invoicing, inventory and business reports', description:'Simplify business operations with billing, GST invoices, stock management, expense tracking and business reports. Enquire about available plans and a demo.', image:'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I am interested in Vyapar Billing & Accounting Software. Please share available plans, pricing, features and demo details.'},
    {id:'ghmc-municipal-services', title:'GHMC & Municipal Services', subtitle:'Building Permission • LRS Regularisation • Water Connection • Layout & Registration', description:'Assistance and guidance for GHMC / municipal-related enquiries, including building permission, regular LRS work, water connection, OC / mortgage release, layout permission, registration work and old-date LRS matters (2007–2008). Requirements, eligibility and approvals are subject to the concerned authority and applicable rules.', image:'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1000&q=85', message:'Hi One Reach, I need assistance with GHMC / Municipal Services. My requirement is: Building Permission / Regular LRS Work / Water Connection / OC or Mortgage Release / Layout Permission / Registration Work / Old-date LRS (2007–2008). Please contact me to discuss the documents and process.'}
  ]
};

function loadData() {
  try {
    const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const merged = {...defaults, ...saved};
    if (!merged.ownerPhoto || merged.ownerPhoto === '/images/mantru.jpg') merged.ownerPhoto = defaults.ownerPhoto;
    if (Array.isArray(saved.services)) {
      const savedById = new Map(saved.services.filter(x => x && x.id).map(x => [String(x.id), x]));
      const baseServices = defaults.services.map(def => {
        const prior = savedById.get(def.id) || saved.services.find(x => x && x.title === def.title) || {};
        const item = {...def, ...prior, id:def.id};
        // Keep the ten original cards in their agreed order, while preserving admin edits.
        if (!String(prior.image || '').startsWith('/uploads/') && (!prior.image || prior.image.startsWith('https://images.unsplash.com/'))) {
          item.image = def.image;
        }
        if (def.id === 'precast' && (!prior.subtitle || prior.subtitle === 'A smart boundary solution')) item.subtitle = def.subtitle;
        if (def.id === 'precast' && (!prior.description || prior.description.includes('pre-cast wall options'))) item.description = def.description;
        if (def.id === 'precast' && (!prior.message || prior.message.includes('Pre-Casting / Pre-Cast Compound Walls'))) item.message = def.message;
        return item;
      });
      const known = new Set([...defaults.services.map(x => x.id), 'leads', 'kirana']);
      const extras = saved.services.filter(x => x && x.id && !known.has(String(x.id))).map(x => ({
        id:String(x.id).slice(0,80),
        title:String(x.title || 'New service').slice(0,120),
        subtitle:String(x.subtitle || '').slice(0,180),
        description:String(x.description || '').slice(0,1200),
        image:String(x.image || '').slice(0,1000),
        message:String(x.message || '').slice(0,1200)
      }));
      merged.services = [...baseServices, ...extras];
    } else {
      merged.services = defaults.services;
    }
    return merged;
  } catch { return structuredClone(defaults); }
}
function saveData(data) {
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2));
  fs.renameSync(temp, DATA_FILE);
}
if (!fs.existsSync(DATA_FILE)) saveData(defaults);

// Privacy-conscious daily analytics: store a random browser ID hash only, never names,
// phone numbers, IP addresses, or full browsing fingerprints. Render disk keeps history.
function indiaDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(date);
  const get = type => parts.find(p => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function loadAnalytics() {
  try {
    const raw = JSON.parse(fs.readFileSync(ANALYTICS_FILE, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) {
      throw new Error('Visitor analytics file has an invalid format');
    }
    return raw;
  } catch (err) {
    if (err.code === 'ENOENT') return {days:{}};
    // Do not silently pretend that a damaged/unreadable file is empty: that can overwrite history.
    throw err;
  }
}
function saveAnalytics(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temp = ANALYTICS_FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data), {encoding:'utf8', mode:0o600});
  fs.renameSync(temp, ANALYTICS_FILE);
}

function auth(req, res, next) {
  const token = req.headers['x-admin-password'];
  if (!ADMIN_PASSWORD) return res.status(503).json({error:'Admin is not configured. Set ADMIN_PASSWORD in Render Environment.'});
  if (token !== ADMIN_PASSWORD) return res.status(401).json({error:'Incorrect admin password.'});
  next();
}
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10) || '.jpg';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2,8)}${ext}`);
  }
});
const upload = multer({storage, limits:{fileSize: 8 * 1024 * 1024}, fileFilter: (_req, file, cb) => {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) return cb(new Error('Upload JPG, PNG, WEBP or GIF images only.'));
  cb(null, true);
}});

app.get('/api/health', (_req, res) => {
  try {
    fs.mkdirSync(DATA_DIR, {recursive:true});
    fs.accessSync(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);
    res.set('Cache-Control','no-store');
    res.json({ok:true, service:'One Reach', analyticsStorage:'writable', dataDir:DATA_DIR});
  } catch (err) {
    console.error('One Reach storage health check failed:', err);
    res.status(500).json({ok:false, service:'One Reach', analyticsStorage:'unavailable'});
  }
});
app.post('/api/analytics/visit', async (req, res) => {
  res.set('Cache-Control','no-store');
  try {
    const visitorId = String((req.body || {}).visitorId || '').trim();
    if (!/^[a-zA-Z0-9_-]{16,100}$/.test(visitorId)) return res.status(400).json({ok:false,error:'Invalid visitor ID'});
    const day = indiaDayKey();
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(visitorId).digest('hex');
    if (analyticsDb) {
      await analyticsDbReady;
      await analyticsDb.query(
        "INSERT INTO daily_analytics (day, page_views, visitor_hashes) VALUES ($1::date, 1, jsonb_build_array($2::text)) ON CONFLICT (day) DO UPDATE SET page_views = daily_analytics.page_views + 1, visitor_hashes = CASE WHEN daily_analytics.visitor_hashes @> jsonb_build_array($2::text) THEN daily_analytics.visitor_hashes ELSE daily_analytics.visitor_hashes || jsonb_build_array($2::text) END",
        [day, hash]
      );
    } else {
      const analytics = loadAnalytics();
      if (!analytics.days[day]) analytics.days[day] = {pageViews:0, uniqueVisitors:0, visitorHashes:[]};
      const record = analytics.days[day];
      if (!Array.isArray(record.visitorHashes)) record.visitorHashes = [];
      record.pageViews = Math.max(0, Number(record.pageViews) || 0) + 1;
      if (!record.visitorHashes.includes(hash)) record.visitorHashes.push(hash);
      record.uniqueVisitors = record.visitorHashes.length;
      saveAnalytics(analytics);
    }
    res.status(200).json({ok:true, recorded:true, date:day, storage:analyticsDb ? 'postgres' : 'file'});
  } catch (err) {
    console.error('Visitor analytics save failed:', err);
    res.status(500).json({ok:false,error:'Visitor analytics could not be saved. Check DATABASE_URL and database logs.'});
  }
});
app.get('/api/admin/analytics', auth, async (_req, res) => {
  try {
    let days;
    if (analyticsDb) {
      await analyticsDbReady;
      const result = await analyticsDb.query("SELECT to_char(day, 'YYYY-MM-DD') AS date, page_views AS \"pageViews\", jsonb_array_length(visitor_hashes) AS \"uniqueVisitors\" FROM daily_analytics ORDER BY day DESC");
      days = result.rows.map(row => ({date:row.date,pageViews:Math.max(0,Number(row.pageViews)||0),uniqueVisitors:Math.max(0,Number(row.uniqueVisitors)||0)}));
    } else {
      const analytics = loadAnalytics();
      days = Object.entries(analytics.days).map(([date, value]) => ({
        date,
        pageViews:Math.max(0, Number(value.pageViews)||0),
        uniqueVisitors:Array.isArray(value.visitorHashes) ? value.visitorHashes.length : Math.max(0, Number(value.uniqueVisitors)||0)
      })).sort((a,b)=>b.date.localeCompare(a.date));
    }
    const totals = days.reduce((acc,d)=>({pageViews:acc.pageViews+d.pageViews, uniqueVisitorDays:acc.uniqueVisitorDays+d.uniqueVisitors}),{pageViews:0,uniqueVisitorDays:0});
    res.set('Cache-Control','no-store');
    res.json({ok:true, storage:analyticsDb ? 'postgres' : 'file', days, totals:{pageViews:totals.pageViews, uniqueVisitors:totals.uniqueVisitorDays, uniqueVisitorDays:totals.uniqueVisitorDays}});
  } catch (err) {
    console.error('Visitor analytics report failed:', err);
    res.set('Cache-Control','no-store');
    res.status(500).json({ok:false,error:'Visitor report could not be read. Check DATABASE_URL and database logs.'});
  }
});
app.get('/api/site', (_req, res) => {
  const data = loadData();
  res.json({whatsappNumber:WA_NUMBER, brand:data.brand, tagline:data.tagline, aboutTitle:data.aboutTitle, aboutText:data.aboutText, ownerName:data.ownerName, ownerPhoto:data.ownerPhoto, contactNote:data.contactNote, services:data.services});
});
app.post('/api/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({error:'Admin is not configured. Set ADMIN_PASSWORD in Render Environment.'});
  if ((req.body.password || '') !== ADMIN_PASSWORD) return res.status(401).json({error:'Incorrect password.'});
  res.json({ok:true});
});
app.put('/api/admin/site', auth, (req, res) => {
  const current = loadData();
  const incoming = req.body || {};
  for (const key of ['brand','tagline','aboutTitle','aboutText','ownerName','ownerPhoto','contactNote']) {
    if (typeof incoming[key] === 'string') current[key] = incoming[key].slice(0, 5000);
  }
  if (Array.isArray(incoming.services) && incoming.services.length >= 1 && incoming.services.length <= 100) {
    const seen = new Set();
    const services = [];
    for (const s of incoming.services) {
      if (!s || !String(s.id || '').trim()) continue;
      const id = String(s.id).trim().slice(0,80);
      if (seen.has(id)) return res.status(400).json({error:'Service IDs must be unique. Please check the service cards.'});
      seen.add(id);
      const title = String(s.title || '').trim().slice(0,120);
      if (!title) return res.status(400).json({error:'Every service needs a title.'});
      services.push({
        id,
        title,
        subtitle:String(s.subtitle || '').slice(0,180),
        description:String(s.description || '').slice(0,1200),
        image:String(s.image || '').slice(0,1000),
        message:String(s.message || '').slice(0,1200)
      });
    }
    if (services.length < 1) return res.status(400).json({error:'At least one service must remain on the website.'});
    current.services = services;
  }
  saveData(current);
  res.json({ok:true, data:current});
});
app.post('/api/admin/upload', auth, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({error:'Choose an image first.'});
  res.json({ok:true, url:'/uploads/' + req.file.filename});
});

/* One Reach CRM: persistent lead and employee records */

/* Official Meta WhatsApp Cloud API webhook. Complete Coexistence onboarding in Meta first. */
const WA_VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || '';
const WA_APP_SECRET = process.env.META_APP_SECRET || '';
function saveWhatsappEvent(event) {
  const crm=loadCrm();
  crm.messages=Array.isArray(crm.messages)?crm.messages:[];
  if(event.messageId && crm.messages.some(x=>x.messageId===event.messageId)) return;
  const digits=String(event.from||'').replace(/\\D/g,'');
  let lead=crm.leads.find(x=>{const p=String(x.phone||'').replace(/\\D/g,'');return p && (p.endsWith(digits)||digits.endsWith(p));});
  const record={id:require('crypto').randomUUID(),messageId:event.messageId||'',from:event.from||'',contactName:event.contactName||'',text:event.text||'',messageType:event.messageType||'unknown',timestamp:event.timestamp||new Date().toISOString(),direction:'inbound',leadId:null,status:'received'};
  if(!lead){
    const now=new Date().toISOString();
    lead={id:require('crypto').randomUUID(),name:event.contactName||event.from||'WhatsApp Customer',phone:event.from||'',service:'',area:'',requirement:'',source:'WhatsApp',sourceDetail:'Incoming WhatsApp message',status:'New',qualified:false,assignedTo:'',assignedDate:'',firstFollowUpDate:'',nextFollowUpDate:'',expectedCloseDate:'',notes:'',activities:[{at:now,action:'WhatsApp enquiry received',details:(event.text||'Incoming '+(event.messageType||'message')).slice(0,500)}],createdAt:now,updatedAt:now};
    crm.leads.unshift(lead);
  } else {
    lead.lastWhatsappMessageAt=record.timestamp;lead.updatedAt=new Date().toISOString();lead.activities=Array.isArray(lead.activities)?lead.activities:[];lead.activities.unshift({at:new Date().toISOString(),action:'WhatsApp message received',details:(record.text||'Incoming '+record.messageType).slice(0,500)});
  }
  record.leadId=lead.id;
  crm.messages.unshift(record);
  saveCrm(crm);
}
app.get('/webhooks/whatsapp',(req,res)=>{
  const mode=req.query['hub.mode'], token=req.query['hub.verify_token'], challenge=req.query['hub.challenge'];
  if(mode==='subscribe' && WA_VERIFY_TOKEN && token===WA_VERIFY_TOKEN) return res.status(200).type('text/plain').send(String(challenge||''));
  return res.sendStatus(403);
});
app.post('/webhooks/whatsapp',(req,res)=>{
  try{
    if(!WA_APP_SECRET) return res.sendStatus(503);
    const signature=req.get('x-hub-signature-256')||'';
    const expected='sha256='+require('crypto').createHmac('sha256',WA_APP_SECRET).update(req.rawBody||Buffer.alloc(0)).digest('hex');
    const a=Buffer.from(signature),b=Buffer.from(expected);
    if(a.length!==b.length||!require('crypto').timingSafeEqual(a,b)) return res.sendStatus(401);
    const body=req.body||{};
    if(body.object!=='whatsapp_business_account') return res.sendStatus(404);
    for(const entry of (body.entry||[])) for(const change of (entry.changes||[])){
      const value=change.value||{},contacts=value.contacts||[];
      for(const msg of (value.messages||[])){
        const contact=contacts.find(c=>c.wa_id===msg.from)||{};
        let text='';
        if(msg.text?.body) text=msg.text.body;
        else if(msg.button?.text) text=msg.button.text;
        else if(msg.interactive?.button_reply?.title) text=msg.interactive.button_reply.title;
        else if(msg.interactive?.list_reply?.title) text=msg.interactive.list_reply.title;
        saveWhatsappEvent({messageId:msg.id,from:msg.from,contactName:contact.profile?.name||'',text,messageType:msg.type,timestamp:msg.timestamp?new Date(Number(msg.timestamp)*1000).toISOString():new Date().toISOString()});
      }
    }
    return res.sendStatus(200);
  }catch(err){console.error('WhatsApp webhook failed:',err);return res.sendStatus(500);}
});
app.get('/api/admin/crm/whatsapp/messages',auth,(req,res)=>{
  try{const crm=loadCrm();res.set('Cache-Control','no-store');res.json({ok:true,messages:crm.messages||[]});}
  catch(err){console.error('WhatsApp inbox read failed:',err);res.status(500).json({error:'WhatsApp inbox unavailable.'});}
});

const CRM_FILE = path.join(DATA_DIR, 'crm-data.json');
function loadCrm() {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(CRM_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    value = {leads:[],employees:[],dsas:[],messages:[]};
  }
  const crm = { leads:Array.isArray(value.leads)?value.leads:[], employees:Array.isArray(value.employees)?value.employees:[], dsas:Array.isArray(value.dsas)?value.dsas:[], messages:Array.isArray(value.messages)?value.messages:[] };
  const importedAt = new Date().toISOString();
  const importedLeads = [
    {
      id:'or-import-bhaskar-20261227', name:'Devarapalli Bhaskar', phone:'+91 72073 46496',
      service:'Loan Against Property / Property-backed Top-up', loanCategory:'Loan Against Property (LAP) / Top-up',
      area:'Hyderabad – ECIL / Kapra', applicantProfile:'Individual – Salaried',
      loanAmount:'4500000', monthlyIncome:'53000', cibilScore:'736',
      propertyType:'Owned self-occupied residential/commercial property', propertyLocation:'1-162/2/1 Gandhinagar, Kapra, Hyderabad – 500062', propertyValue:'13000000',
      lenderName:'Graham Housing Finance', requirement:'Purpose: consolidate 5 active loans into one structured property-backed EMI (debt consolidation). Existing sanctioned amount ₹27,70,000; current outstanding ₹26,60,000; monthly EMI ₹29,400; 5 running loan accounts. Occupation: Lab Technician at Simplify Wellness India Pvt Ltd. Annual turnover field shown as ₹6,00,000 (FY1). Existing mortgage: Yes, Graham Housing Finance. Legal notice/recovery: No. Documents shown received: PAN, address proof, CIBIL report, bank statements, property papers. Status in source profile: Verified & complete for DSA assessment.',
      documentStatus:'Complete', fileStage:'Enquiry Received', source:'Manual', sourceDetail:'Imported from customer loan profile image – Devarapalli Bhaskar – 27/12/2026',
      notes:'Source profile lists monthly salary ₹53,000, CIBIL 736 (verified 26 Dec 2026), property value ₹1.30 Cr and existing Graham Housing Finance loan. Verify all details and current lender statement with customer.',
      status:'New', qualified:false, assignedTo:'', assignedDate:'', firstFollowUpDate:'', nextFollowUpDate:'', expectedCloseDate:'', dsaId:'',
      fileSentDate:'', lenderReference:'', dsaFollowUpDate:'', sanctionAmount:'', disbursedAmount:'', lenderFeedback:'',
      activities:[{at:importedAt,action:'Loan file imported',details:'Imported from first customer profile image; source values retained for verification.'}],createdAt:importedAt,updatedAt:importedAt
    },
    {
      id:'or-import-gh-rajesekhar-20261227', name:'GH Rajasekhar', phone:'+91 97001 79399',
      service:'Secured Business Loan / Loan Against Property', loanCategory:'Business Loan / LAP',
      area:'Hyderabad, Telangana', applicantProfile:'Individual / Business Promoter',
      loanAmount:'180000000', cibilScore:'742',
      propertyType:'Owned commercial building / developed property', propertyLocation:'Hyderabad Urban Prime Area', propertyValue:'450000000',
      requirement:'Purpose: business expansion and working capital infusion. Requested tenure 5 years (60 months), monthly interest servicing. Repayment source: business cash flows and commercial receivables; rental yields also listed as income source. Security: commercial property / high-value collateral. Government registration value ₹18.50 Cr; estimated market value ₹45 Cr; ownership shown as owned with clear sale deed / no encumbrances. Occupation: Business Owner / Industrialist.',
      documentStatus:'Complete', fileStage:'Enquiry Received', source:'Manual', sourceDetail:'Imported from customer loan profile image – GH Rajasekhar – 27/12/2026',
      notes:'CIBIL 742 (verified report yes); KYC verified. PAN, Aadhaar/address proof, CIBIL report, 3 years ITR/audit reports, 12 months bank statements, title deed, property valuation and EC/search shown complete. DSA desk in source: Habsiguda, Hyderabad. Verify loan amount, collateral and documents independently.',
      status:'New', qualified:false, assignedTo:'', assignedDate:'', firstFollowUpDate:'', nextFollowUpDate:'', expectedCloseDate:'', dsaId:'',
      fileSentDate:'', lenderReference:'', dsaFollowUpDate:'', sanctionAmount:'', disbursedAmount:'', lenderFeedback:'',
      activities:[{at:importedAt,action:'Loan file imported',details:'Imported from second customer profile image; source values retained for verification.'}],createdAt:importedAt,updatedAt:importedAt
    },
    {
      id:'or-import-happle-steel-20261227', name:'Happle Steel Plant – Sree Vardhan Reddy', phone:'',
      service:'Corporate Business Finance / Plant Modernisation', loanCategory:'Corporate Business Loan',
      area:'Company: Ballari, Karnataka | Customer: Bangalore | Collateral: Madurawada, Vizag', applicantProfile:'Company / Corporate',
      loanAmount:'25000000000', monthlyIncome:'600000000', businessTurnover:'7000000000',
      propertyType:'Commercial open land – 20 acres', propertyLocation:'Madurawada, Vizag (Visakhapatnam, Andhra Pradesh)', propertyValue:'120000000000',
      requirement:'Company: Happle Steel Plant. Business: Iron / Steel Making; status ACTIVE; tax status Company IT Assessee. Promoter/Chairman: Sree Vardhan Reddy. Funding purpose: upgrade business / plant modernisation and expansion. Requested tenure 5 years (60 months), quarterly interest payment. Repayment source: iron & steel manufacturing business. Government value of collateral: ₹4,000 Cr. Existing banking/private loans: none listed; clear debt profile shown in source.',
      documentStatus:'Not Collected', fileStage:'Enquiry Received', source:'Manual', sourceDetail:'Imported from corporate loan profile image – Happle Steel Plant – 27/12/2026',
      notes:'Source image shows annual turnover ₹700 Cr, monthly income ₹60 Cr, estimated property market value ₹12,000 Cr and 20 acres at Madurawada, Vizag. No customer mobile number shown in source image. Contact number pending; verify company, promoter authority, financials, title and valuation.',
      status:'New', qualified:false, assignedTo:'', assignedDate:'', firstFollowUpDate:'', nextFollowUpDate:'', expectedCloseDate:'', dsaId:'',
      fileSentDate:'', lenderReference:'', dsaFollowUpDate:'', sanctionAmount:'', disbursedAmount:'', lenderFeedback:'',
      activities:[{at:importedAt,action:'Loan file imported',details:'Imported from third corporate loan profile image; no mobile number was visible in source image.'}],createdAt:importedAt,updatedAt:importedAt
    },
    {
      id:'or-import-padmavamsi-mall-20261227', name:'Padmavamsi Handloom and Textile Shopping Mall Pvt Ltd', phone:'',
      service:'Project Finance – PVT Mall Kompally', loanCategory:'Project Finance / Construction Finance',
      area:'Kompally, Hyderabad, Telangana', applicantProfile:'Private Limited Company',
      loanAmount:'1500000000', monthlyIncome:'5500000', businessTurnover:'100000000',
      propertyType:'Constructed land & commercial retail mall complex', propertyLocation:'Beside D-Mart, Kompally, near Suchitra NCL Colony, Hyderabad', propertyValue:'2750000000',
      lenderName:'Karnataka Bank Ltd.', requirement:'Project: PVT Mall – Kompally. Purpose: complete present project (construction & completion). Total land area: 11,022 sq yards. Promoters/owners: Sri Baratha Purushotham, Sri Chiliveru Kasinath & Others. Registered office: 5th Floor, PVT Market, Kothapet, Saroornagar, Rangareddy, Telangana. Requested tenure 3 years (36 months), half-yearly interest payment. Repayment source: existing projects and mall cash flows. Existing facility: Karnataka Bank approved ₹50 Cr in 2023; ₹31 Cr disbursed; active construction finance facility.',
      documentStatus:'Not Collected', fileStage:'Enquiry Received', source:'Manual', sourceDetail:'Imported from project funding profile image – Padmavamsi Mall Kompally – 27/12/2026',
      notes:'Source image shows annual turnover ₹10 Cr, monthly income approx. ₹55 Lakhs, market valuation ₹275 Cr and government registration value ₹13.44 Cr. Property/mall shown as mortgaged to second party. No customer mobile number shown. Verify promoter authority, lender outstanding, mortgage priority, title and project status.',
      status:'New', qualified:false, assignedTo:'', assignedDate:'', firstFollowUpDate:'', nextFollowUpDate:'', expectedCloseDate:'', dsaId:'',
      fileSentDate:'', lenderReference:'', dsaFollowUpDate:'', sanctionAmount:'', disbursedAmount:'', lenderFeedback:'',
      activities:[{at:importedAt,action:'Loan file imported',details:'Imported from fourth project funding profile image; no mobile number was visible in source image.'}],createdAt:importedAt,updatedAt:importedAt
    }
  ];
  let added = false;
  for (const lead of importedLeads) {
    if (!crm.leads.some(existing => existing.id === lead.id)) {
      crm.leads.unshift(lead);
      added = true;
    }
  }
  if (added) saveCrm(crm);
  return crm;
}
function saveCrm(value) {
  fs.mkdirSync(DATA_DIR,{recursive:true});
  const temp=CRM_FILE+'.'+process.pid+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(value,null,2),{encoding:'utf8',mode:0o600});
  fs.renameSync(temp,CRM_FILE);
}
const crmText=(v,max=500)=>String(v==null?'':v).trim().slice(0,max);
app.get('/api/admin/crm',auth,(req,res)=>{
  try { res.set('Cache-Control','no-store'); res.json({ok:true,...loadCrm()}); }
  catch(err){ console.error('CRM read failed:',err); res.status(500).json({error:'CRM data could not be read.'}); }
});
app.post('/api/admin/crm/leads',auth,(req,res)=>{
  try {
    const body=req.body||{}, name=crmText(body.name,120), phone=crmText(body.phone,30).replace(/[^+0-9]/g,'');
    if(!name||!phone) return res.status(400).json({error:'Customer name and mobile number are required.'});
    const crm=loadCrm();
    const duplicate=crm.leads.find(x=>x.phone.replace(/\D/g,'')===phone.replace(/\D/g,''));
    if(duplicate) return res.status(409).json({error:'This mobile number already exists in CRM. Open the existing lead instead.'});
    const now=new Date().toISOString();
    const lead={id:require('crypto').randomUUID(),name,phone,service:crmText(body.service,160),area:crmText(body.area,160),requirement:crmText(body.requirement,1500),source:['WhatsApp','Manual'].includes(body.source)?body.source:'Manual',sourceDetail:crmText(body.sourceDetail,300),status:'New',qualified:false,assignedTo:'',assignedDate:'',firstFollowUpDate:'',nextFollowUpDate:'',expectedCloseDate:'',notes:crmText(body.notes,3000),loanCategory:crmText(body.loanCategory,100),loanAmount:crmText(body.loanAmount,30),applicantProfile:crmText(body.applicantProfile,60),monthlyIncome:crmText(body.monthlyIncome,30),businessTurnover:crmText(body.businessTurnover,30),cibilScore:crmText(body.cibilScore,20),propertyType:crmText(body.propertyType,100),propertyLocation:crmText(body.propertyLocation,180),propertyValue:crmText(body.propertyValue,30),documentStatus:crmText(body.documentStatus,60)||'Not Collected',dsaId:crmText(body.dsaId,80),lenderName:crmText(body.lenderName,160),fileSentDate:crmText(body.fileSentDate,20),lenderReference:crmText(body.lenderReference,120),fileStage:crmText(body.fileStage,80)||'Enquiry Received',dsaFollowUpDate:crmText(body.dsaFollowUpDate,20),sanctionAmount:crmText(body.sanctionAmount,30),disbursedAmount:crmText(body.disbursedAmount,30),lenderFeedback:crmText(body.lenderFeedback,2000),activities:[{at:now,action:'Loan file created',details:'Loan enquiry added to One Reach file register'}],createdAt:now,updatedAt:now};
    crm.leads.unshift(lead); saveCrm(crm); res.status(201).json({ok:true,lead});
  } catch(err){ console.error('CRM lead create failed:',err); res.status(500).json({error:'Lead could not be saved.'}); }
});
app.put('/api/admin/crm/leads/:id',auth,(req,res)=>{
  try {
    const crm=loadCrm(), lead=crm.leads.find(x=>x.id===req.params.id);
    if(!lead) return res.status(404).json({error:'Lead not found.'});
    const b=req.body||{}, before={status:lead.status,assignedTo:lead.assignedTo,dsaId:lead.dsaId,nextFollowUpDate:lead.nextFollowUpDate,dsaFollowUpDate:lead.dsaFollowUpDate,fileStage:lead.fileStage};
    for(const [key,max] of Object.entries({name:120,phone:30,service:160,area:160,requirement:1500,sourceDetail:300,assignedTo:120,assignedDate:20,firstFollowUpDate:20,nextFollowUpDate:20,expectedCloseDate:20,notes:3000,loanCategory:100,loanAmount:30,applicantProfile:60,monthlyIncome:30,businessTurnover:30,cibilScore:20,propertyType:100,propertyLocation:180,propertyValue:30,documentStatus:60,dsaId:80,lenderName:160,fileSentDate:20,lenderReference:120,fileStage:80,dsaFollowUpDate:20,sanctionAmount:30,disbursedAmount:30,lenderFeedback:2000})) {
      if(b[key]!==undefined) lead[key]=crmText(b[key],max);
    }
    if(b.source!==undefined && ['WhatsApp','Manual'].includes(b.source)) lead.source=b.source;
    if(b.status!==undefined && ['New','Contacted','Qualified','Assigned','Follow-up Required','Converted','Not Interested','Lost'].includes(b.status)) lead.status=b.status;
    if(b.documentStatus!==undefined && ['Not Collected','Partially Received','Complete','Sent to DSA'].includes(b.documentStatus)) lead.documentStatus=b.documentStatus;
    if(b.fileStage!==undefined && ['Enquiry Received','Customer Contacted','Eligibility Check','Documents Pending','Documents Collected','Ready to Submit','File Sent to DSA','Logged in Bank / NBFC','Under Credit Review','Query Raised','Query Resolved','Sanctioned','Agreement / Disbursement Pending','Part Disbursed','Fully Disbursed','Rejected','On Hold','Closed'].includes(b.fileStage)) lead.fileStage=b.fileStage;
    if(b.qualified!==undefined) lead.qualified=!!b.qualified;
    if(lead.status==='Assigned' && !lead.assignedTo) return res.status(400).json({error:'Select an employee before assigning this lead.'});
    if(lead.status==='Assigned' && !lead.qualified) return res.status(400).json({error:'Qualify the customer before assigning this lead.'});
    const changes=[];
    for(const key of Object.keys(before)) if(before[key]!==lead[key]) changes.push(key+' changed from '+(before[key]||'—')+' to '+(lead[key]||'—'));
    if(b.activity) changes.push(crmText(b.activity,1000));
    if(b.dsaId!==undefined && before.assignedTo!==lead.dsaId && lead.dsaId){const partner=crm.dsas.find(x=>x.id===lead.dsaId);changes.push('Customer file assigned to DSA '+(partner?.name||lead.dsaId));if(!lead.fileSentDate)lead.fileSentDate=new Date().toISOString().slice(0,10);if(!lead.fileStage||lead.fileStage==='Enquiry Received')lead.fileStage='File Sent to DSA';}
    if(changes.length) lead.activities.unshift({at:new Date().toISOString(),action:'Lead updated',details:changes.join('; ')});
    lead.updatedAt=new Date().toISOString(); saveCrm(crm); res.json({ok:true,lead});
  } catch(err){ console.error('CRM lead update failed:',err); res.status(500).json({error:'Lead update failed.'}); }
});
app.delete('/api/admin/crm/leads/:id',auth,(req,res)=>{
  try { const crm=loadCrm(), count=crm.leads.length; crm.leads=crm.leads.filter(x=>x.id!==req.params.id); if(crm.leads.length===count)return res.status(404).json({error:'Lead not found.'}); saveCrm(crm); res.json({ok:true}); }
  catch(err){ console.error('CRM lead delete failed:',err); res.status(500).json({error:'Lead could not be deleted.'}); }
});
app.post('/api/admin/crm/employees',auth,(req,res)=>{
  try {
    const b=req.body||{}, name=crmText(b.name,120), phone=crmText(b.phone,30).replace(/[^+0-9]/g,'');
    if(!name) return res.status(400).json({error:'Employee name is required.'});
    const crm=loadCrm(), employee={id:require('crypto').randomUUID(),name,phone,active:true,createdAt:new Date().toISOString()};
    crm.employees.push(employee); saveCrm(crm); res.status(201).json({ok:true,employee});
  } catch(err){ console.error('CRM employee create failed:',err); res.status(500).json({error:'Employee could not be saved.'}); }
});
app.delete('/api/admin/crm/employees/:id',auth,(req,res)=>{
  try { const crm=loadCrm(), employee=crm.employees.find(x=>x.id===req.params.id); if(!employee)return res.status(404).json({error:'Employee not found.'}); employee.active=false; saveCrm(crm); res.json({ok:true}); }
  catch(err){ console.error('CRM employee update failed:',err); res.status(500).json({error:'Employee could not be updated.'}); }
});

app.post('/api/admin/crm/dsas',auth,(req,res)=>{
  try{const b=req.body||{},name=crmText(b.name,120),phone=crmText(b.phone,30).replace(/[^+0-9]/g,'');if(!name||!phone)return res.status(400).json({error:'DSA name and contact number are required.'});const crm=loadCrm();const dsa={id:require('crypto').randomUUID(),name,phone,institution:crmText(b.institution,160),active:true,createdAt:new Date().toISOString()};crm.dsas.push(dsa);saveCrm(crm);res.status(201).json({ok:true,dsa});}catch(err){console.error('DSA create failed:',err);res.status(500).json({error:'DSA partner could not be saved.'});}
});
app.delete('/api/admin/crm/dsas/:id',auth,(req,res)=>{try{const crm=loadCrm(),dsa=crm.dsas.find(x=>x.id===req.params.id);if(!dsa)return res.status(404).json({error:'DSA partner not found.'});dsa.active=false;saveCrm(crm);res.json({ok:true});}catch(err){console.error('DSA deactivate failed:',err);res.status(500).json({error:'DSA partner could not be updated.'});}});

app.get('/admin/crm',(_req,res)=>res.sendFile(path.join(__dirname,'crm.html')));

app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.use((err, _req, res, _next) => {
  res.status(400).json({error: err.message || 'Request failed.'});
});
async function verifyAnalyticsDatabaseWrite() {
  if (!analyticsDb) return;
  await analyticsDbReady;
  const client = await analyticsDb.connect();
  let inTransaction = false;
  try {
    await client.query('BEGIN');
    inTransaction = true;
    const testDay = '2000-01-01';
    const testHash = require('crypto').randomBytes(32).toString('hex');
    await client.query(
      "INSERT INTO daily_analytics (day, page_views, visitor_hashes) VALUES ($1::date, 1, jsonb_build_array($2::text)) ON CONFLICT (day) DO UPDATE SET page_views = daily_analytics.page_views + 1, visitor_hashes = CASE WHEN daily_analytics.visitor_hashes @> jsonb_build_array($2::text) THEN daily_analytics.visitor_hashes ELSE daily_analytics.visitor_hashes || jsonb_build_array($2::text) END",
      [testDay, testHash]
    );
    const check = await client.query(
      "SELECT 1 FROM daily_analytics WHERE day = $1::date AND visitor_hashes @> jsonb_build_array($2::text)",
      [testDay, testHash]
    );
    if (check.rowCount !== 1) throw new Error('Analytics write/read self-test returned no matching row');
    await client.query('ROLLBACK');
    inTransaction = false;
    console.log('Analytics database write/read self-test passed; test transaction rolled back.');
  } catch (err) {
    if (inTransaction) await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

verifyAnalyticsDatabaseWrite().then(() => {
  app.listen(PORT, () => console.log(`One Reach running on ${PORT}; analytics storage: ${analyticsDb ? 'PostgreSQL' : 'local file'}`));
}).catch(err => {
  console.error('Analytics database initialization failed:', err);
  process.exit(1);
});
