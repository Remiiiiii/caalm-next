---
title: "Ask CAALM shows an error message"
description: "What each Ask CAALM error means and what to try next."
section: ask-caalm
audience: "Everyone with Ask CAALM, Admins"
---

Find the message you’re seeing in the table, then follow the fix. Most errors clear up on their own or with one change from an admin.

## Messages and fixes

| Message | What it means | What to do |
|---|---|---|
| Rate limit exceeded. Try again later. | You’ve sent 40 messages in the last hour, the limit for each person. | Wait for the hour to roll over, then send again. |
| Permission denied. ai.chat is required. | Your role doesn’t include Ask CAALM. | Ask an admin to add the ai.chat permission to your role. |
| Organization not found | Your account isn’t linked to an organization yet. | Ask an admin to check your invite and organization membership. |
| This conversation is closed. Start a new chat to continue. | Starting a new chat closes your older ones. You can read them but not reply. | Start a new chat. Paste in any detail it needs from the old one. |
| Action expired or not found | You pressed Confirm on a card that was more than 10 minutes old. | Ask again. Ask CAALM shows a fresh card. |
| I couldn’t complete that request. Please try again. | Something failed while Ask CAALM was working on your request. | Send the message again. If it fails twice, open a ticket. |
| Could not load chat history. Please try again. | Your past chats didn’t load. | Refresh the page. |

For permission names and what each one unlocks, see [Permissions catalog](/docs/reference/permissions-catalog).

## If the error keeps coming back

Open a ticket from **Get help** and include:

- The exact message you saw
- About when it happened
- What you asked Ask CAALM to do

> [!TIP]
> If Ask CAALM is missing from the top bar entirely, you don’t have `ai.chat`. Ask an admin to add it to your role.

## Related articles

- [Ask CAALM says it created a task or event, but I can’t find it](/docs/ask-caalm/missing-actions)
- [Ask CAALM forgot something I told it earlier in the chat](/docs/ask-caalm/forgets-context)
- [Permission denied / locked items](/docs/troubleshooting/permission-denied)
