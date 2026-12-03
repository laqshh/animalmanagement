const KT='ram_token';
const T={Dog:'🐕',Cat:'🐈',Cow:'🐄',Bird:'🐦',Other:'🐾'};
const FL=['New','Help Requested','Rescue in Progress','Reunited','Resolved'];
const SC={New:'#e0803f','Help Requested':'#d9a02e','Rescue in Progress':'#3b8fd4',Reunited:'#3fa872',Resolved:'#8496a4'};
const KINDS=['Stray animal','Lost pet','Sighting'],CONDS=['Injured','Weak','Hungry','Healthy'];
let D={users:[],reports:[]},U=null,TOKEN='',view='reports',F={q:'',type:'',kind:'',status:''},photo='';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=s=>document.querySelector(s);
const day=t=>new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'});
try{TOKEN=localStorage.getItem(KT)||''}catch(e){}
function setToken(t){TOKEN=t;try{t?localStorage.setItem(KT,t):localStorage.removeItem(KT)}catch(e){}}
async function api(path,method='GET',body){const h={'Content-Type':'application/json'};if(TOKEN)h.Authorization='Bearer '+TOKEN;
 try{const r=await fetch(path,{method,headers:h,body:body?JSON.stringify(body):undefined}),j=await r.json().catch(()=>({}));return r.ok?{ok:true,...j}:{ok:false,error:j.error||'Request failed'}}
 catch(e){return{ok:false,error:'Cannot reach the server. Is server.py running?'}}}
async function load(){const r=await api('/api/data');if(!r.ok){toast(r.error);return false}
 D={users:r.users,reports:r.reports};U=D.users.find(u=>u.id===r.me)||null;if(!U&&TOKEN)setToken('');return true}
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>t.style.display='none',2600)}
const badge=s=>`<span class="badge" style="background:${SC[s]}">${s}</span>`;
const closed=r=>r.status==='Reunited'||r.status==='Resolved';
const role=r=>U&&U.role===r;
const canManage=()=>role('Rescuer / Shelter')||role('Administrator');
function nav(){const tabs=[['reports','Reports'],['new','+ Report'],...(U?[['mine','My reports']]:[]),...(role('Administrator')?[['admin','Admin']]:[])];
 $('#nav').innerHTML=`<span class="brand">🐾 Remote Animal Management</span>`+tabs.map(t=>`<button class="tab ${view===t[0]?'on':''}" onclick="go('${t[0]}')">${t[1]}</button>`).join('')+
 (U?`<span class="chip">${esc(U.name)} · ${U.role}</span><button class="btn alt" onclick="logout()">Log out</button>`:`<button class="btn" onclick="authBox()">Log in</button>`)}
function go(v){view=v;photo='';render()}
function render(){nav();({reports:vReports,new:vNew,mine:vMine,admin:vAdmin})[view]()}
function filtered(){return D.reports.filter(r=>(!F.q||(r.loc+r.desc+r.type).toLowerCase().includes(F.q.toLowerCase()))&&(!F.type||r.type===F.type)&&(!F.kind||r.kind===F.kind)&&(!F.status||r.status===F.status)).sort((a,b)=>b.ts-a.ts)}
function vReports(){const L=filtered(),c=s=>D.reports.filter(r=>r.status===s).length;
 $('#app').innerHTML=`<div class="stats"><div class="card"><b>${D.reports.length}</b>Total reports</div><div class="card"><b>${D.reports.filter(r=>!closed(r)).length}</b>Open cases</div><div class="card"><b>${c('Rescue in Progress')}</b>Rescue in progress</div><div class="card"><b>${c('Reunited')+c('Resolved')}</b>Reunited / resolved</div></div>
 <div class="row"><input placeholder="Search location or description" value="${esc(F.q)}" oninput="F.q=this.value;list()">
 <select onchange="F.type=this.value;list()"><option value="">All animals</option>${Object.keys(T).map(t=>`<option ${F.type===t?'selected':''}>${t}</option>`).join('')}</select>
 <select onchange="F.kind=this.value;list()"><option value="">All report types</option>${KINDS.map(t=>`<option ${F.kind===t?'selected':''}>${t}</option>`).join('')}</select>
 <select onchange="F.status=this.value;list()"><option value="">All statuses</option>${FL.map(t=>`<option ${F.status===t?'selected':''}>${t}</option>`).join('')}</select></div>
 <div class="list" id="ls" style="max-height:none"></div>`;list()}
function list(){const L=filtered();
 $('#ls').innerHTML=L.length?L.map(r=>`<div class="card item" onclick="detail(${r.id})">${thumb(r)}<div><b>${T[r.type]} ${r.type} · ${r.kind}</b><div class="note" style="margin:0">${esc(r.loc)} · ${r.cond} · ${day(r.ts)}</div>${badge(r.status)}</div></div>`).join(''):'<div class="card">No reports match these filters.</div>'}
const thumb=r=>r.photo?`<img class="th" src="${r.photo}" alt="">`:`<div class="th">${T[r.type]}</div>`;
function vNew(){if(!U){$('#app').innerHTML=`<div class="card"><h2>Submit a report</h2><p>Please log in to report an animal.</p><button class="btn" onclick="authBox()">Log in / Sign up</button></div>`;return}
 $('#app').innerHTML=`<div class="card" style="max-width:620px;margin:auto"><h2>Report an animal</h2>
 <label>Report type</label><select id="k">${KINDS.map(k=>`<option >${k}</option>`).join('')}</select>
 <div class="row"><div><label>Animal type</label><select id="t">${Object.keys(T).map(t=>`<option>${t}</option>`).join('')}</select></div><div><label>Condition</label><select id="c">${CONDS.map(t=>`<option>${t}</option>`).join('')}</select></div></div>
 <label>Location (place name)</label><input id="l" placeholder="e.g. Near the park gate, MG Road">
 <label>Description</label><textarea id="d" rows="3" placeholder="Colour, size, collar, behaviour..."></textarea>
 <label>Photo</label><input type="file" id="p" accept="image/*" onchange="pickPhoto(this)"><div id="pv"></div>
 <div class="err" id="e"></div><p><button class="btn" onclick="submitR()">Submit report</button></p></div>`}
function pickPhoto(i){const f=i.files[0];if(!f)return;const im=new Image(),r=new FileReader();r.onload=()=>{im.onload=()=>{const s=Math.min(1,480/im.width),c=document.createElement('canvas');c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);photo=c.toDataURL('image/jpeg',.7);$('#pv').innerHTML=`<img class="img" src="${photo}" alt="Preview" style="margin-top:8px">`};im.src=r.result};r.readAsDataURL(f)}
async function submitR(){const l=$('#l').value.trim(),d=$('#d').value.trim(),e=[];
 if(l.length<3)e.push('Enter a location name.');if(d.length<10)e.push('Description needs at least 10 characters.');
 if(e.length){$('#e').innerHTML=e.join('<br>');return}
 const r=await api('/api/reports','POST',{kind:$('#k').value,type:$('#t').value,cond:$('#c').value,loc:l,desc:d,photo});
 if(!r.ok){$('#e').textContent=r.error;return}
 await load();toast('Report submitted');go('mine')}
function vMine(){const L=D.reports.filter(r=>r.uid===U.id).sort((a,b)=>b.ts-a.ts);
 $('#app').innerHTML=`<h2>My reports</h2><div class="list" style="max-height:none">${L.length?L.map(r=>`<div class="card item" onclick="detail(${r.id})">${thumb(r)}<div><b>${T[r.type]} ${r.type} · ${r.kind}</b><div class="note" style="margin:0">${esc(r.loc)} · ${day(r.ts)}</div>${badge(r.status)}</div></div>`).join(''):'<div class="card">You have not submitted any reports yet.</div>'}</div>`}
function matches(r){const W=s=>new Set(s.toLowerCase().match(/[a-z]{4,}/g)||[]),w=W(r.desc),L=W(r.loc);
 return D.reports.filter(o=>o.id!==r.id&&o.type===r.type&&(o.kind==='Lost pet')!==(r.kind==='Lost pet')&&!closed(o)).map(o=>({o,sc:[...W(o.desc)].filter(x=>w.has(x)).length*2+[...W(o.loc)].filter(x=>L.has(x)).length})).filter(m=>m.sc>=2).sort((a,b)=>b.sc-a.sc).slice(0,3)}
function detail(id){const r=D.reports.find(x=>x.id===id);if(!r)return;const u=D.users.find(x=>x.id===r.uid),m=matches(r);
 const canUpd=canManage();
 const opts=FL;
 $('#modal').innerHTML=`<div class="modal" onclick="if(event.target===this)closeM()"><div class="box">
 ${r.photo?`<img class="img" src="${r.photo}" alt="Animal photo">`:`<div class="th" style="width:100%;height:110px;font-size:56px;margin-bottom:8px">${T[r.type]}</div>`}
 <h2>${r.type} · ${r.kind}</h2>${badge(r.status)} <span class="chip">${r.cond}</span>
 <p>${esc(r.desc)}</p><div class="note">📍 ${esc(r.loc)} · Reported ${day(r.ts)}</div>
 <p><b>Contact:</b> ${U?`${esc(u?u.name:'Unknown')} · ${esc(u?u.phone:'')} · ${esc(u?u.email:'')}`:'<i>Log in to view reporter contact details.</i>'}</p>
 ${canUpd&&!closed(r)||canUpd&&role('Administrator')?`<label>Update status</label><div class="row"><select id="ns">${opts.map(s=>`<option ${s===r.status?'selected':''}>${s}</option>`).join('')}</select><button class="btn" style="flex:0" onclick="setStatus(${r.id})">Update</button></div>`:''}
 ${m.length?`<label>Possible matches</label>${m.map(x=>`<div class="card item" style="margin-bottom:6px" onclick="detail(${x.o.id})">${thumb(x.o)}<div><b>${x.o.kind}</b> · ${esc(x.o.loc)}<div class="note" style="margin:0">${esc(x.o.desc)}</div></div></div>`).join('')}`:''}
 <label>Status history</label>${r.history.map(h=>`<div class="tl"><b>${h.s}</b> · ${esc(h.by)} · ${day(h.t)}</div>`).join('')}
 <p style="display:flex;gap:8px;margin-bottom:0">${role('Administrator')?`<button class="btn red" onclick="delR(${r.id})">Remove report</button>`:''}<button class="btn alt" onclick="closeM()">Close</button></p></div></div>`}
function closeM(){$('#modal').innerHTML=''}
async function setStatus(id){if(!canManage())return;const r=D.reports.find(x=>x.id===id),n=$('#ns').value;if(n===r.status)return;
 const res=await api('/api/reports/'+id+'/status','POST',{status:n});if(!res.ok)return toast(res.error);
 await load();toast('Status updated to '+n);closeM();render()}
async function delR(id){if(!confirm('Remove this report?'))return;const r=await api('/api/reports/'+id,'DELETE');if(!r.ok)return toast(r.error);await load();closeM();render()}
function vAdmin(){$('#app').innerHTML=`<h2>Admin panel</h2><div class="card" style="margin-bottom:14px"><b>Users</b><table><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr>${D.users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role}</td><td>${u.role==='Administrator'?'':`<button class="btn red" onclick="delU(${u.id})">Remove</button>`}</td></tr>`).join('')}</table></div>
 <div class="card"><b>All reports</b><table><tr><th>Animal</th><th>Location</th><th>Status</th><th></th></tr>${D.reports.map(r=>`<tr><td>${T[r.type]} ${r.kind}</td><td>${esc(r.loc)}</td><td>${badge(r.status)}</td><td><button class="btn alt" onclick="detail(${r.id})">Open</button></td></tr>`).join('')}</table></div>
 <p><button class="btn alt" onclick="resetDemo()">Reset demo data</button></p>`}
async function delU(id){if(!confirm('Remove this user and their reports?'))return;const r=await api('/api/users/'+id,'DELETE');if(!r.ok)return toast(r.error);await load();render()}
async function resetDemo(){if(!confirm('Reset all demo data?'))return;const r=await api('/api/admin/reset','POST');if(!r.ok)return toast(r.error);setToken('');await load();go('reports')}
function authBox(tab='in',msg=''){$('#modal').innerHTML=`<div class="modal" onclick="if(event.target===this)closeM()"><div class="box"><h2>${tab==='in'?'Log in':'Create account'}</h2>
 ${tab==='up'?`<label>Name</label><input id="an"><label>Phone</label><input id="ap">`:''}
 <label>Email</label><input id="ae" type="email"><label>Password</label><input id="aw" type="password">
 ${tab==='up'?`<label>I am a</label><select id="ar"><option>Public user</option><option>Rescuer / Shelter</option></select>`:''}
 <div class="err">${msg}</div><p><button class="btn" onclick="auth('${tab}')">${tab==='in'?'Log in':'Sign up'}</button> <button class="btn alt" onclick="authBox('${tab==='in'?'up':'in'}')">${tab==='in'?'Create account':'I have an account'}</button></p>
 ${tab==='in'?`<div class="note" style="margin-top:10px"><b>Demo accounts</b> (email / password)<br>admin@demo.com / admin123 (Administrator)<br>rescuer@demo.com / rescue123 (Rescuer / Shelter)<br>public@demo.com / public123 (Public user)</div>`:''}</div></div>`}
async function loginWith(token){setToken(token);await load();closeM();if(U)toast('Logged in as '+U.name);render()}
async function auth(tab){const e=$('#ae').value.trim().toLowerCase(),p=$('#aw').value;
 if(!/^\S+@\S+\.\S+$/.test(e))return authBox(tab,'Enter a valid email.');if(p.length<6)return authBox(tab,'Password must be at least 6 characters.');
 if(tab==='in'){const r=await api('/api/login','POST',{email:e,password:p});return r.ok?loginWith(r.token):authBox('in',r.error)}
 const n=$('#an').value.trim();if(!n)return authBox('up','Enter your name.');
 const r=await api('/api/register','POST',{name:n,email:e,password:p,role:$('#ar').value,phone:$('#ap').value.trim()});
 r.ok?loginWith(r.token):authBox('up',r.error)}
async function logout(){await api('/api/logout','POST');setToken('');U=null;view='reports';await load();render()}
load().then(render);
