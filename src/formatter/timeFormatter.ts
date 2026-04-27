const MONTH_ABBREVS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatPublishTime(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffHours < 24) {
    if (diffHours <= 0) {
      return "0 hours ago";
    }
    return `${diffHours} hours ago`;
  }

  const month = MONTH_ABBREVS[date.getMonth()];
  const day = date.getDate();
  return `${month} ${day}`;
}
