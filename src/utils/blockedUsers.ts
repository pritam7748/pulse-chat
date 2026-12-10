export function loadBlockedUsers(myUsername: string): string[] {
  try {
    const raw = localStorage.getItem(`pulsechat_blocked_${myUsername}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export function blockUsername(myUsername: string, target: string): string[] {
  const existing = loadBlockedUsers(myUsername);
  if (existing.includes(target)) return existing;
  const next = [...existing, target];
  try {
    localStorage.setItem(`pulsechat_blocked_${myUsername}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function unblockUsername(myUsername: string, target: string): string[] {
  const next = loadBlockedUsers(myUsername).filter((u) => u !== target);
  try {
    localStorage.setItem(`pulsechat_blocked_${myUsername}`, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}
