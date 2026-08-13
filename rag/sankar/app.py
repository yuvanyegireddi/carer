"""Small, inspectable Ask Hospilot service.

The planner intentionally uses a whitelist of schema-backed query templates. This
prevents an LLM from inventing tables/columns or silently answering unsupported
questions. A future version can use an LLM only to classify into these intents.
"""
import json, os, re, sqlite3, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

DB = os.path.join(os.path.dirname(__file__), "hospilot.sqlite3")
SCHEMA = """
CREATE TABLE IF NOT EXISTS beds (id INTEGER PRIMARY KEY, ward TEXT, bed_number TEXT, room_type TEXT, status TEXT, is_active INTEGER);
CREATE TABLE IF NOT EXISTS admissions (id INTEGER PRIMARY KEY, bed_id INTEGER, status TEXT);
CREATE TABLE IF NOT EXISTS staff_roster (id INTEGER PRIMARY KEY, area TEXT, area_label TEXT, role TEXT, shift TEXT, headcount INTEGER, assigned_load INTEGER, load_per_staff INTEGER);
CREATE TABLE IF NOT EXISTS supplies (id INTEGER PRIMARY KEY, item_name TEXT, current_stock REAL, min_stock REAL, unit TEXT);
"""

def seed(conn):
    conn.executescript(SCHEMA)
    if conn.execute("SELECT COUNT(*) FROM beds").fetchone()[0]: return
    wards = {"Cardiology":(2,2,4), "Emergency":(4,3,6), "General Ward":(4,6,9), "ICU":(6,17,3), "Orthopedics":(1,1,6), "Pediatrics":(2,2,4), "Private Ward":(2,4,2), "Semi-Private Ward":(1,4,1)}
    n=1
    for ward,(available,occupied,reserved) in wards.items():
        for status,count in (("Available",available),("Occupied",occupied),("Reserved",reserved)):
            for _ in range(count): conn.execute("INSERT INTO beds VALUES (?,?,?,?,?,1)",(n,ward,str(n),"standard",status,)); n+=1
    # Admissions are linked to occupied beds, so occupancy is computed from data.
    for row in conn.execute("SELECT id FROM beds WHERE status='Occupied'"):
        conn.execute("INSERT INTO admissions VALUES (?,?,?)",(row[0],row[0],"admitted"))
    roster=[("ICU","ICU","nurse","Night",4,20,4),("Emergency","Emergency","nurse","Night",8,24,4),("General Ward","General Ward","nurse","Night",6,18,4),("OR","Operating Rooms","technician","Night",5,12,3)]
    conn.executemany("INSERT INTO staff_roster(area,area_label,role,shift,headcount,assigned_load,load_per_staff) VALUES (?,?,?,?,?,?,?)",roster)
    conn.executemany("INSERT INTO supplies(item_name,current_stock,min_stock,unit) VALUES (?,?,?,?)",[("Oxygen masks",18,25,"boxes"),("IV sets",130,80,"packs")])
    conn.commit()

def db():
    conn=sqlite3.connect(DB); conn.row_factory=sqlite3.Row; seed(conn); return conn

def run_query(conn, sql, params=()):
    rows=[dict(r) for r in conn.execute(sql,params).fetchall()]
    return rows

def answer(question):
    q=question.lower().strip(); conn=db()
    # Specific, high-confidence intents first.
    ward_match=re.search(r"\b(icu|emergency|cardiology|orthopedics|pediatrics|general ward|private ward|semi-private ward)\b",q)
    ward=ward_match.group(1) if ward_match else None
    if any(x in q for x in ("available", "free", "vacant", "open")) and ("bed" in q or "beds" in q):
        sql="SELECT ward, COUNT(*) AS available_beds FROM beds WHERE is_active=1 AND status='Available'" + (" AND lower(ward)=lower(?)" if ward else "") + " GROUP BY ward ORDER BY ward"
        rows=run_query(conn,sql,(ward,) if ward else ())
        total=sum(r['available_beds'] for r in rows); scope=f" in {ward.upper()}" if ward else ""
        return {"answer":f"There are {total} available bed(s){scope}.","sql":sql,"rows":rows}
    if "occupancy" in q or ("occupied" in q and "bed" in q):
        sql="""SELECT b.ward, SUM(CASE WHEN a.id IS NOT NULL AND a.status != 'discharged' THEN 1 ELSE 0 END) AS occupied_beds,
        COUNT(*) AS total_beds, ROUND(100.0 * SUM(CASE WHEN a.id IS NOT NULL AND a.status != 'discharged' THEN 1 ELSE 0 END) / COUNT(*), 1) AS occupancy_percent
        FROM beds b LEFT JOIN admissions a ON a.bed_id=b.id AND a.status != 'discharged' WHERE b.is_active=1 GROUP BY b.ward ORDER BY occupancy_percent DESC"""
        rows=run_query(conn,sql); top=rows[0]
        return {"answer":f"{top['ward']} has the highest occupancy at {top['occupancy_percent']}% ({top['occupied_beds']}/{top['total_beds']} beds).", "sql":sql,"rows":rows}
    if "bed" in q and any(x in q for x in ("how are", "status", "breakdown", "doing", "overview")):
        sql="SELECT ward, status, COUNT(*) AS count FROM beds WHERE is_active=1 GROUP BY ward,status ORDER BY ward,status"
        rows=run_query(conn,sql); by_status={}
        for row in rows: by_status[row['status']]=by_status.get(row['status'],0)+row['count']
        summary=', '.join(f"{k}: {v}" for k,v in by_status.items())
        return {"answer":f"Across active wards: {summary}.","sql":sql,"rows":rows}
    if any(x in q for x in ("short staffed", "understaffed", "staff shortage", "staffing")):
        sql="SELECT area_label, shift, headcount, assigned_load, load_per_staff, ROUND(1.0*assigned_load/headcount,1) AS load_per_person FROM staff_roster WHERE headcount > 0 ORDER BY load_per_person DESC"
        rows=run_query(conn,sql); short=[r for r in rows if r['load_per_person']>r['load_per_staff']]
        text=', '.join(f"{r['area_label']} ({r['shift']}): {r['load_per_person']} load/person" for r in short) or 'No rostered area exceeds its target load.'
        return {"answer":f"Potentially short-staffed areas: {text}","sql":sql,"rows":rows}
    if any(x in q for x in ("stock", "supply", "supplies", "inventory")):
        sql="SELECT item_name, current_stock, min_stock, unit, (current_stock < min_stock) AS below_minimum FROM supplies ORDER BY below_minimum DESC,item_name"
        rows=run_query(conn,sql); low=[r['item_name'] for r in rows if r['below_minimum']]
        return {"answer":f"Items below minimum stock: {', '.join(low) if low else 'none'}.","sql":sql,"rows":rows}
    return {"answer":"I can't answer that from the Hospilot schema. The available data covers beds, admissions, staff rosters, and supplies; it does not include the requested metric.","sql":None,"rows":[]}

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/health': self.reply(200,{"ok":True}); return
        self.reply(404,{"error":"Not found"})
    def do_POST(self):
        if self.path!='/ask': self.reply(404,{"error":"Use POST /ask"}); return
        try:
            n=int(self.headers.get('content-length','0')); data=json.loads(self.rfile.read(n)); question=data.get('question','').strip()
            if not question: raise ValueError('question is required')
            self.reply(200,answer(question))
        except Exception as e: self.reply(400,{"error":str(e)})
    def reply(self,status,data):
        raw=json.dumps(data).encode(); self.send_response(status); self.send_header('content-type','application/json'); self.send_header('content-length',str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def log_message(self,*args): pass

if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1] != '--serve': print(json.dumps(answer(' '.join(sys.argv[1:])),indent=2)); sys.exit()
    port=int(os.environ.get('PORT','8000')); print(f'Ask Hospilot running at http://localhost:{port}'); HTTPServer(('127.0.0.1',port),Handler).serve_forever()
