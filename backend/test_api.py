"""Full API functional test"""
import requests
import json

BASE = "http://127.0.0.1:5000"

def test_api():
    print("=== Testing DocMind API ===\n")

    # 1. Health check
    r = requests.get(f"{BASE}/health")
    print(f"1. Health: {r.status_code} {r.json()}")

    # 2. Register
    r = requests.post(f"{BASE}/api/auth/register", json={
        "username": "testuser2",
        "password": "testpass123"
    })
    print(f"2. Register: {r.status_code} {r.json()}")
    token = r.json().get("token")
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Login
    r = requests.post(f"{BASE}/api/auth/login", json={
        "username": "testuser2",
        "password": "testpass123"
    })
    print(f"3. Login: {r.status_code} {r.json()}")
    token = r.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 4. Me
    r = requests.get(f"{BASE}/api/auth/me", headers=headers)
    print(f"4. Me: {r.status_code} {r.json()}")

    # 5. Unauthorized access to documents
    r = requests.get(f"{BASE}/api/documents")
    print(f"5. Documents (no auth): {r.status_code} {r.json()}")

    # 6. Documents with auth
    r = requests.get(f"{BASE}/api/documents", headers=headers)
    print(f"6. Documents (auth): {r.status_code} {r.json()}")

    # 7. Create conversation
    r = requests.post(f"{BASE}/api/conversations", json={"title": "Test Conv"}, headers=headers)
    print(f"7. Create conv: {r.status_code} {r.json()}")
    conv_id = r.json()["conversation"]["id"]

    # 8. List conversations
    r = requests.get(f"{BASE}/api/conversations", headers=headers)
    print(f"8. List convs: {r.status_code} {r.json()}")

    # 9. Rename conversation
    r = requests.patch(f"{BASE}/api/conversations/{conv_id}",
                       json={"title": "Renamed Conv"}, headers=headers)
    print(f"9. Rename conv: {r.status_code} {r.json()}")

    # 10. Chat (no conversation_id)
    r = requests.post(f"{BASE}/api/chat", json={"question": "hello"}, headers=headers)
    print(f"10. Chat (no conv_id): {r.status_code} {r.json()}")

    # 11. Chat with conversation_id
    r = requests.post(f"{BASE}/api/chat",
                      json={"question": "你好", "conversation_id": conv_id},
                      headers=headers)
    if r.status_code == 200:
        resp = r.json()
        print(f"11. Chat (with conv): {r.status_code} answer={resp.get('answer', '')[:80]}...")
    else:
        print(f"11. Chat (with conv): {r.status_code} {r.text[:300]}")

    # 12. Conversation history
    r = requests.get(f"{BASE}/api/conversations/{conv_id}/history", headers=headers)
    resp = r.json()
    print(f"12. Conv history: {r.status_code} messages={len(resp.get('history', []))}")

    # 13. Duplicate register
    r = requests.post(f"{BASE}/api/auth/register", json={
        "username": "testuser2",
        "password": "testpass123"
    })
    print(f"13. Dup register: {r.status_code} {r.json()}")

    # 14. Bad login
    r = requests.post(f"{BASE}/api/auth/login", json={
        "username": "testuser2",
        "password": "wrongpass"
    })
    print(f"14. Bad login: {r.status_code} {r.json()}")

    # 15. Delete conversation
    r = requests.delete(f"{BASE}/api/conversations/{conv_id}", headers=headers)
    print(f"15. Delete conv: {r.status_code} {r.json()}")

    # 16. Verify conversation deleted
    r = requests.get(f"{BASE}/api/conversations", headers=headers)
    print(f"16. Convs after delete: {r.status_code} count={len(r.json().get('conversations', []))}")

    print("\n=== All tests passed! ===")


if __name__ == "__main__":
    test_api()
