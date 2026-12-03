#!/usr/bin/env python3
"""Remote Animal Management System: web server + SQLite database.
Uses only the Python standard library. Run:  python3 server.py
Then open http://localhost:8000
"""
import hashlib, hmac, json, os, re, secrets, sqlite3, time, traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE, "animal.db")
STATIC = {"/": ("index.html", "text/html; charset=utf-8"),
          "/index.html": ("index.html", "text/html; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8"),
          "/script.js": ("script.js", "text/javascript; charset=utf-8")}

KINDS = ("Stray animal", "Lost pet", "Sighting")
TYPES = ("Dog", "Cat", "Cow", "Bird", "Other")
CONDS = ("Injured", "Weak", "Hungry", "Healthy")
STATUSES = ("New", "Help Requested", "Rescue in Progress", "Reunited", "Resolved")
SIGNUP_ROLES = ("Public user", "Rescuer / Shelter")
RESCUE_ROLES = ("Rescuer / Shelter", "Administrator")
SESSION_MS = 7 * 24 * 3600 * 1000
MAX_BODY = 3_000_000


# ---------- database ----------
def connect():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con

def now_ms():
    return int(time.time() * 1000)

def hash_pw(pw, salt=None):
    salt = salt or os.urandom(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return salt.hex() + "$" + h.hex()

def check_pw(pw, stored):
    salt_hex, h_hex = stored.split("$")
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt_hex), 200_000)
    return hmac.compare_digest(h.hex(), h_hex)

def init_db():
    con = connect()
    with open(os.path.join(BASE, "schema.sql"), encoding="utf-8") as f:
        con.executescript(f.read())
    if con.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        seed(con)
    con.close()

def seed(con):
    n, D, H = now_ms(), 864_00_000, 36_00_000
    users = [("Admin", "admin@demo.com", "admin123", "Administrator", "—"),
             ("Paws Rescue Shelter", "rescuer@demo.com", "rescue123", "Rescuer / Shelter", "+91 98450 11111"),
             ("Anita", "owner@demo.com", "owner123", "Public user", "+91 98450 22222"),
             ("Ravi", "public@demo.com", "public123", "Public user", "+91 98450 33333")]
    with con:
        for name, email, pw, role, phone in users:
            con.execute("INSERT INTO users(name,email,password_hash,role,phone,created_at) VALUES(?,?,?,?,?,?)",
                        (name, email, hash_pw(pw), role, phone, n))
        # (user_id, kind, type, condition, location, description, status, age_ms, [(status, by, age_ms)])
        R = [(4, "Stray animal", "Dog", "Injured", "Near Indiranagar metro", "Brown dog with a collar, limping on the left leg", "New", D,
              [("New", "Ravi", D)]),
             (3, "Lost pet", "Dog", "Healthy", "Koramangala 5th Block", "Brown dog with a red collar, answers to Bruno", "Help Requested", 2 * D,
              [("New", "Anita", 2 * D), ("Help Requested", "Anita", 2 * D - H)]),
             (4, "Stray animal", "Cat", "Hungry", "Cubbon Park gate 2", "Small grey kitten near the food stalls", "Rescue in Progress", 3 * D,
              [("New", "Ravi", 3 * D), ("Rescue in Progress", "Paws Rescue Shelter", 2 * D)]),
             (4, "Sighting", "Dog", "Weak", "HSR Layout bus stop", "Brown dog with collar, looks tired and thirsty", "New", 5 * H,
              [("New", "Ravi", 5 * H)]),
             (2, "Stray animal", "Cow", "Injured", "Hebbal flyover service road", "Cow with a wound on the back leg blocking traffic", "Reunited", 5 * D,
              [("New", "Paws Rescue Shelter", 5 * D), ("Reunited", "Paws Rescue Shelter", 4 * D)]),
             (3, "Lost pet", "Bird", "Healthy", "Jayanagar 4th Block", "Green parrot, missing since Sunday morning", "New", int(1.5 * D),
              [("New", "Anita", int(1.5 * D))])]
        for uid, kind, typ, cond, loc, desc, status, age, hist in R:
            rid = con.execute("INSERT INTO reports(user_id,kind,animal_type,animal_condition,location,description,photo,status,created_at) "
                              "VALUES(?,?,?,?,?,?,'',?,?)", (uid, kind, typ, cond, loc, desc, status, n - age)).lastrowid
            for s, by, a in hist:
                con.execute("INSERT INTO status_history(report_id,status,changed_by,changed_at) VALUES(?,?,?,?)", (rid, s, by, n - a))

def reset_db(con):
    with con:
        for t in ("sessions", "status_history", "reports", "users"):
            con.execute(f"DELETE FROM {t}")
        con.execute("DELETE FROM sqlite_sequence")
    seed(con)


# ---------- API logic ----------
class ApiError(Exception):
    def __init__(self, code, msg):
        self.code, self.msg = code, msg

def new_session(con, uid):
    token = secrets.token_urlsafe(32)
    con.execute("INSERT INTO sessions(token,user_id,created_at) VALUES(?,?,?)", (token, uid, now_ms()))
    return token

def need(cond, msg, code=400):
    if not cond:
        raise ApiError(code, msg)

def get_data(con, me):
    users = []
    for u in con.execute("SELECT id,name,email,role,phone FROM users ORDER BY id"):
        d = {"id": u["id"], "name": u["name"], "role": u["role"]}
        if me:                       # contact details only for logged-in users
            d["email"], d["phone"] = u["email"], u["phone"]
        users.append(d)
    hist = {}
    for h in con.execute("SELECT report_id,status,changed_by,changed_at FROM status_history ORDER BY changed_at,id"):
        hist.setdefault(h["report_id"], []).append({"s": h["status"], "by": h["changed_by"], "t": h["changed_at"]})
    reports = [{"id": r["id"], "uid": r["user_id"], "kind": r["kind"], "type": r["animal_type"],
                "cond": r["animal_condition"], "loc": r["location"], "desc": r["description"],
                "photo": r["photo"], "status": r["status"], "ts": r["created_at"],
                "history": hist.get(r["id"], [])}
               for r in con.execute("SELECT * FROM reports ORDER BY id")]
    return {"users": users, "reports": reports, "me": me["id"] if me else None}

def handle_api(method, path, body, con, me):
    if method == "GET" and path == "/api/data":
        return get_data(con, me)

    if method == "POST" and path == "/api/login":
        email = str(body.get("email", "")).strip().lower()
        row = con.execute("SELECT id,password_hash FROM users WHERE email=?", (email,)).fetchone()
        need(row and check_pw(str(body.get("password", "")), row["password_hash"]), "Incorrect email or password.", 401)
        with con:
            return {"token": new_session(con, row["id"])}

    if method == "POST" and path == "/api/register":
        name, email = str(body.get("name", "")).strip(), str(body.get("email", "")).strip().lower()
        pw, role = str(body.get("password", "")), body.get("role")
        phone = str(body.get("phone", "")).strip()[:30] or "—"
        need(1 <= len(name) <= 80, "Enter your name.")
        need(re.fullmatch(r"\S+@\S+\.\S+", email), "Enter a valid email.")
        need(len(pw) >= 6, "Password must be at least 6 characters.")
        need(role in SIGNUP_ROLES, "Invalid role.")
        try:
            with con:
                uid = con.execute("INSERT INTO users(name,email,password_hash,role,phone,created_at) VALUES(?,?,?,?,?,?)",
                                  (name, email, hash_pw(pw), role, phone, now_ms())).lastrowid
                return {"token": new_session(con, uid)}
        except sqlite3.IntegrityError:
            raise ApiError(409, "Email already registered.")

    if method == "POST" and path == "/api/logout":
        if me:
            with con:
                con.execute("DELETE FROM sessions WHERE token=?", (me["token"],))
        return {}

    # everything below needs a login
    need(me, "Please log in first.", 401)

    if method == "POST" and path == "/api/reports":
        kind, typ, cond = body.get("kind"), body.get("type"), body.get("cond")
        loc, desc, photo = str(body.get("loc", "")).strip(), str(body.get("desc", "")).strip(), str(body.get("photo", ""))
        need(kind in KINDS and typ in TYPES and cond in CONDS, "Invalid report details.")
        need(len(loc) >= 3, "Enter a location name.")
        need(len(desc) >= 10, "Description needs at least 10 characters.")
        need(photo == "" or (photo.startswith("data:image/") and len(photo) < 1_500_000), "Invalid photo.")
        ts = now_ms()
        with con:
            rid = con.execute("INSERT INTO reports(user_id,kind,animal_type,animal_condition,location,description,photo,status,created_at) "
                              "VALUES(?,?,?,?,?,?,?,'New',?)", (me["id"], kind, typ, cond, loc[:200], desc[:2000], photo, ts)).lastrowid
            con.execute("INSERT INTO status_history(report_id,status,changed_by,changed_at) VALUES(?,?,?,?)", (rid, "New", me["name"], ts))
        return {"id": rid}

    m = re.fullmatch(r"/api/reports/(\d+)/status", path)
    if method == "POST" and m:
        need(me["role"] in RESCUE_ROLES, "Only rescuers and admins can update status.", 403)
        r = con.execute("SELECT status FROM reports WHERE id=?", (m[1],)).fetchone()
        need(r, "Report not found.", 404)
        s = body.get("status")
        need(s in STATUSES, "Invalid status.")
        need(r["status"] not in ("Reunited", "Resolved") or me["role"] == "Administrator",
             "Closed reports can only be changed by an administrator.", 403)
        if s != r["status"]:
            with con:
                con.execute("UPDATE reports SET status=? WHERE id=?", (s, m[1]))
                con.execute("INSERT INTO status_history(report_id,status,changed_by,changed_at) VALUES(?,?,?,?)", (m[1], s, me["name"], now_ms()))
        return {}

    m = re.fullmatch(r"/api/reports/(\d+)", path)
    if method == "DELETE" and m:
        need(me["role"] == "Administrator", "Admins only.", 403)
        with con:
            con.execute("DELETE FROM reports WHERE id=?", (m[1],))
        return {}

    m = re.fullmatch(r"/api/users/(\d+)", path)
    if method == "DELETE" and m:
        need(me["role"] == "Administrator", "Admins only.", 403)
        u = con.execute("SELECT role FROM users WHERE id=?", (m[1],)).fetchone()
        need(u, "User not found.", 404)
        need(u["role"] != "Administrator", "Administrators cannot be removed.")
        with con:
            con.execute("DELETE FROM users WHERE id=?", (m[1],))   # their reports/sessions cascade
        return {}

    if method == "POST" and path == "/api/admin/reset":
        need(me["role"] == "Administrator", "Admins only.", 403)
        reset_db(con)
        return {}

    raise ApiError(404, "Not found.")


# ---------- HTTP ----------
class Handler(BaseHTTPRequestHandler):
    def reply(self, code, data, ctype="application/json"):
        raw = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(raw)

    def current_user(self, con):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return None
        row = con.execute("SELECT u.id,u.name,u.role,s.token FROM sessions s JOIN users u ON u.id=s.user_id "
                          "WHERE s.token=? AND s.created_at>?", (auth[7:], now_ms() - SESSION_MS)).fetchone()
        return dict(row) if row else None

    def dispatch(self, method):
        path = urlparse(self.path).path
        if not path.startswith("/api/"):
            if method == "GET" and path in STATIC:
                fname, ctype = STATIC[path]
                with open(os.path.join(BASE, fname), "rb") as f:
                    return self.reply(200, f.read(), ctype)
            return self.reply(404, {"error": "Not found."})
        con = connect()
        try:
            body = {}
            if method == "POST":
                n = int(self.headers.get("Content-Length") or 0)
                need(n <= MAX_BODY, "Request too large.", 413)
                try:
                    body = json.loads(self.rfile.read(n) or b"{}")
                except ValueError:
                    raise ApiError(400, "Bad JSON.")
                need(isinstance(body, dict), "Bad JSON.")
            self.reply(200, handle_api(method, path, body, con, self.current_user(con)))
        except ApiError as e:
            self.reply(e.code, {"error": e.msg})
        except Exception:
            traceback.print_exc()
            self.reply(500, {"error": "Server error."})
        finally:
            con.close()

    def do_GET(self): self.dispatch("GET")
    def do_POST(self): self.dispatch("POST")
    def do_DELETE(self): self.dispatch("DELETE")


if __name__ == "__main__":
    init_db()
    host, port = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8000"))
    print(f"Running at http://{'localhost' if host == '127.0.0.1' else host}:{port}  (Ctrl+C to stop)")
    ThreadingHTTPServer((host, port), Handler).serve_forever()
