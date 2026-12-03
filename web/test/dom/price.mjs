// Price build: real App DOM, existing minimal shim, persisted envelope and real-clock boundaries.
import './domshim.mjs';
import assert from 'node:assert/strict';
const rawSetTimeout = globalThis.setTimeout;
const BASE = Date.UTC(2026, 10, 1, 18);
const DAY = 86400000;
let Tms = BASE;
Date.now = () => Tms;
globalThis.setTimeout = (f, ms = 0, ...a) => rawSetTimeout(f, ms > 30000 ? 10 : ms, ...a);
globalThis.requestAnimationFrame = cb => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
globalThis.confirm = () => true;
globalThis.alert = m => { throw new Error(m); };
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k,v) => mem.set(k,String(v)), removeItem: k => mem.delete(k) };
const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');
const P = await import('../../src/price.ts');
A.setIntroBypassForTest(true);
A.setLaunchNotice(false);
const sleep = (ms = 55) => new Promise(r => rawSetTimeout(r,ms));
const root = document.createElement('div'); document.body.appendChild(root);
const all = (pred, scope = root) => { const out=[]; const walk=n=>{if(pred(n))out.push(n);n.childNodes.forEach(walk);};walk(scope);return out; };
const attr = (k,v,scope=root) => all(n=>n.attributes?.[k]===v,scope);
const room = () => all(n=>n.attributes?.class?.split(/\s+/).includes('plan-room'))[0];
const isHidden = n => { for(let p=n;p;p=p.parentNode) if(p.attributes?.hidden !== undefined || p.attributes?.['aria-hidden']==='true') return true; return false; };
const button = (label, scope = root) => all(n => n.localName === 'button' && n.textContent.trim() === label, scope)[0];
const disabled = n => n.disabled || n.attributes?.disabled !== undefined;
const dispatch = (node, types, listeners = node.listeners) => {
 const handlers = types.flatMap(type => [...(listeners[type] ?? [])].map(fn => [type, fn]));
 assert.ok(handlers.length, `no registered ${types.join('/')} handler`);
 for (const [type, fn] of handlers) fn.call(node, {type,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});
};
const click = async n => { assert.ok(n,'missing button'); assert.ok(!disabled(n),'disabled button'); dispatch(n,['click','Click']); await sleep(); };
const tick = async () => {
 assert.equal(S.getState().nowOverride, null, 'exercise the app’s real clock');
 Tms += 60000;
 dispatch(document, ['visibilitychange']);
 await sleep();
};
const visibleResult = () => attr('data-price-result','1',room()).some(n=>!isHidden(n));
const nextLoadQuestion = () => {
 const next = all(n=>n.localName==='button'&&n.attributes?.class?.includes('flow-next'),room())[0];
 assert.ok(next,'wizard screen: '+room().textContent.slice(0,1200));
 return click(next);
};
const assertLoadAnswer = (message) => {
 assert.ok(visibleResult(), message);
 assert.ok(all(n => n.attributes?.class === 'verdict-big', room()).some(n => !isHidden(n)), 'rendered load verdict');
 for (const label of ['Done', 'Check another load']) {
  const control = button(label, room());
  assert.ok(control && !isHidden(control), `${label} is readable`);
 }
 assert.ok(attr('data-price-run','1',room()).every(disabled), 'no new publication on the answer screen');
};
const close = () => { for(const name of ['MyWeek','Week','Rollout','Rescue','Stack','Motel','Legal','Flip','Miles']) A['open'+name+'Planner'](false); A.openSheet(null); };
const openHub = async () => { close(); S.setState({tab:'plan'}); await sleep(); };
const navButton = label => button(label, all(n=>n.localName==='nav'&&n.className==='tabs')[0]);
const trial = (runs, ageDays) => ({firstRunAt:BASE-ageDays*DAY,runs,unlocked:false});
const seed = async (planTrial=undefined, extra={}) => {
 render(null,root); close(); Tms=BASE; mem.clear(); S.reloadVaultFromStorage();
 S.setState({...S.INITIAL_STATE,planTrial,tab:'plan',nowOverride:Math.floor(BASE/60000),disclaimerAcked:true,tzChosen:true,historyAcknowledged:true,walkthroughDone:true,firstRunSimple:false,drivingView:false,speechAsked:true,alertsOn:false,speakAskOpen:false,segments:[{status:'OFF',start:Math.floor(BASE/60000)-660,end:Math.floor(BASE/60000)-60,createdAt:1}],current:{status:'ON',since:Math.floor(BASE/60000)-60,createdAt:2},...extra});
 render(h(A.App,{}),root); await sleep(100);
};
const open = async tool => { close(); S.setState({tab:'plan'}); await sleep(); if(['trip','load','recap','split','history'].includes(tool)) S.setState({tab:tool,planReturn:'plan'});else A['open'+({myweek:'MyWeek',week:'Week',rollout:'Rollout',rescue:'Rescue',stack:'Stack',motel:'Motel',legal:'Legal',flip:'Flip',miles:'Miles'}[tool])+'Planner'](true);await sleep(100); };
const run = async () => click(attr('data-price-run','1',room())[0]);
const status = () => P.planTrialStatus(S.getState().planTrial);
const results=[];
const pin=async(name,f)=>{try{await f();results.push(['PASS',name]);}catch(e){results.push(['FAIL',name,e.stack]);}};

await pin('P1. Opening/abandoning and editing do not count; a published result starts run #1; re-render/double tap do not count',async()=>{
 await seed(); await open('flip'); assert.equal(status().runs,0); assert.equal(status().firstRunAt,null);
 assert.ok(attr('data-price-result','1',room()).every(isHidden));
 await open('trip'); await open('flip');
 await click(attr('data-flip-preset','early',room())[0]); assert.equal(status().runs,0);
 const button=attr('data-price-run','1',room())[0]; await click(button);
 assert.equal(status().runs,1); assert.equal(status().firstRunAt,BASE);
 assert.ok(attr('data-price-result','1',room()).some(n=>!isHidden(n)));
 // Bypass the disabled button to exercise completion's own guard after the first publication.
 dispatch(button,['click','Click']);
 S.setState({mph:56}); await sleep(); assert.equal(status().runs,1);
 assert.equal(JSON.parse(mem.get('hos-sandbox-v1')).planTrial.runs,1);
});
await pin('P2. Ten runs before day 30 leave Plan usable, including more than ten runs',async()=>{
 await seed(trial(10,5)); await open('flip'); assert.equal(status().locked,false); await run(); assert.equal(status().runs,11); assert.equal(status().daysLeft,25);
});
await pin('P3. Thirty days with fewer than ten runs leave Plan usable',async()=>{
 await seed(trial(4,30)); await open('flip'); assert.equal(status().locked,false); await run(); assert.equal(status().runs,5); assert.equal(status().daysLeft,0);
});
await pin('P4. Both conditions lock every paid entry path; exact millisecond boundary and final allowed result',async()=>{
 await seed(trial(10,30));
 for(const tool of ['myweek','week','rollout','rescue','stack','motel','flip','miles','trip','load','recap']){
  await open(tool); assert.ok(attr('data-price-status','locked',room()).length,tool); assert.equal(attr('data-price-run','1',room()).length,0,tool);
 }
 assert.equal(P.planTrialStatus(trial(10,0),BASE+30*DAY-1).locked,false);
 assert.equal(P.planTrialStatus(trial(10,0),BASE+30*DAY).locked,true);
 await seed(trial(9,30), {nowOverride:null}); await open('load');
 for(let i=0;i<4;i++) await nextLoadQuestion();
 assert.equal(status().locked,true); assert.equal(status().runs,10);
 assertLoadAnswer('last allowed result readable');
 await tick();
 assertLoadAnswer('last allowed result readable after a real-clock minute');
 assert.equal(status().runs,10);
 assert.ok(disabled(button('Check another load', room())), 'the lock preserves the saved answer');
 await click(button('Done', room()));
 render(null,root); S.reloadVaultFromStorage(); render(h(A.App,{}),root); await sleep();
 await open('load');
 assertLoadAnswer('last allowed result readable on cold reentry while locked');
 assert.equal(status().runs,10);
 await open('trip'); assert.ok(attr('data-price-status','locked',room()).length);
});
await pin('P5. Split Lab, legal check, core Now/Log and history stay usable and never counted while locked',async()=>{
 await seed(trial(10,31), {split:{...S.DEFAULT_SPLIT, drive:60}}); const before=JSON.stringify(S.getState().planTrial);
 await open('split'); assert.ok(/Plan a sleeper split/.test(room().textContent)); assert.equal(attr('data-price-status','locked',room()).length,0);
 const draftBefore = S.getState().split;
 await click(button('Start over with an example', room()));
 assert.notDeepEqual(S.getState().split, draftBefore, 'example replaces the draft');
 assert.ok(all(n=>n.localName==='h2' && /^After Break 2 ends/.test(n.textContent),room()).some(n=>!isHidden(n)), 'example result is rendered');
 assert.equal(JSON.stringify(S.getState().planTrial),before);
 await open('legal'); await click(attr('data-legal-pick','adverse',room())[0]);
 for(let i=0;i<12 && !attr('data-legal-verdict','1',room()).length;i++)await click(attr('data-legal-ans','no',room())[0]);
 assert.ok(attr('data-legal-verdict','1',room()).length);
 await open('history'); assert.equal(attr('data-price-status','locked',room()).length,0);
 await openHub();
 const nowPage = all(n => n.className?.includes('page-now'))[0];
 const logPage = all(n => n.className?.includes('page-log'))[0];
 await click(navButton('Now'));
 assert.ok(attr('data-haptic','status',nowPage).some(n=>!isHidden(n) && !disabled(n)), 'Now status controls are usable');
 await click(navButton('Log'));
 assert.ok(attr('aria-label','Previous day',logPage).some(n=>!isHidden(n)), 'Log day navigation is rendered');
 assert.equal(JSON.stringify(S.getState().planTrial),before);
});
await pin('P6. Legacy envelope without trial fields cold-loads fresh without losing log/drafts',async()=>{
 await seed();const legacy={...S.getState()};delete legacy.planTrial;const log=JSON.stringify(legacy.segments); const draft=JSON.stringify(legacy.trip);
 render(null,root); mem.clear();mem.set('hos-sandbox-v1',JSON.stringify(legacy));S.reloadVaultFromStorage();render(h(A.App,{}),root);await sleep();
 assert.equal(status().runs,0);assert.equal(status().firstRunAt,null);assert.equal(status().daysLeft,30);assert.equal(status().unlocked,false);assert.equal(status().locked,false);
 assert.equal(JSON.stringify(S.getState().segments),log);assert.equal(JSON.stringify(S.getState().trip),draft);
 S.setState({tab:'settings'});await sleep();assert.ok(attr('data-price-status','trial').some(n=>/0 full runs used \(of 10\).*30 days left/.test(n.textContent)));
});
await pin('P7. Production purchase button calls honest stub and never grants unlock or changes saved trial',async()=>{
 await seed(trial(10,31));await open('trip');const before=JSON.stringify(S.getState().planTrial);
 await click(attr('data-price-purchase','1',room())[0]);
 assert.match(attr('data-price-purchase-notice','1',room())[0].textContent,/Checkout arrives with the app-store version.*No payment was taken/);
 assert.equal(JSON.stringify(S.getState().planTrial),before);assert.equal(status().unlocked,false);
 S.reloadVaultFromStorage();assert.equal(status().locked,true);
});
await pin('P8. Single persisted unlock opens all paid tools without counting; Settings says Plan unlocked',async()=>{
 await seed({...trial(20,40),unlocked:true});
 for(const tool of ['myweek','week','rollout','rescue','stack','motel','flip','miles','trip','load','recap']){await open(tool);assert.equal(attr('data-price-status','locked',room()).length,0,tool);assert.equal(attr('data-price-run','1',room()).length,0,tool);}
 assert.equal(status().runs,20);S.reloadVaultFromStorage();assert.equal(status().unlocked,true);S.setState({tab:'settings'});await sleep();assert.ok(attr('data-price-status','unlocked').some(n=>/Plan unlocked/.test(n.textContent)));
});
await pin('P9. Each live Plan tool publishes exactly one full run; draft edits and invalid entries do not',async()=>{
 for(const tool of ['myweek','week','rollout','rescue','stack','motel','flip','miles','trip','recap']){
  await seed(undefined, {nowOverride:null});await open(tool);assert.equal(status().runs,0,tool);await run();assert.equal(status().runs,1,tool);assert.ok(visibleResult(),tool);
  await tick();
  assert.ok(visibleResult(), `${tool}: result still visible after a real-clock minute`);
  assert.ok(disabled(attr('data-price-run','1',room())[0]), `${tool}: run stays published`);
  assert.equal(status().runs,1,tool);
 }
 await seed();await open('trip');const input=all(n=>n.localName==='input'&&n.attributes?.['aria-label']==='Trip miles',room())[0]??all(n=>n.localName==='input'&&n.attributes?.type==='number',room())[0];
 input.value='-5';for(const type of ['input','Input'])for(const f of input.listeners[type]??[])f.call(input,{type,target:input,currentTarget:input});await sleep();assert.ok(attr('data-price-run','1',room())[0].attributes.disabled!==undefined || attr('data-price-run','1',room())[0].disabled);assert.equal(status().runs,0);
});
await pin('P10. Load wizard counts at final answer only, including a second identical complete load',async()=>{
 await seed(undefined, {nowOverride:null});await open('load');
 for(let i=0;i<3;i++){await nextLoadQuestion();assert.equal(status().runs,0);}
 await nextLoadQuestion();assert.equal(status().runs,1);assert.ok(visibleResult());
 await tick();
 assertLoadAnswer('first answer survives a real-clock minute'); assert.equal(status().runs,1);
 await click(button('Done', room())); await open('load');
 assertLoadAnswer('saved answer reopens directly during the trial'); assert.equal(status().runs,1);
 await click(button('Check another load', room()));
 for(let i=0;i<3;i++){await nextLoadQuestion();assert.equal(status().runs,1);}
 await nextLoadQuestion();assert.equal(status().runs,2);
 await tick();
 assertLoadAnswer('second identical answer survives a real-clock minute'); assert.equal(status().runs,2);
});
await pin('P11. Simulated time and log changes preserve the trial; Weekly Recap uses ClockPick for both custom times',async()=>{
 await seed(trial(10,5));S.setState({nowOverride:Math.floor((BASE+100*DAY)/60000)});await sleep();assert.equal(status().locked,false);
 A.eraseAll();assert.equal(status().runs,10);S.setState(S.applyImportedState(S.getState(),{segments:[],planTrial:{firstRunAt:null,runs:0,unlocked:true}}));assert.equal(status().unlocked,false);assert.equal(status().runs,10);
 const bad=S.parseSaved(JSON.stringify({segments:[],planTrial:{firstRunAt:'yesterday',runs:'ten',unlocked:'true'}}));assert.deepEqual(P.sanitizePlanTrial(bad.planTrial),{firstRunAt:null,runs:0,unlocked:false});
 const allowed=new Set(['hos-sandbox-v1','hos-sandbox-v1-backup','hos-sandbox-v1-sim','hos-sandbox-undo-v1']);assert.ok([...mem.keys()].every(k=>allowed.has(k)));
 await open('week');
 assert.match(room().textContent, /Weekly recap vs\. 34/);
 const timeFields = [['Custom shift start time','20:35'], ['Custom 34-hour reset start time','09:25']];
 assert.equal(all(n=>n.localName==='input' && n.attributes?.type==='time',room()).length, timeFields.length);
 assert.deepEqual(timeFields.filter(([label]) => attr('aria-label', label, room())[0]?.className !== 'ed-clock-input').map(([label]) => label), [], 'both custom times use ClockPick');
 for (const [label, value] of timeFields) {
  const input = attr('aria-label', label, room())[0];
  assert.ok(input && !isHidden(input), label);
  const face = all(n=>n.localName==='output',input.parentNode)[0];
  assert.ok(face, `${label} has a ClockPick clock face`);
  const before = face.textContent;
  input.value = value;
  dispatch(input, ['input','Input']); await sleep();
  assert.notEqual(face.textContent, before, `${label} changes the clock face`);
  assert.equal(input.value, value, `${label} kept the selected wall time`);
 }
 assert.equal(status().runs,10);
});
await pin('P12. Another tab’s trial progress survives a stale navigation save',async()=>{
 const key = 'hos-sandbox-v1';
 await seed(trial(9,30));
 const stale = JSON.parse(mem.get(key));
 const completed = {firstRunAt:stale.planTrial.firstRunAt - DAY, runs:10, unlocked:false};
 const external = JSON.stringify({...stale,planTrial:completed});
 mem.set(key, external);
 assert.equal(status().runs,9,'the storage event has not arrived');
 await click(navButton('Log'));
 assert.equal(JSON.parse(mem.get(key)).tab,'log','the other fields still follow the navigation write');
 assert.deepEqual(JSON.parse(mem.get(key)).planTrial,completed);
 assert.equal(status().locked,true);
 await open('flip');
 assert.ok(attr('data-price-status','locked',room()).length);
 assert.equal(attr('data-price-run','1',room()).length,0);
 S.reloadVaultFromStorage(); assert.equal(status().locked,true);

 // The same merge must carry the first-ever run into a tab holding a legacy envelope.
 await seed();
 const first = {firstRunAt:BASE, runs:1, unlocked:false};
 mem.set(key, JSON.stringify({...JSON.parse(mem.get(key)),planTrial:first}));
 await click(navButton('Log'));
 assert.deepEqual(JSON.parse(mem.get(key)).planTrial,first);
});

const byClass = (name, scope = root) => all(n => n.attributes?.class?.split(/\s+/).includes(name), scope);
const assertStillPublished = message => {
 assert.ok(visibleResult(), `${message}: result stays visible`);
 assert.ok(disabled(attr('data-price-run','1',room())[0]), `${message}: Run plan stays disabled`);
 assert.equal(status().runs,1, `${message}: no extra run`);
};
await pin('P13. Plan a run switches itineraries inside the published result',async()=>{
 await seed(undefined, {nowOverride:null, trip:{...S.DEFAULT_TRIP,view:'reset10'}});
 await open('trip'); await run();
 const expand = button('Compare anyway',room());
 if (expand) await click(expand);
 const splitCard = () => byClass('plancard',room()).find(n => /^Sleeper splits/.test(n.textContent));
 const split = splitCard();
 assert.ok(split && !isHidden(split) && !split.className.split(/\s+/).includes('on'));
 await click(split);
 assertStillPublished('itinerary switch');
 assert.ok(splitCard().className.split(/\s+/).includes('on'), 'the sleeper split is selected');
 assert.ok(byClass('trust',room()).some(n => !isHidden(n) && /The split plan only works/.test(n.textContent)), 'the selected itinerary renders');
});
await pin('P14. My Week switches strategy lanes and updates load tags inside the published result',async()=>{
 await seed(undefined, {nowOverride:null,weekPlan:{...S.DEFAULT_WEEK_PLAN,loads:[S.DEFAULT_WEEK_LOAD]}});
 await open('myweek'); await run();
 const lane = name => attr('data-myweek-strat',name,room())[0];
 const other = lane('recaps').className.split(/\s+/).includes('on') ? 'reset34' : 'recaps';
 assert.ok(!isHidden(lane(other)));
 await click(lane(other));
 assertStillPublished('strategy switch');
 assert.ok(lane(other).className.split(/\s+/).includes('on'), 'the other lane is selected');
 assert.equal(S.getState().weekPlan.strategyView,other);
 await click(byClass('mw-load-head',room())[0]);
 const tag = all(n => n.localName === 'input' && n.attributes?.placeholder?.includes('e.g. Chi'),room())[0];
 assert.ok(tag && !isHidden(tag));
 tag.value = 'Memphis pickup';
 dispatch(tag,['input','Input']); await sleep();
 assertStillPublished('load tag edit');
 assert.match(byClass('mw-load-head',room())[0].textContent,/Memphis pickup/);
});
await pin('P15. Stack Stops labels and appointment display mode leave the published run intact',async()=>{
 await seed(undefined, {nowOverride:null});
 await open('stack');
 const zone = attr('data-stack-tz','0',room())[0];
 zone.value = S.getState().config.timeZone === 'America/New_York' ? 'America/Chicago' : 'America/New_York';
 dispatch(zone,['change','Change']); await sleep();
 const appointment = () => attr('data-stack-appt-btn','0',room())[0];
 await click(appointment());
 await click(byClass('ed-go')[0]);
 const minute = appointment().attributes['data-stack-appt-min'];
 assert.ok(minute, 'an appointment was set before publishing');
 await run();
 const homeMode = () => all(n => n.localName === 'button' && /^Home \(/.test(n.textContent),room())[0];
 await click(homeMode());
 assertStillPublished('appointment display switch');
 assert.equal(appointment().attributes['data-stack-appt-min'],minute);
 assert.match(appointment().textContent,/\(home\)/);
 const label = attr('aria-label','Stop 1 name',room())[0];
 label.value = 'Memphis pickup';
 dispatch(label,['input','Input']); await sleep();
 assertStillPublished('stop label edit');
 assert.match(attr('data-stack-stop-out','0',room())[0].textContent,/Memphis pickup/);
});

const changeLoad = label => {
 const row = byClass('answers',room())[0].childNodes.find(n => n.textContent.startsWith(label));
 return click(button('Change',row));
};
const assertLoadDistance = miles => {
 assertLoadAnswer('the submitted load has a visible answer');
 assert.match(byClass('answers',room())[0].textContent,new RegExp(`Load distance${miles} mi`));
};
const reopenLoadCold = async () => {
 render(null,root); S.reloadVaultFromStorage(); render(h(A.App,{}),root); await sleep();
 await open('load');
};
await pin('P16. A changed load through Change charges exactly once and survives lock and cold reentry',async()=>{
 await seed(trial(8,31), {nowOverride:null}); await open('load');
 for(let i=0;i<4;i++) await nextLoadQuestion();
 assert.equal(status().runs,9); assertLoadDistance(550);
 const arrival = () => byClass('verdict-sub',room())[0].textContent;
 const originalArrival = arrival();
 await changeLoad('Load distance');
 await click(button('900',room()));
 assert.equal(status().runs,9,'editing alone never counts');
 await reopenLoadCold();
 assert.match(room().textContent,/How far is the load\?/);
 assert.equal(S.getState().loadCheck.miles,900,'unfinished edits survive');
 for(let i=0;i<3;i++){
  await nextLoadQuestion();
  assert.equal(status().runs,9,'a partial pass never counts');
  assert.ok(!visibleResult(),'no verdict for an incomplete pass');
 }
 await nextLoadQuestion();
 assert.equal(status().runs,10,'a changed completed answer uses exactly one run');
 assert.equal(status().locked,true);
 assertLoadDistance(900);
 assert.notEqual(arrival(),originalArrival,'the verdict computes an arrival for 900 miles');
 await tick();
 assertLoadDistance(900);
 await reopenLoadCold();
 assertLoadDistance(900);
 assert.equal(status().runs,10);
});
await pin('P17. Resubmitting the same admitted load through Change stays at one run',async()=>{
 await seed(undefined, {nowOverride:null}); await open('load');
 for(let i=0;i<4;i++) await nextLoadQuestion();
 assert.equal(status().runs,1); assertLoadDistance(550);
 await changeLoad('Load distance');
 await click(button('900',room()));
 await click(button('550',room()));
 for(let i=0;i<2;i++) await nextLoadQuestion();
 await click(button('No appointment',room())); // Explicit none equals the original absent appointment.
 await nextLoadQuestion();
 assert.equal(status().runs,1,'the same submitted answers stay free');
 assertLoadDistance(550);
});
await pin('P18. The load answer shortcuts admit changed answers through the same gate',async()=>{
 await seed(trial(1,1), {nowOverride:null,loadCheck:{...A.FRESH_LOADCHECK,answered:true,appt:Math.floor(BASE/60000)+900}});
 await open('load'); assertLoadDistance(550);
 const originalAppt = S.getState().loadCheck.appt;
 await click(button('Pick another time',room()));
 await click(byClass('ed-go')[0]);
 assert.equal(status().runs,1,'the same appointment stays free');
 await click(button('Pick another time',room()));
 await click(button('+ 1 hour'));
 await click(byClass('ed-go')[0]);
 assert.equal(status().runs,2,'an updated appointment uses one run');
 assert.equal(S.getState().loadCheck.appt,originalAppt+60);
 assertLoadDistance(550);
 // C3 exercises the Plan it draft action directly because the engine normally rests its way to a legal plan.
 A.replaceLoadDraft({ leaveIn:60, waitOff:true }); await sleep();
 assert.equal(status().runs,3,'Plan it uses one run');
 assert.match(byClass('answers',room())[0].textContent,/Leavingin 1h 00m, off duty till then/);
 await click(button('Undo',room()));
 assert.equal(status().runs,3,'Undo restores a published answer without a charge');
 assert.equal(S.getState().loadCheck.leaveIn,0);
 assertLoadDistance(550);
});
await pin('P19. Reading and searching Plain Rules leaves a fresh Plan trial unstarted',async()=>{
 await seed();
 const entry = attr('data-plan-tool','plainrules').find(n => n.localName === 'button');
 await click(entry);
 assert.equal(attr('data-price-status','locked',room()).length,0);
 assert.match(room().textContent,/Editing and certifying your ELD log/);
 const search = attr('aria-label','Search Plain Rules',room())[0];
 assert.ok(search,'reference search is available');
 search.value = 'recertify';
 dispatch(search,['input','Input']);
 await sleep();
 assert.match(room().textContent,/Editing and certifying your ELD log/);
 assert.doesNotMatch(room().textContent,/Which cycle applies/);
 assert.equal(attr('data-price-run','1',room()).length,0);
 assert.equal(attr('data-price-result','1',room()).length,0);
 assert.equal(status().runs,0);
 assert.equal(status().firstRunAt,null);
 S.reloadVaultFromStorage();
 assert.equal(status().runs,0);
 assert.equal(status().firstRunAt,null);
});
await pin('P20. BUG-08: leaving and reopening an unchanged plan keeps runs=1 and result visible across all 11 gated tools',async()=>{
 for(const tool of ['trip','recap','rollout','rescue','stack','motel','flip','miles','myweek','week','load']){
  await seed(undefined,{nowOverride:null});
  await open(tool);
  if(tool==='load'){ for(let i=0;i<4;i++) await nextLoadQuestion(); }
  else await run();
  assert.equal(status().runs,1,`${tool}: first run charges 1`);
  assert.ok(visibleResult(),`${tool}: result visible after first run`);
  await openHub(); S.setState({tab:'now'}); await sleep();
  await open(tool);
  assert.ok(visibleResult(),`${tool}: unchanged reopen keeps result visible`);
  if(tool!=='load') assert.ok(disabled(attr('data-price-run','1',room())[0]),`${tool}: Run button stays disabled on unchanged reopen`);
  assert.equal(status().runs,1,`${tool}: unchanged reopen does not re-charge`);
 }
});
await pin('P21. BUG-10: run #10 after day 30 shows exactly one Back button and keeps the locked upsell below the admitted result',async()=>{
 await seed(trial(9,31),{nowOverride:null});
 await open('rescue');
 await run();
 assert.equal(status().runs,10);
 assert.equal(status().locked,true);
 assert.ok(visibleResult(),'admitted result #10 stays visible');
 const rm = room();
 const btns = all(n=>n.localName==='button',rm).filter(n=>!isHidden(n));
 const backish = btns.filter(n=>/back/i.test((n.attributes?.class??'')+' '+(n.attributes?.['aria-label']??'')+' '+n.textContent));
 assert.equal(backish.length,1,`expected exactly 1 Back button after run #10, got ${backish.map(n=>n.textContent.trim()).join('; ')}`);
 assert.equal(backish[0].textContent.trim(),'Plan');
});
render(null,root);
for(const [status,name,detail] of results)console.log(`${status} ${name}${detail?'\n  '+detail:''}`);
const passed=results.filter(r=>r[0]==='PASS').length;console.log(`\n${passed}/${results.length} price pins passed.`);process.exit(passed===results.length?0:1);
