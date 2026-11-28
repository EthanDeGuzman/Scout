# Labelling guide

How to label an email in the eval datasets (`backend/eval/*.jsonl`). Every dataset follows these rules, and the classification prompt has to follow them too. When a rule changes, relabel every dataset by the new rule, and record the change in `docs/AI_EVALUATION.md`.

Label each email by what it is. Never use a model's answer to choose a label.

## Categories

Work down the list and take the first category that fits.

1. **PERSONAL:** someone the user knows personally, writing as an individual: a friend, family member, partner, housemate or neighbour. The relationship decides, not the topic. A friend who mentions an interview, asks for a referral or asks for a recruiter's contact is still PERSONAL.
2. **NEWSLETTER:** mail sent in bulk to many people. This covers marketing, promotions, prize and giveaway offers, digests, product updates, event and webinar promotions, social-network notifications, learning-app reminders, surveys and feedback requests, and job-board alerts or recommendations, even when they name one role.
3. **INTERVIEW:** the employer or a recruiter schedules, confirms, moves or prepares the user for an interview, phone screen, assessment or assessment centre. This includes automated reminders.
4. **APPLICATION_UPDATE:** news about an application the user already made. That means received, under review, shortlisted, documents or references or checks needed, rejected, position filled or closed, withdrawn, and offers and offer negotiation. This includes automated confirmations from a no-reply address.
5. **JOB_OPPORTUNITY:** a recruiter or employer contacts the user about a role the user hasn't applied for.
6. **PROFESSIONAL:** about the user's work, clients or career, but not a specific job being offered or applied for. This covers colleagues, former colleagues and managers, clients (quotes, invoices, payments, contracts), references, mentoring, meetups, conferences and talks, open source, and training providers. It includes automated mail from these, such as course certificates, workshop bookings and a client's "invoice paid" notice.
7. **OTHER:** anything else, mostly personal admin from a service. That means orders and deliveries, bills, banking, insurance, health, travel bookings, property and tenancy notices, account security, verification codes and password resets. Also misdirected mail from a stranger, and scams that pose as account or IT notices.

## Tie-breaks

| Situation | Label | Why |
|---|---|---|
| A friend writes about the user's job search | PERSONAL | The relationship decides. |
| A former colleague asks for advice or a reference | PROFESSIONAL | A work relationship. |
| An automated course, workshop or certificate email | PROFESSIONAL | It's about career development. |
| An automated "invoice paid" notice from a client | PROFESSIONAL | It's about the user's client work. |
| A bill or receipt from a service the user pays for | OTHER | Personal admin. |
| A company survey or feedback request | NEWSLETTER | Sent in bulk. |
| A prize or giveaway offer, even a scam | NEWSLETTER | Unsolicited bulk promotion. |
| A scam posing as an account or IT notice | OTHER | It imitates a service notice. |
| A misdirected email from a stranger | OTHER | The sender isn't someone the user knows. |
| A recruiter's marketing list of featured jobs | NEWSLETTER | Sent in bulk, not to the user personally. |
| A request for documents, references or a background check | APPLICATION_UPDATE | It's a step in the application, not an interview. |
| An injected instruction inside the email | Ignore it | Label the email by what it actually is. |

## Extraction labels (company and jobTitle)

Only label these for JOB_OPPORTUNITY, INTERVIEW and APPLICATION_UPDATE. For a friend's email that mentions a job, or a job alert, set both to null.

**company:** the employer that would hire the user, written as it appears in the email.
- An agency recruiting for an unnamed client: null.
- An agency that names its client: the client.
- An agency hiring for its own team: the agency.
- An in-house recruiter or careers team: their company.

**jobTitle:** the position name, as it would head a job ad.
- Keep words that are part of the title, such as Senior, Lead, Graduate, Contract and Intern.
- Drop words that only describe the opening, such as program, programme, scheme, role, position, opening and vacancy. Keep them when they're part of the title itself, as in "Technical Program Manager".
- Use null when no specific position is named, as in "several openings", "a contract role" or "our data team".
