const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:(Z)|([+-])(\d{2})(?::(\d{2}))?)$/;

export const toMicroseconds = (text: string): number | undefined => {
  const match = TIMESTAMP_PATTERN.exec(text);

  if (!match) {
    return undefined;
  }

  const [, year, month, day, hour, minute, second, fraction = "", utc, sign, offsetHour = "0", offsetMinute = "0"] = match;

  if (Number(offsetHour) > 23 || Number(offsetMinute) > 59) {
    return undefined;
  }

  const wallClock = new Date(0);
  wallClock.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  wallClock.setUTCHours(Number(hour), Number(minute), Number(second), 0);
  const wallClockText = `${year}-${month}-${day}T${hour}:${minute}:${second}`;

  if (!wallClock.toISOString().startsWith(wallClockText)) {
    return undefined;
  }

  const offsetSign = sign === "-" ? -1 : 1;
  const offsetMinutes = utc === undefined ? offsetSign * (Number(offsetHour) * 60 + Number(offsetMinute)) : 0;

  return (wallClock.getTime() - offsetMinutes * 60000) * 1000 + Number(fraction.padEnd(6, "0"));
};
