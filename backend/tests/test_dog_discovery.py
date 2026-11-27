from contextlib import closing
from pathlib import Path
import sys
from types import SimpleNamespace

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from route_geometry import meters


def test_dog_discovery_search_uses_a_public_approximate_zone(monkeypatch):
    recorded = []

    async def list_dogs(length):
        return [{"_id": "camille", "name": "Rio", "age_months": 42,
                 "owner": {"user_id": "camille", "username": "Camille", "social": {"area": "Dolomieu"}},
                 "discovery_point": {"coordinates": [5.5, 45.6]}, "photo_jpeg": "omitted"}]

    async def list_friends(length):
        return [{"members": ["viewer", "camille"], "requested_by": "viewer", "accepted": False}]

    def aggregate(pipeline):
        recorded.append(pipeline)
        return SimpleNamespace(to_list=list_dogs)

    monkeypatch.setattr(server, "db", SimpleNamespace(
        dog_profiles=SimpleNamespace(aggregate=aggregate),
        friendships=SimpleNamespace(find=lambda query: SimpleNamespace(to_list=list_friends)),
    ))
    monkeypatch.delenv("DOGGO_SEED_FRIENDS", raising=False)
    monkeypatch.setitem(server.app.dependency_overrides, server.current_user, lambda: {
        "user_id": "viewer", "social": {"area": "Saint-Étienne"},
    })
    with closing(TestClient(server.app)) as client:
        assert client.get("/api/dogs/discover", params={"lat": 45}).status_code == 422
        response = client.get("/api/dogs/discover", params={"lat": 45.6123, "lng": 5.4982, "q": "Ri"})
        assert response.status_code == 200
        assert response.json() == {"can_seed_demo": False, "area": "", "profiles": [{
            "id": "camille", "name": "Rio", "age_months": 42, "owner_name": "Camille",
            "area": "Dolomieu", "demo": False, "friendship": "outgoing",
        }]}
        nearby = recorded[0][0]["$match"]
        assert nearby["discovery_point"]["$geoWithin"]["$centerSphere"] == [[5.5, 45.6], 25 / 6371]
        assert nearby["visible"] is True
        assert nearby["_id"] == {"$ne": "viewer"}
        assert nearby["$or"] == [{"demo_for": {"$exists": False}}]
        assert client.get("/api/dogs/discover").json()["area"] == "Saint-Étienne"
        assert {"$match": {"owner.social.area_key": "saint-etienne"}} in recorded[1]
        assert client.get("/api/dogs/discover/demo").json() == {"enabled": False, "area": "Saint-Étienne"}
        assert client.post("/api/dogs/discover/demo", json={"area": "Dolomieu"}).status_code == 404


def test_demo_dogs_keep_their_accounts_when_the_area_changes(monkeypatch):
    dogs, accounts = {}, {}

    async def save_account(query, changes, upsert):
        user = accounts.setdefault(query["user_id"], changes["$setOnInsert"].copy())
        user.update(changes["$set"])

    async def save_dog(query, fields, upsert):
        dogs[query["_id"]] = fields

    monkeypatch.setenv("DOGGO_SEED_FRIENDS", "1")
    monkeypatch.setattr(server, "mongo_url", "mongodb://localhost:27017")
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=SimpleNamespace(update_one=save_account),
        dog_profiles=SimpleNamespace(replace_one=save_dog),
    ))
    monkeypatch.setitem(server.app.dependency_overrides, server.current_user, lambda: {"user_id": "viewer"})
    with closing(TestClient(server.app)) as client:
        assert client.get("/api/dogs/discover/demo").json() == {"enabled": True, "area": ""}
        first = client.post("/api/dogs/discover/demo", json={"zone": {"lat": 45.6123, "lng": 5.4982}})
        assert first.status_code == 200
        assert first.json()["created"] == len(dogs) == len(accounts) == 6
        assert all(dog["visible"] and dog["demo_for"] == "viewer" for dog in dogs.values())
        assert all(0 < meters([45.6, 5.5], dog["discovery_point"]["coordinates"][::-1]) < 25000 for dog in dogs.values())
        initial_ids = set(dogs)
        second = client.post("/api/dogs/discover/demo", json={"zone": {"lat": 48.85, "lng": 2.35}})
        assert second.json() == first.json()
        assert set(dogs) == initial_ids
        assert all(0 < meters([48.85, 2.35], dog["discovery_point"]["coordinates"][::-1]) < 25000 for dog in dogs.values())
