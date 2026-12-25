export function generateTimeSlots(
  startTime: string,
  endTime: string,
  slotDurationMinutes = 30,
  breakStart?: string,
  breakEnd?: string
): string[] {
  const toMins = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };

  let current = toMins(startTime);
  const end = toMins(endTime);
  const bStart = breakStart ? toMins(breakStart) : null;
  const bEnd = breakEnd ? toMins(breakEnd) : null;
  const slots: string[] = [];

  while (current + slotDurationMinutes <= end) {
    const inBreak =
      bStart !== null && bEnd !== null && current >= bStart && current < bEnd;
    if (!inBreak) {
      const hh = String(Math.floor(current / 60)).padStart(2, '0');
      const mm = String(current % 60).padStart(2, '0');
      slots.push(`${hh}:${mm}`);
    }
    current += slotDurationMinutes;
  }

  return slots;
}
