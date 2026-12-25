import type { AnalyticsData } from "../employer/EmployerAnalytics";

export const analyticsFixture: AnalyticsData = {
  generatedAt: "2026-12-30T12:00:00Z", start: "2026-11-30T17:30:00Z", end: "2026-12-30T12:00:00Z", timeZone: "Asia/Yangon", days: 30,
  applicationDataAvailable: true,
  internships: [{ id: 30, title: "Web Developer Intern" }, { id: 31, title: "Design Intern" }],
  summary: { total: 8, awaiting: 3, selected: 2, rejected: 3, active: 1 },
  rows: [
    { id: 30, title: "Web Developer Intern", location: "Yangon", workType: "ONSITE", deadline: "2027-01-12T12:00:00Z", displayStatus: "APPROVED", active: true, canReview: true, total: 6, awaiting: 2, selected: 2, rejected: 2 },
    { id: 31, title: "Design Intern", location: null, workType: "REMOTE", deadline: "2026-12-20T12:00:00Z", displayStatus: "CLOSED", active: false, canReview: true, total: 2, awaiting: 1, selected: 0, rejected: 1 },
  ],
  trend: Array.from({ length: 30 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, count: i === 29 ? 8 : 0 })),
};
