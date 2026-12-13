# Should CAALM Use "Managed Agents"? — Research

Dec 12, 2026

## What this is about

Claude has a feature called Managed Agents. Think of it like a robot helper that works on a timer, by itself, with nobody watching — like a chore chart that runs itself every morning. It does its job, then leaves a note for a person to check later. Nobody has to sit and wait for it.

That's different from how CAALM's "Ask CAALM" assistant works now. Ask CAALM is more like asking a friend a question and waiting right there for the answer. You ask, it answers, done — all in one conversation, and it only does things you personally are allowed to do.

This doc looks at three ideas people had for using a timer-robot (a Managed Agent) in CAALM, and says yes or no to each one.

**Not covered here:** how long it would take to build or what it would cost. Just whether the idea makes sense at all.

## The test for "does this make sense as a timer-robot job"

A good job for a timer-robot has three things:
1. Nobody needs to sit and wait for it — it just happens on a schedule, like an alarm clock.
2. When it's done, it leaves something a person can quickly check — like a note or a flag — not something that just goes and does stuff on its own.
3. There's already a pile of "stuff" for it to go through. A robot with nothing to check every morning is pointless.

CAALM's Ask CAALM assistant is built the opposite way on purpose: it only answers one question at a time, right when you ask it, using only your own permissions. That's the right setup for "answer my question." It's the wrong setup for "quietly research a bunch of stuff in the background and leave me a summary," which is what these three ideas are actually asking for.

## Idea 1 — A daily/weekly "here's what's going on" summary about compliance and audit-readiness

**Yes, do it.** CAALM already has a system that sends people scheduled daily/weekly digest emails or notifications. It also already calculates all the audit-readiness numbers. The only thing missing is someone (or something) to turn those numbers into a short, easy summary instead of a boring template. A timer-robot is perfect for exactly that one missing step — everything else is already built.

**How it would actually plug in:**
- It reads the numbers CAALM already calculates about audit-readiness and compliance.
- It writes a short, plain-English summary: what got worse, what got fixed, what's still overdue.
- It drops that summary into the same notification system people already get digests from — nothing about delivery or timing changes.
- The people who already get digest notifications are the ones who'd see it. No new job for anyone.

## Idea 2 — Having it dig through vendor documents and research them

**No, not yet.** Right now, when someone uploads a contract or document, CAALM's AI looks at that one document immediately, right when it's uploaded, for that one person — like someone handing you a paper and you reading it on the spot. That's working fine and it's the right way to do that specific job.

But there's no pile of "documents waiting around to be researched later" for a timer-robot to go through. A timer-robot needs a stack of things to check every time it runs — and that stack doesn't exist yet. Before this could ever make sense, CAALM would need to build that whole waiting-pile system first. That's a much bigger project on its own, separate from the robot idea.

## Idea 3 — Having it help sort IT help-desk tickets by urgency

**Yes, do it.** When someone submits an IT ticket, people already see how urgent it's marked and how old it is — but nothing today actually looks at a brand-new ticket and suggests "hey, this one looks pretty urgent." Humans have to eyeball every ticket themselves. A timer-robot that checks new tickets and suggests a priority — just a suggestion, not an automatic decision — is exactly the kind of job it's good at.

**How it would actually plug in:**
- It reads new tickets that haven't been assigned yet, using the same info people already see (how urgent, how old, which category).
- It adds a new "suggested priority" note next to the ticket — it does NOT change who the ticket is assigned to or override anything a person decided.
- Whoever already handles the ticket queue sees that suggestion as a helpful hint, not something that happens automatically without them.

## The short version

| Idea | Verdict |
| --- | --- |
| Daily/weekly compliance summary | **Yes** — almost everything needed already exists |
| Digging through vendor documents | **No, not yet** — there's no pile of documents for it to check |
| Suggesting IT ticket urgency | **Yes** — just needs one new suggestion added, nothing taken away from people |
