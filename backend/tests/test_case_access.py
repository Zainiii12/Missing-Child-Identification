"""Exercise authorization against real PostgreSQL rows in temporary tables."""
import io
import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from auth import ensure_admin
from config import settings
from database import Base, engine, get_db
from main import app
from routers import register, search


@pytest_asyncio.fixture
async def portal(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "ADMIN_USERNAME", "test-admin")
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "admin-test-password")
    monkeypatch.setattr(settings, "SECRET_KEY", uuid.uuid4().hex)
    vector = [1.0] + [0.0] * 511
    for module in (register, search):
        monkeypatch.setattr(module, "extract_embeddings", lambda image: [vector])

    async with engine.connect() as connection:
        await connection.execution_options(schema_translate_map={None: "pg_temp"})
        await connection.run_sync(lambda conn: Base.metadata.create_all(conn, checkfirst=False))

        async def session():
            async with AsyncSession(bind=connection, expire_on_commit=False,
                                    join_transaction_mode="create_savepoint") as db:
                yield db

        async for db in session():
            await ensure_admin(db)
            await db.commit()

        monkeypatch.setitem(app.dependency_overrides, get_db, session)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test/api/") as client:
            yield client
        await connection.rollback()


def headers(response):
    assert response.status_code in (200, 201)
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@pytest.mark.asyncio
async def test_case_access_and_workflow(portal):
    admin = headers(await portal.post("auth/login", data={
        "username": settings.ADMIN_USERNAME, "password": settings.ADMIN_PASSWORD,
    }))
    account = {"name": "Test Parent", "username": "parent1", "password": "test-password"}
    invalid = await portal.post("auth/signup", json={**account, "role": "admin"})
    assert invalid.status_code == 422 and account["password"] not in invalid.text
    signup = await portal.post("auth/signup", json=account)
    parent = headers(signup)
    assert signup.json()["role"] == "parent"
    assert (await portal.post("auth/signup", json={**account, "username": "PARENT1"})).status_code == 409
    other = headers(await portal.post("auth/signup", json={**account, "username": "parent2"}))
    assert (await portal.post("users/officers", json=account, headers=parent)).status_code == 403

    staff = {**account, "name": "Test Officer", "username": "officer1"}
    officer_info = await portal.post("users/officers", headers=admin, json=staff)
    assert officer_info.status_code == 201 and "password_hash" not in officer_info.text
    officer_id = officer_info.json()["id"]
    officer = headers(await portal.post("auth/login", data=staff))
    assert (await portal.get("users", headers=officer)).status_code == 403
    assert (await portal.get("reports", headers=officer)).status_code == 403

    buffer = io.BytesIO()
    Image.new("RGB", (128, 128)).save(buffer, format="JPEG")
    photo = ("child.jpg", buffer.getvalue(), "image/jpeg")
    report = {"name": "Test Record", "age": 7, "gender": "female", "location": "Test town", "phone": "12345678"}
    async def submit(auth):
        response = await portal.post("register/", data=report, files={"file": photo}, headers=auth)
        assert response.status_code == 201
        return response.json()

    child = await submit(parent)
    assert child["status"] == "pending_verification" and child["reporter_id"] == signup.json()["user"]["id"]
    assert (await submit(officer))["officer_id"] == officer_id
    staff_case = await submit(admin)
    case_id = child["id"]
    case_path = "children/" + case_id
    edit = "register/" + case_id
    assert len((await portal.get("children", headers=parent)).json()) == 1
    assert len((await portal.get("children", headers=admin)).json()) == 3
    assert (await portal.get("children", headers=other, params={"q": case_id})).json() == []
    assert (await portal.get(case_path + "/photo", headers=parent)).content == photo[1]
    for unauthorized in [other, officer]:
        assert (await portal.get(case_path, headers=unauthorized)).status_code == 404
        assert (await portal.get(case_path + "/photo", headers=unauthorized)).status_code == 404
    assert (await portal.get("http://test/uploads/child.jpg")).status_code == 404

    async def change(auth, status, path=edit):
        return await portal.patch(path + "/status", headers=auth, data={"new_status": status})

    async def match(auth):
        return await portal.post("search/", headers=auth, files={"image": photo})

    assert (await change(parent, "under_investigation")).status_code == 403
    assert (await match(parent)).status_code == 403
    assert (await change(officer, "under_investigation")).status_code == 404
    assignment = {"officer_id": officer_id}
    assert (await portal.patch(edit + "/assignment", json=assignment, headers=officer)).status_code == 403
    assert (await portal.patch(edit + "/assignment", json=assignment, headers=admin)).status_code == 200
    assert (await portal.delete(edit, headers=officer)).status_code == 403
    assert (await change(officer, "closed")).status_code == 409
    assert not (await match(officer)).json()["matches"]
    assert (await change(admin, "under_investigation", "register/" + staff_case["id"])).status_code == 200
    assert (await change(officer, "under_investigation")).status_code == 200
    assert [m["child"]["id"] for m in (await match(officer)).json()["matches"]] == [case_id]
    assert len((await match(admin)).json()["matches"]) == 2
    for status in ["possible_match", "under_investigation", "possible_match", "found", "closed"]:
        assert (await change(officer, status)).status_code == 200
        assert (await portal.get(case_path, headers=parent)).json()["status"] == status
    assert not (await match(officer)).json()["matches"]
    assert (await portal.get("reports", headers=admin)).json()["found_count"] == 1

    for active in [False, True]:
        response = await portal.patch("users/" + officer_id, headers=admin, json={"active": active})
        assert response.status_code == 200
        assert (await portal.get("auth/me", headers=officer)).status_code == 401
    assert (await portal.get(case_path, headers=admin)).json()["officer_id"] is None
