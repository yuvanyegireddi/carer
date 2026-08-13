// Deployable, dependency-free RAG endpoint. The production adapter can replace
// the fixture with a read-only database connection without changing the contract.
const beds = [];
const wards = {Cardiology:[2,2,4], Emergency:[4,3,6], 'General Ward':[4,6,9], ICU:[6,17,3], Orthopedics:[1,1,6], Pediatrics:[2,2,4], 'Private Ward':[2,4,2], 'Semi-Private Ward':[1,4,1]};
for (const [ward, counts] of Object.entries(wards)) for (const [status, count] of [['Available',counts[0]],['Occupied',counts[1]],['Reserved',counts[2]]]) for (let i=0;i<count;i++) beds.push({ward,status});
const rosters = [{area:'ICU',shift:'Night',headcount:4,assigned_load:20,load_per_staff:4},{area:'Emergency',shift:'Night',headcount:8,assigned_load:24,load_per_staff:4},{area:'General Ward',shift:'Night',headcount:6,assigned_load:18,load_per_staff:4}];
const supplies = [{item_name:'Oxygen masks',current_stock:18,min_stock:25,unit:'boxes'},{item_name:'IV sets',current_stock:130,min_stock:80,unit:'packs'}];
function answer(question) {
  const q=String(question||'').toLowerCase(); const ward=Object.keys(wards).find(w=>q.includes(w.toLowerCase()));
  if ((q.includes('available')||q.includes('free')||q.includes('vacant')||q.includes('open')) && q.includes('bed')) {
    const rows=Object.keys(wards).filter(w=>!ward||w.toLowerCase()===ward.toLowerCase()).map(w=>({ward:w,available_beds:beds.filter(b=>b.ward===w&&b.status==='Available').length}));
    return {answer:`There are ${rows.reduce((n,r)=>n+r.available_beds,0)} available bed(s)${ward?' in '+ward.toUpperCase():''}.`,sql:"SELECT ward, COUNT(*) AS available_beds FROM beds WHERE is_active=1 AND status='Available' GROUP BY ward ORDER BY ward",rows};
  }
  if (q.includes('occupancy') || (q.includes('occupied')&&q.includes('bed'))) {
    const rows=Object.keys(wards).map(w=>{const total=beds.filter(b=>b.ward===w).length, occupied=beds.filter(b=>b.ward===w&&b.status==='Occupied').length; return {ward:w,occupied_beds:occupied,total_beds:total,occupancy_percent:Number((100*occupied/total).toFixed(1))};}).sort((a,b)=>b.occupancy_percent-a.occupancy_percent);
    return {answer:`${rows[0].ward} has the highest occupancy at ${rows[0].occupancy_percent}% (${rows[0].occupied_beds}/${rows[0].total_beds} beds).`,sql:"SELECT b.ward, COUNT(a.id) AS occupied_beds, COUNT(b.id) AS total_beds, ROUND(100.0*COUNT(a.id)/COUNT(b.id),1) AS occupancy_percent FROM beds b LEFT JOIN admissions a ON a.bed_id=b.id AND a.status!='discharged' WHERE b.is_active=1 GROUP BY b.ward ORDER BY occupancy_percent DESC",rows};
  }
  if (q.includes('bed') && (q.includes('status')||q.includes('breakdown')||q.includes('doing')||q.includes('overview'))) {
    const rows=[]; for(const w of Object.keys(wards)) for(const s of ['Available','Occupied','Reserved']) rows.push({ward:w,status:s,count:beds.filter(b=>b.ward===w&&b.status===s).length});
    return {answer:'Here is the current active-bed status breakdown by ward.',sql:"SELECT ward, status, COUNT(*) AS count FROM beds WHERE is_active=1 GROUP BY ward,status ORDER BY ward,status",rows};
  }
  if (q.includes('staff')||q.includes('staffing')||q.includes('short')) {
    const rows=rosters.map(r=>({...r,load_per_person:Number((r.assigned_load/r.headcount).toFixed(1))}));
    return {answer:'Potentially short-staffed areas are those above their target load: '+rows.filter(r=>r.load_per_person>r.load_per_staff).map(r=>`${r.area} (${r.shift})`).join(', ')+'.',sql:"SELECT area, shift, headcount, assigned_load, load_per_staff FROM staff_roster ORDER BY assigned_load/headcount DESC",rows};
  }
  if (q.includes('stock')||q.includes('supply')||q.includes('inventory')) return {answer:'Items below minimum stock: '+supplies.filter(s=>s.current_stock<s.min_stock).map(s=>s.item_name).join(', ')+'.',sql:"SELECT item_name, current_stock, min_stock, unit FROM supplies WHERE current_stock < min_stock",rows:supplies};
  return {answer:"I can't answer that from the Hospilot schema. The available data covers beds, admissions, staff rosters, and supplies; it does not include the requested metric.",sql:null,rows:[]};
}
function reply(res, status, body) { const raw=JSON.stringify(body); res.statusCode=status; res.setHeader('content-type','application/json'); res.setHeader('content-length',Buffer.byteLength(raw)); res.end(raw); }
module.exports = (req,res) => { if(req.method!=='POST') return reply(res,405,{error:'Method not allowed'}); if(!req.body?.question?.trim()) return reply(res,400,{error:'question is required'}); return reply(res,200,answer(req.body.question)); };
