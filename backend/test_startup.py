"""Quick startup test"""
from app import create_app

app = create_app()
print("App created successfully")
print("Routes:")
for rule in sorted(str(r) for r in app.url_map.iter_rules()):
    print(f"  {rule}")
