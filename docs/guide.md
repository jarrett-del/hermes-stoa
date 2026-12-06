# Using Stoa

How the desk works day to day: first by talking to it, in a chat and in Slack, which is all it
needs; then the page, for when you want to look. To get it installed, see [Setting up Stoa](setup.md).
For everything in the plugin, tool by tool, see [the reference](reference.md); for what it does
not do yet, [the limits](limits.md).

**On this page:** [Any pipeline](#any-pipeline-and-two-worked-examples) ·
[In a Hermes chat](#in-a-hermes-chat) · [In Slack](#in-slack) · [The page](#the-page) ·
[Today](#today) · [Pipeline](#pipeline) · [A record's page](#a-records-page) · [GTM](#gtm) ·
[Cash](#cash) · [Insights](#insights) · [The Directory](#the-directory-and-the-table) ·
[Setup](#setup) · [Talking to the desk on the page](#talking-to-the-desk)

## Any pipeline, and two worked examples

A pipeline has one of three shapes, named for how the work moves:

| | Close deals | Fill roles | Generate leads |
|---|---|---|---|
| **For** | B2B and SaaS sales, agency and consulting new business, partnerships, fundraising | Contingency and contract recruiting, retained and executive search | Outbound and SDR agencies, fractional sales leaders working for clients, appointment setting |
| **A record is** | a deal with a person at a company | a candidate in a search, for a client | a lead in a campaign, for a client |
| **Billed** | when a deal is won, or monthly on the account | on placement, or monthly on the client | monthly on the client; a lead is never invoiced |

The first time you open the page you pick one, then set its stages in your own words: rename them,
put them in your order, add or take away (two to seven), and say what a win and a loss are called.
Not sure? Describe your business and Hermes sets the stages for you.

![The first time you open the desk](welcome.jpg)

**Setup → Edit stages** changes them later, and **+ Pipeline** opens another pipeline the same
way: contract work beside contingency, your own sales beside the leads you find for clients. One
desk holds up to six, and two pipelines of the same shape can each have their own stages.

Underneath, each shape runs on a playbook (`b2b-sales`, `recruiting`, `client-leads`; `agency` and
`partnerships` still ship for desks that use them), and a pipeline whose stages you changed gets
its own copy. Hermes can write a whole playbook from a short conversation when you want more than
stages.

The sample data shows two businesses at a realistic size. Everything in it is made up.

| | A recruiting agency | A B2B software company selling a fraud prevention tool |
|---|---|---|
| **Tour it** | `hermes stoa demo recruiting` | `hermes stoa demo saas` |
| **A record is** | a candidate in a client's search | a deal with a buyer at an account |
| **Stages** | Sourced → Contacted → Screened → Submitted → Client interview → Offer → Placed | Lead → Qualified → Discovery → Proposal → Negotiation → Closed won |
| **On the desk** | 24 open candidates across 8 searches, **$401k** in play (each search's fee counted once), plus 3 placed and 5 passed | 28 open deals, **$2.5M**, plus 4 won and 6 lost |
| **Its market map** | A candidate map for one search: 12 people in three pools, each with their own fit and reason to move, and adding one makes them a candidate in that search | Fintechs and marketplaces exposed to payment fraud: 14 companies, what each uses today, and who to call first |

A tour never touches your own desk. The sample data lives in a file of its own, with its own
playbook; every surface says it is sample data while it is on show; lookups are off and scheduled
jobs wait. **Leave the tour** on the page, or `hermes stoa demo --leave`, brings your desk back
exactly as it was and throws the sample file away.

The recruiting agency:

![The recruiting example: 24 open candidates across eight searches](pipeline-recruiting.jpg)

The company selling a fraud prevention tool:

![The software example: $2.5M of open pipeline](pipeline.jpg)

## In a Hermes chat

The desk is kept by talking to it. Say what happened (*"I spoke to Marcus, follow up Thursday"*),
ask what you want to know, or send a list, in any chat with Hermes: the Desktop app, the Webapp,
Telegram, a terminal. Nothing below needs the page open.

Stoa sits beside any conversation in the Desktop app and the Webapp.

- **A pane beside the chat.** What needs you today, every stage, the first calls from your map.
  Tell Hermes *"I spoke to Marcus, follow up Thursday"* and the pane redraws as the agent saves
  it. While the Stoa page is open the pane does not repeat it: it shows what is coming up this
  week and what has just changed.
- **Drawn in the conversation.** Ask *"show me Dana"* and the reply contains the live card, with
  its buttons, not a description of it. *"Show me the market map"* draws the map the same way.
  *"What needs me today?"* draws the day, with **Done**, **Draft** and **Snooze** on each row.
  *"How's our win rate?"* draws the report, with a period picker and the records behind each bar.
  A report Hermes makes for you arrives with **Keep it** and **Discard**.
- **A click saves, then Hermes writes.** Press **Draft follow-up** or the stage button on a
  record. The change is saved at once, one line goes into the open chat as if you had typed it,
  and the draft comes back in the conversation.
- **Everywhere else,** `/gtm` gives the board, today, cash, the brief, a map or one record as
  text: the terminal, Telegram, the phone app. `/gtm quiet`, `/gtm week` and `/gtm report` answer
  who has gone quiet, what moved this week and each pipeline by stage, for every pipeline at
  once, with no model.

## In Slack

A card in Slack (shown here as the text version every other surface gets):

```
Dana Whitfield · Kestrel Labs
▰▰▰▱▱▱  Screened · 3 of 6
Search: Staff Backend · Northwind
Fee: $42k
Current title: Senior Backend Engineer
Comp expectation: $210k base
Next: Send submission note to Northwind (due 2026-11-10)

[ Submit to client ]  [ Draft follow-up ]  [ Enrich ]  [ Passed… ▾ ]  [ ⋯ ]
```

Press **Submit to client** and three things happen, in this order:

1. The record moves to *Submitted* and the activity log records who clicked. Instant, in SQLite.
2. The card redraws itself, in every channel it was posted to.
3. Hermes gets a turn in the card's thread with the playbook's instruction for that stage
   (*"Draft the submission note to the client: three bullet points on fit, comp and
   availability, and one honest risk"*) and replies with the draft.

Two people clicking the same button at once move the stage once, not twice: the check and the
change are one database transaction, so it holds across Slack, the page and the agent.

`!gtm` shows the board (Slack keeps the slash for its own commands), and `!gtm Dana Whitfield` or
`!gtm map` posts the card or the map itself, buttons included.

## The page

Everything on the page is drawn from the same records Hermes works on, and anything you can
press there you can also say. It is for when you want to look.

**Stoa** in the sidebar of the Hermes Desktop app and the Webapp opens it. Down its side: the
desk's name and what is in play, then five places (**Today**, **Pipeline**, **GTM**, **Cash**
and **Insights**), a **Directory** of every account, deal and person, what you pinned and opened
lately, and **Setup**. At the foot of every place, a box to
[talk to the desk](#talking-to-the-desk).

**Search.** One search box for the whole desk is at the top of every place. Press **/** anywhere
on the page, or choose *Stoa: search the desk* from Hermes's own palette, and type a name, a
company, an email or a few words from a note. It looks through every pipeline at once: the
records, the other people on them, the searches or accounts, the companies and clients, the
market maps and everyone on them, the motions, the assets, the reports, and what was written on a
record. The words can come in any order, and capitals and accents do not matter. Return opens a
result where it lives. No model is asked, so it answers as you type.

Every colour comes from the app's own theme, so the page looks like part of Hermes in whatever
theme you run.

### Today

What needs you, in four groups: **Decide** (what is waiting for your approval), **Follow up**
(next steps overdue and due today), **Money** (invoices gone late, wins nobody has billed) and
**Check in** (records gone quiet). The line at the top says what there is and about how long it
will take. Closed, a group is one line that says how many and who; open, each row has one move.
What is coming up this week sits beside them.

![Today: what there is to decide, follow up, bill and check in on, with what is coming up beside it](today.jpg)

**Approvals.** Whatever Hermes suggests on its own waits under **Decide**, one row each: what
would change, and what it rests on. Approving writes it. Declining leaves the desk as it is, and
the same suggestion is not made again. A list you were sent is reviewed there too, as a whole.

![Waiting for your approval: a stage to move, a next step to change and a person to add](approvals.jpg)

**Activity**, beside Briefing, is the log: every change on the desk, who made it (you, Hermes or
a button in Slack), and **Undo** for the last change on each record. Every change records what it
replaced, so anything can be taken back.

### Pipeline

**The head.** The pipeline in one line: how many are open, what they are worth, what is due, what
has gone quiet and what has been won. Under it, each stage with its value and its count. Beside
the name is the picker for its searches, accounts or projects.

**The board.** One column a stage. Drag a card to another column to move it. Narrow the board by
any text, by owner, by search or account, to what is due or what has gone quiet. What has been
won is a strip at the end; press it to open.

![The pipeline for the software example: its figures at the head, each stage's share, and the board](pipeline.jpg)

**A card** says who it is, the amount, what happens next, what it belongs to, and one thing about
how it stands: when the step is due, or in a tag of its own colour that it is overdue, due today
or has gone quiet. Rest the pointer on a card and a panel opens beside it: whose it is, how long
it has been in its stage, the next step, the people, the notes and the last things logged.

**Velocity** shows how long records have sat in their stages. **Table** shows the same records as
rows (see [The Directory](#the-directory-and-the-table)).

**More than one pipeline.** A desk holds up to six, and **+** at the head of the page adds a
record or a pipeline. A **lead pipeline** hands over: when a lead is closed at its last stage, a
deal opens in the deal pipeline you chose, named for the company, with the lead as a person on
it, the lead's notes and where it came from. A second lead at a company that already has an open
deal there joins that deal. Both records say where the other is.

**Clients, and billing by the month.** Where a search or a campaign is done *for* a client
(recruiting, lead searches), **Clients** lists them, and a client's page shows its searches, the
candidates in them, who is on their side, and how it is billed. Contract hours or a retainer are
set up there; each month that ends is then waiting on **Today** to record as an invoice with the
real hours, or to skip.

![The recruiting example: candidates across seven stages, with the search picker at the head](pipeline-recruiting.jpg)

### A record's page

Press a record anywhere and it opens beside what you were looking at. **Full page** gives it the
whole place, laid out the way a CRM is read.

![One record's page: stages across the top, the next step and its moves, details, notes, people and the log](record.jpg)

- **Across the top:** its name, its company, its value and owner, and the stages as one bar.
  Press a stage to move it there.
- **The next step**, with the moves for it: **Complete**, **Draft follow-up**, **Call Mode**,
  advance it, **Snooze** it, or close it as lost with a reason.
- **Details** on the left: every fact, the empty ones shown so you can see what is not known yet.
  **Edit** changes any of them, the playbook's own included.
- **Notes**, **People** and the **Log** beside them. A record has its own person and can carry
  the others around it: the buyer's boss, finance, a hiring manager. Their email and calls are
  then filed on that record too. A line at the top of the Log records a call, an email, a meeting
  or a note, and **Take back the last change** undoes the last one.
- **Motions** it is on, and the account or search it belongs to.

**Call Mode** keeps the record in front of you during a call, with a place for notes, and saves
the wrap-up (what was said, the next step, a stage move) as one change.

**After the win.** A won record moves along the delivery lane your playbook names (Onboarding →
Live, say). Until it reaches the last of those stages it keeps a next step that comes due like
any other.

### GTM

How you sell, in three views: **Maps**, **Motions** and **Assets**. The pin at the right sets the
one the place opens on. On a recruiting desk the place is called **Sourcing**, and a map's dots
are candidates.

**Maps.** Ask Hermes to map a market (*"We sell a fraud prevention tool to fintechs and
marketplaces. Who should we go after?"*) and the map appears here when it is saved. Its head is
one row of controls (the map's own menu, **Research:**, **Map facts**, the downloads) and its
numbers. **Strategy & notes** opens the map read back in three columns:

- **Where we play.** The map's brief (what you sell and who to, printed on the map when it is
  shared), your internal notes (never printed or sent; Hermes works from them and is told not to
  quote them), and each segment with how many to call now and its fit.
- **How we win.** What the map means, who you would be replacing, and the motions aimed at it.
- **What has to be true.** Each requirement and what share of the companies show it.

![A map read back: its numbers, then where we play, how we win, and what has to be true](gtm-map.jpg)

The map itself is a dial. Each slice is a segment (or, under **Held by**, what the companies use
today), and the nearer the centre, the sooner to call: **Call now**, **Line up**, **Watch**. A
mark's colour is fit, a solid mark is in the pipeline, a ring is a reason to call, a dashed mark
is new since you last looked. **Who to call first** is listed beside it, with the reason for each.

- **Open one.** Click a company and its panel opens beside the map: why it fits, each requirement
  with its evidence, the facts, the buyer and the source.
- **Pick several.** Shift-click or drag across the dial. Then add them to the pipeline or to a
  motion, have Hermes draft outreach, find more like them, or dismiss them.
- **Grow it.** **+ Grow** under a segment, **More like these** on what you picked, or **+ A
  neighbouring segment**.
- **Adjust it.** Under **What matters**, set each requirement to Off, Nice, Matters or Must and
  fit is worked out again from your weights.
- **See it another way.** **Landscape**, **Proof** and **Fit × Signal** lay the same companies
  out differently, and the quick filters above light up the ones they describe.

![Three companies picked on the dial, and what can be done with them](gtm-picked.jpg)

**Managing your maps.** The map's name is a menu: switch maps, start a new one, rename, archive
(out of every list, Hermes's included, with everything on it kept) or delete. **Research:** is
the model Hermes researches maps with, in a conversation of its own. **Map facts** shows how
complete the map is, where it came from, what Hermes's work on it has cost, and the limits you
set. **Download page** saves the map as one web page; **Download a copy to share** leaves out
buyers' names and your pipeline.

**Adding a company to the pipeline.** On a pipeline of deals the new record is named for the
company, with the buyer as a person on it. On a pipeline of roles or leads the record is the
person. A company that already has an open record is filled in from the map (the buyer, the
evidence) and not added a second time.

**Motions.** The plays that carry the go-to-market, grouped by where they stand: running,
planned, ideas and finished. **+ New motion** takes a name, a kind (outbound, event, ads,
content, partnership, referral, community), the map and segments it is for, dates, a budget
and words to watch for. **Suggest motions** has Hermes read the map and propose some as ideas.

![Motions: one running with its figures, one planned and one idea, with totals across them](motions.jpg)

**Who a motion is run on** is its list. Pick companies on the map and press **Add to motion**:
each is added to the pipeline as a lead (in your lead pipeline, if you have one) and put on the
list. On the motion's page, add a record from any pipeline by name, or a new lead found
elsewhere. Each on the list is added, reached, replied or meeting: a call or email logged on it
counts as reached, and a meeting as a meeting, without anyone saying so.

Stoa credits a motion by itself, across every pipeline, and gives the reason each time: one the
list brought into the pipeline was sourced by it, and one that was already in a pipeline was
influenced; a record off the list whose source or notes mention the motion counts too. A deal
handed over from a credited lead is credited too, and the two count once. Open a motion to
confirm a record, set one aside, and log what it spent, reached, and the responses and meetings
it got.

**Assets.** The pitch deck, one-pagers, case studies and pricing, each a file kept with the desk
or a link to where it lives, and the links worth having to hand. Hermes reads the list, so what
it drafts points at the real thing; it never reads or sends a file.

### Cash

The other half of lead to cash: what was won and collected this month, what is invoiced and not
yet paid, what is overdue, and what was won and never invoiced. Beneath, what the open pipeline
is likely to bring in, weighted by stage; **Delivery**, where each won piece of work stands; and
**Invoices**, every open one with a way to mark it paid.

![Cash: what was won and collected, what is owed, overdue and never billed, and what is likely to come in month by month](cash.jpg)

A record holds its own invoices: the amount, the number, when it is due, what has come in. Stoa
does not send invoices or take payments. It keeps the account, so it can tell you what is late
and what you forgot to bill.

### Insights

The desk added up, counted by Stoa from your records with no model involved. **Summary** reads
the desk back in a few lines, shows how busy the last fortnight was, and lays out the reports you
keep there, each with one sentence on what its figures say. The period and **Against the …
before** apply to every report that has a period.

![Insights: the desk read back, then reports counted from its own records](insights.jpg)

**Open** a report to see it large: press a bar and the records behind it are listed. **Reports**
lists them all. **+ New report** makes one from a few choices, on the page. Or type what you want
into **Ask for a report** (*"win rate by owner this quarter"*) and Hermes saves it as a draft for
you to keep or discard. [The reference](reference.md#reports) lists every report and what each
figure rests on.

### The Directory, and the Table

Everything the desk keeps, as rows. The **Directory** has three lists: **Accounts** (every
company with a record, and every company on a market map), **Deals** (every record, open, won or
lost; on a recruiting desk, **Candidates**) and **People** (each person once, however many
records they are on). **Table**, under Pipeline, is the same table for one pipeline.

![The records as a table: every deal as a row, with views, filters, grouping and a choice of columns](table.jpg)

- **Look.** Search it, filter it, press a heading to sort, group the rows under a heading for
  each value, and choose the columns.
- **Keep a view.** A handful come with it, and **Save as a view** keeps the filters, sort and
  columns in front of you as one of your own.
- **Change a cell where it is.** Press an owner, a deal size, a next step and its date, a stage, a
  person's title or email. Each change is logged on its record with **Undo** offered, as if made
  on the record's own page.
- **Change many at once.** Tick rows and a bar offers the same change for all of them.
- **Take it with you.** **Copy emails** and **Export CSV** take the ticked rows, or every row
  shown when none is.

### Setup

One short list. **The two it needs**: say what the desk is for, and put your first record on it.
**Make it do more**, each optional: keys for company search and enrichment, your call notes,
Slack, and the scheduled jobs. Under **Your desk**: the name on the page, the rules in force,
your data with a CSV export, and a cheat sheet of things to say, press and type.
[Setting up Stoa](setup.md) walks through it.

![Setup: the two steps a desk needs, then the optional ones, each opening onto the way to do it](setup.jpg)

**Your name on it.** Type your business name and it is drawn in dots at the head of the page, lit
the way the stoa is.

## Talking to the desk

A box at the foot of every place takes the same sentences a chat does: *"Add Nadia Rahim from
Larkspur to the Northwind search"*, *"what needs me today?"*. The conversation opens above the box
and the page redraws behind it.

- **Its own conversation.** The page keeps one for this, called **Stoa desk**, listed in the
  sidebar like any other. **New conversation** starts a fresh one when it has grown long: the
  desk itself keeps everything, so nothing is lost. **Hide** (or Esc) folds it away.
- **Pick the model.** Under the box is the model the conversation runs on. Press it and Hermes's
  own model menu opens: search, your favourites, a custom model by name, and how hard to think.
  Map research has a model of its own, under GTM.
- **Hand it a file.** Drop a CSV anywhere on the page and the desk reads it itself and shows the
  review, with no model in between, whatever the headers are called. Anything else you drop or
  attach (a PDF, a Word file, a picture; several at once if you like) goes to Hermes with your
  next message: *"here is the signed order form, update Northwind"*.
- **Say it.** The microphone dictates into the box where the browser has speech recognition.
- **Sentences, not commands.** A line that starts with `/` (such as `/blueprint`) is run by the
  app's own chat box, so the page opens a new chat with it typed and leaves it for you to send.

![A list waiting for review: what each row would add or change](intake.jpg)
