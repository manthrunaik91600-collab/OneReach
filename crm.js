let password='', leads=[], employees=[], dsas=[], services=[];
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url,opts={}){const headers={...(opts.headers||{}),'x-admin-password':password};if(opts.body)headers['Content-Type']='application/json';const r=await fetch(url,{...opts,headers,cache:'no-store'});const d=await r.json().catch(()=>({error:'Unexpected server response'}));if(!r.ok)throw Error(d.error||'Request failed');return d}
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
function dateToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
async function load(){const [crm,site]=await Promise.all([api('/api/admin/crm'),fetch('/api/site').then(r=>r.json())]);leads=crm.leads||[];employees=crm.employees||[];dsas=crm.dsas||[];services=(site.services||[]).map(x=>x.title);render()}
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();password=$('#password').value;try{await api('/api/admin/crm');await load();$('#login').hidden=true;$('#workspace').hidden=false}catch(err){$('#loginError').textContent=err.message;password=''}});
$('#logout').onclick=()=>{password='';leads=[];employees=[];$('#workspace').hidden=true;$('#login').hidden=false;$('#password').value=''};
function render(){const today=dateToday();$('#mTotal').textContent=leads.length;$('#mNew').textContent=leads.filter(x=>!['Complete','Sent to DSA'].includes(x.documentStatus||'Not Collected')).length;$('#mDue').textContent=leads.filter(x=>[x.dsaFollowUpDate,x.nextFollowUpDate].filter(Boolean).some(d=>d<=today)&&!['Fully Disbursed','Rejected','Closed'].includes(x.fileStage||'')).length;$('#mWon').textContent=leads.filter(x=>x.fileStage==='Fully Disbursed').length;
const sf=$('#serviceFilter'),current=sf.value;sf.innerHTML='<option value="">All services</option>'+[...new Set(leads.map(x=>x.loanCategory||x.service).filter(Boolean))].sort().map(s=>'<option>'+esc(s)+'</option>').join('');sf.value=current;
$('#serviceOptions').innerHTML=services.map(s=>'<option value="'+esc(s)+'">').join('');
const ef=$('#leadForm').elements.assignedTo,old=ef.value;ef.innerHTML='<option value="">Not assigned</option>'+employees.filter(x=>x.active).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');ef.value=old;
const df=$('#leadForm').elements.dsaId,dold=df.value;df.innerHTML='<option value="">Not assigned</option>'+dsas.filter(x=>x.active).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.institution||'DSA')+'</option>').join('');df.value=dold;
renderLeads();renderFollowups();renderEmployees();renderDsas()}
function renderLeads(){const q=$('#search').value.toLowerCase(),status=$('#statusFilter').value,service=$('#serviceFilter').value;const rows=leads.filter(x=>(!q||[x.name,x.phone,x.service,x.area,x.loanCategory,x.lenderName,dsas.find(d=>d.id===x.dsaId)?.name].join(' ').toLowerCase().includes(q))&&(!status||(x.fileStage||'Enquiry Received')===status)&&(!service||(x.loanCategory||x.service)===service));$('#leadRows').innerHTML=rows.length?rows.map(x=>{const dsa=dsas.find(d=>d.id===x.dsaId);return '<tr><td><strong>'+esc(x.name)+'</strong><small>'+esc(x.phone)+'</small></td><td>'+esc(x.loanCategory||x.service||'Loan type pending')+'<small>₹'+esc(x.loanAmount||'—')+' · '+esc(x.area||x.propertyLocation||'')+'</small></td><td>'+esc(dsa?.name||'Not assigned')+'<small>'+esc(x.lenderName||dsa?.institution||'Lender not set')+'</small></td><td><span class="pill '+(x.fileStage==='Fully Disbursed'?'good':(['Documents Pending','Query Raised','On Hold'].includes(x.fileStage)?'warn':''))+'">'+esc(x.fileStage||'Enquiry Received')+'</span><small>'+esc(x.documentStatus||'Not Collected')+'</small></td><td>'+esc(x.dsaFollowUpDate||x.nextFollowUpDate||'—')+'</td><td><div class="row-actions"><button class="secondary" data-edit="'+esc(x.id)+'">Open File</button><button class="primary" data-whatsapp="'+esc(x.id)+'">Share Details</button></div></td></tr>'}).join(''):'<tr><td colspan="6">No loan files found. Add a customer enquiry to start tracking.</td></tr>'}
function renderFollowups(){const today=dateToday(),items=leads.map(x=>({...x,_due:[x.dsaFollowUpDate,x.nextFollowUpDate].filter(Boolean).sort()[0]})).filter(x=>x._due&&x._due<=today&&!['Fully Disbursed','Rejected','Closed'].includes(x.fileStage||'')).sort((a,b)=>a._due.localeCompare(b._due));$('#followupList').innerHTML=items.length?items.map(x=>'<article class="follow-card '+(x._due<today?'overdue':'today')+'"><div><strong>'+esc(x.name)+' · '+esc(x.loanCategory||x.service||'Loan enquiry')+'</strong><small>'+esc(x.phone)+' · '+esc(dsas.find(d=>d.id===x.dsaId)?.name||'DSA not assigned')+' · '+esc(x.lenderName||'Lender not set')+' · '+esc(x.fileStage||'Enquiry Received')+' · '+(x._due<today?'Overdue':'Due today')+' · Due: '+esc(x._due)+'</small></div><button class="secondary" data-edit="'+esc(x.id)+'">Update loan file</button></article>').join(''):'<p>No DSA / lender follow-ups are due. Set the next follow-up date on each loan file.</p>'}
function renderEmployees(){$('#employeeList').innerHTML=employees.length?employees.map(e=>'<article class="employee-card"><div><strong>'+esc(e.name)+'</strong><small>'+esc(e.phone||'No phone added')+' · '+leads.filter(x=>x.assignedTo===e.id&&!['Converted','Lost','Not Interested'].includes(x.status)).length+' active assigned leads</small></div>'+(e.active?'<button class="secondary" data-disable-employee="'+esc(e.id)+'">Deactivate</button>':'<span class="pill">Inactive</span>')+'</article>').join(''):'<p>No team members added yet. Add your employees above before assigning leads.</p>'}
function renderDsas(){$('#dsaList').innerHTML=dsas.length?dsas.map(d=>'<article class="employee-card"><div><strong>'+esc(d.name)+'</strong><small>'+esc(d.phone)+' · '+esc(d.institution||'Institution not set')+' · '+leads.filter(x=>x.dsaId===d.id&&!['Fully Disbursed','Rejected','Closed'].includes(x.fileStage||'')).length+' active files</small></div>'+(d.active?'<button class="secondary" data-disable-dsa="'+esc(d.id)+'">Deactivate</button>':'<span class="pill">Inactive</span>')+'</article>').join(''):'<p>No DSA partners added yet. Add your first DSA / channel partner above.</p>'}
function openLead(id){const form=$('#leadForm');form.reset();form.elements.id.value='';$('#dialogTitle').textContent=id?'Update Enquiry':'Add Enquiry';$('#formError').textContent='';if(id){const x=leads.find(a=>a.id===id);if(!x)return;for(const k of ['name','phone','service','area','source','sourceDetail','requirement','status','assignedTo','assignedDate','firstFollowUpDate','nextFollowUpDate','expectedCloseDate','notes','loanCategory','loanAmount','applicantProfile','monthlyIncome','businessTurnover','cibilScore','propertyType','propertyLocation','propertyValue','documentStatus','dsaId','lenderName','fileSentDate','lenderReference','fileStage','dsaFollowUpDate','sanctionAmount','disbursedAmount','lenderFeedback'])form.elements[k].value=x[k]||'';form.elements.qualified.value=String(!!x.qualified);form.elements.id.value=x.id;form.elements.activity.value=''}else{form.elements.source.value='WhatsApp';form.elements.status.value='New'}$('#leadDialog').showModal()}
$('#newLead').onclick=()=>openLead('');$('#closeDialog').onclick=$('#cancelDialog').onclick=()=>$('#leadDialog').close();
function openWhatsAppDialog(leadId){
  const lead=leads.find(x=>x.id===leadId);
  if(!lead)return;
  $('#whatsappLeadId').value=leadId;
  $('#whatsappError').textContent='';
  $('#whatsappRecipient').value=dsas.find(x=>x.id===lead.dsaId)?.phone||'';
  $('#whatsappAgentName').value=employees.find(x=>x.id===lead.assignedTo)?.name||'One Reach';
  $('#whatsappDialog').showModal();
}
$('#closeWhatsAppDialog').onclick=$('#cancelWhatsApp').onclick=()=>$('#whatsappDialog').close();
$('#whatsappForm').addEventListener('submit',e=>{
  e.preventDefault();
  const lead=leads.find(x=>x.id===$('#whatsappLeadId').value);
  if(!lead){$('#whatsappError').textContent='Lead not found. Refresh the CRM and try again.';return;}
  const raw=$('#whatsappRecipient').value.trim();
  let recipient=raw.replace(/[^0-9]/g,'');
  if(recipient.length===10)recipient='91'+recipient;
  if(recipient.length<10||recipient.length>15){$('#whatsappError').textContent='Enter a valid WhatsApp number. For India, enter 10 digits.';return;}
  const agent=$('#whatsappAgentName').value.trim();
  if(!agent){$('#whatsappError').textContent='Enter the lead agent name.';return;}
  const emp=employees.find(x=>x.id===lead.assignedTo);
  const lines=[
    'Hello, sharing a customer enquiry from One Reach.',
    '',
    'Lead Agent: '+agent,
    'Customer Name: '+(lead.name||'Not provided'),
    'Customer Mobile: '+(lead.phone||'Not provided'),
    'Loan Category: '+(lead.loanCategory||lead.service||'Not specified'),
    'Loan Amount Required: '+(lead.loanAmount?'₹'+lead.loanAmount:'Not provided'),
    'Applicant Profile: '+(lead.applicantProfile||'Not provided'),
    'Monthly Income / Net Profit: '+(lead.monthlyIncome?'₹'+lead.monthlyIncome:'Not provided'),
    'CIBIL Score: '+(lead.cibilScore||'Not provided'),
    'Property: '+([lead.propertyType,lead.propertyLocation].filter(Boolean).join(' - ')||'Not provided'),
    'Approx. Property Value: '+(lead.propertyValue?'₹'+lead.propertyValue:'Not provided'),
    'Document Status: '+(lead.documentStatus||'Not Collected'),
    'File Stage: '+(lead.fileStage||'Enquiry Received'),
    'Bank / NBFC: '+(lead.lenderName||'Not selected'),
    'File Reference: '+(lead.lenderReference||'Not generated'),
    'File Sent Date: '+(lead.fileSentDate||'Not sent'),
    'DSA Follow-up: '+(lead.dsaFollowUpDate||'Not scheduled'),
    'Sanction Amount: '+(lead.sanctionAmount?'₹'+lead.sanctionAmount:'Pending'),
    'Disbursed Amount: '+(lead.disbursedAmount?'₹'+lead.disbursedAmount:'Pending'),
    'DSA / Partner: '+(dsas.find(d=>d.id===lead.dsaId)?.name||'Not assigned'),
    'Internal Lead Owner: '+(emp?.name||'Not assigned'),
    'Customer Requirement: '+(lead.requirement||'Not provided'),
    'DSA / Lender Feedback: '+(lead.lenderFeedback||'Pending'),
    'Notes: '+(lead.notes||'None')
  ];
  const url='https://wa.me/'+recipient+'?text='+encodeURIComponent(lines.join('\n'));
  window.open(url,'_blank','noopener,noreferrer');
  $('#whatsappDialog').close();
});
$('#leadRows').addEventListener('click',e=>{const w=e.target.closest('[data-whatsapp]');if(w){openWhatsAppDialog(w.dataset.whatsapp);return;}const b=e.target.closest('[data-edit]');if(b)openLead(b.dataset.edit)});$('#followupList').addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)openLead(b.dataset.edit)});
$('#leadForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,o=Object.fromEntries(new FormData(f).entries());o.qualified=o.qualified==='true';const id=o.id;delete o.id;try{const d=await api(id?'/api/admin/crm/leads/'+encodeURIComponent(id):'/api/admin/crm/leads',{method:id?'PUT':'POST',body:JSON.stringify(o)});$('#leadDialog').close();await load();toast(id?'Enquiry updated':'Enquiry saved')}catch(err){$('#formError').textContent=err.message}});
$('#dsaForm').addEventListener('submit',async e=>{e.preventDefault();const o=Object.fromEntries(new FormData(e.currentTarget).entries());try{await api('/api/admin/crm/dsas',{method:'POST',body:JSON.stringify(o)});e.currentTarget.reset();await load();toast('DSA partner added')}catch(err){toast(err.message)}});
$('#dsaList').addEventListener('click',async e=>{const b=e.target.closest('[data-disable-dsa]');if(!b)return;if(!confirm('Deactivate this DSA partner? Existing file assignments and history will be kept.'))return;try{await api('/api/admin/crm/dsas/'+b.dataset.disableDsa,{method:'DELETE'});await load();toast('DSA partner deactivated')}catch(err){toast(err.message)}});
$('#employeeForm').addEventListener('submit',async e=>{e.preventDefault();const o=Object.fromEntries(new FormData(e.currentTarget).entries());try{await api('/api/admin/crm/employees',{method:'POST',body:JSON.stringify(o)});e.currentTarget.reset();await load();toast('Team member added')}catch(err){toast(err.message)}});
$('#employeeList').addEventListener('click',async e=>{const b=e.target.closest('[data-disable-employee]');if(!b)return;if(!confirm('Deactivate this team member? Existing lead history will be kept.'))return;try{await api('/api/admin/crm/employees/'+b.dataset.disableEmployee,{method:'DELETE'});await load();toast('Team member deactivated')}catch(err){toast(err.message)}});
$('.tabs button').forEach(b=>b.onclick=()=>{$('.tabs button').forEach(x=>x.classList.toggle('active',x===b));['leads','followups','dsas','employees'].forEach(v=>$('#'+v+'View').hidden=v!==b.dataset.view)});
['search','statusFilter','serviceFilter'].forEach(id=>$('#'+id).addEventListener('input',renderLeads));$('#statusFilter').addEventListener('change',renderLeads);$('#serviceFilter').addEventListener('change',renderLeads);
$('#export').onclick=()=>{const cols=['name','phone','loanCategory','loanAmount','applicantProfile','monthlyIncome','businessTurnover','cibilScore','propertyType','propertyLocation','propertyValue','documentStatus','dsaId','lenderName','fileSentDate','lenderReference','fileStage','dsaFollowUpDate','sanctionAmount','disbursedAmount','lenderFeedback','service','area','source','sourceDetail','status','qualified','assignedTo','assignedDate','firstFollowUpDate','nextFollowUpDate','expectedCloseDate','requirement','notes'];const csv=[cols.join(','),...leads.map(x=>cols.map(k=>'"'+String(k==='assignedTo'?(employees.find(e=>e.id===x[k])?.name||''):k==='dsaId'?(dsas.find(d=>d.id===x[k])?.name||''):x[k]??'').replace(/"/g,'""')+'"').join(','))].join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='one-reach-crm-leads.csv';a.click();URL.revokeObjectURL(url)};
