---
title: "Ask CAALM can’t find a contract, license or record I know exists"
description: "It can only see what your role and permissions allow."
section: ask-caalm
audience: "Everyone with Ask CAALM, Admins"
---

Ask CAALM searches with your access, not more. If you can’t open a record in CAALM yourself, Ask CAALM can’t see it either. When that happens, it answers from what it can see, and the answer may be incomplete or say the record doesn’t exist.

## Check these in order

1. **Can you open it yourself?** Search for the record in the app. If you can’t find it there either, follow [I can’t see a contract or license](/docs/troubleshooting/missing-records).
2. **Do you have the right permission?** Opening Ask CAALM needs `ai.chat`. Reading contracts still needs `contracts.view`, licenses need `licenses.view`, and so on. See [Permissions catalog](/docs/reference/permissions-catalog).
3. **Is it in your division?** Managers usually see only their division’s records. Ask CAALM follows the same scope.
4. **Did you name it clearly?** Ask CAALM looks at a limited number of search matches at a time. Use a distinctive name, a counterparty, or a contract or license number, such as “the Acme MSA” or “license 4471.”

> [!TIP]
> Ask “Can you see the Acme MSA?” before asking about its terms. If it can’t, you’ll know it’s an access issue and not a wrong answer.

## For admins

- Confirm the record exists and isn’t archived or deleted.
- Check which division it was filed under.
- Check that the person’s role has the view permission for that record type.

## Related articles

- [I can’t see a contract or license](/docs/troubleshooting/missing-records)
- [Permissions (not role shortcuts)](/docs/concepts/permissions)
- [Ask CAALM gave a wrong or misleading answer. What’s going on?](/docs/ask-caalm/wrong-answers)
