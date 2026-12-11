'use strict';
const $=id=>document.getElementById(id);
const cfg=window.REUNION_CONFIG||{};
const demo=cfg.mode!=='live';
const dateList=Array.from({length:51},(_,i)=>new Date(Date.UTC(2026,11,12+i)).toISOString().slice(0,10));
const weekdays=['일','월','화','수','목','금','토'];
const demoNames=['김하늘','이바다','박가람','최나래','정다온','한이든'];
let invite='', overview=null, activeName='', key='', excluded=new Set(), stations=[], any=false, locked=false, refreshBusy=null, sessionVersion=0, previousComplete=false, polling=null;
const namespace='lab-reunion-v1:'+(demo?'demo':cfg.url);
const memory=new Map();
function read(k){try{return localStorage.getItem(namespace+':'+k)??memory.get(k)??null}catch{return memory.get(k)??null}}
function write(k,v){memory.set(k,v);try{localStorage.setItem(namespace+':'+k,v)}catch{}}
function erase(k){memory.delete(k);try{localStorage.removeItem(namespace+':'+k)}catch{}}
const show=(id,v=true)=>{$(id).toggleAttribute('hidden',!v)};
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function error(id,msg=''){ $(id).textContent=msg;show(id,!!msg) }
function banner(msg=''){error('banner',msg)}
let toastTimer;function toast(msg){$('toast').textContent=msg;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),3000)}
function randomKey(){return [...crypto.getRandomValues(new Uint8Array(18))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const cleanName=s=>s.normalize('NFC').replace(/\s/g,'');
const cleanCode=s=>s.trim().toLowerCase();
const getKey=n=>read('key:'+invite+':'+n)||'';
const saveKey=(n,k)=>write('key:'+invite+':'+n,k);
function demoStore(){try{return JSON.parse(read('ballots')||'{}')}catch{return {}}}
function aggregate(ballots){
 const available=dateList.map(date=>({date,count:ballots.filter(b=>!b.unavailable.includes(date)).length}));
 const tally={};for(const b of ballots)for(const s of b.stations)tally[s]=(tally[s]||0)+1;
 return {dates:available,stations:Object.entries(tally).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ko')),anywhere:ballots.filter(b=>b.anywhere).length,notes:ballots.filter(b=>b.note).map(b=>b.note)};
}
async function rpc(name,args){
 if(demo){const db=demoStore(), n=args.p_name, b=db[n];
  if(name==='reunion_overview'){const roster=demoNames.map(name=>({name,submitted:!!db[name]}));const count=roster.filter(r=>r.submitted).length;return {roster,count,total:6,results:count===6?aggregate(Object.values(db)):null};}
  if(!demoNames.includes(n))throw Error('등록되지 않은 이름입니다.');
  if(name==='reunion_ballot'){if(!b)return null;if(b.edit_key!==args.p_edit_key)throw Error('개인 수정 코드가 일치하지 않습니다.');return b;}
  if(name==='reunion_submit'){if(b&&b.edit_key!==args.p_edit_key)throw Error('개인 수정 코드가 일치하지 않습니다.');db[n]={edit_key:args.p_edit_key,unavailable:args.p_unavailable,stations:args.p_stations,anywhere:args.p_anywhere,note:args.p_note};write('ballots',JSON.stringify(db));return true;}
 }
 const base=String(cfg.url||'').replace(/\/$/,'');if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)||!cfg.key||/service_role|sb_secret/i.test(cfg.key))throw Error('Supabase 설정을 확인해주세요.');
 const ctrl=new AbortController();const timeout=setTimeout(()=>ctrl.abort(),12000);
 try{const res=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:cfg.key,'Content-Type':'application/json',...(cfg.key.startsWith('eyJ')?{Authorization:'Bearer '+cfg.key}:{})},body:JSON.stringify(args),signal:ctrl.signal,cache:'no-store'});let data;try{data=await res.json()}catch{throw Error('서버 응답을 읽을 수 없습니다. 다시 시도해주세요.')}
 if(!res.ok)throw Error(data?.message||'서버 오류가 발생했습니다.');return data;}catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('연결이 불안정합니다. 잠시 후 다시 시도해주세요.');throw e}finally{clearTimeout(timeout)}
}
function confetti(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;for(let i=0;i<35;i++){const e=el('i','confetti');e.style.left=Math.random()*100+'vw';e.style.background=['#b6d4a2','#e1c482','#ed9b8e','#52936b'][i%4];e.style.animationDelay=Math.random()*.45+'s';e.style.setProperty('--dx',Math.random()*160-80+'px');document.body.append(e);setTimeout(()=>e.remove(),2600)}}
function paintOverview(){const {roster,count,total,results}=overview;show('status');show('results');$('count').textContent=`${count} / ${total}`;$('progress').style.width=`${count/total*100}%`;$('progress').parentNode.setAttribute('aria-valuenow',count);$('status-text').textContent=count===total?'모두 응답했어요!':'모두 응답하면 결과가 자동으로 공개됩니다.';
 $('roster').replaceChildren(...roster.map(r=>{const a=el('div','person'+(r.submitted?' done':''));a.append(el('strong','',r.name),el('span','',r.submitted?'✓ 응답 완료':'○ 미응답'));return a}));
 const root=$('results');root.replaceChildren();
 if(!results){const lock=el('div','result-locked');lock.append(el('div','lock','🔒'),el('h2','','아직 결과가 잠겨 있어요.'),el('p','muted',`${total-count}명만 더 응답하면 결과가 공개됩니다.`));root.append(lock);previousComplete=false;return;}
 if(!previousComplete&&count===total)confetti();previousComplete=true;
 const head=el('div','result-head');head.append(el('p','kicker','RESULTS / ALL RESPONDED'),el('h2','','일정 조율 완료!'),el('p','muted','모든 응답이 모였어요. 아래 결과를 참고해 최종 일정을 정해주세요.'));root.append(head);
 const all=results.dates.filter(d=>d.count===total),best=Math.max(...results.dates.map(d=>d.count));const display=all.length?all:results.dates.filter(d=>d.count===best);
 root.append(el('h3','',all.length?`전원 참석 가능한 날짜 · ${all.length}일`:`전원 참석 가능한 날이 없어요 · 최대 ${best}명`));if(!all.length)root.append(el('p','hint','가장 많은 인원이 참석할 수 있는 날짜를 표시합니다.'));
 const list=el('div','result-dates');for(const d of display){const t=new Date(d.date+'T00:00:00Z'),row=el('div','result-date'+(all.length?'':' fallback'));row.append(el('span','',`${t.getUTCMonth()+1}/${t.getUTCDate()} (${weekdays[t.getUTCDay()]})`),el('small','',`${d.count}/${total}명`));list.append(row)}root.append(list);
 root.append(el('h3','','선호 모임 장소'));const locs=[...results.stations,{name:'아무데나 좋아요',count:results.anywhere}];for(const s of locs){const row=el('div','station-result'),bar=el('div','station-bar'),fill=el('i');fill.style.width=`${s.count/total*100}%`;bar.append(fill);row.append(el('span','',s.name),bar,el('strong','',s.count+'명'));root.append(row)}
 if(results.notes?.length){root.append(el('h3','','기타 제안'));for(const n of results.notes)root.append(el('div','note-item',n))}root.append(el('p','hint','응답을 수정하면 결과도 자동으로 갱신됩니다.'));
}
async function refresh({quiet=false,fresh=false}={}){if(refreshBusy){if(!fresh)return refreshBusy;await refreshBusy;}const token=sessionVersion;const request=(async()=>{try{const data=await rpc('reunion_overview',{p_invite:invite});if(token!==sessionVersion)return false;overview=data;paintOverview();if(!demo)banner();return true}catch(e){if(token===sessionVersion&&!quiet)banner(e.message);return false}})();refreshBusy=request;try{return await request}finally{if(refreshBusy===request)refreshBusy=null}}
function showStage(stage){for(const id of ['identity','ballot','saved'])show(id,id===stage)}
function clearIdentity(){activeName='';key='';locked=false;showStage('identity');$('name').value='';$('edit-code').value='';show('recovery',false);error('identity-error');$('name').focus()}
async function enterName(event){event?.preventDefault();if(locked||!overview)return;error('identity-error');const typed=cleanName($('name').value),r=overview.roster.find(r=>r.name===typed||r.name.slice(1)===typed);if(!r){error('identity-error','등록된 참석자 명단에 없는 이름입니다.');return}
 let candidate=cleanCode($('edit-code').value)||getKey(r.name);if(r.submitted&&!candidate){show('recovery');error('identity-error','이미 제출된 응답입니다. 수정 코드를 입력해주세요.');return}
 if(candidate&&!/^[a-f0-9]{36}$/.test(candidate)){show('recovery');error('identity-error','수정 코드 36자리를 확인해주세요.');return}
 locked=true;$('enter').disabled=true;try{candidate=candidate||randomKey();const ballot=await rpc('reunion_ballot',{p_invite:invite,p_name:r.name,p_edit_key:candidate});activeName=r.name;key=candidate;saveKey(activeName,key);write('last:'+invite,activeName);excluded=new Set(ballot?.unavailable||[]);stations=[...(ballot?.stations||[])];any=!!ballot?.anywhere;$('note').value=ballot?.note||'';$('confirm').checked=!!ballot;$('greeting').textContent=activeName+'님, 언제 안 되시나요?';$('anywhere').checked=any;$('station-search').value='';renderCalendar();renderStations();error('submit-error');showStage('ballot');$('ballot').scrollIntoView({block:'start'});
 }catch(e){show('recovery');error('identity-error',e.message);await refresh({quiet:true})}finally{locked=false;$('enter').disabled=false}}
function renderCalendar(){const root=$('calendars');root.replaceChildren();for(const [y,m] of [[2026,12],[2027,1]]){const month=el('div','month'),title=el('h3','',`${y}년 ${m}월`),grid=el('div','days');weekdays.forEach((w,i)=>grid.append(el('div','weekday'+(i===0?' sun':i===6?' sat':''),w)));const offset=new Date(Date.UTC(y,m-1,1)).getUTCDay();for(let i=0;i<offset;i++)grid.append(el('span'));for(let d=1;d<=31;d++){const date=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`,btn=el('button','day',String(d));btn.type='button';btn.disabled=!dateList.includes(date);btn.dataset.date=date;btn.setAttribute('aria-label',`${m}월 ${d}일`);btn.setAttribute('aria-pressed',excluded.has(date));btn.onclick=()=>{excluded.has(date)?excluded.delete(date):excluded.add(date);btn.setAttribute('aria-pressed',excluded.has(date));$('confirm').checked=false;paintDateCount()};grid.append(btn)}month.append(title,grid);root.append(month)}paintDateCount()}
function paintDateCount(){$('yes-count').textContent=(dateList.length-excluded.size)+'일';$('no-count').textContent=excluded.size+'일'}
function stationName(s){s=s.normalize('NFC').trim().replace(/\s+/g,'');return s.endsWith('역')?s:s+'역'}
function addStation(s){s=stationName(s);if(s==='역'||s.length>40)return;if(stations.length>=10){toast('최대 10곳까지 선택할 수 있어요.');return}if(!stations.includes(s))stations.push(s);$('station-search').value='';renderStations();$('station-search').focus()}
function suggestions(){const root=$('suggestions'),q=$('station-search').value.normalize('NFC').trim().replace(/\s+/g,'');root.replaceChildren();if(any||!q){show('suggestions',false);$('station-search').setAttribute('aria-expanded','false');return}const exact=stationName(q);const matches=window.REUNION_STATIONS.filter(s=>s.includes(q)&&!stations.includes(s)).sort((a,b)=>(b.startsWith(q)?1:0)-(a.startsWith(q)?1:0)||a.length-b.length||a.localeCompare(b,'ko')).slice(0,9);for(const s of matches){const b=el('button','',s+'  +');b.type='button';b.onclick=()=>addStation(s);root.append(b)}if(!matches.includes(exact)&&!stations.includes(exact)&&exact!=='역'&&exact.length<=40){const b=el('button','',`“${exact}” 직접 추가 +`);b.type='button';b.onclick=()=>addStation(exact);root.append(b)}show('suggestions',root.childElementCount>0);$('station-search').setAttribute('aria-expanded',root.childElementCount>0?'true':'false')}
function renderStations(){show('station-area',!any);$('selected-stations').replaceChildren(...stations.map(s=>{const b=el('button','chip',s+' ×');b.type='button';b.setAttribute('aria-label',s+' 삭제');b.onclick=()=>{stations=stations.filter(v=>v!==s);renderStations()};return b}));suggestions()}
async function submit(){if(locked)return;error('submit-error');if(!$('confirm').checked){error('submit-error','날짜 선택을 확인하는 체크박스를 눌러주세요.');return}if(!any&&!stations.length){error('submit-error','희망 지하철역을 선택하거나 아무데나 좋아요를 체크해주세요.');return}locked=true;$('submit').disabled=true;$('submit').textContent='저장 중…';try{await rpc('reunion_submit',{p_invite:invite,p_name:activeName,p_edit_key:key,p_unavailable:[...excluded].sort(),p_stations:any?[]:stations,p_anywhere:any,p_note:$('note').value.trim()});saveKey(activeName,key);$('saved-code').textContent=key;showStage('saved');await refresh({fresh:true});$('saved').scrollIntoView({block:'start'});toast('응답을 저장했습니다.');}catch(e){error('submit-error',e.message);await refresh({quiet:true})}finally{locked=false;$('submit').disabled=false;$('submit').textContent='최종 제출하기 →'}}
async function connect(code){if(!code)return;invite=code.trim();sessionVersion++;overview=null;previousComplete=false;show('access',false);show('status',false);show('results',false);showStage('');if(polling)clearInterval(polling);const ok=await refresh();if(!ok){show('access',true);return}write('invite',invite);showStage('identity');const last=read('last:'+invite);if(last&&overview.roster.some(r=>r.name===last))$('name').value=last;polling=setInterval(()=>{if(!document.hidden)refresh({quiet:true})},15000)}
$('invite-form').onsubmit=e=>{e.preventDefault();connect($('invite').value)};$('name-form').onsubmit=enterName;$('name').oninput=()=>{show('recovery',false);$('edit-code').value='';error('identity-error')};$('refresh').onclick=()=>refresh();$('switch').onclick=()=>{if(!locked)clearIdentity()};$('another').onclick=clearIdentity;$('edit').onclick=()=>{showStage('identity');$('name').value=activeName;enterName()};$('clear-dates').onclick=()=>{excluded.clear();$('confirm').checked=false;renderCalendar()};$('anywhere').onchange=()=>{any=$('anywhere').checked;if(any){stations=[];$('station-search').value=''}renderStations()};$('station-search').oninput=suggestions;$('station-search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('suggestions').querySelector('button')?.click()}if(e.key==='Escape'){show('suggestions',false);$('station-search').setAttribute('aria-expanded','false')}};$('submit').onclick=submit;$('copy-code').onclick=async()=>{try{await navigator.clipboard.writeText(key);toast('수정 코드를 복사했습니다.')}catch{toast('코드를 길게 눌러 직접 복사해주세요.')}};document.addEventListener('visibilitychange',()=>{if(!document.hidden&&overview)refresh({quiet:true})});
const img=$('mascot');function mascot(){if(img.complete&&img.naturalWidth){show('mascot');show('fallback-art',false)}}img.onload=mascot;mascot();
if(demo){show('mode');banner('체험 모드 · 이 브라우저에만 저장됩니다. 테스트 이름: 하늘, 바다, 가람, 나래, 다온, 이든.');connect('demo')}else{const params=new URLSearchParams(location.hash.slice(1));const code=params.get('invite')||read('invite');if(params.has('invite'))history.replaceState(null,'',location.pathname+location.search);if(code)connect(code);else show('access')}
