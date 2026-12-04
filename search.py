"""One search over everything the desk keeps: what the search box on the page asks.

It looks through every pipeline at once (a name is found whichever pipeline it is in, and a result says which when
there is more than one): the records, the other people on them, the groups (searches, accounts) and the people on
their side, the companies and clients, the market maps and who is on them, the motions, the assets and links, this
pipeline's reports, and what was written on a record's log. Nothing is asked of a model and nothing is written.

What is typed is cut into words, and every word has to be found in what a thing says about itself, at the start of a
word there: "north" finds Northwind and "win" does not, so three letters do not bring back half the desk. Only when
that finds nothing at all is a word looked for anywhere ("wind" then finds Northwind). Capitals and accents are not
minded ("tomas" finds Tomás), and the words can be in any order ("kestrel dana"). A thing found by its name comes
before one found by something else about it (its company, an email, a note), and the result says what that was, so
nobody has to wonder why it is there.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

from . import store as st

MOST = 24            # results handed back unless the page asks for another number
MOST_ASKED = 60      # and the most it can ask for
MOST_WORDS = 8       # the words of a query that are looked for
NOTE_KINDS = ("note", "call", "email", "meeting", "task")      # what a person or the agent wrote on a record's log
NOTE_ROWS = 400      # the log lines read for one query in one pipeline, newest first
# Every kind of thing a search hands back, in the order those of equal standing come in.
KINDS = ("record", "person", "group", "client", "company", "map", "target", "motion", "asset", "report", "note")
ORDER = {kind: place for place, kind in enumerate(KINDS)}
GROUP_STATUS = {"hold": "on hold", "done": "done", "closed": "closed"}


def fold(text: Any) -> str:
    """Text as it is compared: no capitals, no accents, one space between words."""
    plain = unicodedata.normalize("NFKD", str(text or ""))
    return " ".join("".join(ch for ch in plain if not unicodedata.combining(ch)).casefold().split())


def _cap(text: Any) -> str:
    text = str(text or "")
    return text[:1].upper() + text[1:]


def _line(*parts: Any) -> str:
    return " · ".join(str(part) for part in parts if part not in ("", None))


def _count(n: int, one: str, many: str) -> str:
    return "%d %s" % (n, one if n == 1 else many)


def _around(text: str, words: list, most: int = 110) -> str:
    """The part of a long text where a word was found, cut at spaces, with … where it goes on."""
    text = " ".join(str(text or "").split())
    if len(text) <= most:
        return text
    low = text.casefold()
    spots = [low.find(word) for word in words if low.find(word) >= 0]
    start = max(0, (min(spots) if spots else 0) - most // 3)
    if start:
        start = text.find(" ", start) + 1 or start
    end = min(len(text), start + most)
    if end < len(text):
        end = text.rfind(" ", start, end) if text.rfind(" ", start, end) > start else end
    return ("…" if start else "") + text[start:end].strip() + ("…" if end < len(text) else "")


class _Query:
    """What was typed, ready to be looked for. ``loose``: a word may be found in the middle of another."""

    def __init__(self, text: Any, loose: bool = False):
        self.said = " ".join(str(text or "").split())[:200]
        self.whole = fold(self.said)
        self.words = self.whole.split()[:MOST_WORDS]
        self.loose = loose
        self._starts = [re.compile(r"(?<![^\W_])" + re.escape(word)) for word in self.words]      # the word, where no letter or digit comes before it

    def has(self, which: int, text: str) -> bool:
        """Whether one of the words is in ``text`` (already folded)."""
        return self.words[which] in text if self.loose else bool(self._starts[which].search(text))

    def all_in(self, text: str) -> bool:
        return all(self.has(which, text) for which in range(len(self.words)))

    def tier(self, name: Any, rest: Any = "") -> Optional[int]:
        """How well a thing answers: 0 its name is what was typed, 1 its name starts with it, 2 every word is in its
        name, 3 every word is in its name or the rest of what it says. None: it does not answer."""
        name = fold(name)
        if self.all_in(name):
            return 0 if name == self.whole else 1 if name.startswith(self.whole) else 2
        return 3 if rest and self.all_in(name + " " + fold(rest)) else None

    def beyond(self, name: Any, facts: list) -> tuple:
        """Which fact about a thing answered for a word its name did not: ``(label, value)`` of the first one, or
        ``("", "")``. ``facts`` is ``[(label, value)]`` in the order they are worth saying."""
        name = fold(name)
        missing = [which for which in range(len(self.words)) if not self.has(which, name)] or list(range(len(self.words)))
        for label, value in facts:
            folded = fold(value) if value else ""
            if folded and any(self.has(which, folded) for which in missing):
                return label, str(value)
        return "", ""


class Search:
    def __init__(self, desk):
        self.desk = desk

    def run(self, query: Any, limit: Any = MOST) -> dict:
        """Everything on the desk that answers ``query``, best first: ``{ok, query, found: [...], total}``.

        Each one found says what it is (``kind``, and ``label`` in the playbook's own word for it), its ``name``, one
        line about it (``sub``), the pipeline it is in (``pipeline``, with ``pipeline_name`` when the desk has several)
        and what the page needs to open it: ``id``, and for some a ``record``, a ``group``, a ``map`` or a ``url``."""
        asked = _Query(query)
        try:
            most = max(1, min(MOST_ASKED, int(limit)))
        except (TypeError, ValueError):
            most = MOST
        if not asked.words:
            return {"ok": True, "query": asked.said, "found": [], "total": 0}
        hits = self._look(asked)
        if not hits and len(asked.whole) >= 3:          # nothing starts that way: look inside words too
            hits = self._look(_Query(query, loose=True))
        # Best first. Among equals: a record before a note about one, what is still open before what is closed, the
        # newest before the oldest, then by name.
        hits.sort(key=lambda hit: fold(hit["name"]))
        hits.sort(key=lambda hit: hit.get("_when") or "", reverse=True)
        hits.sort(key=lambda hit: (hit["_tier"], ORDER[hit["kind"]], hit.get("_closed", 0)))
        # No one kind takes the whole list: a desk with three hundred people called Sam still shows the map named Sam.
        each, kept, taken = max(5, most // 3), [], {}
        for hit in hits:
            if taken.get(hit["kind"], 0) < each:
                taken[hit["kind"]] = taken.get(hit["kind"], 0) + 1
                kept.append(hit)
        found = [{key: value for key, value in hit.items() if not key.startswith("_")} for hit in kept[:most]]
        return {"ok": True, "query": asked.said, "found": found, "total": len(hits)}

    def _look(self, asked: _Query) -> list:
        desk = self.desk
        showing = "" if desk.tour() else desk.current()["id"]
        books = desk.motions.books()
        hits: list = []
        for pipeline, name in books:
            with desk.on(pipeline):
                self._pipeline(asked, hits, pipeline, name if len(books) > 1 else "", reports=len(books) == 1 or pipeline == showing)
        self._motions(asked, hits)
        self._assets(asked, hits)
        return hits

    # -- one pipeline: its records, people, groups, companies, clients, maps and reports ------------------------------
    def _pipeline(self, asked: _Query, hits: list, pipeline: str, pipeline_name: str, reports: bool) -> None:
        desk, store, playbook = self.desk, self.desk.store, self.desk.playbook()
        terms = playbook.terms
        where = {"pipeline": pipeline, "pipeline_name": pipeline_name}

        def hit(kind: str, tier: int, name: str, sub: str, label: str, closed: int = 0, when: str = "", **more: Any) -> None:
            hits.append(dict({"kind": kind, "name": name, "sub": _line(sub, pipeline_name), "label": label,
                              "_tier": tier, "_closed": closed, "_when": when},
                             **where, **more))

        deals = store.list(status="all")
        by_id = {deal["id"]: deal for deal in deals}
        field_labels = {field["key"]: field["label"] for field in playbook.fields}

        def stands(deal: dict) -> str:
            if deal["status"] == "won":
                return playbook.won["label"]
            return playbook.lost["label"] if deal["status"] == "lost" else playbook.label(deal["stage"])

        # Records: by name first, then by anything else kept on them.
        named = set()
        for deal in deals:
            facts = [("", deal["company"]), ("", deal["email"]), (_cap(terms["group"]), deal["grp"]), ("Next", deal["next_step"]),
                     (_cap(terms.get("owner") or "Owner"), deal["owner"]), ("", deal["linkedin"]), ("Source", deal["source"])]
            facts += [(field_labels.get(key, _cap(str(key).replace("_", " "))), value) for key, value in (deal.get("fields") or {}).items()
                      if isinstance(value, (str, int, float)) and not isinstance(value, bool)]
            tier = asked.tier(deal["name"], " ".join(str(value) for _, value in facts if value))
            if tier is None:
                continue
            named.add(deal["id"])
            label, value = asked.beyond(deal["name"], facts) if tier == 3 else ("", "")
            said = (label + ": " if label else "") + _around(value, asked.words, 70) if value and fold(value) != fold(deal["company"]) else ""
            hit("record", tier, deal["name"], _line(said, deal["company"] if fold(deal["company"]) != fold(deal["name"]) else "", stands(deal)),
                _cap(terms["deal"]), closed=int(deal["status"] != "open"), when=deal["updated_at"], id=deal["id"])

        # The other people on a record (its own person is the record itself).
        for person in store.people():
            deal = by_id.get(person["deal_id"])
            if deal is None:
                continue
            facts = [("", person["email"]), ("", person["title"]), ("", person["role"]), ("", person.get("phone") or "")]
            tier = asked.tier(person["name"], " ".join(str(value) for _, value in facts if value))
            if tier is None:
                continue
            _, value = asked.beyond(person["name"], facts) if tier == 3 else ("", "")
            about = value if value and value not in (person["title"], person["role"]) else ""
            hit("person", tier, person["name"], _line(about, person["title"] or person["role"], "on " + deal["name"]), "Person",
                closed=int(deal["status"] != "open"), when=deal["updated_at"], id=str(person["id"]), record=deal["id"])

        # Groups (a search, an account, a project), and the people on their side.
        names, rows = desk._group_names(deals), {row["key"]: row for row in store.grps()}
        inside: dict = {}
        for deal in deals:
            key = st.group_key(deal["grp"])
            if key and deal["status"] == "open":
                inside[key] = inside.get(key, 0) + 1
        for key, name in names.items():
            row = rows.get(key) or {}
            tier = asked.tier(name, " ".join(str(row.get(part) or "") for part in ("client", "note")))
            if tier is None:
                continue
            status = row.get("status") or "open"
            note = _around(row.get("note") or "", asked.words, 70) if tier == 3 and not asked.beyond(name, [("", row.get("client") or "")])[1] else ""
            hit("group", tier, name, _line(note, row.get("client") if fold(row.get("client") or "") != fold(name) else "", GROUP_STATUS.get(status, ""),
                                           "%d open" % inside[key] if inside.get(key) else ""),
                _cap(terms["group"]), closed=int(status in ("done", "closed")), when=row.get("updated_at") or "", id=name)
        for person in store.grp_people():
            group = names.get(person["grp_key"])
            if not group:
                continue
            facts = [("", person["email"]), ("", person["title"]), ("", person["role"]), ("", person.get("phone") or "")]
            tier = asked.tier(person["name"], " ".join(str(value) for _, value in facts if value))
            if tier is None:
                continue
            _, value = asked.beyond(person["name"], facts) if tier == 3 else ("", "")
            about = value if value and value not in (person["title"], person["role"]) else ""
            hit("person", tier, person["name"], _line(about, person["title"] or person["role"], "on " + group), "Person",
                id=str(person["id"]), group=group)

        # Companies and clients. Where a group is the company (an account), the group's page is the one place to look.
        if not playbook.group_is_company():
            orgs = {st.org_key(org["name"]): org for org in store.orgs() if org.get("name")}
            seen: dict = {}
            for deal in deals:
                key = st.org_key(deal["company"])
                if key:
                    entry = seen.setdefault(key, {"name": deal["company"], "records": 0, "when": ""})
                    entry["records"] += 1
                    entry["when"] = max(entry["when"], deal["updated_at"])
            for key, entry in seen.items():
                domain = str((orgs.get(key) or {}).get("domain") or "")
                tier = asked.tier(entry["name"], domain)
                if tier is not None:
                    hit("company", tier, entry["name"], _line(domain, _count(entry["records"], terms["deal"], terms["deals"])), "Company",
                        when=entry["when"], id=entry["name"])
            clients: dict = {}
            for row in rows.values():
                if row.get("client"):
                    clients.setdefault(st.org_key(row["client"]), {"name": row["client"], "groups": 0})["groups"] += 1
            for key, entry in clients.items():
                tier = asked.tier(entry["name"], str((orgs.get(key) or {}).get("domain") or ""))
                if tier is not None:
                    hit("client", tier, entry["name"], _count(entry["groups"], terms["group"], terms["groups"]), "Client", id=entry["name"])

        # Market maps, and who is on them.
        recruiting = desk.markets.recruiting()
        for market in desk.markets.list_markets():
            tier = asked.tier(market["name"], market["brief"])
            people_map = recruiting and desk.markets.rows_of(desk.markets._market(market["id"])) == "people"      # a candidate map: people, not companies
            if tier is not None:
                brief = _around(market["brief"], asked.words, 80) if tier == 3 else ""
                hit("map", tier, market["name"], _line(brief, _count(market["companies"], "person" if people_map else "company", "people" if people_map else "companies")),
                    "Market map", id=market["id"])
            for target in desk.markets.targets(market["id"]):
                if target["status"] == "dismissed":
                    continue
                more = dict(id=target["id"], map=market["id"])
                if target["deal_id"]:
                    more["record"] = target["deal_id"]
                    if (target["detail"] or {}).get("deal_pipeline"):
                        more["record_pipeline"] = target["detail"]["deal_pipeline"]
                state = "in the pipeline" if target["status"] == "tracked" else ""
                tier = asked.tier(target["company"], " ".join([target["domain"], target["segment"], target["location"]]))
                if tier is not None:
                    _, value = asked.beyond(target["company"], [("", target["domain"]), ("", target["location"])]) if tier == 3 else ("", "")
                    hit("target", tier, target["company"], _line(value, market["name"], target["segment"], state), "On a map",
                        when=target["updated_at"], **more)
                # ... and the people named there: the likely buyer at a company, who to approach.
                for person in (target["detail"] or {}).get("people") or []:
                    if not isinstance(person, dict) or not person.get("name"):
                        continue
                    tier = asked.tier(str(person["name"]), str(person.get("title") or ""))
                    if tier is not None:
                        hit("target", tier, str(person["name"]), _line(_line(person.get("title")) + (" at " if person.get("title") else "At ") + target["company"],
                                                                         market["name"], state), "On a map", when=target["updated_at"], **more)

        # This pipeline's reports: a report is a reading of one pipeline, so only the one on screen offers its own.
        if reports:
            for entry in desk.reports.catalog():
                tier = asked.tier(entry["title"])
                if tier is not None and not entry.get("draft"):
                    hit("report", tier, entry["title"], "Dashboard · made here" if entry.get("custom") else "Dashboard", "Report", id=entry["id"])

        # What was written on a record: a note, a call, an email, a meeting. The record it is on is what opens.
        self._notes(asked, store, by_id, named, hit)

    def _notes(self, asked: _Query, store, by_id: dict, named: set, hit) -> None:
        # Compared with accents and capitals folded on both sides ("tomas" finds "Tomás", "zurich" finds "Zürich"): the
        # database's own LIKE folds neither accents nor any capital outside A to Z.
        longest = max(fold(asked.said).split()[:MOST_WORDS], key=len)
        like = "%" + longest.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        with store._conn() as conn:
            conn.create_function("stoa_fold", 1, fold, deterministic=True)
            rows = conn.execute("SELECT deal_id, kind, text, at FROM activities WHERE undone = '' AND kind IN (%s) AND stoa_fold(text) LIKE ? ESCAPE '\\' "
                                "ORDER BY at DESC, id DESC LIMIT ?" % ", ".join("?" * len(NOTE_KINDS)), NOTE_KINDS + (like, NOTE_ROWS)).fetchall()
        told = set()
        for row in rows:
            deal = by_id.get(row["deal_id"])
            if deal is None or row["deal_id"] in named or row["deal_id"] in told:      # a record found by itself says enough: one line each
                continue
            if not asked.all_in(fold(row["text"])):
                continue
            told.add(row["deal_id"])
            hit("note", 4, deal["name"], _line("“" + _around(row["text"], asked.words) + "”", st.local_day(row["at"])),
                _cap(row["kind"]), closed=int(deal["status"] != "open"), when=row["at"], id=deal["id"], record=deal["id"], at=row["at"])

    # -- what belongs to the desk as a whole ---------------------------------------------------------------------------
    def _motions(self, asked: _Query, hits: list) -> None:
        from .motions import KINDS as MOTION_KINDS, STATUSES
        try:
            rows = self.desk.motions.rows()
        except Exception:
            return
        for motion in rows:
            tier = asked.tier(motion["name"], " ".join([motion.get("goal") or "", " ".join(motion.get("tags") or [])]))
            if tier is None:
                continue
            goal = _around(motion.get("goal") or "", asked.words, 80) if tier == 3 else ""
            hits.append({"kind": "motion", "id": motion["id"], "name": motion["name"], "label": "Motion", "pipeline": "",
                         "pipeline_name": "", "sub": _line(goal, MOTION_KINDS.get(motion["kind"], "Motion"), STATUSES.get(motion["status"], "")),
                         "_tier": tier, "_closed": int(motion["status"] in ("done", "stopped"))})

    def _assets(self, asked: _Query, hits: list) -> None:
        try:
            hub = self.desk.assets.view()
        except Exception:
            return
        for asset in hub["assets"]:
            tier = asked.tier(asset["label"], " ".join([asset.get("name") or "", asset.get("kind_label") or "", asset.get("url") or ""]))
            if tier is not None:
                hits.append({"kind": "asset", "id": asset["id"], "name": asset["label"], "label": "Asset", "pipeline": "",
                             "pipeline_name": "", "sub": _line(asset.get("kind_label"), asset.get("name") or re.sub(r"^https?://(www\.)?", "", asset.get("url") or "").split("/")[0]),
                             "url": asset.get("url") or "", "_tier": tier})
        for link in hub["links"]:
            tier = asked.tier(link["label"], link.get("url") or "")
            if tier is not None:
                hits.append({"kind": "asset", "id": link["id"], "name": link["label"], "label": "Link", "pipeline": "",
                             "pipeline_name": "", "sub": re.sub(r"^https?://(www\.)?", "", link.get("url") or "").rstrip("/"), "url": link.get("url") or "",
                             "_tier": tier})
