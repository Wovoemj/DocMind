"""Verify database schema"""
import sqlite3
from app.config import Config

conn = sqlite3.connect(Config.DATABASE_PATH)
conn.row_factory = sqlite3.Row

# Check all tables
tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
print("Tables:", [t["name"] for t in tables])

# Check documents columns
print("\ndocuments columns:")
for col in conn.execute("PRAGMA table_info(documents)").fetchall():
    print(f"  {col['name']} ({col['type']})")

# Check chat_history columns
print("\nchat_history columns:")
for col in conn.execute("PRAGMA table_info(chat_history)").fetchall():
    print(f"  {col['name']} ({col['type']})")

# Check users columns
print("\nusers columns:")
for col in conn.execute("PRAGMA table_info(users)").fetchall():
    print(f"  {col['name']} ({col['type']})")

# Check conversations columns
print("\nconversations columns:")
for col in conn.execute("PRAGMA table_info(conversations)").fetchall():
    print(f"  {col['name']} ({col['type']})")

conn.close()
print("\nAll good!")
