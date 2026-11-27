from hashlib import sha256
from math import cos, floor, radians
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from dog_profiles import DiscoveryZone, DogProfile
from social import area_key, member_view


def coarse_zone(zone):
    return DiscoveryZone(lat=floor(zone.lat * 20 + 0.5) / 20, lng=floor(zone.lng * 20 + 0.5) / 20)


def geo_point(zone):
    return {"type": "Point", "coordinates": [zone.lng, zone.lat]}


class DemoArea(BaseModel):
    zone: Optional[DiscoveryZone] = None
    area: str = Field(default="", max_length=80)


DEMO_DOGS = [
    ("Camille", "Rio", 42, "friendly", "Toujours partant pour une balade en forêt.", 0.05, 0),
    ("Nina", "Oslo", 25, "ok", "Adore renifler les bords de rivière.", -0.06, 0.04),
    ("Hugo", "Nox", 64, "friendly", "Préfère les longues balades au calme.", 0, -0.1),
    ("Léa", "Moka", 16, "friendly", "Jeune chien curieux qui adore les copains.", 0.08, 0.1),
    ("Samir", "Poppy", 39, "ok", "Préfère les rencontres en petits groupes.", -0.1, -0.1),
    ("Élise", "Tao", 57, "not_ok", "Plus à l’aise quand on lui laisse de l’espace.", 0, 0.15),
]
NEARBY_KM = 25
EARTH_RADIUS_KM = 6371


def dog_discovery_router(get_db, current_user, demo_enabled, demo_password_hash):
    router = APIRouter()

    @router.get("/dogs/discover/demo")
    async def demo_settings(user=Depends(current_user)):
        return {"enabled": demo_enabled(), "area": user.get("social", {}).get("area", "")}

    @router.get("/dogs/discover")
    async def discover_dogs(
        q: str = Query("", max_length=60),
        area: str = Query("", max_length=80),
        lat: Optional[float] = Query(None, ge=-90, le=90),
        lng: Optional[float] = Query(None, ge=-180, le=180),
        user=Depends(current_user),
    ):
        if (lat is None) != (lng is None):
            raise HTTPException(422, "Indique une zone valide.")
        can_seed = demo_enabled()
        my_id = user["user_id"]
        q, area = q.strip(), area.strip()
        scope = {"visible": True, "_id": {"$ne": my_id},
                 "$or": [{"demo_for": {"$exists": False}}] + ([{"demo_for": my_id}] if can_seed else [])}
        if lat is not None:
            zone = coarse_zone(DiscoveryZone(lat=lat, lng=lng))
            scope["discovery_point"] = {"$geoWithin": {
                "$centerSphere": [[zone.lng, zone.lat], NEARBY_KM / EARTH_RADIUS_KM],
            }}
        else:
            area = area or (user.get("social", {}).get("area", "") if not q else "")
            if not area and not q:
                return {"profiles": [], "can_seed_demo": can_seed, "area": ""}
        pipeline = [
            {"$match": scope},
            {"$project": {"name": 1, "age_months": 1, "demo_for": 1}},
            {"$lookup": {"from": "users", "localField": "_id", "foreignField": "user_id", "as": "owner"}},
            {"$unwind": "$owner"},
        ]
        if area:
            pipeline.append({"$match": {"owner.social.area_key": area_key(area)}})
        if q:
            contains = {"$regex": re.escape(q), "$options": "i"}
            pipeline.append({"$match": {"$or": [
                {"name": contains}, {"owner.social.first_name": contains}, {"owner.username": contains},
            ]}})
        pipeline.extend([
            {"$sort": {"name": 1, "_id": 1}},
            {"$limit": 30},
            {"$project": {"name": 1, "age_months": 1, "demo_for": 1,
                          "owner.user_id": 1, "owner.username": 1, "owner.social.first_name": 1, "owner.social.area": 1}},
        ])
        db = get_db()
        dogs = await db.dog_profiles.aggregate(pipeline).to_list(30)
        ids = [dog["_id"] for dog in dogs]
        links = await db.friendships.find({"$and": [{"members": my_id}, {"members": {"$in": ids}}]}).to_list(None) if ids else []
        by_member = {}
        for link in links:
            other = next(member for member in link["members"] if member != my_id)
            by_member[other] = "friend" if link["accepted"] else "outgoing" if link["requested_by"] == my_id else "incoming"
        return {"profiles": [{
            "id": dog["_id"], "name": dog["name"], "age_months": dog["age_months"],
            "owner_name": member_view(dog["owner"])["name"], "area": dog["owner"].get("social", {}).get("area", ""),
            "demo": bool(dog.get("demo_for")), "friendship": by_member.get(dog["_id"]),
        } for dog in dogs], "can_seed_demo": can_seed, "area": area}

    @router.post("/dogs/discover/demo")
    async def seed_demo_dogs(body: DemoArea, user=Depends(current_user)):
        if not demo_enabled():
            raise HTTPException(404, "Profils de test indisponibles.")
        zone = coarse_zone(body.zone) if body.zone is not None else None
        area = body.area.strip()
        if zone is None and not area:
            raise HTTPException(422, "Choisis une commune ou utilise la recherche autour de toi.")
        my_id = user["user_id"]
        prefix = sha256(my_id.encode()).hexdigest()[:20]
        db = get_db()
        password_hash = demo_password_hash()
        now = datetime.now(timezone.utc)
        for index, (owner, name, age, dogs, bio, north, east) in enumerate(DEMO_DOGS, 1):
            dog_id = f"user_demo_dog_{prefix}_{index}"
            await db.users.update_one({"user_id": dog_id}, {
                "$set": {"social": {"first_name": owner, "area": area, "area_key": area_key(area),
                                   "bio": "", "share_walks": False}},
                "$setOnInsert": {"user_id": dog_id, "username": f"{owner} (test)",
                                 "email": f"chien.{prefix}.{index}@example.com", "password_hash": password_hash,
                                 "created_at": now, "doggo_test_account": True},
            }, upsert=True)
            fields = DogProfile(name=name, age_months=age, dogs=dogs, adults="friendly", children="ok",
                                bio=bio, visible=True).model_dump()
            fields["demo_for"] = my_id
            if zone is not None:
                lat = min(90, max(-90, zone.lat + north))
                lng = (zone.lng + east / max(0.4, cos(radians(zone.lat))) + 180) % 360 - 180
                nearby = coarse_zone(DiscoveryZone(lat=lat, lng=lng))
                fields["discovery_point"] = geo_point(nearby)
            elif prior := await db.dog_profiles.find_one({"_id": dog_id}, {"discovery_point": 1}):
                if "discovery_point" in prior:
                    fields["discovery_point"] = prior["discovery_point"]
            await db.dog_profiles.replace_one({"_id": dog_id}, fields, upsert=True)
        return {"created": len(DEMO_DOGS), "login_email": f"chien.{prefix}.1@example.com"}

    return router
