"""The desk's storage: one SQLite file holding deals, the people on them, the log, and an append-only
ledger of every change (what it replaced and what it left), which is what an undo reads.

Pure standard library and no Hermes imports, so it can be tested anywhere. ``Store`` takes a path
(or ``:memory:``) and opens a short-lived connection per operation: tool handlers, Slack button
clicks and the CLI all run on different threads and processes.
"""
from __future__ import annotations

import copy
import datetime as dt
import json
import os
import re
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable, Optional

SCHEMA = """
CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  grp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  linkedin TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  value REAL NOT NULL DEFAULT 0,
  owner TEXT NOT NULL DEFAULT '',
  next_step TEXT NOT NULL DEFAULT '',
  next_due TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  lost_reason TEXT NOT NULL DEFAULT '',
  snoozed_until TEXT NOT NULL DEFAULT '',
  fields TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  stage_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id TEXT NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  ref TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS activities_deal ON activities (deal_id, at);
CREATE TABLE IF NOT EXISTS cards (
  channel TEXT NOT NULL,
  ts TEXT NOT NULL,
  deal_id TEXT NOT NULL,
  session_key TEXT NOT NULL DEFAULT '',
  asked_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (channel, ts)
);
CREATE TABLE IF NOT EXISTS cache (
  key TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes_seen (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  deal_id TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS markets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brief TEXT NOT NULL DEFAULT '',
  segments TEXT NOT NULL DEFAULT '[]',
  detail TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS targets (
  id TEXT PRIMARY KEY,
  market_id TEXT NOT NULL,
  company TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT '',
  segment TEXT NOT NULL DEFAULT '',
  fit INTEGER NOT NULL DEFAULT 3,
  size TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  why TEXT NOT NULL DEFAULT '',
  signal TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new',
  deal_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS targets_market ON targets (market_id, segment);
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS intakes (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  rows TEXT NOT NULL DEFAULT '[]',
  result TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  linkedin TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS contacts_email ON contacts (lower(email)) WHERE email != '' AND archived_at = '';
CREATE TABLE IF NOT EXISTS deal_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id TEXT NOT NULL,
  contact_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  archived_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS deal_contacts_deal ON deal_contacts (deal_id);
CREATE UNIQUE INDEX IF NOT EXISTS deal_contacts_pair ON deal_contacts (deal_id, contact_id) WHERE archived_at = '';
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id TEXT NOT NULL,
  number TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  paid_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'sent',
  issued_on TEXT NOT NULL DEFAULT '',
  due_on TEXT NOT NULL DEFAULT '',
  paid_on TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS invoices_deal ON invoices (deal_id);
CREATE TABLE IF NOT EXISTS ledger (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  batch TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  deal_id TEXT NOT NULL DEFAULT '',
  op TEXT NOT NULL,
  before TEXT NOT NULL DEFAULT '{}',
  after TEXT NOT NULL DEFAULT '{}',
  summary TEXT NOT NULL DEFAULT '',
  reverts INTEGER
);
CREATE INDEX IF NOT EXISTS ledger_deal ON ledger (deal_id, seq);
CREATE INDEX IF NOT EXISTS ledger_batch ON ledger (batch);
CREATE TRIGGER IF NOT EXISTS ledger_keeps_rows BEFORE DELETE ON ledger
BEGIN SELECT RAISE(ABORT, 'the ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS ledger_keeps_values BEFORE UPDATE ON ledger
BEGIN SELECT RAISE(ABORT, 'the ledger is append-only'); END;
CREATE TABLE IF NOT EXISTS orgs (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grps (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  client TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  value_cents INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  fields TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS grp_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grp_key TEXT NOT NULL,
  contact_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  archived_at TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS grp_contacts_pair ON grp_contacts (grp_key, contact_id) WHERE archived_at = '';
CREATE TABLE IF NOT EXISTS declined (
  hash TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  deal_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT ''
);
"""

# Columns added after the first release. A database made by an older version gains them when it is opened.
ADDED_COLUMNS = {
    "markets": {"detail": "TEXT NOT NULL DEFAULT '{}'"},
    "targets": {"detail": "TEXT NOT NULL DEFAULT '{}'"},
    "cards": {"session_key": "TEXT NOT NULL DEFAULT ''", "asked_by": "TEXT NOT NULL DEFAULT ''"},
    # the action a log line was part of (its batch on the ledger), and when it was taken back. `before` is what
    # 0.11 kept there; the ledger holds it now.
    "activities": {"before": "TEXT NOT NULL DEFAULT ''", "op": "TEXT NOT NULL DEFAULT ''", "undone": "TEXT NOT NULL DEFAULT ''"},
    # money as whole cents (`value` stays beside it for older versions reading the file), and a record taken off
    # the desk without being destroyed
    "deals": {"value_cents": "INTEGER NOT NULL DEFAULT 0", "archived_at": "TEXT NOT NULL DEFAULT ''",
              # when it is expected to close (for the forecast), and where the work stands once it is won
              "close_on": "TEXT NOT NULL DEFAULT ''", "delivery": "TEXT NOT NULL DEFAULT ''",
              # a few lines kept on the record itself, edited in place (the log is what happened; this is what to know)
              "notes": "TEXT NOT NULL DEFAULT ''", "phone": "TEXT NOT NULL DEFAULT ''"},
    "intakes": {"origin": "TEXT NOT NULL DEFAULT 'list'"},    # list: rows someone sent. proposal: changes Hermes suggests
    # the month a client's invoice covers (YYYY-MM), for billing that is by the month rather than by the record
    "invoices": {"period": "TEXT NOT NULL DEFAULT ''"},
    # how a client is billed: hourly or a monthly retainer, the rate, the hours, who the invoice goes to (JSON)
    "orgs": {"terms": "TEXT NOT NULL DEFAULT '{}'"},
}

SCHEMA_VERSION = 1

# Indexes created after ADDED_COLUMNS so partial indexes on added columns (archived_at) work on every version.
INDEXES = (
    "CREATE INDEX IF NOT EXISTS deals_active ON deals (status, stage) WHERE archived_at = ''",
    "CREATE INDEX IF NOT EXISTS deals_archived ON deals (archived_at) WHERE archived_at != ''",
    "CREATE INDEX IF NOT EXISTS intakes_status ON intakes (status, at)",
    "CREATE INDEX IF NOT EXISTS targets_deal ON targets (deal_id) WHERE deal_id != ''",
)


def _statements(sql: str) -> list:
    """Split a multi-statement SQL script (including triggers) into single statements for transactional execution."""
    out, buf = [], ""
    for line in sql.splitlines(True):
        buf += line
        if sqlite3.complete_statement(buf):
            stmt = buf.strip()
            if stmt:
                out.append(stmt)
            buf = ""
    if buf.strip():
        out.append(buf.strip())
    return out

# An invoice to a client rather than on a record (hourly contract work, a retainer) carries the client's key in
# place of a record id: "client:<key>". It has no record, so it writes no activity line; its ledger entries are
# kept under that same id, so it is taken back the way a record's change is.
CLIENT = "client:"


def client_ref(name: Any) -> str:
    key = org_key(name)
    return CLIENT + key if key else ""


def is_client(ref: Any) -> bool:
    return str(ref or "").startswith(CLIENT)

EDITABLE = ("name", "company", "grp", "email", "linkedin", "value", "owner", "next_step", "next_due", "source", "close_on", "delivery",
            "notes", "phone")
PERSON = ("name", "email", "title", "role", "linkedin", "phone", "note")
CONTACT = ("name", "email", "title", "linkedin", "phone", "note")       # what a person is, on every record they are on
# A deal's values as the ledger keeps them: its columns, with money in cents and each custom field as fields.<key>.
TRACKED = ("name", "company", "grp", "email", "linkedin", "value_cents", "owner", "next_step", "next_due", "source",
           "stage", "status", "lost_reason", "snoozed_until", "stage_at", "close_on", "delivery", "notes", "phone")
# Put back by an undo only if nothing has touched them since; a difference there never stops the undo.
SOFT = ("stage_at", "snoozed_until", "lost_reason", "fields._prev_stage", "fields._no_fee", "delivery")
INVOICE = ("number", "amount_cents", "paid_cents", "status", "issued_on", "due_on", "paid_on", "note", "period")
INVOICE_STATUS = ("draft", "sent", "paid", "void")
UNDOABLE = "('insert', 'update', 'archive')"
STANDING = ("op IN " + UNDOABLE + " AND seq NOT IN (SELECT reverts FROM ledger WHERE reverts IS NOT NULL)")
QUIET_KINDS = "('snooze', 'card', 'undo')"      # bookkeeping: on the log, but not a touch and not something to take back
ORG_TAILS = {"inc", "llc", "ltd", "co", "corp", "corporation", "gmbh", "plc", "limited", "company", "sa", "ag", "bv", "pty"}
FREE_MAIL = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "ymail.com",
             "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "gmx.com", "gmx.net",
             "fastmail.com", "hey.com", "zoho.com", "mail.com", "yandex.com", "qq.com", "163.com"}
CSV_COLUMNS = ("id", "name", "company", "grp", "email", "linkedin", "stage", "status", "value", "owner",
               "next_step", "next_due", "source", "lost_reason", "created_at", "updated_at", "stage_at", "close_on", "delivery", "phone", "notes")
ID_MAX = 48  # Slack caps an overflow option's value at 75 characters; ids travel in those values


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def today() -> str:
    return dt.date.today().isoformat()


def parse_ts(value: str) -> Optional[dt.datetime]:
    """A kept time ("2026-12-04T09:30:00Z") as a moment. Read by its places, which is what the format is: the desk
    asks this three times for every record it shows, and the general way of reading a date was a fifth of that."""
    try:
        if len(value) == 20 and value[4] == value[7] == "-" and value[10] == "T" and value[13] == value[16] == ":" and value[19] == "Z":
            return dt.datetime(int(value[0:4]), int(value[5:7]), int(value[8:10]), int(value[11:13]), int(value[14:16]), int(value[17:19]),
                               tzinfo=dt.timezone.utc)
        return dt.datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    except (TypeError, ValueError):
        return None


def local_day(stamp: Any) -> str:
    """The day something happened, where the desk is. Times are kept in UTC, so the first ten letters of one are
    the day in UTC: in Denver that is tomorrow from five in the afternoon. Anything that is not a kept time (a plain
    date, nothing) comes back as it is."""
    when = parse_ts(stamp)
    return when.astimezone().date().isoformat() if when else str(stamp or "")[:10]


def day_bounds(first: str, last: str) -> tuple:
    """The kept times (UTC) at which a stretch of days here begins and ends: midnight on ``first`` to the last second
    of ``last``, both as the clock on the wall has them. With no ``first``, from the beginning."""
    stamp = lambda when: when.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")      # noqa: E731  (a time with no zone is the wall clock's)
    start = stamp(dt.datetime.fromisoformat(first + "T00:00:00")) if first else "0000-01-01T00:00:00Z"
    return start, stamp(dt.datetime.fromisoformat(last + "T23:59:59"))


def days_since(value: str) -> Optional[float]:
    when = parse_ts(value)
    if when is None:
        return None
    return (dt.datetime.now(dt.timezone.utc) - when).total_seconds() / 86400.0


def org_key(name: Any) -> str:
    """One key for a company however it is written: "Kestrel Labs, Inc." and "kestrel labs" are the same."""
    words = re.sub(r"[^a-z0-9]+", " ", str(name or "").lower()).split()
    while len(words) > 1 and words[-1] in ORG_TAILS:
        words.pop()
    return " ".join(words)


GROUP_STATUS = ("open", "hold", "done", "closed")       # a search, an account, a client engagement: where it stands


def group_key(name: Any) -> str:
    """One key for a group however it is typed: "Staff Backend · Northwind" and "staff backend - northwind" are the same."""
    return " ".join(re.sub(r"[\W_]+", " ", str(name or "").lower()).split())


def email_domain(address: Any) -> str:
    """The domain of an address when it says something about the company ("" for gmail and the like)."""
    domain = str(address or "").strip().lower().rpartition("@")[2]
    return "" if not domain or "." not in domain or domain in FREE_MAIL else domain


_PLAIN_SIGNED = re.compile(r"[+-][\d\s().,/-]*")


def spreadsheet_safe(cell: Any) -> Any:
    """A cell as it may be written to a CSV. A spreadsheet runs a cell that starts with = + - or @ as a formula, and a
    name or a note typed by anyone (or read from an email) can start with one: such a cell is given a leading
    apostrophe, which a spreadsheet shows as plain text. A number, and a telephone number or an amount with a sign
    ("+1 555 010 2000", "-500"), is left as it is."""
    if not isinstance(cell, str) or not cell:
        return cell
    first = cell[0]
    if first in "=@\t\r" or (first in "+-" and not _PLAIN_SIGNED.fullmatch(cell)):
        return "'" + cell
    return cell


MOST_CENTS = 10 ** 15       # ten trillion: more than any desk holds, and well inside what the file can


def to_cents(value: Any) -> int:
    """An amount as whole cents. Money is kept in integers so that sums are exact."""
    try:
        cents = int((Decimal(repr(_number(value))) * 100).to_integral_value(ROUND_HALF_UP))
    except (InvalidOperation, ValueError, OverflowError):
        return 0
    return max(-MOST_CENTS, min(MOST_CENTS, cents))        # past this the database cannot hold it (1e30, typed by a slip)


def total(deals: Iterable[dict]) -> float:
    """The sum of the amounts on some deals, added up in cents."""
    return sum(int(deal.get("value_cents") or 0) for deal in deals) / 100


def once(deals: Iterable[dict], seats: Optional[dict] = None) -> float:
    """What some records come to where a group's amount is counted ONCE FOR EACH SEAT STILL TO FILL among the open
    ones: how a contingent recruiting pipeline counts what is in play. A role is filled once, so six open candidates
    in a $30,000 search are $30,000 in play, not $180,000; a search hiring for two seats has two fees in play, if it
    has two candidates to fill them; one whose seat is filled, or that is done, has nothing in play however many are
    still open in it. Every candidate carries the fee they would bring; a search counts its largest. An open record in
    no group counts by itself. What is no longer open (placed, passed) is a plain sum: each placement was paid for.
    ``seats``: the seats still to fill, by group key, wherever that is not one."""
    fees: dict = {}
    rest = 0
    for deal in deals:
        cents = int(deal.get("value_cents") or 0)
        key = group_key(deal.get("grp"))
        if deal.get("status") == "open" and key:
            fees.setdefault(key, []).append(cents)
        else:
            rest += cents
    seats = seats or {}
    return (rest + sum(sum(sorted(mine, reverse=True)[:max(0, int(seats.get(key, 1)))]) for key, mine in fees.items())) / 100


def by_stage(deals: Iterable[dict], seats: Optional[dict] = None, position: Any = None) -> dict:
    """What some OPEN records have in play, a stage at a time, on a pipeline that counts a group's amount once for each
    seat still to fill (``once``): a group's amount sits in the stage of its furthest-along record, the next seat's in
    the stage of the next furthest, and so on, so the stages add up to ``once`` of the same records and a search with
    people at three stages is not counted three times. The furthest along carries the group's largest amount. An open
    record in no group counts by itself, where it is. ``position``: how far along a stage id is (larger is further; a
    stage that is not the playbook's is behind them all). Returns cents by stage id."""
    out: dict = {}
    for deal, cents in _carriers(deals, seats, position):
        out[deal["stage"]] = out.get(deal["stage"], 0) + cents
    return out


def _carriers(deals: Iterable[dict], seats: Optional[dict] = None, position: Any = None) -> list:
    """Which OPEN records carry what toward what is in play, as ``(record, cents)``: in a group, its furthest-along
    records, one for each seat still to fill, the furthest with the group's largest amount; a record in no group
    carries its own. Every other open record carries nothing."""
    how_far = position or (lambda stage: 0)
    seats, groups, out = seats or {}, {}, []
    for deal in deals:
        if deal.get("status", "open") != "open":
            continue
        key = group_key(deal.get("grp"))
        if key:
            groups.setdefault(key, []).append(deal)
        else:
            out.append((deal, int(deal.get("value_cents") or 0)))
    for key, mine in groups.items():
        take = max(0, min(len(mine), int(seats.get(key, 1))))
        fees = sorted((int(deal.get("value_cents") or 0) for deal in mine), reverse=True)[:take]
        ahead = sorted(mine, key=lambda deal: how_far(deal["stage"]), reverse=True)[:take]         # stable: among equals, as they came
        out.extend(zip(ahead, fees))
    return out


def carried(deals: Iterable[dict], seats: Optional[dict] = None, position: Any = None) -> dict:
    """The same by record id: the cents each open record carries toward what is in play (``by_stage`` a record at a
    time). It is what lets a stage's amount be split, by owner or by outcome, into parts that still add up to it."""
    out: dict = {}
    for deal, cents in _carriers(deals, seats, position):
        out[deal["id"]] = out.get(deal["id"], 0) + cents
    return out


def filled(chances: list, openings: int) -> float:
    """How many of a group's openings its open records are expected to fill: each is won or not with its own chance,
    and no more are won than there are openings. With one opening this is the chance that at least one is."""
    spread = [1.0]                      # spread[n]: the chance that exactly n are won
    for chance in chances:
        chance = min(1.0, max(0.0, chance))
        spread = [(spread[n] if n < len(spread) else 0.0) * (1 - chance) + (spread[n - 1] * chance if n else 0.0) for n in range(len(spread) + 1)]
    return sum(min(openings, n) * share for n, share in enumerate(spread))


def flat(deal: Optional[dict]) -> dict:
    """A deal as the ledger keeps it: tracked columns, and each custom field as ``fields.<key>``."""
    if not deal:
        return {}
    out = {key: deal.get(key) for key in TRACKED}
    for key, value in (deal.get("fields") or {}).items():
        out["fields." + str(key)] = value
    return out


def _plain(cents: int) -> str:
    """Cents as a plain amount for a log line: 1200000 -> 12,000 and 1999 -> 19.99 (the currency is the playbook's to say)."""
    whole, part = divmod(abs(int(cents)), 100)
    return ("-" if cents < 0 else "") + ("{:,}".format(whole) + (".%02d" % part if part else ""))


def slugify(text: str) -> str:
    """An id from a name. Letters and digits of any script are kept, so two names never share one by accident."""
    slug = re.sub(r"[\W_]+", "-", (text or "").lower()).strip("-")
    return slug[:ID_MAX].strip("-") or "deal"


WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
          "november", "december")
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def parse_due(value: Any, base: Optional[dt.date] = None) -> Optional[str]:
    """A due date as ``YYYY-MM-DD``, from the ways people write one.

    ``""`` for nothing, ``None`` when it cannot be read. Understands ISO dates, 12/01/2026, "Dec 1",
    "1 December 2026", today, tomorrow, a weekday name, "+3d", "in 2 weeks" and "next week".
    """
    text = " ".join(str(value if value is not None else "").replace(",", " ").lower().split()).rstrip(".")
    if text in ("", "none", "null", "clear", "-", "n/a"):
        return ""
    base = base or dt.date.today()

    def make(year: int, month: int, day: int) -> Optional[str]:
        try:
            return dt.date(year, month, day).isoformat()
        except ValueError:
            return None

    def this_or_next_year(month: int, day: int) -> Optional[str]:
        found = make(base.year, month, day)
        if found and (base - dt.date.fromisoformat(found)).days > 60:   # "Jan 5" said in December means next January
            return make(base.year + 1, month, day)
        return found

    match = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ].*)?$", text)
    if match:
        return make(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    if text in ("today", "now", "eod"):
        return base.isoformat()
    if text in ("tomorrow", "tmrw"):
        return (base + dt.timedelta(days=1)).isoformat()
    if text == "next week":
        return (base + dt.timedelta(days=7)).isoformat()
    match = re.match(r"^(?:in |\+)?(\d{1,3}) ?(d|day|days|w|wk|wks|week|weeks)$", text)
    if match:
        span = int(match.group(1)) * (7 if match.group(2).startswith("w") else 1)
        return (base + dt.timedelta(days=span)).isoformat()
    word = re.sub(r"^(?:on|by|this|next) ", "", text)
    for index, name in enumerate(WEEKDAYS):
        if word in (name, name[:3]) or (name == "thursday" and word in ("thur", "thurs")) or (name == "tuesday" and word == "tues"):
            ahead = (index - base.weekday()) % 7 or 7
            return (base + dt.timedelta(days=ahead)).isoformat()
    match = re.match(r"^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$", text)
    if match:
        month, day = int(match.group(1)), int(match.group(2))
        if month > 12 >= day:       # written day first
            month, day = day, month
        if match.group(3):
            year = int(match.group(3))
            return make(year + 2000 if year < 100 else year, month, day)
        return this_or_next_year(month, day)
    words = re.sub(r"(\d)(?:st|nd|rd|th)\b", r"\1", word).split()
    month = next((i + 1 for w in words for i, name in enumerate(MONTHS) if w in (name, name[:3], name[:4])), 0)
    numbers = [int(w) for w in words if w.isdigit()]
    if month and numbers and len(words) <= 3:
        day = next((n for n in numbers if n <= 31), 0)
        year = next((n for n in numbers if n > 31), 0)
        if day:
            return make(year, month, day) if year else this_or_next_year(month, day)
    return None


class Ambiguous(Exception):
    """A reference matched more than one deal; ``matches`` holds the candidates."""

    def __init__(self, ref: str, matches: list):
        super().__init__("'%s' matches %d records" % (ref, len(matches)))
        self.matches = matches


class ContactCollision(ValueError):
    """Updating a contact's email collided with another active contact on the desk."""

    def __init__(self, message: str, *, conflict: Optional[dict] = None, source_id: Any = None):
        super().__init__(message)
        self.conflict = dict(conflict) if conflict else None
        self.source_id = source_id


class Store:
    def __init__(self, path: str):
        self.path = str(path)
        self._memory = None
        self._lock = threading.RLock()
        self._ops = threading.local()       # the action and connection in progress on this thread, if a caller opened one
        if self.path == ":memory:":  # one shared connection, for tests
            self._memory = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
            self._memory.row_factory = sqlite3.Row
            self._memory.execute("PRAGMA busy_timeout=15000")
        with self._conn() as conn:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            if version < SCHEMA_VERSION:
                if self._memory is None:
                    conn.execute("PRAGMA journal_mode=WAL")     # kept in the file: every later connection gets it
                with self._conn(write=True) as wconn:
                    if wconn.execute("PRAGMA user_version").fetchone()[0] < SCHEMA_VERSION:
                        for stmt in _statements(SCHEMA):
                            wconn.execute(stmt)
                        for table, columns in ADDED_COLUMNS.items():
                            have = {row[1] for row in wconn.execute("PRAGMA table_info(%s)" % table)}
                            for column, declaration in columns.items():
                                if column not in have:
                                    try:
                                        wconn.execute("ALTER TABLE %s ADD COLUMN %s %s" % (table, column, declaration))
                                    except sqlite3.OperationalError as exc:     # another process added it a moment ago
                                        if "duplicate column" not in str(exc).lower():
                                            raise
                        for stmt in INDEXES:
                            wconn.execute(stmt)
                        # Cents are what counts. `value` is written beside them, so an older version can read the file; where the
                        # two disagree an older version wrote `value` last, and that is taken over.
                        wconn.execute("UPDATE deals SET value_cents = CAST(ROUND(value * 100) AS INTEGER) "
                                      "WHERE value_cents != CAST(ROUND(value * 100) AS INTEGER)")
                        self._adopt_people(wconn)
                        wconn.execute("PRAGMA user_version = %d" % SCHEMA_VERSION)
            else:
                # Backward compatibility with pre-0.12 processes that do not touch user_version:
                # read-only checks acquire no write lock unless drift is actually found.
                if conn.execute("SELECT 1 FROM deals WHERE value_cents != CAST(ROUND(value * 100) AS INTEGER) LIMIT 1").fetchone():
                    with self._conn(write=True) as wconn:
                        wconn.execute("UPDATE deals SET value_cents = CAST(ROUND(value * 100) AS INTEGER) "
                                      "WHERE value_cents != CAST(ROUND(value * 100) AS INTEGER)")
                if conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'people'").fetchone():
                    self._adopt_people()

    def _adopt_people(self, conn: Optional[sqlite3.Connection] = None) -> None:
        """Version 0.11 kept the other people on a record in a table of their own, one row per record. They
        become contacts, one per person (by email), linked to each record they were on."""
        if conn is None:
            with self._conn(write=True) as wconn:
                self._adopt_people(wconn)
            return
        if not conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'people'").fetchone():
            return
        for row in conn.execute("SELECT * FROM people ORDER BY id").fetchall():
            person = dict(row)
            email = (person.get("email") or "").strip().lower()
            found = conn.execute("SELECT id FROM contacts WHERE lower(email) = ? AND archived_at = ''", (email,)).fetchone() if email else None
            if found is None:
                contact_id = conn.execute(
                    "INSERT INTO contacts (name, email, title, linkedin, phone, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
                    (person["name"], email, person.get("title") or "", person.get("linkedin") or "", person.get("phone") or "",
                     person.get("note") or "", person.get("created_at") or now(), person.get("updated_at") or now())).lastrowid
            else:
                contact_id = found["id"]
            if not conn.execute("SELECT 1 FROM deal_contacts WHERE deal_id = ? AND contact_id = ? AND archived_at = ''",
                                (person["deal_id"], contact_id)).fetchone():
                conn.execute("INSERT INTO deal_contacts (deal_id, contact_id, role, created_at) VALUES (?,?,?,?)",
                             (person["deal_id"], contact_id, person.get("role") or "", person.get("created_at") or now()))
        conn.execute("DROP TABLE people")

    # -- connection -----------------------------------------------------------------------------
    def _open(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=15, isolation_level=None)    # waits up to 15 s on a busy file
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA busy_timeout=15000")
            conn.execute("PRAGMA synchronous=NORMAL")
        except BaseException:
            conn.close()
            raise
        return conn

    class _Session:
        def __init__(self, store: "Store", write: bool = False):
            self.store = store
            self.write = write
            self.conn = None
            self.owns_conn = False
            self.tx = None          # None | "tx" | "sp"
            self.savepoint = ""

        def __enter__(self):
            self.store._lock.acquire()
            try:
                if self.write and getattr(self.store._ops, "seen", None):
                    self.store._ops.seen = {}           # something is about to be written: what was read before may no longer hold
                existing = getattr(self.store._ops, "conn", None)
                if existing is None:
                    self.conn = self.store._memory if self.store._memory is not None else self.store._open()
                    self.owns_conn = True
                    self.store._ops.conn = self.conn
                    self.store._ops.sp = 0
                    if self.write:
                        self.conn.execute("BEGIN IMMEDIATE")
                        self.tx = "tx"
                else:
                    self.conn = existing
                    self.owns_conn = False
                    if self.conn.in_transaction:
                        sp = getattr(self.store._ops, "sp", 0) + 1
                        self.store._ops.sp = sp
                        self.savepoint = "stoa_sp_%d" % sp
                        self.conn.execute("SAVEPOINT " + self.savepoint)
                        self.tx = "sp"
                    elif self.write:
                        self.conn.execute("BEGIN IMMEDIATE")
                        self.tx = "tx"
            except BaseException:       # never leave the lock held or connection leaked
                try:
                    if self.owns_conn:
                        self.store._ops.conn = None
                        if self.conn is not None and self.store._memory is None:
                            self.conn.close()
                finally:
                    self.store._lock.release()
                raise
            return self.conn

        def __exit__(self, exc_type, exc, tb):
            try:
                if self.write and getattr(self.store._ops, "seen", None):
                    self.store._ops.seen = {}           # and what was read while it was being written is not kept either
                try:
                    if self.tx == "sp":
                        if self.conn.in_transaction:
                            if exc_type is None:
                                self.conn.execute("RELEASE SAVEPOINT " + self.savepoint)
                            else:
                                try:
                                    self.conn.execute("ROLLBACK TO SAVEPOINT " + self.savepoint)
                                finally:
                                    self.conn.execute("RELEASE SAVEPOINT " + self.savepoint)
                    elif (self.tx == "tx" or self.owns_conn) and self.conn.in_transaction:
                        if exc_type is None:
                            self.conn.execute("COMMIT")
                        else:
                            self.conn.execute("ROLLBACK")
                finally:
                    if self.owns_conn:
                        self.store._ops.conn = None
                        if self.store._memory is None:
                            self.conn.close()
                        elif self.conn.in_transaction:
                            self.conn.execute("ROLLBACK")
            finally:
                self.store._lock.release()
            return False

    spreadsheet_safe = staticmethod(spreadsheet_safe)        # for whoever writes a CSV from this desk's rows and has only the desk in hand

    def _conn(self, write: bool = False) -> "Store._Session":
        return Store._Session(self, write=write)

    # A pipeline of contract work (a recruiter paid by the hour) keeps and shows no fee. The desk says so here, and the
    # ledger itself then leaves amounts out: nothing read from it carries one (an open or passed record, a search), and
    # nothing written to it sets one, whichever way it comes in (by hand, the agent, an import, a proposal).
    # A PLACEMENT is the exception: one made before the pipeline was contract work keeps the fee it earned (it may still
    # be owed, and it is history). A record placed WHILE it is contract work is marked so at that moment (``move``, in the
    # same line of the ledger, so undo takes the mark back with the placement): that placement brings no fee, so an
    # amount it carried from before does not show on it, here or after the pipeline is made contingent again, and none
    # can be put on it while the pipeline is contract work. Nothing goes by the clock, and nothing is taken out of the
    # file: what a record carried from before stays there, unseen, until it is cleared in so many words.
    no_fees = False
    NO_FEE = "_no_fee"              # the mark, kept with a record's own facts as ``_prev_stage`` is
    OWN = ("_no_fee", "_prev_stage")        # what the ledger keeps there for itself, and only it writes

    def keeps_fee(self, deal: dict) -> bool:
        """Whether this record's amount is kept and shown."""
        if deal.get("status") == "won" and (deal.get("fields") or {}).get(self.NO_FEE):
            return False            # placed on contract work
        return not self.no_fees or deal.get("status") == "won"

    def stamp(self) -> int:
        """A number that grows with every change written here: what a figure kept for a moment is checked against."""
        with self._conn() as conn:
            return int(conn.execute("SELECT MAX(seq) FROM ledger").fetchone()[0] or 0)

    def _fees(self) -> tuple:
        """The records and the groups with an amount in the file that contract work would not show (or does not)."""
        with self._conn() as conn:
            deals = [self._raw_deal(row) for row in conn.execute("SELECT * FROM deals WHERE value_cents > 0 AND archived_at = ''").fetchall()]
            groups = [row["name"] for row in conn.execute("SELECT name FROM grps WHERE value_cents > 0").fetchall()]
        return [deal for deal in deals if deal["status"] != "won" or deal["fields"].get(self.NO_FEE)], groups

    def fees_kept(self) -> int:
        """How many records and groups carry an amount contract work leaves out: unseen now, or about to be."""
        deals, groups = self._fees()
        return len(deals) + len(groups)

    def clear_fees(self, actor: str = "") -> int:
        """Write those amounts to zero (asked for in so many words): open and passed records, placements made on contract
        work, and every group's. Other placements stay as they are. The ledger keeps what each was: undo on a record
        brings its back."""
        with self.operation():
            deals, groups = self._fees()
            for deal in deals:
                try:
                    self.update(deal["id"], actor=actor, value=0, _clearing=True)
                except KeyError:            # taken off the desk by someone else meanwhile: nothing of it shows any more
                    continue
            for name in groups:
                self.grp_put(name, actor=actor, value=0, _clearing=True)
        return len(deals) + len(groups)

    # -- actions: what one click or one tool call wrote, so it can be taken back together ---------
    def after_commit(self, callback) -> None:
        """Run ``callback`` once the current ``operation()`` commits, or right away if none is open."""
        hooks = getattr(self._ops, "after_commit", None)
        if hooks is not None:
            hooks.append(callback)
        else:
            callback()

    @contextmanager
    def operation(self):
        """Everything written inside is one action, and one atomic write transaction. Opened inside another, it joins that one."""
        if getattr(self._ops, "id", ""):
            hooks = getattr(self._ops, "after_commit", None)
            mark = len(hooks) if hooks is not None else 0
            try:
                with self._conn(write=True):
                    yield self._ops.id
            except BaseException:
                if hooks is not None:
                    del hooks[mark:]
                raise
            return
        hooks: list = []
        committed = False
        try:
            with self._conn(write=True):
                self._ops.id = uuid.uuid4().hex[:12]
                self._ops.after_commit = hooks
                try:
                    yield self._ops.id
                finally:
                    self._ops.id = ""
                    self._ops.after_commit = None
            committed = True
        finally:
            self._ops.id = ""
            self._ops.after_commit = None
        if committed:
            for callback in hooks:
                callback()

    def _op(self) -> str:
        return getattr(self._ops, "id", "") or uuid.uuid4().hex[:12]

    @staticmethod
    def _entry(conn, batch: str, entity: str, entity_id: Any, deal_id: str, op: str, before: Optional[dict] = None,
               after: Optional[dict] = None, actor: str = "", summary: str = "", reverts: Optional[int] = None, at: str = "") -> int:
        """Append one line to the ledger: what changed, what it replaced and what it left. Lines are never
        changed or removed (the database refuses), so the ledger is the record of what happened."""
        return conn.execute(
            "INSERT INTO ledger (at, batch, actor, entity, entity_id, deal_id, op, before, after, summary, reverts) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (at or now(), batch, actor, entity, str(entity_id), deal_id, op, json.dumps(before or {}, sort_keys=True, default=str),
             json.dumps(after or {}, sort_keys=True, default=str), (summary or "")[:300], reverts)).lastrowid

    def ledger(self, deal_id: str = "", limit: int = 50) -> list:
        """The ledger, newest first: for one record, or for the whole desk."""
        sql = "SELECT * FROM ledger" + (" WHERE deal_id = ?" if deal_id else "") + " ORDER BY seq DESC LIMIT ?"
        with self._conn() as conn:
            rows = conn.execute(sql, ([deal_id] if deal_id else []) + [int(limit)]).fetchall()
        out = []
        for row in rows:
            entry = dict(row)
            for key in ("before", "after"):
                try:
                    entry[key] = json.loads(entry[key] or "{}")
                except ValueError:
                    entry[key] = {}
            out.append(entry)
        return out

    # -- what the ledger adds up to (for reports) ------------------------------------------------
    def stage_changes(self) -> list:
        """Every time a record was put in a stage and it stood, oldest first: ``{at, deal_id, stage}``. A move
        that was taken back, and the entry that took it back, are both left out: neither is a stay."""
        with self._conn() as conn:
            rows = conn.execute("SELECT seq, at, deal_id, after, reverts FROM ledger WHERE entity = 'deal' AND op IN ('insert', 'update') "
                                "AND after LIKE '%\"stage\"%' ORDER BY seq").fetchall()
        undone = {row["reverts"] for row in rows if row["reverts"] is not None}
        out = []
        for row in rows:
            if row["reverts"] is not None or row["seq"] in undone:
                continue
            try:
                stage = json.loads(row["after"] or "{}").get("stage")
            except ValueError:
                stage = None
            if stage:
                out.append({"at": row["at"], "deal_id": row["deal_id"], "stage": str(stage)})
        return out

    def actions_between(self, start: str, end: str) -> dict:
        """How many actions (one batch each) each actor took between two timestamps, and how many were ones that
        took an earlier action back: ``{"by": {actor: count}, "taken_back": count}``."""
        with self._conn() as conn:
            by = {row[0]: row[1] for row in conn.execute(
                "SELECT actor, count(DISTINCT batch) FROM ledger WHERE at >= ? AND at <= ? AND reverts IS NULL GROUP BY actor", (start, end))}
            back = conn.execute("SELECT count(DISTINCT batch) FROM ledger WHERE at >= ? AND at <= ? AND reverts IS NOT NULL",
                                (start, end)).fetchone()[0]
        return {"by": by, "taken_back": back}

    def intakes_between(self, start: str, end: str, origin: str = "proposal") -> list:
        """Lists and proposals made between two timestamps, whatever became of them, oldest first."""
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM intakes WHERE origin = ? AND at >= ? AND at <= ? ORDER BY at, rowid", (origin, start, end)).fetchall()
        return [self._intake(row) for row in rows]

    def notes_between(self, start: str, end: str) -> list:
        """Call notes filed or skipped between two timestamps: ``{id, at, deal_id}``. Content marks are left out."""
        with self._conn() as conn:
            rows = conn.execute("SELECT id, at, deal_id FROM notes_seen WHERE at >= ? AND at <= ? AND id NOT LIKE 'same:%'", (start, end)).fetchall()
        return [{"id": r[0], "at": r[1], "deal_id": r[2]} for r in rows]

    # -- deals ----------------------------------------------------------------------------------
    @staticmethod
    def _raw_deal(row) -> dict:
        """A record as the file has it (what the ledger's own snapshots are made from)."""
        deal = dict(row)
        try:
            deal["fields"] = json.loads(deal.get("fields") or "{}")
        except ValueError:
            deal["fields"] = {}
        deal["value_cents"] = int(deal.get("value_cents") or 0)
        deal["value"] = deal["value_cents"] / 100         # the amount, read from the cents
        return deal

    def _deal(self, row) -> dict:
        """A record as it is handed out: without its amount where the pipeline keeps none."""
        deal = self._raw_deal(row)
        if not self.keeps_fee(deal):
            deal["value_cents"], deal["value"] = 0, 0.0
        return deal

    def get(self, deal_id: str, archived: bool = False) -> Optional[dict]:
        """A record by id. One taken off the desk is found only when ``archived`` asks for those."""
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at %s ''" % ("!=" if archived else "="), (deal_id,)).fetchone()
        return self._deal(row) if row else None

    def find(self, ref: str, archived: bool = False) -> Optional[dict]:
        """Resolve an id, a name, or a fragment of one. Raises ``Ambiguous`` on several matches."""
        ref = (ref or "").strip()
        if not ref:
            return None
        slug = slugify(ref)
        exact = self.get(ref, archived) or (self.get(slug, archived) if slug != "deal" or ref.lower() == "deal" else None)
        if exact:
            return exact
        here = "archived_at %s ''" % ("!=" if archived else "=")
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM deals WHERE " + here + " AND lower(name) = lower(?) ORDER BY status = 'open' DESC, updated_at DESC",
                                (ref,)).fetchall()
            if not rows:
                like = "%" + ref.lower().replace("%", "").replace("_", " ") + "%"
                rows = conn.execute(
                    "SELECT * FROM deals WHERE " + here + " AND (lower(name) LIKE ? OR lower(company) LIKE ? OR lower(email) = lower(?)) "
                    "ORDER BY status = 'open' DESC, updated_at DESC", (like, like, ref)).fetchall()
        deals = [self._deal(r) for r in rows]
        if not deals:
            return None
        open_deals = [d for d in deals if d["status"] == "open"]
        if len(deals) == 1:
            return deals[0]
        if len(open_deals) == 1:
            return open_deals[0]
        raise Ambiguous(ref, deals[:8])

    def add(self, name: str, stage: str, *, actor: str = "", **values: Any) -> dict:
        name = (name or "").strip()
        if not name:
            raise ValueError("a name is required")
        fields = {key: value for key, value in (values.pop("fields", None) or {}).items() if key not in self.OWN}        # the ledger's own marks are not a caller's to write
        base = slugify(name + ("-" + values["grp"] if values.get("grp") else ""))
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            # A record's id is its own for good, even after the record is destroyed: the ledger still holds what was done
            # under it, and a new record given the same id inherited all of that (its first Undo refused for ever, another
            # record's stage history counted as its own). So an id the ledger has ever seen is passed over too.
            deal_id, n = base, 1
            while (conn.execute("SELECT 1 FROM deals WHERE id = ?", (deal_id,)).fetchone()
                   or conn.execute("SELECT 1 FROM ledger WHERE deal_id = ? LIMIT 1", (deal_id,)).fetchone()):
                n += 1
                suffix = "-%d" % n
                deal_id = base[:ID_MAX - len(suffix)] + suffix
            row = {k: values.get(k, "") for k in EDITABLE if k not in ("name", "value")}
            cents = 0 if self.no_fees else to_cents(values.get("value"))
            conn.execute(
                "INSERT INTO deals (id, name, company, grp, email, linkedin, stage, value, value_cents, owner, next_step, next_due, "
                "source, fields, created_at, updated_at, stage_at, close_on, notes, phone) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (deal_id, name, row["company"] or "", row["grp"] or "", row["email"] or "", row["linkedin"] or "", stage,
                 cents / 100, cents, row["owner"] or "", row["next_step"] or "", row["next_due"] or "",
                 row["source"] or "", json.dumps(fields), stamp, stamp, stamp, row["close_on"] or "", str(row["notes"] or "")[:4000], str(row["phone"] or "").strip()[:60]))
            made = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
            self._entry(conn, batch, "deal", deal_id, deal_id, "insert", after=flat(made), actor=actor,
                        summary="Added at %s" % stage, at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (deal_id, stamp, "created", actor, "Added at %s" % stage, batch))
        return made

    def update(self, deal_id: str, *, actor: str = "", fields: Optional[dict] = None, **values: Any) -> dict:
        if fields:                          # the ledger's own marks on a record are not a caller's to set or clear
            fields = {key: value for key, value in fields.items() if key not in self.OWN}
        clearing = bool(values.pop("_clearing", False))
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone()
            if row is None:
                raise KeyError(deal_id)
            raw = self._raw_deal(row)
            deal = raw if clearing else self._deal(row)
            req_fields = dict(fields) if fields else None
            req_values = dict(values)
            if not clearing and not self.keeps_fee(deal):
                if not self.no_fees and req_values.get("value") is not None:
                    # A contingent pipeline, and a person giving a fee to a record that was placed on contract work: theirs
                    # to give. The mark goes, and the change is measured against what the file has.
                    deal = raw
                    req_fields = dict(req_fields or {}, **{self.NO_FEE: ""})
                else:
                    req_values.pop("value", None)   # no fee is kept here; what the file has is left as it is
            sets, params, changed, before, after = [], [], [], {}, {}
            for key in EDITABLE:
                if key in req_values and req_values[key] is not None:
                    if key == "value":
                        cents = to_cents(req_values[key])
                        if cents != deal["value_cents"]:
                            sets += ["value = ?", "value_cents = ?"]
                            params += [cents / 100, cents]
                            changed.append(key)
                            before["value_cents"], after["value_cents"] = deal["value_cents"], cents
                        continue
                    new = str(req_values[key]).strip()
                    if new != deal[key]:
                        sets.append("%s = ?" % key)
                        params.append(new)
                        changed.append(key)
                        before[key], after[key] = deal[key], new
            if req_fields:
                merged = dict(deal["fields"])
                for key, val in req_fields.items():
                    if val in (None, ""):
                        merged.pop(key, None)
                    else:
                        merged[key] = val
                if merged != deal["fields"]:
                    sets.append("fields = ?")
                    params.append(json.dumps(merged))
                    changed.append("fields")
                    for key in set(merged) | set(deal["fields"]):
                        if merged.get(key) != deal["fields"].get(key):
                            before["fields." + key], after["fields." + key] = deal["fields"].get(key), merged.get(key)
            if not sets:
                return deal
            conn.execute("UPDATE deals SET %s, updated_at = ? WHERE id = ?" % ", ".join(sets), params + [stamp, deal_id])
            self._entry(conn, batch, "deal", deal_id, deal_id, "update", before, after, actor, "Updated " + ", ".join(changed), at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (deal_id, stamp, "updated", actor, "Updated " + ", ".join(changed), batch))
            updated = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
        return updated

    def move(self, deal_id: str, stage: str, *, status: str = "open", reason: str = "", actor: str = "",
             label: str = "", expect: Optional[str] = None, delivery: Optional[str] = None, earned: bool = False) -> Optional[dict]:
        """Change a record's stage and log it.

        With ``expect`` the change only happens if the record is still at that stage. The check and
        the change share one write transaction, so two clicks, two people or two processes acting
        on the same record cannot both move it. Returns ``None`` when someone else got there first.
        """
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT stage, status, fields, lost_reason, snoozed_until, stage_at, delivery, value_cents FROM deals "
                               "WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone()
            if row is None:
                raise KeyError(deal_id)
            if expect is not None and row["stage"] != expect:
                return None
            # Placed while the pipeline is contract work: the placement brings no fee, and the record is marked so, in
            # this same line of the ledger (undo takes both back). Not one already billed, nor a past placement brought
            # in by a list (``earned``): those fees were earned. The mark goes when a record stops being a placement.
            placing = status == "won" and row["status"] != "won"
            mark = bool(placing and self.no_fees and not earned and not conn.execute(
                "SELECT 1 FROM invoices WHERE deal_id = ? AND archived_at = '' LIMIT 1", (deal_id,)).fetchone())
            fields = row["fields"]
            try:
                was = json.loads(fields or "{}")
            except ValueError:
                was = {}
            before = {"stage": row["stage"], "status": row["status"], "lost_reason": row["lost_reason"],
                      "snoozed_until": row["snoozed_until"], "stage_at": row["stage_at"], "fields._prev_stage": was.get("_prev_stage"),
                      "delivery": row["delivery"]}
            delivery = row["delivery"] if delivery is None else delivery
            if status != "open" and row["status"] == "open":    # remember where it was, for a later reopen
                try:
                    data = json.loads(fields or "{}")
                except ValueError:
                    data = {}
                data["_prev_stage"] = row["stage"]
                fields = json.dumps(data)
            try:
                marked = json.loads(fields or "{}")
            except ValueError:
                marked = {}
            had = marked.get(self.NO_FEE)
            if mark:
                marked[self.NO_FEE] = "1"
            elif placing or status != "won":
                marked.pop(self.NO_FEE, None)
            if marked.get(self.NO_FEE) != had:
                fields = json.dumps(marked)
            before["fields." + self.NO_FEE] = had
            text = "%s \u2192 %s" % (row["stage"], label or stage)
            if mark and int(row["value_cents"] or 0):
                text += " \u00b7 placed on contract work, so the fee it carried is not counted"
            if reason:
                text += " (%s)" % reason
            conn.execute("UPDATE deals SET stage = ?, status = ?, lost_reason = ?, snoozed_until = '', fields = ?, stage_at = ?, "
                         "updated_at = ?, delivery = ? WHERE id = ?",
                         (stage, status, reason if status == "lost" else "", fields, stamp, stamp, delivery, deal_id))
            try:
                kept = json.loads(fields or "{}").get("_prev_stage")
            except ValueError:
                kept = None
            after = {"stage": stage, "status": status, "lost_reason": reason if status == "lost" else "", "snoozed_until": "",
                     "stage_at": stamp, "fields._prev_stage": kept, "delivery": delivery, "fields." + self.NO_FEE: marked.get(self.NO_FEE)}
            changed = [key for key in after if after[key] != before[key]]
            self._entry(conn, batch, "deal", deal_id, deal_id, "update", {key: before[key] for key in changed},
                        {key: after[key] for key in changed}, actor, text, at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (deal_id, stamp, "stage", actor, text, batch))
            moved = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
        return moved

    def snooze(self, deal_id: str, days: int = 0, *, until: str = "", actor: str = "") -> dict:
        """Put a record aside for ``days``, or until the date ``until`` (YYYY-MM-DD). Neither clears it."""
        if until and not ISO_DATE.match(until):
            raise ValueError("until must be YYYY-MM-DD")
        if not until:
            days = max(0, min(int(days), 3650))
            until = (dt.date.today() + dt.timedelta(days=days)).isoformat() if days else ""
        elif until <= today():
            until = ""
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT snoozed_until FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone()
            if row is None:
                raise KeyError(deal_id)
            said = "Snoozed until %s" % until if until else "Snooze cleared"
            conn.execute("UPDATE deals SET snoozed_until = ?, updated_at = ? WHERE id = ?", (until, stamp, deal_id))
            if until != row["snoozed_until"]:
                self._entry(conn, batch, "deal", deal_id, deal_id, "update", {"snoozed_until": row["snoozed_until"]},
                            {"snoozed_until": until}, actor, said, at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (deal_id, stamp, "snooze", actor, said, batch))
            snoozed = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
        return snoozed

    def delete(self, deal_id: str, actor: str = "") -> bool:
        """Destroy a record and what hangs off it. Clearing out sample data does this, and a person deleting for good
        a record already taken off the desk. Everything else takes a record off the desk by archiving it, which can
        be put right."""
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone()
            if row is None:
                return False
            self._entry(conn, batch, "deal", deal_id, deal_id, "delete", before=flat(self._raw_deal(row)), actor=actor, summary="Removed", at=stamp)
            conn.execute("DELETE FROM deals WHERE id = ?", (deal_id,))
            conn.execute("DELETE FROM activities WHERE deal_id = ?", (deal_id,))
            conn.execute("DELETE FROM deal_contacts WHERE deal_id = ?", (deal_id,))
            conn.execute("DELETE FROM invoices WHERE deal_id = ?", (deal_id,))
            conn.execute("DELETE FROM cards WHERE deal_id = ?", (deal_id,))
            conn.execute("DELETE FROM meta WHERE k IN (?, ?)", ("pending:" + deal_id, "handoff:" + deal_id))
            conn.execute("UPDATE targets SET deal_id = '', updated_at = ? WHERE deal_id = ?", (stamp, deal_id))
            conn.execute("UPDATE notes_seen SET deal_id = '' WHERE deal_id = ?", (deal_id,))
        return True

    def take_off(self, deal_id: str, actor: str = "") -> Optional[dict]:
        """Take a record off the desk at a person's word. It is archived with everything on it, as a record is when
        its add is undone: every list and count leaves it out, and ``restore`` puts it back. Returns the record as it
        was, or None if it is not on the desk."""
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone()
            if row is None:
                return None
            conn.execute("UPDATE deals SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, deal_id))
            # On the ledger as "remove", which is not a change to take back with undo: putting it back is ``restore``.
            self._entry(conn, batch, "deal", deal_id, deal_id, "remove", {"archived_at": ""}, {"archived_at": stamp}, actor, "Taken off the desk", at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text) VALUES (?,?,?,?,?)", (deal_id, stamp, "updated", actor, "Taken off the desk"))
        return self._deal(row)

    def taken_off(self, limit: int = 200) -> list:
        """The records taken off the desk and not destroyed, the latest first."""
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM deals WHERE archived_at != '' ORDER BY archived_at DESC LIMIT ?", (limit,)).fetchall()
        return [self._deal(row) for row in rows]

    def restore(self, deal_id: str, actor: str = "") -> Optional[dict]:
        """Put back a record that was taken off the desk (its add was undone, or a person took it off)."""
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT archived_at FROM deals WHERE id = ? AND archived_at != ''", (deal_id,)).fetchone()
            if row is None:
                return None
            conn.execute("UPDATE deals SET archived_at = '', updated_at = ? WHERE id = ?", (stamp, deal_id))
            self._entry(conn, batch, "deal", deal_id, deal_id, "restore", {"archived_at": row["archived_at"]}, {"archived_at": ""},
                        actor, "Put back on the desk", at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text) VALUES (?,?,?,?,?)",
                         (deal_id, stamp, "updated", actor, "Put back on the desk"))
            restored = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
        return restored

    def merge_deals(self, primary_id: str, duplicate_id: str, *, overrides: Optional[dict] = None, actor: str = "") -> dict:
        """Atomically merge ``duplicate_id`` into ``primary_id`` inside one SQLite write transaction.
        Repoints all child rows (activities, deal_contacts, invoices, cards, notes_seen, targets),
        deduplicates active deal_contacts links, appends duplicate notes, soft-archives the duplicate deal,
        and appends a ``merge`` batch entry to the append-only ledger."""
        primary_id, duplicate_id = str(primary_id or "").strip(), str(duplicate_id or "").strip()
        if not primary_id or not duplicate_id:
            raise ValueError("two records are required to merge")
        if primary_id == duplicate_id:
            raise ValueError("cannot merge a record into itself")
        overrides = dict(overrides) if isinstance(overrides, dict) else {}
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            prow = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (primary_id,)).fetchone()
            if prow is None:
                raise KeyError(primary_id)
            drow = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (duplicate_id,)).fetchone()
            if drow is None:
                raise KeyError(duplicate_id)
            pdeal, ddeal = self._raw_deal(prow), self._raw_deal(drow)

            sets, params, before_p, after_p = [], [], {}, {}
            for key in EDITABLE:
                if key == "notes":
                    continue
                if key == "value":
                    if "value" in overrides and overrides["value"] is not None and not self.no_fees:
                        cents = to_cents(overrides["value"])
                    elif not pdeal["value_cents"] and ddeal["value_cents"] and not self.no_fees:
                        cents = ddeal["value_cents"]
                    else:
                        continue
                    if cents != pdeal["value_cents"]:
                        sets += ["value = ?", "value_cents = ?"]
                        params += [cents / 100, cents]
                        before_p["value_cents"], after_p["value_cents"] = pdeal["value_cents"], cents
                    continue
                if key in overrides and overrides[key] is not None:
                    new_val = str(overrides[key]).strip()
                elif not pdeal.get(key) and ddeal.get(key):
                    new_val = str(ddeal[key]).strip()
                else:
                    continue
                if key == "email":
                    new_val = new_val.lower()
                if key == "phone":
                    new_val = new_val[:60]
                if new_val != (pdeal.get(key) or "") and (key != "name" or new_val):
                    sets.append(key + " = ?")
                    params.append(new_val)
                    before_p[key], after_p[key] = pdeal.get(key) or "", new_val

            # Notes: explicit override wins; otherwise append duplicate notes to primary notes
            if "notes" in overrides and overrides["notes"] is not None:
                merged_notes = str(overrides["notes"]).strip()[:4000]
            else:
                p_notes = str(pdeal.get("notes") or "").strip()
                d_notes = str(ddeal.get("notes") or "").strip()
                if d_notes and d_notes not in p_notes:
                    merged_notes = ("\n\n".join(part for part in (p_notes, d_notes) if part))[:4000]
                else:
                    merged_notes = p_notes
            if merged_notes != (pdeal.get("notes") or ""):
                sets.append("notes = ?")
                params.append(merged_notes)
                before_p["notes"], after_p["notes"] = pdeal.get("notes") or "", merged_notes

            # Stage / status / lost_reason overrides
            if overrides.get("stage"):
                new_stage = str(overrides["stage"]).strip()
                if new_stage and new_stage != pdeal["stage"]:
                    sets += ["stage = ?", "stage_at = ?"]
                    params += [new_stage, stamp]
                    before_p["stage"], after_p["stage"] = pdeal["stage"], new_stage
            if overrides.get("status") in ("open", "won", "lost") and overrides["status"] != pdeal["status"]:
                sets.append("status = ?")
                params.append(overrides["status"])
                before_p["status"], after_p["status"] = pdeal["status"], overrides["status"]
            if "lost_reason" in overrides and overrides["lost_reason"] is not None:
                lr = str(overrides["lost_reason"]).strip()
                if lr != (pdeal.get("lost_reason") or ""):
                    sets.append("lost_reason = ?")
                    params.append(lr)
                    before_p["lost_reason"], after_p["lost_reason"] = pdeal.get("lost_reason") or "", lr

            # Custom fields JSON: fill blanks from duplicate, then apply explicit overrides
            new_fields = dict(pdeal["fields"])
            for fk, fv in ddeal["fields"].items():
                if fk not in self.OWN and fv not in ("", None) and new_fields.get(fk) in ("", None):
                    new_fields[fk] = fv
            if isinstance(overrides.get("fields"), dict):
                for fk, fv in overrides["fields"].items():
                    if fk not in self.OWN:
                        new_fields[fk] = fv
            for ok, ov in overrides.items():
                if ok.startswith("fields.") and ok[7:] not in self.OWN:
                    new_fields[ok[7:]] = ov
            if new_fields != pdeal["fields"]:
                sets.append("fields = ?")
                params.append(json.dumps(new_fields))
                for fk in set(pdeal["fields"]) | set(new_fields):
                    if pdeal["fields"].get(fk) != new_fields.get(fk):
                        before_p["fields." + fk] = pdeal["fields"].get(fk, "")
                        after_p["fields." + fk] = new_fields.get(fk, "")

            sets.append("updated_at = ?")
            params.append(stamp)
            conn.execute("UPDATE deals SET %s WHERE id = ?" % ", ".join(sets), params + [primary_id])

            # Repoint child tables from duplicate_id -> primary_id
            activities_moved = conn.execute("UPDATE activities SET deal_id = ? WHERE deal_id = ?", (primary_id, duplicate_id)).rowcount

            existing_links = {r["contact_id"]: dict(r) for r in conn.execute(
                "SELECT id, contact_id, role FROM deal_contacts WHERE deal_id = ? AND archived_at = ''", (primary_id,)).fetchall()}
            dup_links = conn.execute("SELECT id, contact_id, role FROM deal_contacts WHERE deal_id = ? AND archived_at = ''", (duplicate_id,)).fetchall()
            contacts_moved = 0
            for link in dup_links:
                cid = link["contact_id"]
                if cid in existing_links:
                    if link["role"] and not existing_links[cid]["role"]:
                        conn.execute("UPDATE deal_contacts SET role = ? WHERE id = ?", (link["role"], existing_links[cid]["id"]))
                        existing_links[cid]["role"] = link["role"]
                    conn.execute("UPDATE deal_contacts SET archived_at = ? WHERE id = ?", (stamp, link["id"]))
                else:
                    conn.execute("UPDATE deal_contacts SET deal_id = ? WHERE id = ?", (primary_id, link["id"]))
                    existing_links[cid] = dict(link)
                    contacts_moved += 1
            conn.execute("UPDATE deal_contacts SET deal_id = ? WHERE deal_id = ? AND archived_at != ''", (primary_id, duplicate_id))

            invoices_moved = conn.execute("UPDATE invoices SET deal_id = ?, updated_at = ? WHERE deal_id = ?", (primary_id, stamp, duplicate_id)).rowcount
            cards_moved = conn.execute("UPDATE cards SET deal_id = ? WHERE deal_id = ?", (primary_id, duplicate_id)).rowcount
            notes_seen_moved = conn.execute("UPDATE notes_seen SET deal_id = ? WHERE deal_id = ?", (primary_id, duplicate_id)).rowcount
            targets_moved = conn.execute("UPDATE targets SET deal_id = ?, updated_at = ? WHERE deal_id = ?", (primary_id, stamp, duplicate_id)).rowcount
            conn.execute("UPDATE declined SET deal_id = ? WHERE deal_id = ?", (primary_id, duplicate_id))
            conn.execute("DELETE FROM meta WHERE k IN (?, ?)", ("pending:" + duplicate_id, "handoff:" + duplicate_id))

            # Soft-archive the duplicate deal
            conn.execute("UPDATE deals SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, duplicate_id))

            merged_deal = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (primary_id,)).fetchone())
            said = "Merged %s into %s" % (ddeal["name"], merged_deal["name"])
            self._entry(conn, batch, "deal", primary_id, primary_id, "merge", before=before_p,
                        after=dict(after_p, merged_from=duplicate_id), actor=actor, summary=said, at=stamp)
            self._entry(conn, batch, "deal", duplicate_id, duplicate_id, "merge", before={"archived_at": ""},
                        after={"archived_at": stamp, "merged_into": primary_id}, actor=actor,
                        summary="Merged into %s" % merged_deal["name"], at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (primary_id, stamp, "updated", actor, said, batch))
        return {"primary": merged_deal, "archived": duplicate_id, "archived_name": ddeal["name"],
                "moved": {"activities": activities_moved, "people": contacts_moved, "invoices": invoices_moved,
                          "cards": cards_moved, "notes_seen": notes_seen_moved, "targets": targets_moved},
                "batch": batch}

    def merge_contacts(self, primary_key: Any, duplicate_key: Any, *, overrides: Optional[dict] = None, actor: str = "") -> dict:
        """Atomically merge two people. Supports ``c:<contact_id>`` (or bare contact id) and ``r:<deal_id>`` keys,
        including cross-key merges. Deduplicates ``deal_contacts`` and ``grp_contacts`` links, preserves non-empty
        email, phone, title, LinkedIn, and note fields, archives the duplicate, and appends a ``merge`` ledger entry."""
        def parse_key(raw: Any) -> tuple:
            text = str(raw or "").strip()
            if not text:
                raise ValueError("two people are required to merge")
            if text.startswith("r:"):
                return "r", text[2:]
            if text.startswith("c:"):
                return "c", int(text[2:])
            if text.isdigit():
                return "c", int(text)
            raise ValueError("unknown person key '%s'" % text[:40])

        pk, pid = parse_key(primary_key)
        dk, did = parse_key(duplicate_key)
        if (pk, pid) == (dk, did):
            raise ValueError("cannot merge a person into themselves")

        overrides = dict(overrides) if isinstance(overrides, dict) else {}

        # Two record-based people: delegate to merge_deals
        if pk == "r" and dk == "r":
            deal_overrides = {k: v for k, v in overrides.items() if k in ("name", "email", "phone", "linkedin", "notes")}
            if "title" in overrides:
                deal_overrides.setdefault("fields", {})["title"] = overrides["title"]
            if "role" in overrides:
                deal_overrides.setdefault("fields", {})["role"] = overrides["role"]
            res = self.merge_deals(pid, did, overrides=deal_overrides, actor=actor)
            return {"primary_key": "r:" + pid, "archived_key": "r:" + did, "primary": res["primary"], "batch": res["batch"]}

        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            if pk == "c" and dk == "c":
                prow = conn.execute("SELECT * FROM contacts WHERE id = ? AND archived_at = ''", (pid,)).fetchone()
                if prow is None:
                    raise KeyError("c:%s" % pid)
                drow = conn.execute("SELECT * FROM contacts WHERE id = ? AND archived_at = ''", (did,)).fetchone()
                if drow is None:
                    raise KeyError("c:%s" % did)
                pcon, dcon = dict(prow), dict(drow)

                # Archive duplicate contact first so taking its email never violates contacts_email partial unique index
                conn.execute("UPDATE contacts SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, did))

                updates, before_p, after_p = {}, {}, {}
                for key in CONTACT:
                    if key == "note":
                        if "note" in overrides and overrides["note"] is not None:
                            new_val = str(overrides["note"]).strip()[:300]
                        else:
                            pn, dn = (pcon["note"] or "").strip(), (dcon["note"] or "").strip()
                            new_val = ("\n\n".join(part for part in (pn, dn) if part))[:300] if dn and dn not in pn else pn
                    elif key in overrides and overrides[key] is not None:
                        new_val = " ".join(str(overrides[key]).split())[:300]
                    elif not pcon[key] and dcon[key]:
                        new_val = dcon[key]
                    else:
                        new_val = pcon[key]
                    if key == "email":
                        new_val = new_val.lower()
                    if new_val != pcon[key] and (key != "name" or new_val):
                        updates[key] = new_val
                        before_p[key], after_p[key] = pcon[key], new_val

                if updates:
                    try:
                        conn.execute("UPDATE contacts SET %s, updated_at = ? WHERE id = ?" % ", ".join(k + " = ?" for k in updates),
                                     list(updates.values()) + [stamp, pid])
                    except sqlite3.IntegrityError:
                        existing = conn.execute("SELECT * FROM contacts WHERE lower(email) = ? AND archived_at = '' AND id != ?",
                                                (updates.get("email", ""), pid)).fetchone()
                        raise ContactCollision("that email already belongs to someone else on the desk",
                                               conflict=dict(existing) if existing else None, source_id=pid)
                else:
                    conn.execute("UPDATE contacts SET updated_at = ? WHERE id = ?", (stamp, pid))

                # Repoint deal_contacts with deduplication
                existing_deals = {r["deal_id"]: dict(r) for r in conn.execute(
                    "SELECT id, deal_id, role FROM deal_contacts WHERE contact_id = ? AND archived_at = ''", (pid,)).fetchall()}
                dup_deals = conn.execute("SELECT id, deal_id, role FROM deal_contacts WHERE contact_id = ? AND archived_at = ''", (did,)).fetchall()
                deals_moved = 0
                for link in dup_deals:
                    deal_id = link["deal_id"]
                    if deal_id in existing_deals:
                        if link["role"] and not existing_deals[deal_id]["role"]:
                            conn.execute("UPDATE deal_contacts SET role = ? WHERE id = ?", (link["role"], existing_deals[deal_id]["id"]))
                            existing_deals[deal_id]["role"] = link["role"]
                        conn.execute("UPDATE deal_contacts SET archived_at = ? WHERE id = ?", (stamp, link["id"]))
                    else:
                        conn.execute("UPDATE deal_contacts SET contact_id = ? WHERE id = ?", (pid, link["id"]))
                        existing_deals[deal_id] = dict(link)
                        deals_moved += 1
                conn.execute("UPDATE deal_contacts SET contact_id = ? WHERE contact_id = ? AND archived_at != ''", (pid, did))

                # Repoint grp_contacts with deduplication
                existing_grps = {r["grp_key"]: dict(r) for r in conn.execute(
                    "SELECT id, grp_key, role FROM grp_contacts WHERE contact_id = ? AND archived_at = ''", (pid,)).fetchall()}
                dup_grps = conn.execute("SELECT id, grp_key, role FROM grp_contacts WHERE contact_id = ? AND archived_at = ''", (did,)).fetchall()
                grps_moved = 0
                for link in dup_grps:
                    gk = link["grp_key"]
                    if gk in existing_grps:
                        if link["role"] and not existing_grps[gk]["role"]:
                            conn.execute("UPDATE grp_contacts SET role = ? WHERE id = ?", (link["role"], existing_grps[gk]["id"]))
                            existing_grps[gk]["role"] = link["role"]
                        conn.execute("UPDATE grp_contacts SET archived_at = ? WHERE id = ?", (stamp, link["id"]))
                    else:
                        conn.execute("UPDATE grp_contacts SET contact_id = ? WHERE id = ?", (pid, link["id"]))
                        existing_grps[gk] = dict(link)
                        grps_moved += 1
                conn.execute("UPDATE grp_contacts SET contact_id = ? WHERE contact_id = ? AND archived_at != ''", (pid, did))

                merged = dict(conn.execute("SELECT * FROM contacts WHERE id = ?", (pid,)).fetchone())
                said = "Merged %s into %s" % (dcon["name"], merged["name"])
                self._entry(conn, batch, "contact", pid, "", "merge", before=before_p,
                            after=dict(after_p, merged_from="c:%s" % did), actor=actor, summary=said, at=stamp)
                self._entry(conn, batch, "contact", did, "", "merge", before={"archived_at": ""},
                            after={"archived_at": stamp, "merged_into": "c:%s" % pid}, actor=actor,
                            summary="Merged into %s" % merged["name"], at=stamp)
                return {"primary_key": "c:%s" % pid, "archived_key": "c:%s" % did, "primary": merged,
                        "moved": {"deals": deals_moved, "groups": grps_moved}, "batch": batch}

            if pk == "r" and dk == "c":
                # Primary is record r:<pid>, duplicate is contact c:<did>
                prow = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (pid,)).fetchone()
                if prow is None:
                    raise KeyError("r:%s" % pid)
                drow = conn.execute("SELECT * FROM contacts WHERE id = ? AND archived_at = ''", (did,)).fetchone()
                if drow is None:
                    raise KeyError("c:%s" % did)
                pdeal, dcon = self._raw_deal(prow), dict(drow)
                sets, params, before_p, after_p = [], [], {}, {}
                for key in ("name", "email", "phone", "linkedin"):
                    if key in overrides and overrides[key] is not None:
                        new_val = " ".join(str(overrides[key]).split())[:300]
                    elif not (pdeal.get(key) or "") and dcon.get(key):
                        new_val = dcon[key]
                    else:
                        new_val = pdeal.get(key) or ""
                    if key == "email":
                        new_val = new_val.lower()
                    if key == "phone":
                        new_val = new_val[:60]
                    if new_val != (pdeal.get(key) or "") and (key != "name" or new_val):
                        sets.append(key + " = ?")
                        params.append(new_val)
                        before_p[key], after_p[key] = pdeal.get(key) or "", new_val
                new_fields = dict(pdeal["fields"])
                title_val = " ".join(str(overrides["title"]).split())[:300] if overrides.get("title") is not None else (
                    new_fields.get("title") or dcon.get("title") or "")
                if title_val != (new_fields.get("title") or ""):
                    new_fields["title"] = title_val
                    before_p["fields.title"], after_p["fields.title"] = new_fields.get("title", ""), title_val
                if new_fields != pdeal["fields"]:
                    sets.append("fields = ?")
                    params.append(json.dumps(new_fields))
                sets.append("updated_at = ?")
                params.append(stamp)
                conn.execute("UPDATE deals SET %s WHERE id = ?" % ", ".join(sets), params + [pid])
                conn.execute("UPDATE contacts SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, did))
                conn.execute("UPDATE deal_contacts SET archived_at = ? WHERE contact_id = ? AND archived_at = ''", (stamp, did))
                conn.execute("UPDATE grp_contacts SET archived_at = ? WHERE contact_id = ? AND archived_at = ''", (stamp, did))
                merged_deal = self._deal(conn.execute("SELECT * FROM deals WHERE id = ?", (pid,)).fetchone())
                said = "Merged %s into %s" % (dcon["name"], merged_deal["name"])
                self._entry(conn, batch, "deal", pid, pid, "merge", before=before_p,
                            after=dict(after_p, merged_from="c:%s" % did), actor=actor, summary=said, at=stamp)
                self._entry(conn, batch, "contact", did, pid, "merge", before={"archived_at": ""},
                            after={"archived_at": stamp, "merged_into": "r:%s" % pid}, actor=actor,
                            summary="Merged into %s" % merged_deal["name"], at=stamp)
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (pid, stamp, "person", actor, said, batch))
                return {"primary_key": "r:%s" % pid, "archived_key": "c:%s" % did, "primary": merged_deal, "batch": batch}

            # Primary is contact c:<pid>, duplicate is record person r:<did>
            prow = conn.execute("SELECT * FROM contacts WHERE id = ? AND archived_at = ''", (pid,)).fetchone()
            if prow is None:
                raise KeyError("c:%s" % pid)
            drow = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (did,)).fetchone()
            if drow is None:
                raise KeyError("r:%s" % did)
            pcon, ddeal = dict(prow), self._raw_deal(drow)
            d_source = {"name": ddeal["name"], "email": ddeal["email"], "title": str(ddeal["fields"].get("title") or ""),
                        "linkedin": ddeal["linkedin"], "phone": ddeal.get("phone") or "", "note": ""}
            updates, before_p, after_p = {}, {}, {}
            for key in CONTACT:
                if key in overrides and overrides[key] is not None:
                    new_val = " ".join(str(overrides[key]).split())[:300]
                elif not pcon[key] and d_source[key]:
                    new_val = d_source[key]
                else:
                    new_val = pcon[key]
                if key == "email":
                    new_val = new_val.lower()
                if new_val != pcon[key] and (key != "name" or new_val):
                    updates[key] = new_val
                    before_p[key], after_p[key] = pcon[key], new_val
            if updates:
                try:
                    conn.execute("UPDATE contacts SET %s, updated_at = ? WHERE id = ?" % ", ".join(k + " = ?" for k in updates),
                                 list(updates.values()) + [stamp, pid])
                except sqlite3.IntegrityError:
                    existing = conn.execute("SELECT * FROM contacts WHERE lower(email) = ? AND archived_at = '' AND id != ?",
                                            (updates.get("email", ""), pid)).fetchone()
                    raise ContactCollision("that email already belongs to someone else on the desk",
                                           conflict=dict(existing) if existing else None, source_id=pid)
            else:
                conn.execute("UPDATE contacts SET updated_at = ? WHERE id = ?", (stamp, pid))
            # Ensure contact is linked to deal did, and clear embedded person contact fields on did so r:<did> no longer duplicates c:<pid>
            if not conn.execute("SELECT 1 FROM deal_contacts WHERE deal_id = ? AND contact_id = ? AND archived_at = ''", (did, pid)).fetchone():
                role = str(overrides.get("role") or ddeal["fields"].get("role") or "").strip()[:300]
                conn.execute("INSERT INTO deal_contacts (deal_id, contact_id, role, created_at) VALUES (?,?,?,?)", (did, pid, role, stamp))
            conn.execute("UPDATE deals SET email = '', phone = '', linkedin = '', updated_at = ? WHERE id = ?", (stamp, did))
            merged = dict(conn.execute("SELECT * FROM contacts WHERE id = ?", (pid,)).fetchone())
            said = "Merged %s into %s" % (ddeal["name"], merged["name"])
            self._entry(conn, batch, "contact", pid, did, "merge", before=before_p,
                        after=dict(after_p, merged_from="r:%s" % did), actor=actor, summary=said, at=stamp)
            self._entry(conn, batch, "deal", did, did, "merge",
                        before={"email": ddeal["email"], "phone": ddeal.get("phone") or "", "linkedin": ddeal["linkedin"]},
                        after={"email": "", "phone": "", "linkedin": "", "merged_person_into": "c:%s" % pid},
                        actor=actor, summary="Person merged into %s" % merged["name"], at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (did, stamp, "person", actor, said, batch))
            return {"primary_key": "c:%s" % pid, "archived_key": "r:%s" % did, "primary": merged, "batch": batch}

    def merge_orgs(self, primary_name: Any, duplicate_name: Any, *, overrides: Optional[dict] = None, actor: str = "") -> dict:
        """Atomically merge two companies/accounts under one surviving account name and ``org_key``.
        Updates matching ``deals.company``, ``targets.company``, ``grps.client``, consolidates ``orgs`` metadata,
        and appends a ``merge`` entry to the append-only ledger."""
        pname = " ".join(str(primary_name or "").split())[:200]
        dname = " ".join(str(duplicate_name or "").split())[:200]
        pk, dk = org_key(pname), org_key(dname)
        if not pk or not dk:
            raise ValueError("two accounts are required to merge")
        if pk == dk:
            raise ValueError("cannot merge an account into itself")
        overrides = dict(overrides) if isinstance(overrides, dict) else {}
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            porg_row = conn.execute("SELECT * FROM orgs WHERE key = ?", (pk,)).fetchone()
            dorg_row = conn.execute("SELECT * FROM orgs WHERE key = ?", (dk,)).fetchone()
            porg = dict(porg_row) if porg_row else {"key": pk, "name": pname, "domain": "", "website": "", "note": "", "terms": "{}"}
            dorg = dict(dorg_row) if dorg_row else {"key": dk, "name": dname, "domain": "", "website": "", "note": "", "terms": "{}"}

            winning_name = " ".join(str(overrides.get("name") or porg["name"] or pname).split())[:200]
            new_key = org_key(winning_name) or pk
            domain = " ".join(str(overrides["domain"]).split()).lower()[:200] if overrides.get("domain") is not None else (porg["domain"] or dorg["domain"])
            website = " ".join(str(overrides["website"]).split()).lower()[:200] if overrides.get("website") is not None else (porg["website"] or dorg["website"])
            if overrides.get("note") is not None:
                note = str(overrides["note"]).strip()[:4000]
            else:
                pn, dn = (porg["note"] or "").strip(), (dorg["note"] or "").strip()
                note = ("\n\n".join(part for part in (pn, dn) if part))[:4000] if dn and dn not in pn else pn
            terms = porg.get("terms") or "{}"
            if (not terms or terms == "{}") and dorg.get("terms") and dorg.get("terms") != "{}":
                terms = dorg["terms"]

            conn.execute(
                "INSERT INTO orgs (key, name, domain, website, note, terms, updated_at) VALUES (?,?,?,?,?,?,?) "
                "ON CONFLICT (key) DO UPDATE SET name = excluded.name, domain = excluded.domain, website = excluded.website, "
                "note = excluded.note, terms = excluded.terms, updated_at = excluded.updated_at",
                (new_key, winning_name, domain, website, note, terms, stamp))
            for old_key in {pk, dk} - {new_key}:
                conn.execute("DELETE FROM orgs WHERE key = ?", (old_key,))

            # Update deals.company, targets.company, and grps.client matching either old org_key
            match_keys = {dk} | ({pk} if pk != new_key else set())
            deals_updated = 0
            for row in conn.execute("SELECT id, company FROM deals WHERE archived_at = '' AND company != ''").fetchall():
                if org_key(row["company"]) in match_keys or (org_key(row["company"]) == new_key and row["company"] != winning_name):
                    conn.execute("UPDATE deals SET company = ?, updated_at = ? WHERE id = ?", (winning_name, stamp, row["id"]))
                    deals_updated += 1
            targets_updated = 0
            for row in conn.execute("SELECT id, company FROM targets WHERE company != ''").fetchall():
                if org_key(row["company"]) in match_keys:
                    conn.execute("UPDATE targets SET company = ?, updated_at = ? WHERE id = ?", (winning_name, stamp, row["id"]))
                    targets_updated += 1
            grps_updated = 0
            for row in conn.execute("SELECT key, client FROM grps WHERE client != ''").fetchall():
                if org_key(row["client"]) in match_keys:
                    conn.execute("UPDATE grps SET client = ?, updated_at = ? WHERE key = ?", (winning_name, stamp, row["key"]))
                    grps_updated += 1

            said = "Merged %s into %s" % (dorg["name"] or dname, winning_name)
            self._entry(conn, batch, "company", new_key, "", "merge",
                        before={"primary": porg["name"], "duplicate": dorg["name"], "duplicate_key": dk, "duplicate_domain": dorg["domain"]},
                        after={"name": winning_name, "key": new_key, "domain": domain, "merged_from": dk},
                        actor=actor, summary=said, at=stamp)
            merged_org = dict(conn.execute("SELECT * FROM orgs WHERE key = ?", (new_key,)).fetchone())
        return {"primary": merged_org, "merged": dorg["name"] or dname, "deals_updated": deals_updated,
                "targets_updated": targets_updated, "grps_updated": grps_updated, "batch": batch}

    def list(self, *, status: Optional[str] = "open", stage: str = "", grp: str = "", owner: str = "",
             query: str = "") -> list:
        where, params = ["archived_at = ''"], []
        if status and status != "all":
            where.append("status = ?")
            params.append(status)
        if stage:
            where.append("stage = ?")
            params.append(stage)
        if grp:
            where.append("lower(grp) LIKE ?")
            params.append("%" + grp.lower() + "%")
        if owner:
            where.append("lower(owner) LIKE ?")
            params.append("%" + owner.lower() + "%")
        if query:
            where.append("(lower(name) LIKE ? OR lower(company) LIKE ? OR lower(grp) LIKE ? OR lower(next_step) LIKE ?)")
            params += ["%" + query.lower() + "%"] * 4
        sql = "SELECT * FROM deals" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY updated_at DESC"
        seen = getattr(self._ops, "seen", None)             # inside ``reading``: the same question is read from the file once
        key = (sql, tuple(params), self.no_fees)
        own = lambda deal: dict(deal, fields=copy.deepcopy(deal["fields"]) if deal["fields"] else {})      # noqa: E731
        if seen is not None and key in seen:
            return [own(deal) for deal in seen[key]]
        with self._conn() as conn:
            found = [self._deal(r) for r in conn.execute(sql, params).fetchall()]
        if seen is None:
            return found
        seen[key] = found
        return [own(deal) for deal in found]

    @contextmanager
    def reading(self):
        """For one answer that lists the records many times over (the page's whole state lists them eight times):
        inside, each such list is read from the file once, and everyone who asks is handed a copy of their own. It
        lasts only as long as the answer is being made, on this thread, and anything written inside starts it afresh."""
        if getattr(self._ops, "seen", None) is not None:        # already inside one
            yield
            return
        self._ops.seen = {}
        try:
            yield
        finally:
            self._ops.seen = None

    def count(self) -> int:
        with self._conn() as conn:
            return conn.execute("SELECT count(*) FROM deals WHERE archived_at = ''").fetchone()[0]

    # -- activity -------------------------------------------------------------------------------
    def log(self, deal_id: str, kind: str, text: str, *, actor: str = "", ref: str = "") -> dict:
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            if not conn.execute("SELECT 1 FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone():
                raise KeyError(deal_id)
            made = conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, ref, op) VALUES (?,?,?,?,?,?,?)",
                                (deal_id, stamp, kind, actor, text, ref, batch)).lastrowid
            self._entry(conn, batch, "activity", made, deal_id, "insert", after={"kind": kind, "text": text[:1000], "ref": ref},
                        actor=actor, summary=text, at=stamp)
            conn.execute("UPDATE deals SET updated_at = ? WHERE id = ?", (stamp, deal_id))
        return {"deal_id": deal_id, "at": stamp, "kind": kind, "actor": actor, "text": text, "ref": ref}

    def logged(self, deal_id: str, ref: str) -> bool:
        """Whether something from outside (an email, a message, a call) is already on this record's log."""
        if not ref:
            return False
        with self._conn() as conn:
            return conn.execute("SELECT 1 FROM activities WHERE deal_id = ? AND ref = ? LIMIT 1",
                                (deal_id, ref)).fetchone() is not None

    def activities(self, deal_id: str = "", limit: int = 10, since: str = "", deals: Optional[list] = None, kinds: Optional[tuple] = None) -> list:
        """The log, newest first: all of it, one record's (``deal_id``), several records' (``deals``), or only some
        kinds of line (``kinds``)."""
        where, params = [], []
        if deal_id:
            where.append("deal_id = ?")
            params.append(deal_id)
        if deals is not None:
            where.append("deal_id IN (%s)" % ", ".join("?" for _ in deals) if deals else "0")
            params.extend(deals)
        if kinds:
            where.append("kind IN (%s)" % ", ".join("?" for _ in kinds))
            params.extend(kinds)
        if since:
            where.append("at >= ?")
            params.append(since)
        sql = ("SELECT * FROM activities" + (" WHERE " + " AND ".join(where) if where else "")
               + " ORDER BY at DESC, id DESC LIMIT ?")
        with self._conn() as conn:
            return [dict(r) for r in conn.execute(sql, params + [int(limit)]).fetchall()]

    def activity_since(self, since: str) -> list:
        """When and of what kind every line of the log since a moment was (``{at, kind}``), those taken back left out.
        For counting a stretch of days: all of them, however busy it was."""
        with self._conn() as conn:
            return [dict(row) for row in conn.execute("SELECT at, kind FROM activities WHERE at >= ? AND undone = '' AND kind != 'undo'", (since,)).fetchall()]

    def last_touch(self, deal_id: str) -> str:
        """Latest thing a person or the agent did on the deal (bookkeeping rows don't count)."""
        with self._conn() as conn:
            row = conn.execute("SELECT max(at) FROM activities WHERE deal_id = ? AND undone = '' AND kind NOT IN " + QUIET_KINDS,
                               (deal_id,)).fetchone()
        return row[0] or ""

    def touches(self) -> dict:
        """``last_touch`` for every record in one query: ``{deal id: timestamp}``."""
        with self._conn() as conn:
            return {row[0]: row[1] or "" for row in conn.execute(
                "SELECT deal_id, max(at) FROM activities WHERE undone = '' AND kind NOT IN " + QUIET_KINDS + " GROUP BY deal_id")}

    # -- taking a change back --------------------------------------------------------------------
    # An undo reads the ledger. What one action wrote (a batch) is taken back together, by appending
    # the opposite entries; nothing on the ledger is altered. It is refused, whole, when a value it
    # would put back has been changed again since, so a later edit is never overwritten.
    def as_they_stood(self, moments: list) -> list:
        """The records as they stood at each of some past moments: for each moment, the records that were on the desk
        then, each as ``{id, status, value_cents, grp}``. ``moments`` are timestamps as the ledger writes them.

        It is read off the ledger, not guessed: starting from the records as they are, every change written since a
        moment is taken back (an amount put back to what it was, a stage, a record that had been closed or taken
        off the desk). A record is on the desk from the moment it was created. Two things the ledger cannot say: a
        record destroyed since is not counted (nothing of it is left), and one that came in already closed (an
        import, the sample data) is taken to have been open until the day its stage says it closed."""
        wanted = sorted(set(moments), reverse=True)
        if not wanted:
            return []
        with self._conn() as conn:
            now_are = {row["id"]: {"id": row["id"], "status": row["status"], "value_cents": int(row["value_cents"] or 0), "grp": row["grp"],
                                   "archived_at": row["archived_at"], "created_at": row["created_at"], "stage_at": row["stage_at"], "seen_closed": False}
                       for row in conn.execute("SELECT id, status, value_cents, grp, archived_at, created_at, stage_at FROM deals").fetchall()}
            changes = conn.execute("SELECT entity_id, op, before, at FROM ledger WHERE entity = 'deal' AND op IN ('update', 'remove', 'restore') "
                                   "AND at > ? ORDER BY at DESC, seq DESC", (wanted[-1],)).fetchall()
        stood: dict = {}
        index = 0
        for moment in wanted:
            while index < len(changes) and changes[index]["at"] > moment:       # written after this moment: take it back
                change = changes[index]
                index += 1
                deal = now_are.get(change["entity_id"])
                if deal is None:
                    continue
                try:
                    before = json.loads(change["before"] or "{}")
                except ValueError:
                    continue
                for key in ("status", "value_cents", "grp", "archived_at"):
                    if key in before:
                        deal[key] = before[key] if key != "value_cents" else int(before[key] or 0)
                if "status" in before:
                    deal["seen_closed"] = True          # the ledger knows when this one closed: nothing to guess
            here = []
            for deal in now_are.values():
                if (deal["created_at"] or "") > moment or (deal["archived_at"] and deal["archived_at"] <= moment):
                    continue
                status = deal["status"]
                if status != "open" and not deal["seen_closed"] and (deal["stage_at"] or "") > moment:
                    status = "open"                     # it came in closed, and its stage says that was later than this
                here.append({"id": deal["id"], "status": status, "value_cents": deal["value_cents"], "grp": deal["grp"]})
            stood[moment] = here
        return [stood[moment] for moment in moments]

    def undoable(self, deal_id: str) -> Optional[dict]:
        """The last action on a record that still stands: ``{op, at, actor, text}`` (``op`` is its batch)."""
        with self._conn() as conn:
            last = conn.execute("SELECT batch FROM ledger WHERE deal_id = ? AND " + STANDING + " ORDER BY seq DESC LIMIT 1",
                                (deal_id,)).fetchone()
            if last is None:
                return None
            first = conn.execute("SELECT at, actor, summary FROM ledger WHERE deal_id = ? AND batch = ? AND " + STANDING +
                                 " ORDER BY seq LIMIT 1", (deal_id, last["batch"])).fetchone()
        return {"op": last["batch"], "at": first["at"], "actor": first["actor"], "text": first["summary"]}

    def undoables(self) -> dict:
        """``{deal_id: batch}``: for every record, its last action that still stands (one query, for a list)."""
        with self._conn() as conn:
            rows = conn.execute("SELECT deal_id, batch FROM ledger WHERE seq IN (SELECT max(seq) FROM ledger WHERE deal_id != '' AND "
                                + STANDING + " GROUP BY deal_id)").fetchall()
        return {row["deal_id"]: row["batch"] for row in rows}

    @staticmethod
    def _live(conn, entry) -> Optional[dict]:
        """The thing a ledger entry is about, as it is now, in the ledger's own terms."""
        if entry["entity"] == "deal":
            row = conn.execute("SELECT * FROM deals WHERE id = ? AND archived_at = ''", (entry["entity_id"],)).fetchone()
            return flat(Store._raw_deal(row)) if row else None
        table = {"contact": "contacts", "link": "deal_contacts", "invoice": "invoices"}.get(entry["entity"])
        if table is None:
            return None
        row = conn.execute("SELECT * FROM %s WHERE id = ?" % table, (entry["entity_id"],)).fetchone()
        return dict(row) if row else None

    def undo(self, deal_id: str, op: str = "", actor: str = "") -> Optional[dict]:
        """Take back an action on a record: the last one that stands, or the one whose batch is ``op``.

        Returns ``None`` when there is nothing to take back. Otherwise ``{"text", "archived", "deal",
        "conflicts"}``: with ``conflicts`` (a list of ``{field, then, now}``) nothing was changed,
        because something the action set has been changed again since.
        """
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            standing = conn.execute("SELECT * FROM ledger WHERE deal_id = ? AND " + STANDING + " ORDER BY seq DESC", (deal_id,)).fetchall()
            if not standing:
                return None
            target = op or standing[0]["batch"]
            entries = [dict(row) for row in standing if row["batch"] == target]
            if not entries:
                return None
            for entry in entries:
                entry["before"], entry["after"] = json.loads(entry["before"] or "{}"), json.loads(entry["after"] or "{}")
            text = entries[-1]["summary"]
            conflicts = []
            for entry in entries:
                if entry["entity"] == "deal" and entry["op"] == "insert":
                    if any(row["batch"] != target for row in standing):     # the record has been worked on since it was added
                        conflicts.append({"field": "record", "then": "just added", "now": "changed since"})
                elif entry["op"] == "update" and entry["entity"] in ("deal", "contact", "link", "invoice"):
                    live = self._live(conn, entry)
                    if live is None or (entry["entity"] != "deal" and live.get("archived_at")):
                        conflicts.append({"field": entry["entity"], "then": "there", "now": "gone"})
                        continue
                    for key, left in entry["after"].items():
                        if key not in SOFT and live.get(key) != left:
                            conflicts.append({"field": key, "then": left, "now": live.get(key)})
                    if entry["entity"] == "contact" and "email" in entry["before"]:
                        old_email = (entry["before"].get("email") or "").strip().lower()
                        if old_email:
                            clash = conn.execute(
                                "SELECT name FROM contacts WHERE lower(email) = ? AND archived_at = '' AND id != ?",
                                (old_email, entry["entity_id"])).fetchone()
                            if clash is not None:
                                conflicts.append({"field": "email", "then": old_email, "now": "in use by %s" % clash["name"]})
                elif entry["entity"] == "link" and entry["op"] == "archive":
                    live = self._live(conn, entry)
                    if live and conn.execute("SELECT 1 FROM deal_contacts WHERE deal_id = ? AND contact_id = ? AND archived_at = ''",
                                             (live["deal_id"], live["contact_id"])).fetchone():
                        conflicts.append({"field": "person", "then": "removed", "now": "on the record again"})
            if conflicts:
                row = None if is_client(deal_id) else conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone()
                return {"text": text, "archived": False, "deal": self._deal(row) if row else None, "conflicts": conflicts}
            archived = False
            for entry in entries:       # newest first
                kind, what = entry["entity"], entry["op"]
                before, after = {}, {}
                if kind == "deal" and what == "insert":
                    conn.execute("UPDATE deals SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, deal_id))
                    before, after, archived = {"archived_at": ""}, {"archived_at": stamp}, True
                elif kind == "deal" and what == "update":
                    row = self._raw_deal(conn.execute("SELECT * FROM deals WHERE id = ?", (deal_id,)).fetchone())
                    live, fields, sets, params = flat(row), dict(row["fields"]), [], []
                    for key, was in entry["before"].items():
                        if key in SOFT and live.get(key) != entry["after"].get(key):
                            continue                                   # touched since: left as it is
                        before[key], after[key] = live.get(key), was
                        if key.startswith("fields."):
                            if was is None:
                                fields.pop(key[len("fields."):], None)
                            else:
                                fields[key[len("fields."):]] = was
                        elif key == "value_cents":
                            sets += ["value_cents = ?", "value = ?"]
                            params += [int(was or 0), int(was or 0) / 100]
                        elif key in TRACKED:
                            sets.append(key + " = ?")
                            params.append(was)
                    if fields != row["fields"]:
                        sets.append("fields = ?")
                        params.append(json.dumps(fields))
                    if sets:
                        conn.execute("UPDATE deals SET %s, updated_at = ? WHERE id = ?" % ", ".join(sets), params + [stamp, deal_id])
                elif kind == "activity":
                    conn.execute("UPDATE activities SET undone = ? WHERE id = ?", (stamp, entry["entity_id"]))
                    before, after = {"undone": ""}, {"undone": stamp}
                elif kind == "contact" and what == "insert":
                    # Nobody else has them: off they go too. "Else" is another record, or a group they are on the client's
                    # side of (they were once taken off the desk while still listed there, and the group lost them).
                    if not conn.execute("SELECT 1 FROM deal_contacts WHERE contact_id = ? AND archived_at = '' AND deal_id != ?",
                                        (entry["entity_id"], deal_id)).fetchone() \
                            and not conn.execute("SELECT 1 FROM grp_contacts WHERE contact_id = ? AND archived_at = ''", (entry["entity_id"],)).fetchone():
                        conn.execute("UPDATE contacts SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, entry["entity_id"]))
                        before, after = {"archived_at": ""}, {"archived_at": stamp}
                elif kind == "invoice" and what in ("insert", "archive"):
                    gone = stamp if what == "insert" else ""                 # an added one goes; a removed one comes back
                    conn.execute("UPDATE invoices SET archived_at = ?, updated_at = ? WHERE id = ?", (gone, stamp, entry["entity_id"]))
                    before, after = {"archived_at": "" if what == "insert" else entry["after"].get("archived_at")}, {"archived_at": gone}
                elif kind in ("contact", "link", "invoice") and what == "update":
                    table, keys = {"contact": ("contacts", CONTACT), "link": ("deal_contacts", ("role",)), "invoice": ("invoices", INVOICE)}[kind]
                    put = {key: was for key, was in entry["before"].items() if key in keys}
                    if put:
                        sets = [key + " = ?" for key in put]
                        params = list(put.values())
                        if kind in ("contact", "invoice"):
                            sets.append("updated_at = ?")
                            params.append(stamp)
                        conn.execute("UPDATE %s SET %s WHERE id = ?" % (table, ", ".join(sets)), params + [entry["entity_id"]])
                        before, after = {key: entry["after"].get(key) for key in put}, put
                elif kind == "link" and what == "insert":
                    conn.execute("UPDATE deal_contacts SET archived_at = ? WHERE id = ?", (stamp, entry["entity_id"]))
                    before, after = {"archived_at": ""}, {"archived_at": stamp}
                elif kind == "link" and what == "archive":
                    conn.execute("UPDATE deal_contacts SET archived_at = '' WHERE id = ?", (entry["entity_id"],))
                    before, after = {"archived_at": entry["after"].get("archived_at")}, {"archived_at": ""}
                self._entry(conn, batch, kind, entry["entity_id"], deal_id, "undo", before, after, actor,
                            "Took back: " + entry["summary"], reverts=entry["seq"], at=stamp)
            if not is_client(deal_id):
                conn.execute("UPDATE activities SET undone = ? WHERE deal_id = ? AND op = ? AND undone = ''", (stamp, deal_id, target))
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (deal_id, stamp, "undo", actor, "Took back: " + text, batch))
            row = None if archived or is_client(deal_id) else conn.execute(
                "SELECT * FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone()
            deal_out = self._deal(row) if row else None
        return {"text": text, "archived": archived, "deal": deal_out, "conflicts": []}

    # -- the other people on a record ---------------------------------------------------------------
    # A person is kept once (a contact) and linked to each record they are on, with their part in
    # that record on the link. Change their title or email and it changes everywhere they appear.
    PEOPLE = ("SELECT c.id AS id, l.id AS link, l.deal_id AS deal_id, c.name AS name, c.email AS email, c.title AS title, "
              "l.role AS role, c.linkedin AS linkedin, c.phone AS phone, c.note AS note, l.created_at AS created_at, "
              "c.updated_at AS updated_at FROM deal_contacts l JOIN contacts c ON c.id = l.contact_id "
              "WHERE l.archived_at = '' AND c.archived_at = ''")

    def people(self, deal_id: str = "") -> list:
        """The other people on one record, or every person-on-a-record there is. (A record's own name
        and email are its first person.) ``id`` is the person, the same on every record they are on."""
        with self._conn() as conn:
            if deal_id:
                rows = conn.execute(self.PEOPLE + " AND l.deal_id = ? ORDER BY l.id", (deal_id,)).fetchall()
            else:
                rows = conn.execute(self.PEOPLE + " ORDER BY l.id").fetchall()
        return [dict(row) for row in rows]

    def person(self, person_id: Any, deal_id: str = "") -> Optional[dict]:
        """One person: as they are on ``deal_id``, or on the first record they are on."""
        with self._conn() as conn:
            row = conn.execute(self.PEOPLE + " AND c.id = ?" + (" AND l.deal_id = ?" if deal_id else "") + " ORDER BY l.id LIMIT 1",
                               [person_id] + ([deal_id] if deal_id else [])).fetchone()
        return dict(row) if row else None

    def person_records(self, person_id: Any) -> list:
        """The ids of the records a person is on."""
        with self._conn() as conn:
            return [row[0] for row in conn.execute("SELECT deal_id FROM deal_contacts WHERE contact_id = ? AND archived_at = '' ORDER BY id",
                                                   (person_id,)).fetchall()]

    def person_add(self, deal_id: str, name: str, *, actor: str = "", **values: Any) -> dict:
        """Put someone on a record. Someone already known by that email is linked, not entered twice."""
        name = " ".join(str(name or "").split())[:120]
        if not name:
            raise ValueError("a name is required")
        clean = {key: " ".join(str(values.get(key) or "").split())[:300] for key in PERSON if key != "name"}
        clean["email"] = clean["email"].lower()
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            if not conn.execute("SELECT 1 FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone():
                raise KeyError(deal_id)
            contact_id, name, said = self._contact(conn, batch, name, clean, deal_id, actor, stamp)
            if not conn.execute("SELECT 1 FROM deal_contacts WHERE deal_id = ? AND contact_id = ? AND archived_at = ''", (deal_id, contact_id)).fetchone():
                link = conn.execute("INSERT INTO deal_contacts (deal_id, contact_id, role, created_at) VALUES (?,?,?,?)",
                                    (deal_id, contact_id, clean["role"], stamp)).lastrowid
                self._entry(conn, batch, "link", link, deal_id, "insert", after={"contact_id": contact_id, "role": clean["role"]}, actor=actor,
                            summary=said, at=stamp)
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (deal_id, stamp, "person", actor, said, batch))
                conn.execute("UPDATE deals SET updated_at = ? WHERE id = ?", (stamp, deal_id))
        return self.person(contact_id, deal_id)

    def _contact(self, conn, batch: str, name: str, clean: dict, deal_id: str, actor: str, stamp: str) -> tuple:
        """The person these details describe: someone already known by that email (blanks filled in), or a new
        contact. ``(id, name as kept, what to say)``. Runs inside the caller's transaction."""
        known = conn.execute("SELECT * FROM contacts WHERE lower(email) = ? AND archived_at = ''", (clean["email"],)).fetchone() \
            if clean["email"] else None
        said = "Added %s%s" % (name if known is None else known["name"],
                               " (%s)" % (clean["role"] or clean["title"]) if clean["role"] or clean["title"] else "")
        if known is None:
            contact_id = conn.execute(
                "INSERT INTO contacts (name, email, title, linkedin, phone, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
                (name, clean["email"], clean["title"], clean["linkedin"], clean["phone"], clean["note"], stamp, stamp)).lastrowid
            self._entry(conn, batch, "contact", contact_id, deal_id, "insert", after=dict({key: clean[key] for key in CONTACT if key != "name"}, name=name),
                        actor=actor, summary=said, at=stamp)
            return contact_id, name, said
        fill = {key: clean[key] for key in CONTACT if key != "name" and clean[key] and not known[key]}     # only what was blank
        if fill:
            conn.execute("UPDATE contacts SET %s, updated_at = ? WHERE id = ?" % ", ".join(key + " = ?" for key in fill),
                         list(fill.values()) + [stamp, known["id"]])
            self._entry(conn, batch, "contact", known["id"], deal_id, "update", {key: known[key] for key in fill}, fill, actor,
                        "Updated %s: %s" % (known["name"], ", ".join(fill)), at=stamp)
        return known["id"], known["name"], said

    def person_update(self, person_id: Any, *, actor: str = "", deal_id: str = "", **values: Any) -> Optional[dict]:
        """Change a person. Their name, email, title and the rest change on every record they are on;
        ``role`` is their part in ``deal_id`` only."""
        person = self.person(person_id, deal_id)
        if person is None:
            return None
        deal_id = person["deal_id"]
        new = {key: " ".join(str(values[key]).split())[:300] for key in PERSON if values.get(key) is not None}
        if "email" in new:
            new["email"] = new["email"].lower()
        new = {key: value for key, value in new.items() if value != person[key] and (key != "name" or value)}
        if not new:
            return person
        stamp, batch = now(), self._op()
        said = "Updated %s: %s" % (person["name"], ", ".join(new))
        with self._conn(write=True) as conn:
            about = {key: value for key, value in new.items() if key in CONTACT}
            if about:
                try:
                    conn.execute("UPDATE contacts SET %s, updated_at = ? WHERE id = ?" % ", ".join(key + " = ?" for key in about),
                                 list(about.values()) + [stamp, person_id])
                except sqlite3.IntegrityError:
                    existing = conn.execute("SELECT * FROM contacts WHERE lower(email) = ? AND archived_at = '' AND id != ?",
                                            (about.get("email", ""), person_id)).fetchone()
                    raise ContactCollision("that email already belongs to someone else on the desk",
                                           conflict=dict(existing) if existing else None, source_id=person_id)
                self._entry(conn, batch, "contact", person_id, deal_id, "update", {key: person[key] for key in about}, about, actor, said, at=stamp)
            if "role" in new:
                conn.execute("UPDATE deal_contacts SET role = ? WHERE id = ?", (new["role"], person["link"]))
                self._entry(conn, batch, "link", person["link"], deal_id, "update", {"role": person["role"]}, {"role": new["role"]}, actor, said, at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (deal_id, stamp, "person", actor, said, batch))
        return self.person(person_id, deal_id)

    def person_remove(self, person_id: Any, *, actor: str = "", deal_id: str = "") -> bool:
        """Take a person off a record. They stay on any other record they are on."""
        person = self.person(person_id, deal_id)
        if person is None:
            return False
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            conn.execute("UPDATE deal_contacts SET archived_at = ? WHERE id = ?", (stamp, person["link"]))
            self._entry(conn, batch, "link", person["link"], person["deal_id"], "archive", {"archived_at": ""}, {"archived_at": stamp}, actor,
                        "Removed %s" % person["name"], at=stamp)
            conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                         (person["deal_id"], stamp, "person", actor, "Removed %s" % person["name"], batch))
        return True

    # -- invoices: what has been billed on a record, and what has come in ----------------------------
    # Stoa does not send invoices or move money. It keeps the account of them, in whole cents, so the
    # desk can say what is owed, what is late, and what was won but never billed.
    @staticmethod
    def _invoice(row) -> dict:
        invoice = dict(row)
        amount, paid = int(invoice["amount_cents"] or 0), int(invoice["paid_cents"] or 0)
        invoice["amount"], invoice["paid"], invoice["owed"] = amount / 100, paid / 100, 0.0
        invoice["owed_cents"], invoice["days_overdue"] = 0, 0
        if invoice["status"] in ("void", "draft"):
            invoice["state"] = invoice["status"]
        elif invoice["status"] == "paid" or (amount and paid >= amount):
            invoice["state"] = "paid"
        else:
            invoice["owed_cents"] = max(0, amount - paid)
            invoice["owed"] = invoice["owed_cents"] / 100
            late = invoice["due_on"] and invoice["due_on"] < today()
            invoice["state"] = "overdue" if late else "partial" if paid else "sent"
            if late:
                invoice["days_overdue"] = (dt.date.today() - dt.date.fromisoformat(invoice["due_on"])).days
        return invoice

    def invoices(self, deal_id: str = "") -> list:
        """The invoices on one record or one client (``client:<key>``), or every invoice on the desk, oldest first.
        Removed ones are left out, and so are those of a record taken off the desk."""
        sql = ("SELECT i.* FROM invoices i LEFT JOIN deals d ON d.id = i.deal_id WHERE i.archived_at = '' "
               "AND ((d.id IS NOT NULL AND d.archived_at = '') OR i.deal_id LIKE 'client:%')"
               + (" AND i.deal_id = ?" if deal_id else "") + " ORDER BY i.id")
        with self._conn() as conn:
            return [self._invoice(row) for row in conn.execute(sql, [deal_id] if deal_id else []).fetchall()]

    def invoice(self, invoice_id: Any) -> Optional[dict]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM invoices WHERE id = ? AND archived_at = ''", (invoice_id,)).fetchone()
        return self._invoice(row) if row else None

    def invoice_numbered(self, number: Any) -> list:
        """Every invoice on the desk with this number (failing that, this id). Removed ones are left out."""
        want = str(number or "").strip().lower().lstrip("#")
        if not want:
            return []
        listed = self.invoices()
        return ([i for i in listed if i["number"] and i["number"].lower().lstrip("#") == want]
                or [i for i in listed if str(i["id"]) == want])

    def invoice_last(self, deal_id: str, invoice_id: Any = None) -> Optional[dict]:
        """The last action that still stands on a record's invoices, or on one of them: ``{op, invoice_id, text}``."""
        one = invoice_id not in (None, "")
        with self._conn() as conn:
            row = conn.execute("SELECT batch, entity_id, summary FROM ledger WHERE deal_id = ? AND entity = 'invoice' AND " + STANDING
                               + (" AND entity_id = ?" if one else "") + " ORDER BY seq DESC LIMIT 1",
                               (deal_id, str(invoice_id)) if one else (deal_id,)).fetchone()
        return {"op": row["batch"], "invoice_id": row["entity_id"], "text": row["summary"]} if row else None

    @staticmethod
    def _named(invoice: dict) -> str:
        return "Invoice %s" % invoice["number"] if invoice.get("number") else "Invoice"

    def invoice_add(self, deal_id: str, amount: Any, *, actor: str = "", number: str = "", due_on: str = "", issued_on: str = "",
                    status: str = "sent", note: str = "", period: str = "") -> dict:
        cents = to_cents(amount)
        if cents <= 0:
            raise ValueError("an invoice needs an amount above zero")
        for name, value in (("due", due_on), ("issued", issued_on)):
            if value and not ISO_DATE.match(value):
                raise ValueError("the %s date must be YYYY-MM-DD" % name)
        status = status if status in ("draft", "sent") else "sent"
        issued_on = issued_on or (today() if status == "sent" else "")
        number, note = " ".join(str(number or "").split())[:40], str(note or "").strip()[:500]
        if period and not re.fullmatch(r"\d{4}-\d{2}", period):
            raise ValueError("the period is a month: YYYY-MM")
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            if not is_client(deal_id) and not conn.execute("SELECT 1 FROM deals WHERE id = ? AND archived_at = ''", (deal_id,)).fetchone():
                raise KeyError(deal_id)
            made = conn.execute("INSERT INTO invoices (deal_id, number, amount_cents, status, issued_on, due_on, note, period, created_at, updated_at) "
                                "VALUES (?,?,?,?,?,?,?,?,?,?)", (deal_id, number, cents, status, issued_on, due_on, note, period, stamp, stamp)).lastrowid
            said = "%s for %s%s%s" % ("Invoice %s" % number if number else "Invoice", _plain(cents), " (draft)" if status == "draft" else "",
                                      ", due %s" % due_on if due_on else "")
            self._entry(conn, batch, "invoice", made, deal_id, "insert",
                        after={"number": number, "amount_cents": cents, "status": status, "issued_on": issued_on, "due_on": due_on, "period": period},
                        actor=actor, summary=said, at=stamp)
            if not is_client(deal_id):
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (deal_id, stamp, "invoice", actor, said, batch))
                conn.execute("UPDATE deals SET updated_at = ? WHERE id = ?", (stamp, deal_id))
        return self.invoice(made)

    def invoice_update(self, invoice_id: Any, *, actor: str = "", said: str = "", **values: Any) -> Optional[dict]:
        """Change an invoice. ``amount`` and ``paid`` are amounts; the rest are its own columns."""
        invoice = self.invoice(invoice_id)
        if invoice is None:
            return None
        new: dict = {}
        if values.get("amount") is not None:
            new["amount_cents"] = to_cents(values["amount"])
            if new["amount_cents"] <= 0:
                raise ValueError("an invoice needs an amount above zero")
        if values.get("paid") is not None:
            new["paid_cents"] = max(0, to_cents(values["paid"]))
        for key in ("number", "status", "issued_on", "due_on", "paid_on", "note"):
            if values.get(key) is not None:
                new[key] = str(values[key]).strip()[:500 if key == "note" else 40]
        if "status" in new and new["status"] not in INVOICE_STATUS:
            raise ValueError("status is one of: %s" % ", ".join(INVOICE_STATUS))
        for key in ("issued_on", "due_on", "paid_on"):
            if new.get(key) and not ISO_DATE.match(new[key]):
                raise ValueError("dates must be YYYY-MM-DD")
        new = {key: value for key, value in new.items() if value != invoice[key]}
        if not new:
            return invoice
        stamp, batch = now(), self._op()
        said = said or "%s updated: %s" % (self._named(invoice), ", ".join(key.replace("_cents", "").replace("_on", " date") for key in new))
        with self._conn(write=True) as conn:
            conn.execute("UPDATE invoices SET %s, updated_at = ? WHERE id = ?" % ", ".join(key + " = ?" for key in new),
                         list(new.values()) + [stamp, invoice_id])
            self._entry(conn, batch, "invoice", invoice_id, invoice["deal_id"], "update", {key: invoice[key] for key in new}, new, actor, said, at=stamp)
            if not is_client(invoice["deal_id"]):
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (invoice["deal_id"], stamp, "invoice", actor, said, batch))
                conn.execute("UPDATE deals SET updated_at = ? WHERE id = ?", (stamp, invoice["deal_id"]))
        return self.invoice(invoice_id)

    def invoice_pay(self, invoice_id: Any, amount: Any = None, *, on: str = "", actor: str = "") -> Optional[dict]:
        """Record money that came in: the amount given, or whatever was still owed. Paid in full closes it."""
        invoice = self.invoice(invoice_id)
        if invoice is None:
            return None
        if invoice["status"] == "void":
            raise ValueError("that invoice was voided")
        came = to_cents(amount) if amount not in (None, "") else max(0, invoice["amount_cents"] - invoice["paid_cents"])
        if came <= 0:
            raise ValueError("nothing is owed on that invoice" if amount in (None, "") else "a payment needs an amount above zero")
        paid = invoice["paid_cents"] + came
        full = paid >= invoice["amount_cents"]
        said = "%s: %s received%s" % (self._named(invoice), _plain(came), ", paid in full" if full else ", %s still owed" % _plain(invoice["amount_cents"] - paid))
        return self.invoice_update(invoice_id, actor=actor, said=said, paid=paid / 100, status="paid" if full else "sent",
                                   paid_on=(on or today()) if full else None)

    def collected(self, month: str) -> int:
        """Cents received during a month (``YYYY-MM``): every recorded payment that still stands, read off the ledger."""
        with self._conn() as conn:
            live = {str(row["id"]) for row in conn.execute(
                "SELECT i.id FROM invoices i LEFT JOIN deals d ON d.id = i.deal_id WHERE i.archived_at = '' "
                "AND ((d.id IS NOT NULL AND d.archived_at = '') OR i.deal_id LIKE 'client:%')").fetchall()}
            rows = conn.execute("SELECT at, entity_id, before, after FROM ledger WHERE entity = 'invoice' AND op = 'update' AND " + STANDING).fetchall()
        total = 0
        for row in rows:
            when = parse_ts(row["at"])
            if not when or when.astimezone().date().isoformat()[:7] != month or row["entity_id"] not in live:
                continue
            try:
                before, after = json.loads(row["before"] or "{}"), json.loads(row["after"] or "{}")
            except ValueError:
                continue
            if "paid_cents" in after:
                total += int(after["paid_cents"] or 0) - int(before.get("paid_cents") or 0)
        return total

    def invoice_remove(self, invoice_id: Any, *, actor: str = "") -> bool:
        """Take an invoice off the record (entered by mistake). It is archived, and can be put back by an undo."""
        invoice = self.invoice(invoice_id)
        if invoice is None:
            return False
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            conn.execute("UPDATE invoices SET archived_at = ?, updated_at = ? WHERE id = ?", (stamp, stamp, invoice_id))
            self._entry(conn, batch, "invoice", invoice_id, invoice["deal_id"], "archive", {"archived_at": ""}, {"archived_at": stamp}, actor,
                        "%s removed" % self._named(invoice), at=stamp)
            if not is_client(invoice["deal_id"]):
                conn.execute("INSERT INTO activities (deal_id, at, kind, actor, text, op) VALUES (?,?,?,?,?,?)",
                             (invoice["deal_id"], stamp, "invoice", actor, "%s removed" % self._named(invoice), batch))
        return True

    # -- companies: a few facts kept per company, whatever records it has ---------------------------
    def org_get(self, name: Any) -> Optional[dict]:
        key = org_key(name)
        if not key:
            return None
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM orgs WHERE key = ?", (key,)).fetchone()
        return dict(row) if row else None

    def org_put(self, name: Any, **values: Any) -> Optional[dict]:
        key = org_key(name)
        if not key:
            return None
        clean = {}
        for k in ("domain", "website", "note"):
            if values.get(k) is not None:
                clean[k] = str(values[k]).strip()[:4000] if k == "note" else " ".join(str(values[k]).split()).lower()[:200]
        if isinstance(values.get("terms"), dict):
            clean["terms"] = json.dumps(values["terms"], sort_keys=True)
        with self._conn(write=True) as conn:
            conn.execute("INSERT INTO orgs (key, name, updated_at) VALUES (?,?,?) ON CONFLICT (key) DO NOTHING",
                         (key, " ".join(str(name).split())[:200], now()))
            was = dict(conn.execute("SELECT * FROM orgs WHERE key = ?", (key,)).fetchone())
            clean = {k: v for k, v in clean.items() if v != was[k]}
            if clean:
                conn.execute("UPDATE orgs SET %s, updated_at = ? WHERE key = ?" % ", ".join(k + " = ?" for k in clean),
                             list(clean.values()) + [now(), key])
                self._entry(conn, self._op(), "company", key, "", "update", {k: was[k] for k in clean}, clean, str(values.get("actor") or ""),
                            "Updated %s: %s" % (was["name"], ", ".join(clean)))
        return self.org_get(name)

    def orgs(self) -> list:
        with self._conn() as conn:
            return [dict(row) for row in conn.execute("SELECT * FROM orgs").fetchall()]

    # -- groups: a search, an account, a client engagement. Records name their group in `grp`; what is known
    #    about the group itself (who the client is, where it stands, its terms, the people on the client's side)
    #    is kept here under the same name, however it is typed. A group nobody has said anything about has no row.
    def _grp(self, row) -> dict:
        group = dict(row)
        try:
            group["fields"] = json.loads(group.get("fields") or "{}")
        except ValueError:
            group["fields"] = {}
        group["value"] = 0.0 if self.no_fees else int(group.pop("value_cents") or 0) / 100
        group.pop("value_cents", None)
        return group

    def grp_get(self, name: Any) -> Optional[dict]:
        key = group_key(name)
        if not key:
            return None
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM grps WHERE key = ?", (key,)).fetchone()
        return self._grp(row) if row else None

    def grps(self) -> list:
        with self._conn() as conn:
            return [self._grp(row) for row in conn.execute("SELECT * FROM grps ORDER BY name COLLATE NOCASE").fetchall()]

    def grp_put(self, name: Any, *, actor: str = "", **values: Any) -> Optional[dict]:
        """Say something about a group: ``client``, ``status``, ``value`` (what one record in it is worth, unless the
        record says otherwise), ``note``, ``fields`` (merged; an empty value clears one). The row is made on first use."""
        key = group_key(name)
        if not key:
            return None
        clean: dict = {}
        if values.get("client") is not None:
            clean["client"] = " ".join(str(values["client"]).split())[:200]
        if values.get("status") is not None:
            status = str(values["status"]).strip().lower()
            if status not in GROUP_STATUS:
                raise ValueError("status is one of: %s" % ", ".join(GROUP_STATUS))
            clean["status"] = status
        if values.get("value") is not None and (not self.no_fees or values.get("_clearing")):
            clean["value_cents"] = max(0, to_cents(values["value"]))
        if values.get("note") is not None:
            clean["note"] = str(values["note"]).strip()[:4000]
        stamp = now()
        with self._conn(write=True) as conn:
            made = conn.execute("INSERT INTO grps (key, name, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT (key) DO NOTHING",
                                (key, " ".join(str(name).split())[:200], stamp, stamp)).rowcount == 1
            was = dict(conn.execute("SELECT * FROM grps WHERE key = ?", (key,)).fetchone())
            if isinstance(values.get("fields"), dict):
                fields = json.loads(was["fields"] or "{}")
                for field, value in values["fields"].items():
                    text = " ".join(str(value if value is not None else "").split())[:300]
                    if text:
                        fields[str(field)[:60]] = text
                    else:
                        fields.pop(str(field)[:60], None)
                clean["fields"] = json.dumps(fields, sort_keys=True)
            clean = {k: v for k, v in clean.items() if v != was[k]}
            if clean:
                conn.execute("UPDATE grps SET %s, updated_at = ? WHERE key = ?" % ", ".join(k + " = ?" for k in clean),
                             list(clean.values()) + [stamp, key])
            if clean or made:
                self._entry(conn, self._op(), "group", key, "", "insert" if made else "update", {k: was[k] for k in clean}, clean, actor,
                            ("Opened %s" % was["name"]) if made and not clean else "Updated %s: %s" % (
                                was["name"], ", ".join(k.replace("value_cents", "value") for k in clean)), at=stamp)
        return self.grp_get(name)

    def grp_rename(self, old: Any, new: Any, *, actor: str = "") -> int:
        """Give a group another name: on every record in it, and on what is kept about it. Returns how many records."""
        was, key, name = group_key(old), group_key(new), " ".join(str(new or "").split())[:200]
        if not was or not key:
            raise ValueError("a group has a name")
        with self.operation():
            with self._conn() as conn:
                ids = [row["id"] for row in conn.execute("SELECT id, grp FROM deals WHERE archived_at = ''").fetchall() if group_key(row["grp"]) == was]
                if key != was and conn.execute("SELECT 1 FROM grps WHERE key = ?", (key,)).fetchone():
                    raise ValueError("there is already one called %s" % name)
            for deal_id in ids:
                self.update(deal_id, actor=actor, grp=name)
            stamp = now()
            with self._conn(write=True) as conn:
                row = conn.execute("SELECT * FROM grps WHERE key = ?", (was,)).fetchone()
                if row is not None:
                    conn.execute("UPDATE grps SET key = ?, name = ?, updated_at = ? WHERE key = ?", (key, name, stamp, was))
                    conn.execute("UPDATE grp_contacts SET grp_key = ? WHERE grp_key = ?", (key, was))
                    self._entry(conn, self._op(), "group", key, "", "update", {"name": row["name"]}, {"name": name}, actor,
                                "Renamed %s to %s" % (row["name"], name), at=stamp)
        return len(ids)

    GRP_PEOPLE = ("SELECT c.id AS id, l.id AS link, l.grp_key AS grp_key, c.name AS name, c.email AS email, c.title AS title, "
                  "l.role AS role, c.linkedin AS linkedin, c.phone AS phone, c.note AS note FROM grp_contacts l "
                  "JOIN contacts c ON c.id = l.contact_id WHERE l.archived_at = '' AND c.archived_at = ''")

    def grp_people(self, name: Any = None) -> list:
        """The people on a group's side (the hiring manager on a search, the sponsor at an account), or all of them."""
        with self._conn() as conn:
            if name is None:
                rows = conn.execute(self.GRP_PEOPLE + " ORDER BY l.id").fetchall()
            else:
                rows = conn.execute(self.GRP_PEOPLE + " AND l.grp_key = ? ORDER BY l.id", (group_key(name),)).fetchall()
        return [dict(row) for row in rows]

    def grp_person_add(self, group: Any, name: str, *, actor: str = "", **values: Any) -> dict:
        """Put someone on a group. Someone already known by that email is linked, not entered twice."""
        key, name = group_key(group), " ".join(str(name or "").split())[:120]
        if not key:
            raise ValueError("say which group")
        if not name:
            raise ValueError("a name is required")
        clean = {k: " ".join(str(values.get(k) or "").split())[:300] for k in PERSON if k != "name"}
        clean["email"] = clean["email"].lower()
        self.grp_put(group, actor=actor)                    # the group has a row from here on
        stamp, batch = now(), self._op()
        with self._conn(write=True) as conn:
            contact_id, name, said = self._contact(conn, batch, name, clean, "", actor, stamp)
            if not conn.execute("SELECT 1 FROM grp_contacts WHERE grp_key = ? AND contact_id = ? AND archived_at = ''", (key, contact_id)).fetchone():
                link = conn.execute("INSERT INTO grp_contacts (grp_key, contact_id, role, created_at) VALUES (?,?,?,?)",
                                    (key, contact_id, clean["role"], stamp)).lastrowid
                self._entry(conn, batch, "group_link", link, "", "insert", after={"contact_id": contact_id, "role": clean["role"], "group": key},
                            actor=actor, summary=said, at=stamp)
        return next(person for person in self.grp_people(group) if person["id"] == contact_id)

    def grp_person_update(self, group: Any, person_id: Any, *, actor: str = "", **values: Any) -> Optional[dict]:
        """Change someone on a group. What they are (name, email, title...) changes wherever they appear; ``role`` is
        their part in this group only."""
        person = next((p for p in self.grp_people(group) if str(p["id"]) == str(person_id)), None)
        if person is None:
            return None
        new = {key: " ".join(str(values[key]).split())[:300] for key in PERSON if values.get(key) is not None}
        if "email" in new:
            new["email"] = new["email"].lower()
        new = {key: value for key, value in new.items() if value != person[key] and (key != "name" or value)}
        if not new:
            return person
        stamp, batch = now(), self._op()
        said = "Updated %s: %s" % (person["name"], ", ".join(new))
        with self._conn(write=True) as conn:
            about = {key: value for key, value in new.items() if key in CONTACT}
            if about:
                try:
                    conn.execute("UPDATE contacts SET %s, updated_at = ? WHERE id = ?" % ", ".join(key + " = ?" for key in about),
                                 list(about.values()) + [stamp, person["id"]])
                except sqlite3.IntegrityError:
                    existing = conn.execute("SELECT * FROM contacts WHERE lower(email) = ? AND archived_at = '' AND id != ?",
                                            (about.get("email", ""), person["id"])).fetchone()
                    raise ContactCollision("that email already belongs to someone else on the desk",
                                           conflict=dict(existing) if existing else None, source_id=person["id"])
                self._entry(conn, batch, "contact", person["id"], "", "update", {key: person[key] for key in about}, about, actor, said, at=stamp)
            if "role" in new:
                conn.execute("UPDATE grp_contacts SET role = ? WHERE id = ?", (new["role"], person["link"]))
                self._entry(conn, batch, "group_link", person["link"], "", "update", {"role": person["role"]}, {"role": new["role"]}, actor, said, at=stamp)
        return next(p for p in self.grp_people(group) if p["id"] == person["id"])

    def grp_person_remove(self, group: Any, person_id: Any, *, actor: str = "") -> bool:
        person = next((p for p in self.grp_people(group) if str(p["id"]) == str(person_id)), None)
        if person is None:
            return False
        stamp = now()
        with self._conn(write=True) as conn:
            conn.execute("UPDATE grp_contacts SET archived_at = ? WHERE id = ?", (stamp, person["link"]))
            self._entry(conn, self._op(), "group_link", person["link"], "", "archive", {"archived_at": ""}, {"archived_at": stamp}, actor,
                        "Removed %s" % person["name"], at=stamp)
        return True

    # -- a copy of the file each day, beside it --------------------------------------------------------
    def snapshot(self, folder: Any, keep: int = 14) -> str:
        """Copy the file as it stands into ``folder`` as ``desk-YYYY-MM-DD.db``, once a day (a copy made earlier
        today is left alone), and keep the newest ``keep``. Returns the path written, or "" when nothing was."""
        if self._memory is not None:
            return ""
        folder, stem = Path(folder), Path(self.path).stem      # desk-2026-11-12.db, and pipe-p2-2026-11-12.db for a second pipeline
        target = folder / ("%s-%s.db" % (stem, today()))
        if target.exists():
            return ""
        with self._conn() as conn:
            if not conn.execute("SELECT (SELECT count(*) FROM deals) + (SELECT count(*) FROM ledger)").fetchone()[0]:
                return ""                               # nothing has ever been put on this desk
        folder.mkdir(parents=True, exist_ok=True)
        part = folder / ("%s.%d.%s.part" % (target.name, os.getpid(), uuid.uuid4().hex[:8]))
        source = copy = None
        try:
            try:
                source = sqlite3.connect(self.path, timeout=15, isolation_level=None)
                source.execute("PRAGMA busy_timeout=15000")
                copy = sqlite3.connect(str(part), timeout=15, isolation_level=None)
                source.backup(copy, pages=256, sleep=0.05)
                check = [row[0] for row in copy.execute("PRAGMA quick_check").fetchall()]
                if check != ["ok"]:
                    raise sqlite3.DatabaseError("snapshot quick_check failed: " + "; ".join(str(x) for x in check))
            finally:
                try:
                    if copy is not None:
                        copy.close()
                finally:
                    if source is not None:
                        source.close()
            os.replace(str(part), str(target))
        except BaseException:
            try:
                part.unlink(missing_ok=True)
            except OSError:
                pass
            raise
        for old in sorted(folder.glob(stem + "-????-??-??.db"))[:-max(1, int(keep))]:
            try:
                old.unlink()
            except FileNotFoundError:
                pass
        return str(target)

    # -- what was declined, so it is not proposed again ----------------------------------------------
    def decline(self, digest: str, deal_id: str = "", summary: str = "") -> None:
        with self._conn(write=True) as conn:
            conn.execute("INSERT INTO declined (hash, at, deal_id, summary) VALUES (?,?,?,?) ON CONFLICT (hash) DO UPDATE SET at = excluded.at",
                         (digest, now(), deal_id, summary[:300]))

    def declined(self, max_age_days: float = 90) -> dict:
        """``{hash: when}`` for what was declined and is still remembered."""
        with self._conn() as conn:
            rows = conn.execute("SELECT hash, at FROM declined").fetchall()
        return {row["hash"]: row["at"] for row in rows if (days_since(row["at"]) or 0) <= max_age_days}

    def declined_list(self, limit: int = 50) -> list:
        with self._conn() as conn:
            return [dict(row) for row in conn.execute("SELECT * FROM declined ORDER BY at DESC LIMIT ?", (int(limit),)).fetchall()]

    def declined_clear(self) -> int:
        with self._conn(write=True) as conn:
            return conn.execute("DELETE FROM declined").rowcount

    # -- cards ----------------------------------------------------------------------------------
    def remember_card(self, deal_id: str, channel: str, ts: str, session_key: str = "", asked_by: str = "") -> None:
        """Record where a card lives. ``session_key`` is the conversation it was posted from, which is
        where a later button click sends the agent's writing task; ``asked_by`` is the Slack user it
        was posted for, who may press its buttons. An empty one keeps what is stored."""
        with self._conn(write=True) as conn:
            conn.execute(
                "INSERT INTO cards (channel, ts, deal_id, session_key, asked_by) VALUES (?,?,?,?,?) "
                "ON CONFLICT (channel, ts) DO UPDATE SET deal_id = excluded.deal_id, session_key = "
                "CASE WHEN excluded.session_key != '' THEN excluded.session_key ELSE cards.session_key END, asked_by = "
                "CASE WHEN excluded.asked_by != '' THEN excluded.asked_by ELSE cards.asked_by END",
                (channel, ts, deal_id, session_key, asked_by))

    def card_known(self, channel: str, ts: str) -> bool:
        """Whether a message in Slack (a card, a review, a map) was posted from this file's pipeline."""
        with self._conn() as conn:
            return conn.execute("SELECT 1 FROM cards WHERE channel = ? AND ts = ?", (channel, ts)).fetchone() is not None

    def card_asker(self, channel: str, ts: str) -> str:
        """The Slack user a card, a review or a map was posted for; '' when nobody is on record."""
        with self._conn() as conn:
            row = conn.execute("SELECT asked_by FROM cards WHERE channel = ? AND ts = ?", (channel, ts)).fetchone()
        return row[0] if row else ""

    def card_session(self, channel: str, ts: str) -> str:
        with self._conn() as conn:
            row = conn.execute("SELECT session_key FROM cards WHERE channel = ? AND ts = ?", (channel, ts)).fetchone()
        return row[0] if row else ""

    def cards(self, deal_id: str) -> list:
        with self._conn() as conn:
            return [dict(r) for r in conn.execute("SELECT channel, ts FROM cards WHERE deal_id = ? ORDER BY ts DESC",
                                                  (deal_id,)).fetchall()]

    def forget_card(self, channel: str, ts: str) -> None:
        with self._conn(write=True) as conn:
            conn.execute("DELETE FROM cards WHERE channel = ? AND ts = ?", (channel, ts))

    # -- cache, notes, meta ---------------------------------------------------------------------
    def cache_get(self, key: str, max_age_days: float = 90) -> Optional[Any]:
        with self._conn() as conn:
            row = conn.execute("SELECT at, data FROM cache WHERE key = ?", (key,)).fetchone()
        if not row:
            return None
        age = days_since(row["at"])
        if age is None or age > max_age_days:
            return None
        try:
            return json.loads(row["data"])
        except ValueError:
            return None

    def cache_put(self, key: str, data: Any) -> None:
        with self._conn(write=True) as conn:
            conn.execute("INSERT OR REPLACE INTO cache (key, at, data) VALUES (?,?,?)", (key, now(), json.dumps(data)))

    def note_seen(self, note_id: str) -> bool:
        with self._conn() as conn:
            return conn.execute("SELECT 1 FROM notes_seen WHERE id = ?", (note_id,)).fetchone() is not None

    def mark_note(self, note_id: str, deal_id: str = "") -> None:
        with self._conn(write=True) as conn:
            conn.execute("INSERT OR REPLACE INTO notes_seen (id, at, deal_id) VALUES (?,?,?)", (note_id, now(), deal_id))

    def note_handled(self, ids: list) -> Optional[dict]:
        """The first of these note ids that was filed or skipped, as ``{id, at, deal_id}``; None when none was."""
        ids = [i for i in ids if i]
        if not ids:
            return None
        with self._conn() as conn:
            row = conn.execute("SELECT id, at, deal_id FROM notes_seen WHERE id IN (%s) ORDER BY at LIMIT 1" % ",".join("?" * len(ids)), ids).fetchone()
        return {"id": row[0], "at": row[1], "deal_id": row[2]} if row else None

    def unmark_notes(self, ids: list) -> int:
        """Forget that these notes were filed or skipped, so they wait again. Returns how many marks were removed."""
        ids = [i for i in ids if i]
        if not ids:
            return 0
        with self._conn(write=True) as conn:
            return conn.execute("DELETE FROM notes_seen WHERE id IN (%s)" % ",".join("?" * len(ids)), ids).rowcount

    def notes_handled(self, since: str) -> list:
        """Notes filed or skipped since a time, newest first: ``{id, at, deal_id}``."""
        with self._conn() as conn:
            rows = conn.execute("SELECT id, at, deal_id FROM notes_seen WHERE at >= ? ORDER BY at DESC LIMIT 200", (since,)).fetchall()
        return [{"id": r[0], "at": r[1], "deal_id": r[2]} for r in rows]

    def meta_get(self, key: str, default: str = "") -> str:
        with self._conn() as conn:
            row = conn.execute("SELECT v FROM meta WHERE k = ?", (key,)).fetchone()
        return row[0] if row else default

    def meta_prefix(self, prefix: str) -> dict:
        """Every stored value whose key starts with ``prefix``, keyed by the rest of the key."""
        with self._conn() as conn:
            return {row[0][len(prefix):]: row[1] for row in conn.execute(
                "SELECT k, v FROM meta WHERE substr(k, 1, ?) = ?", (len(prefix), prefix))}

    def meta_set(self, key: str, value: str) -> None:
        with self._conn(write=True) as conn:
            conn.execute("INSERT OR REPLACE INTO meta (k, v) VALUES (?,?)", (key, str(value)))

    def meta_pop(self, key: str) -> str:
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT v FROM meta WHERE k = ?", (key,)).fetchone()
            conn.execute("DELETE FROM meta WHERE k = ?", (key,))
        return row[0] if row else ""

    def bump(self, key: str, by: int = 1) -> int:
        with self._conn(write=True) as conn:
            row = conn.execute("SELECT v FROM meta WHERE k = ?", (key,)).fetchone()
            value = (int(row[0]) if row and str(row[0]).isdigit() else 0) + by
            conn.execute("INSERT OR REPLACE INTO meta (k, v) VALUES (?,?)", (key, str(value)))
        return value

    # -- intakes: lists waiting for someone to approve them -------------------------------------
    @staticmethod
    def _intake(row) -> dict:
        intake = dict(row)
        for key, empty in (("rows", []), ("result", {})):
            try:
                intake[key] = json.loads(intake.get(key) or "null") or empty
            except ValueError:
                intake[key] = empty
        return intake

    def intake_put(self, intake_id: str, source: str, rows: list, origin: str = "list") -> None:
        with self._conn(write=True) as conn:
            conn.execute("INSERT INTO intakes (id, at, source, status, rows, origin) VALUES (?,?,?,?,?,?)",
                         (intake_id, now(), source, "open", json.dumps(rows), origin if origin in ("list", "proposal") else "list"))

    def intake_get(self, intake_id: str) -> Optional[dict]:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM intakes WHERE id = ?", (intake_id,)).fetchone()
        return self._intake(row) if row else None

    def intake_list(self, status: str = "open", limit: int = 10) -> list:
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM intakes WHERE status = ? ORDER BY at DESC, rowid DESC LIMIT ?",
                                (status, int(limit))).fetchall()
        return [self._intake(row) for row in rows]

    def intake_claim(self, intake_id: str) -> bool:
        """Take an open intake for applying. Only one caller ever gets it, so two clicks apply it once. When it was
        taken is kept with it, so a list still being applied can be told from one left behind by a program that
        stopped part-way (``intake_reopen_stale``)."""
        with self._conn(write=True) as conn:
            cur = conn.execute("UPDATE intakes SET status = 'applying', result = ? WHERE id = ? AND status = 'open'",
                               (json.dumps({"applying_since": now()}), intake_id))
        return cur.rowcount == 1

    def intake_progress(self, intake_id: str, rows: list) -> None:
        """A list being applied, part-way: which rows are done so far is kept, and the moment is noted, so a long list
        is never taken for one left behind."""
        with self._conn(write=True) as conn:
            conn.execute("UPDATE intakes SET rows = ?, result = ? WHERE id = ? AND status = 'applying'",
                         (json.dumps(rows), json.dumps({"applying_since": now()}), intake_id))

    def intake_reopen_stale(self, after_seconds: int = 600) -> int:
        """Put back among the waiting lists any that was being applied when the program stopped (a crash, a quit): it
        was left as "being applied" for good, and was in no list anyone could see. One is left behind when nothing
        has been heard of it for ``after_seconds``. The rows it had finished are kept as done."""
        cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(seconds=after_seconds)).strftime("%Y-%m-%dT%H:%M:%SZ")
        reopened = 0
        with self._conn(write=True) as conn:
            for row in conn.execute("SELECT id, result FROM intakes WHERE status = 'applying'").fetchall():
                try:
                    since = str((json.loads(row["result"] or "{}") or {}).get("applying_since") or "")
                except ValueError:
                    since = ""
                if since < cutoff:              # no moment kept at all: taken by a version before this, and long gone
                    conn.execute("UPDATE intakes SET status = 'open', result = '{}' WHERE id = ? AND status = 'applying'", (row["id"],))
                    reopened += 1
        return reopened

    def intake_finish(self, intake_id: str, status: str, result: Optional[dict] = None, rows: Optional[list] = None) -> None:
        with self._conn(write=True) as conn:
            conn.execute("UPDATE intakes SET status = ?, result = ? WHERE id = ?", (status, json.dumps(result or {}), intake_id))
            if rows is not None:
                conn.execute("UPDATE intakes SET rows = ? WHERE id = ?", (json.dumps(rows), intake_id))

    def tally(self, sample_source: str = "") -> dict:
        """How much is in the ledger, for the Setup tab."""
        with self._conn() as conn:
            one = lambda sql, *params: conn.execute(sql, params).fetchone()[0]      # noqa: E731
            return {"open": one("SELECT count(*) FROM deals WHERE status = 'open' AND archived_at = ''"),
                    "won": one("SELECT count(*) FROM deals WHERE status = 'won' AND archived_at = ''"),
                    "lost": one("SELECT count(*) FROM deals WHERE status = 'lost' AND archived_at = ''"),
                    "archived": one("SELECT count(*) FROM deals WHERE archived_at != ''"),
                    "ledger": one("SELECT count(*) FROM ledger"),
                    "samples": one("SELECT count(*) FROM deals WHERE source = ? AND archived_at = ''", sample_source) if sample_source else 0,
                    "activities": one("SELECT count(*) FROM activities"),
                    "from_sweeps": one("SELECT count(*) FROM activities WHERE ref != ''"),
                    "maps": one("SELECT count(*) FROM markets"),
                    "invoices": one("SELECT count(*) FROM invoices WHERE archived_at = ''"),
                    "people": one("SELECT count(*) FROM deal_contacts l JOIN contacts c ON c.id = l.contact_id "
                                  "WHERE l.archived_at = '' AND c.archived_at = ''"),
                    "declined": one("SELECT count(*) FROM declined"),
                    "lists_waiting": one("SELECT count(*) FROM intakes WHERE status = 'open'")}

    # -- CSV ------------------------------------------------------------------------------------
    def export_rows(self, field_keys: Iterable[str] = (), groups: Optional[set] = None) -> tuple:
        """The pipeline as a header and rows. ``groups`` (a set of group keys) narrows it to the records in them."""
        field_keys = list(field_keys)
        header = list(CSV_COLUMNS) + field_keys
        rows = []
        for deal in sorted(self.list(status="all"), key=lambda d: (d["grp"], d["name"])):
            if groups is not None and group_key(deal["grp"]) not in groups:
                continue
            rows.append([deal.get(c, "") for c in CSV_COLUMNS] + [deal["fields"].get(k, "") for k in field_keys])
        return header, rows


_SCIENTIFIC = re.compile(r"[+-]?\d+(?:\.\d+)?[eE][+-]?\d+")


def _number(value: Any) -> float:
    """An amount as someone typed it or as a spreadsheet wrote it, as a number. It reads "$1.2M", "42k" and "48,000";
    amounts written the other way round ("1.234,56", "12,5"), with spaces between the thousands ("1 234,56"), in
    brackets for a minus ("(500)") and in a spreadsheet's short form ("1e5"). What cannot be read is 0.

    A comma or a full stop is the decimal mark when it is the last of the two in the amount, or when it is the only
    one and is followed by one or two digits ("12,5"); followed by three it marks thousands ("12,000"). A lone
    full stop is always the decimal mark ("1.234" is one and a bit, as it has always been read here)."""
    if value in (None, ""):
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    said = str(value).strip()
    if _SCIENTIFIC.fullmatch(said):
        try:
            return float(said)
        except ValueError:
            return 0.0
    minus = said.startswith("(") and said.endswith(")")
    text = re.sub(r"[^0-9.,kKmM-]", "", said)
    mult = 1.0
    if text[-1:] in ("k", "K"):
        mult, text = 1e3, text[:-1]
    elif text[-1:] in ("m", "M"):
        mult, text = 1e6, text[:-1]
    commas, stops = text.count(","), text.count(".")
    if commas and stops:
        if text.rfind(",") > text.rfind("."):               # 1.234,56
            text = text.replace(".", "").replace(",", ".")
        else:                                               # 1,234.56
            text = text.replace(",", "")
    elif commas:
        after = len(text) - text.rfind(",") - 1
        text = text.replace(",", ".") if commas == 1 and after in (1, 2) else text.replace(",", "")     # 12,5 and 12,50; else 12,000
    elif stops > 1:                                         # 1.234.567
        text = text.replace(".", "")
    try:
        number = float(text) * mult
    except ValueError:
        return 0.0
    return -abs(number) if minus else number
