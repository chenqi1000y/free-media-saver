// 每日免费额度与会员状态（纯函数，可单元测试）。
// 规则：免费用户每天可保存 10 次（下载/录播保存各计 1 次，批量按文件数计）；
// 会员（premiumUntil 未过期）不限次数。计数存 chrome.storage.local，跨天自动重置。
export const FREE_DAILY_LIMIT = 10;
export const PRICE_YUAN_MONTH = 29.9;

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isPremium(license, now = Date.now()) {
  return Boolean(license?.premiumUntil && license.premiumUntil > now);
}

// state: { date, count }；返回归一化后的状态（跨天清零）
export function normalizeState(state, date = new Date()) {
  const today = todayKey(date);
  if (!state || state.date !== today) return { date: today, count: 0 };
  return { date: today, count: Math.max(0, state.count | 0) };
}

export function remaining(state, license, date = new Date()) {
  if (isPremium(license, date.getTime())) return Infinity;
  return Math.max(0, FREE_DAILY_LIMIT - normalizeState(state, date).count);
}

export function canUse(state, license, cost = 1, date = new Date()) {
  return remaining(state, license, date) >= cost;
}

export function recordUse(state, cost = 1, date = new Date()) {
  const s = normalizeState(state, date);
  return { date: s.date, count: s.count + cost };
}

// 激活码本地占位校验：格式 FMS-XXXX-XXXX-XXXX，末段为前两段的校验和。
// 注意：这只是无后端时的占位实现，可被绕过；正式收费必须接服务端验单
// （见 docs/09-收费与激活方案.md），在 config 中填 LICENSE_API_URL 后走服务端。
export function checkActivationCode(code) {
  const m = String(code || '').trim().toUpperCase().match(/^FMS-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
  if (!m) return false;
  const body = m[1] + m[2];
  let sum = 0;
  for (const ch of body) sum = (sum * 31 + ch.charCodeAt(0)) % 1679616; // 36^4
  const expect = sum.toString(36).toUpperCase().padStart(4, '0');
  return expect === m[3];
}

export function makeActivationCode(seed) {
  const body = String(seed).toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(8, 'X').slice(0, 8);
  let sum = 0;
  for (const ch of body) sum = (sum * 31 + ch.charCodeAt(0)) % 1679616;
  const tail = sum.toString(36).toUpperCase().padStart(4, '0');
  return `FMS-${body.slice(0, 4)}-${body.slice(4)}-${tail}`;
}
