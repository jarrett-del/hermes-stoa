"""Tests for atomic record merges (deals, contacts/people, and orgs/accounts) and contact email collisions."""
from __future__ import annotations

import importlib.util
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT.parent) not in sys.path:
    sys.path.insert(0, str(ROOT.parent))

# Load package via tests/test_stoa.py helper pattern so relative imports work cleanly
spec = importlib.util.spec_from_file_location("hermes_stoa", ROOT / "__init__.py",
                                              submodule_search_locations=[str(ROOT)])
if "hermes_stoa" not in sys.modules:
    pkg = importlib.util.module_from_spec(spec)
    sys.modules["hermes_stoa"] = pkg
    spec.loader.exec_module(pkg)

from hermes_stoa import desk as desk_mod  # noqa: E402
from hermes_stoa import store as st  # noqa: E402


def make_desk(tmp_dir: str, playbook: str = "saas") -> desk_mod.Desk:
    settings = {"playbook": playbook}
    return desk_mod.Desk(data_dir=lambda: Path(tmp_dir), get_config=lambda k, default=None: settings.get(k, default),
                         set_config=settings.__setitem__, get_secret=lambda _n: None,
                         actor=lambda: "tester", http=lambda *_a, **_k: (0, {"error": "no network in tests"}))


class MergeStoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.desk = make_desk(self.tmp.name)
        self.store = self.desk.store

    def test_deal_merge_moves_all_child_rows_deduplicates_contacts_and_appends_ledger(self):
        a = self.store.add("Acme Corp - Enterprise", "proposal", company="Acme Corp", value=48000,
                           owner="Sarah Chen", next_step="Send revised MSA", notes="Primary notes.")
        b = self.store.add("Acme Labs - Expansion", "discovery", company="Acme Labs", value=42000,
                           owner="Sarah Chen", next_step="Security review", notes="Duplicate notes.")

        # Shared contact (on both A and B) + unique contact (only on B)
        shared = self.store.person_add(a["id"], "Maya Lin", email="maya@acme.io", title="VP Eng", role="")
        self.store.person_add(b["id"], "Maya Lin", email="maya@acme.io", role="Champion")
        extra = self.store.person_add(b["id"], "Liam Park", email="liam@acme.io", title="CFO", role="Economic Buyer")

        # Activities, invoices, cards, notes_seen, targets on B
        self.store.log(b["id"], "call", "Discussed security review", actor="Sarah")
        inv = self.store.invoice_add(b["id"], 12000, number="INV-900", due_on="2026-12-31")
        self.store.remember_card(b["id"], "C123", "1700000.001")
        self.store.mark_note("note-abc", b["id"])
        with self.store._conn(write=True) as conn:
            conn.execute("INSERT INTO markets (id, name, brief, segments, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                         ("m-1", "Fintech", "Enterprise fintechs", '["Core"]', st.now(), st.now()))
            conn.execute("INSERT INTO targets (id, market_id, company, segment, status, deal_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
                         ("t-1", "m-1", "Acme Labs", "Core", "tracked", b["id"], st.now(), st.now()))
        target = {"id": "t-1"}

        with self.store._conn() as conn:
            ledger_before = conn.execute("SELECT seq, entity, op, before, after FROM ledger ORDER BY seq").fetchall()

        res = self.store.merge_deals(a["id"], b["id"], overrides={"company": "Acme Corp", "value": 50000}, actor="Sarah")

        # Primary updated, notes appended, duplicate soft-archived
        primary = self.store.get(a["id"])
        self.assertEqual(primary["company"], "Acme Corp")
        self.assertEqual(primary["value"], 50000.0)
        self.assertIn("Primary notes.", primary["notes"])
        self.assertIn("Duplicate notes.", primary["notes"])
        self.assertIsNone(self.store.get(b["id"]))
        archived_b = self.store.get(b["id"], archived=True)
        self.assertIsNotNone(archived_b)
        self.assertTrue(archived_b["archived_at"])

        # Zero orphaned child rows on B; all moved to A
        with self.store._conn() as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM activities WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM deal_contacts WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM invoices WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM cards WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM notes_seen WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM targets WHERE deal_id = ?", (b["id"],)).fetchone()[0], 0)

            # Verify child rows landed on A
            self.assertGreaterEqual(conn.execute("SELECT count(*) FROM activities WHERE deal_id = ? AND text = 'Discussed security review'", (a["id"],)).fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT deal_id FROM invoices WHERE id = ?", (inv["id"],)).fetchone()[0], a["id"])
            self.assertEqual(conn.execute("SELECT deal_id FROM cards WHERE channel = 'C123' AND ts = '1700000.001'").fetchone()[0], a["id"])
            self.assertEqual(conn.execute("SELECT deal_id FROM notes_seen WHERE id = 'note-abc'").fetchone()[0], a["id"])
            self.assertEqual(conn.execute("SELECT deal_id FROM targets WHERE id = ?", (target["id"],)).fetchone()[0], a["id"])

            # Contacts deduplicated: Maya once with preserved role 'Champion', Liam once
            ppl = self.store.people(a["id"])
            self.assertEqual({p["id"] for p in ppl}, {shared["id"], extra["id"]})
            maya = next(p for p in ppl if p["id"] == shared["id"])
            self.assertEqual(maya["role"], "Champion")

            # Ledger is strictly append-only: prior rows untouched, new 'merge' batch appended
            ledger_after = conn.execute("SELECT seq, entity, op, before, after FROM ledger ORDER BY seq").fetchall()
            self.assertEqual([tuple(r) for r in ledger_after[:len(ledger_before)]], [tuple(r) for r in ledger_before])
            merge_rows = [r for r in ledger_after[len(ledger_before):] if r["op"] == "merge"]
            self.assertEqual(len(merge_rows), 2)
            # Ledger triggers remain intact
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("DELETE FROM ledger WHERE seq = ?", (ledger_after[0]["seq"],))
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("UPDATE ledger SET summary = 'tampered' WHERE seq = ?", (ledger_after[0]["seq"],))

        self.assertEqual(res["archived"], b["id"])

    def test_contact_merge_deduplicates_deal_and_grp_links_and_preserves_fields(self):
        d1 = self.store.add("Deal One", "discovery", company="Acme")
        d2 = self.store.add("Deal Two", "proposal", company="Acme")
        p1 = self.store.person_add(d1["id"], "Alex Rivera", title="Director", phone="555-0100")
        p2 = self.store.person_add(d1["id"], "Alex R.", email="alex@acme.io", linkedin="https://linkedin.com/in/alexr", role="Champion")
        # Also link p2 to d2 and both p1 & p2 to a group
        self.store.person_add(d2["id"], "Alex R.", email="alex@acme.io", role="Decision Maker")
        self.store.grp_put("Enterprise", client="Acme")
        self.store.grp_person_add("Enterprise", "Alex Rivera", title="Director")
        with self.store._conn(write=True) as conn:
            conn.execute("INSERT INTO grp_contacts (grp_key, contact_id, role, created_at) VALUES (?,?,?,?)",
                         (st.group_key("Enterprise"), p1["id"], "", st.now()))
            conn.execute("INSERT INTO grp_contacts (grp_key, contact_id, role, created_at) VALUES (?,?,?,?)",
                         (st.group_key("Enterprise"), p2["id"], "Sponsor", st.now()))

        res = self.store.merge_contacts("c:%s" % p1["id"], "c:%s" % p2["id"], actor="Sarah")
        self.assertEqual(res["primary_key"], "c:%s" % p1["id"])
        self.assertEqual(res["primary"]["email"], "alex@acme.io")
        self.assertEqual(res["primary"]["phone"], "555-0100")
        self.assertEqual(res["primary"]["title"], "Director")
        self.assertEqual(res["primary"]["linkedin"], "https://linkedin.com/in/alexr")

        # Linked to both deals without duplicate pairs
        self.assertEqual(set(self.store.person_records(p1["id"])), {d1["id"], d2["id"]})
        # Group link deduplicated and preserved role
        with self.store._conn() as conn:
            active_grps = conn.execute("SELECT contact_id, role FROM grp_contacts WHERE grp_key = ? AND archived_at = ''",
                                       (st.group_key("Enterprise"),)).fetchall()
            self.assertEqual(len([r for r in active_grps if r["contact_id"] == p1["id"]]), 1)
            self.assertEqual([r["role"] for r in active_grps if r["contact_id"] == p1["id"]][0], "Sponsor")

    def test_cross_key_person_merge_r_and_c(self):
        d1 = self.store.add("Jordan Blake", "discovery", company="Northstar", email="jordan@northstar.io", phone="555-1234")
        c1 = self.store.person_add(d1["id"], "Jordan B.", title="VP Ops", linkedin="https://linkedin.com/in/jblake")
        # Before merge, database.py lists both r:<d1> and c:<c1>
        keys_before = {row["key"] for row in self.desk.database.rows()["people"]}
        self.assertIn("r:" + d1["id"], keys_before)
        self.assertIn("c:%s" % c1["id"], keys_before)

        res = self.store.merge_contacts("c:%s" % c1["id"], "r:" + d1["id"], actor="Sarah")
        self.assertEqual(res["primary"]["email"], "jordan@northstar.io")
        self.assertEqual(res["primary"]["phone"], "555-1234")
        self.assertEqual(res["primary"]["title"], "VP Ops")

        keys_after = {row["key"] for row in self.desk.database.rows()["people"]}
        self.assertIn("c:%s" % c1["id"], keys_after)
        self.assertNotIn("r:" + d1["id"], keys_after)

    def test_org_merge_consolidates_deals_targets_and_database_accounts(self):
        self.store.add("Acme Enterprise", "proposal", company="Acme Corp", value=48000)
        self.store.add("Acme Expansion", "discovery", company="Acme Labs", value=42000)
        self.store.org_put("Acme Labs", domain="acmelabs.io", note="Legacy lab entity")
        with self.store._conn(write=True) as conn:
            conn.execute("INSERT INTO markets (id, name, brief, segments, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                         ("m-2", "SaaS", "B2B SaaS", '["Mid-market"]', st.now(), st.now()))
            conn.execute("INSERT INTO targets (id, market_id, company, segment, status, deal_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
                         ("t-2", "m-2", "Acme Labs", "Mid-market", "new", "", st.now(), st.now()))

        before_accounts = {row["key"] for row in self.desk.database.rows()["accounts"]}
        self.assertIn(st.org_key("Acme Corp"), before_accounts)
        self.assertIn(st.org_key("Acme Labs"), before_accounts)

        res = self.store.merge_orgs("Acme Corp", "Acme Labs", overrides={"name": "Acme Corp"}, actor="Sarah")
        self.assertEqual(res["primary"]["name"], "Acme Corp")
        self.assertEqual(res["primary"]["domain"], "acmelabs.io")
        self.assertEqual(res["deals_updated"], 1)

        after_accounts = self.desk.database.rows()["accounts"]
        self.assertEqual(len(after_accounts), 1)
        self.assertEqual(after_accounts[0]["name"], "Acme Corp")
        self.assertEqual(after_accounts[0]["deals"], 2)

    def test_person_update_email_collision_raises_contact_collision(self):
        d1 = self.store.add("Deal A", "discovery", company="Acme")
        p1 = self.store.person_add(d1["id"], "Maya Lin", email="maya@acme.io")
        p2 = self.store.person_add(d1["id"], "Maya L.", phone="555-9999")
        with self.assertRaises(st.ContactCollision) as ctx:
            self.store.person_update(p2["id"], deal_id=d1["id"], email="maya@acme.io")
        self.assertEqual(ctx.exception.conflict["id"], p1["id"])
        self.assertEqual(ctx.exception.source_id, p2["id"])


class MergeApiTests(unittest.TestCase):
    def setUp(self):
        try:
            from fastapi import FastAPI
            from fastapi.testclient import TestClient
        except ImportError:
            self.skipTest("fastapi/httpx not installed")
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        spec_api = importlib.util.spec_from_file_location("stoa_merge_api_test", ROOT / "dashboard" / "plugin_api.py")
        self.api = importlib.util.module_from_spec(spec_api)
        spec_api.loader.exec_module(self.api)
        self.desk = make_desk(self.tmp.name)
        self.api._profile_desk = lambda: self.desk
        app = FastAPI()
        app.include_router(self.api.router)
        self.client = TestClient(app)

    def test_merge_endpoints_and_collision_409(self):
        a = self.desk.store.add("Acme Corp - Enterprise", "proposal", company="Acme Corp", value=48000)
        b = self.desk.store.add("Acme Labs - Expansion", "discovery", company="Acme Labs", value=42000)
        p1 = self.desk.store.person_add(a["id"], "Maya Lin", email="maya@acme.io")
        p2 = self.desk.store.person_add(b["id"], "Maya L.", phone="555-7777")

        # 1. Contact email collision returns 409 with conflict metadata
        col = self.client.post("/deal/%s/person" % b["id"], json={"verb": "update", "person": str(p2["id"]), "email": "maya@acme.io"})
        self.assertEqual(col.status_code, 409)
        body = col.json()
        self.assertEqual(body["conflict"]["source"], "c:%s" % p2["id"])
        self.assertEqual(body["conflict"]["target"], "c:%s" % p1["id"])

        # 2. Preview + Merge people
        prev_p = self.client.post("/merge/preview", json={"kind": "person", "primary": "c:%s" % p1["id"], "duplicate": "c:%s" % p2["id"]})
        self.assertEqual(prev_p.status_code, 200)
        self.assertEqual(prev_p.json()["counts"]["records"], 2)

        mp = self.client.post("/person/merge", json={"primary": "c:%s" % p1["id"], "duplicate": "c:%s" % p2["id"]})
        self.assertEqual(mp.status_code, 200)
        self.assertTrue(mp.json()["ok"])

        # 3. Preview + Merge deals
        prev_d = self.client.post("/merge/preview", json={"kind": "deal", "primary": a["id"], "duplicate": b["id"]})
        self.assertEqual(prev_d.status_code, 200)
        self.assertEqual(prev_d.json()["counts"]["people"], 1)

        md = self.client.post("/deal/%s/merge" % a["id"], json={"duplicate": b["id"], "overrides": {"value": 52000, "stage": "discovery"}})
        self.assertEqual(md.status_code, 200)
        self.assertEqual(md.json()["deal"]["value"], 52000.0)
        self.assertEqual(md.json()["deal"]["stage"], "discovery")
        self.assertEqual(md.json()["archived"], b["id"])

        # 4. Merge orgs
        self.desk.store.add("Northstar Inc Deal", "discovery", company="Northstar")
        self.desk.store.add("Northstar Logistics Deal", "discovery", company="Northstar Logistics")
        mo = self.client.post("/org/merge", json={"primary": "Northstar Logistics", "duplicate": "Northstar"})
        self.assertEqual(mo.status_code, 200)
        self.assertTrue(mo.json()["ok"])
        names = [row["name"] for row in self.desk.database.rows()["accounts"]]
        self.assertIn("Northstar Logistics", names)
        self.assertNotIn("Northstar", names)


if __name__ == "__main__":
    unittest.main()
