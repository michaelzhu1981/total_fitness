"""Local accounts and revocable browser sessions. All writes use the caller's transaction."""
import hashlib
import hmac
from http.cookies import CookieError, SimpleCookie
import re
import secrets
import threading
import time
import unicodedata
from collections import deque

TTL = 7 * 86400
COOKIE = 'tf_session'
attempts = deque()
auth_lock = threading.Lock()


class AuthError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def initialize(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS accounts(
            id INTEGER PRIMARY KEY, username TEXT NOT NULL, normalized TEXT NOT NULL UNIQUE,
            salt BLOB NOT NULL, password_hash BLOB NOT NULL,
            version INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'null'
        );
        CREATE TABLE IF NOT EXISTS sessions(
            digest BLOB PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id),
            expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS account_video(
            account INTEGER NOT NULL REFERENCES accounts(id), id INTEGER NOT NULL,
            video BLOB NOT NULL, revision TEXT NOT NULL, UNIQUE(account,id)
        );
        CREATE TABLE IF NOT EXISTS account_avatar(
            account INTEGER PRIMARY KEY REFERENCES accounts(id), png BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS account_cover(
            account INTEGER PRIMARY KEY REFERENCES accounts(id), png BLOB NOT NULL
        );
    """)
    db.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))


def digest(cookie):
    jar = SimpleCookie()
    try:
        jar.load(cookie or '')
    except CookieError:
        return None
    if COOKIE in jar:
        return hashlib.sha256(jar[COOKIE].value.encode()).digest()


def current(db, cookie):
    return db.execute("""SELECT a.id, a.username FROM sessions s JOIN accounts a ON a.id=s.account
                         WHERE s.digest=? AND s.expires>?""", (digest(cookie), int(time.time()))).fetchone()


def revoke(db, cookie):
    db.execute('DELETE FROM sessions WHERE digest=?', (digest(cookie),))


def cookie_header(value='', age=0):
    return f'{COOKIE}={value}; Path=/api/; Max-Age={age}; HttpOnly; SameSite=Strict'


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=64*1024*1024)


def register(db, name, key, password):
    salt = secrets.token_bytes(16)
    hashed = derive(password, salt)
    db.execute('BEGIN IMMEDIATE')
    if db.execute('SELECT 1 FROM accounts WHERE normalized=?', (key,)).fetchone():
        raise AuthError('该用户名已注册，请换一个或直接登录', 409)
    account = db.execute('INSERT INTO accounts(username,normalized,salt,password_hash) VALUES(?,?,?,?)',
                         (name, key, salt, hashed)).lastrowid
    return account


def authenticate(db, action, data, cookie):
    if not isinstance(data, dict):
        raise AuthError('请检查账号信息')
    name, password = data.get('username'), data.get('password')
    if not isinstance(name, str) or not isinstance(password, str):
        raise AuthError('请检查账号信息')
    name = unicodedata.normalize('NFKC', name.strip())
    key = name.casefold()
    if not re.fullmatch(r'[\w.-]{2,32}', name):
        raise AuthError('用户名需为 2–32 个字，可使用中文、字母、数字、下划线、点或短横线')
    if not 8 <= len(password) <= 128 or not password.strip():
        raise AuthError('密码需为 8–128 个字符，不能全为空格')
    # One local server, one bounded queue for expensive password checks.
    with auth_lock:
        now = time.monotonic()
        while attempts and attempts[0] < now - 60:
            attempts.popleft()
        if len(attempts) >= 15:
            raise AuthError('尝试过于频繁，请稍后再试', 429)
        attempts.append(now)
        if action == 'register':
            account = register(db, name, key, password)
        else:
            row = db.execute('SELECT id,salt,password_hash FROM accounts WHERE normalized=?', (key,)).fetchone()
            hashed = derive(password, row[1] if row else bytes(16))
            if not row or not hmac.compare_digest(hashed, row[2]):
                raise AuthError('用户名或密码不正确', 401)
            account = row[0]
        attempts.pop()
        revoke(db, cookie)
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute('DELETE FROM sessions WHERE expires<=?', (now,))
        db.execute('INSERT INTO sessions VALUES(?,?,?)',
                   (hashlib.sha256(token.encode()).digest(), account, now + TTL))
        return cookie_header(token, TTL)
