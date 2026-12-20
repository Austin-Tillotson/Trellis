// The demo's announcements: a dozen published posts and one draft, written by managers and the
// admin, and who has read what.
//
// Times are offsets before the seed date, so every run (and Phase 3's nightly reset) has a feed
// that looks current: the newest post a few hours old, the oldest about six weeks.
// `buildAnnouncementRows` turns them into timestamps and checks them; `buildAnnouncementReadRows`
// works out the reads.
//
// Bodies are Markdown, and avoid fixed dates that would go stale after a reset.

/**
 * When something happened, before the seed date: on an earlier day at a fixed Denver time, or a
 * number of hours before 00:00 Denver on the seed day (see `seedAgoTime` in `build.ts`).
 */
export type SeedAgo =
  { daysAgo: number; at: readonly [hour: number, minute: number] } | { hoursAgo: number };

export type SeedAnnouncement = {
  /** Stable handle for the post's ID, and for the reads below. */
  key: string;
  /** The author's employee key. Must be a manager or an admin. */
  author: string;
  title: string;
  /** Markdown. */
  body: string;
  /** When it was published; leave out for a draft. */
  published?: SeedAgo;
  /** When it was pinned (at or after publishing); leave out if it isn't. */
  pinned?: SeedAgo;
  /** The last edit after publishing. */
  edited?: SeedAgo;
  /** A draft's last save. Published posts were last saved when published or edited. */
  saved?: SeedAgo;
  /** When it was first written. Defaults to when it was published (or saved, for a draft). */
  created?: SeedAgo;
};

/**
 * The posts each demo user hasn't opened yet. They have read every other published post, so the
 * unread counts are always Sam 3 (one of them pinned), Jordan 2 and Priya 1.
 */
export const DEMO_UNREAD: Readonly<Record<'sam' | 'jordan' | 'priya', readonly string[]>> = {
  sam: ['holiday-schedule', 'q1-planning', 'expense-tool'],
  jordan: ['q1-planning', 'welcome-design-hires'],
  priya: ['q1-planning'],
};

/**
 * Everyone else has read every post older than this many days (if they worked here by then).
 * For newer posts, a pattern based on the person and the post marks about half as read.
 */
export const READ_EVERYTHING_AFTER_DAYS = 7;

const HOLIDAY_BODY = `The office is closed on company holidays, and they don't come out of your time off. The full list for this year and next is on the [Time off](/time-off) page.

## Before the break

- **Book time off early.** Requests around the holidays fill up fast, so send yours to your manager at least two weeks ahead.
- **Set an out-of-office reply** that says when you're back and who to contact meanwhile.
- **Hand over anything urgent** to someone who's around, and note it in your team's channel.

## Who to contact

| What | Who | How |
| --- | --- | --- |
| Time off questions | People Ops | [people@trellis.dev](mailto:people@trellis.dev) |
| Payroll | Finance | [payroll@trellis.dev](mailto:payroll@trellis.dev) |
| Building access | Facilities | Ask at the front desk |
| Production incidents | On-call engineer | Page through the incident tool |

### Working over a holiday?

If your team needs cover, agree it with your manager first. You'll get a day off in lieu: request it as **Personal** time on the [Time off](/time-off) page and mention the holiday you worked.

Thanks, everyone. Enjoy the break!`;

// Bodies are one string each; Prettier leaves template literals alone.
export const seedAnnouncements: readonly SeedAnnouncement[] = [
  {
    key: 'holiday-schedule',
    author: 'priya',
    title: 'Holiday schedule & office closures',
    body: HOLIDAY_BODY,
    published: { daysAgo: 5, at: [10, 0] },
    pinned: { daysAgo: 5, at: [10, 0] },
    edited: { daysAgo: 4, at: [16, 15] },
  },
  {
    key: 'benefits-enrollment',
    author: 'priya',
    title: 'Benefits enrollment reminder',
    body: `Open enrollment for next year's benefits is open now, and **closes at the end of the month**.

- Review your medical, dental and vision plans; nothing changes unless you choose.
- Check that your dependants and beneficiaries are up to date.
- New this year: a commuter benefit for transit and bike costs.

Questions? Reply to the enrollment email or write to [people@trellis.dev](mailto:people@trellis.dev).`,
    published: { daysAgo: 9, at: [9, 0] },
    pinned: { daysAgo: 9, at: [9, 0] },
  },
  {
    key: 'q1-planning',
    author: 'marcus',
    title: 'Q1 planning kick-off next Monday',
    body: `We start Q1 planning next Monday. Each team lead will share their draft goals by Wednesday, and we'll review them together on Thursday afternoon.

To prepare:

1. Look back at what shipped this quarter and what slipped.
2. List the two or three outcomes your team cares most about.
3. Flag anything that depends on another team, early.

The planning template is in the shared drive under *Planning*.`,
    published: { hoursAgo: 4 },
  },
  {
    key: 'expense-tool',
    author: 'dana',
    title: 'New expense tool launches next week',
    body: `From next week, expenses go through the new expense tool instead of the spreadsheet.

- Snap a photo of the receipt and the tool fills in the amount and date.
- Approvals go to your manager automatically.
- Reimbursements arrive with the next payroll run.

Please submit anything still in the old spreadsheet **by Friday**. A short walkthrough is on the finance wiki page.`,
    published: { hoursAgo: 20 },
  },
  {
    key: 'welcome-design-hires',
    author: 'elena',
    title: 'Welcome our new hires in Design',
    body: `Please give a warm welcome to **Kai Nakamura** and **Inês Duarte**, who are joining the Product Design team this month.

Kai comes from years of agency work on accessible apps, and Inês joins us from a fintech startup in Lisbon. Say hi in the design channel, or find them in the [directory](/employees).`,
    published: { daysAgo: 2, at: [10, 30] },
  },
  {
    key: 'gateway-migration',
    author: 'jordan',
    title: 'Platform team: gateway migration complete',
    body: `The Platform team finished moving every service to the new API gateway.

**What changes for you:** nothing, if you call services through the shared client. Requests are faster, and errors now include a request ID you can search for in the logs.

If you see anything odd, post in the platform channel with the request ID. Thanks to everyone who helped test.`,
    published: { daysAgo: 3, at: [15, 0] },
  },
  {
    key: 'all-hands-recap',
    author: 'helen',
    title: 'All-hands recap: where we are and what’s next',
    body: `Thanks to everyone who joined the all-hands. The short version:

- We grew the customer base again this quarter, with most of it from referrals.
- Engineering cut page load times in half across the app.
- Next up: better reporting for customers, and a smoother onboarding for new teams.

The recording and slides are in the shared drive.`,
    published: { daysAgo: 8, at: [11, 0] },
  },
  {
    key: 'roadmap-update',
    author: 'grace',
    title: 'Product roadmap update',
    body: `The roadmap for the next two quarters is now in the product wiki.

## Highlights

- **Reporting:** saved views and scheduled exports.
- **Onboarding:** a guided setup for new workspaces.
- **Mobile:** read-only access to dashboards.

Leave comments on the roadmap page; we'll go through them in the next product review.`,
    published: { daysAgo: 13, at: [14, 0] },
  },
  {
    key: 'sales-kickoff',
    author: 'carlos',
    title: 'Sales kickoff: save the week',
    body: `Our yearly sales kickoff is coming up in the new year, here in Denver. Expect product sessions, customer stories and plenty of time to meet the team.

Travel details will follow from the events team. If you can't make it in person, every session will be streamed.`,
    published: { daysAgo: 19, at: [9, 30] },
  },
  {
    key: 'on-call-rotation',
    author: 'ravi',
    title: 'New on-call rotation starts next cycle',
    body: `We're moving to a weekly on-call rotation with a primary and a secondary engineer.

- Hand-overs happen on **Monday at 10:00**.
- The secondary takes over if the primary doesn't respond in 15 minutes.
- Swaps are fine; just update the schedule.

The runbook has been updated with the new escalation steps.`,
    published: { daysAgo: 26, at: [13, 0] },
  },
  {
    key: 'design-critique',
    author: 'marta',
    title: 'Open design critiques every Thursday',
    body: `Product Design runs an open critique every Thursday afternoon. Anyone can bring work in progress, or just come and listen.

Bring a screen or two and the question you want answered. We keep it kind, short and specific.`,
    published: { daysAgo: 33, at: [15, 30] },
  },
  {
    key: 'security-training',
    author: 'hannah',
    title: 'Security training due this month',
    body: `The yearly security training is now available. It takes about 30 minutes.

1. Open the training link in your welcome email.
2. Watch the short videos and answer the quiz.
3. You're done once you see the certificate.

Please finish it by the end of the month. Questions go to the security channel.`,
    published: { daysAgo: 40, at: [10, 0] },
  },
  {
    key: 'west-region-wins',
    author: 'rachel',
    title: 'West region: our best quarter yet',
    body: `The West team just closed its best quarter so far. Thank you to everyone in Product and Customer Success who joined calls and turned around demos at short notice.

- Most of the new accounts came from referrals.
- Renewals were up across every segment.

Next quarter we're focusing on onboarding, so new customers get value in their first week.`,
    published: { daysAgo: 200, at: [11, 0] },
  },
  {
    key: 'offsite-draft',
    author: 'jordan',
    title: 'Q1 engineering offsite: save the date',
    body: `We're planning an engineering offsite for early in Q1: two days of planning, talks and some fun.

- Location: TBD (two options in Denver)
- Agenda: to follow
- Travel: covered for remote folks`,
    created: { daysAgo: 1, at: [16, 0] },
    saved: { hoursAgo: 2 },
  },
];
