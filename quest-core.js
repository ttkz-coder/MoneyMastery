// Money Mastery quests: every number on the "ภารกิจ" page is worked out here from the saved transactions.
// Pure functions only (no DOM, no storage) so `node --test` can check them.

const DAY = 86400000;
const JARS = ['Saving', 'Investment', 'FreeCashFlow'];
const parsed = new Map();
export const parseDate = value => {
    const key = String(value ?? '').replace(' ', 'T');
    if (!parsed.has(key)) {
        const d = new Date(key.includes('T') ? key : key + 'T12:00:00');
        parsed.set(key, isNaN(d) ? null : d);
    }
    return parsed.get(key);
};
// Whole local days since 1970, so daylight saving and times of day never shift a count.
export const dayNumber = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
const fromDayNumber = n => { const d = new Date(n * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
const weekNumber = n => Math.floor((n + 3) / 7); // 1970-01-01 was a Thursday; weeks start on Monday
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isJar = t => JARS.includes(t.Type);
const isDeposit = t => isJar(t) && !t.IsDeduct;
const signed = t => (t.IsDeduct ? -1 : 1) * (Number(t.Amount) || 0);
const sum = (rows, f = t => Number(t.Amount) || 0) => rows.reduce((s, t) => s + f(t), 0);

// Entries up to and including today, oldest first, each paired with its day number.
const upTo = (transactions, today) => {
    const last = dayNumber(today);
    return transactions.map(t => ({ t, date: parseDate(t.Date) })).filter(r => r.date).map(r => ({ ...r, day: dayNumber(r.date) }))
        .filter(r => r.day <= last).sort((a, b) => a.day - b.day);
};

/* ── Freedom days: how long the money put away would last with no income ── */
const SPEND_WINDOW = 90, MIN_SAMPLE = 14;
export const freedom = (transactions, today) => {
    const rows = upTo(transactions, today), now = dayNumber(today);
    const wealth = sum(rows.map(r => r.t).filter(isJar), signed);
    const from = rows.length ? Math.max(rows[0].day, now - SPEND_WINDOW + 1) : now + 1;
    const sampleDays = now - from + 1;
    const spent = sum(rows.filter(r => r.t.Type === 'Expense' && r.day >= from).map(r => r.t));
    const dailySpend = sampleDays >= MIN_SAMPLE && spent > 0 ? spent / sampleDays : null;
    return { wealth, sampleDays, dailySpend, days: dailySpend ? Math.max(0, wealth / dailySpend) : null };
};

export const LEVELS = [
    { days: 0, name: 'มือใหม่หัดเก็บ', icon: 'savingSprout' },
    { days: 7, name: 'นักหยอดกระปุก', icon: 'pig' },
    { days: 30, name: 'รอดได้หนึ่งเดือน', icon: 'coin' },
    { days: 90, name: 'เบาะหนาสามเดือน', icon: 'lifebuoy' },
    { days: 180, name: 'เกราะครึ่งปี', icon: 'reserveShield' },
    { days: 365, name: 'ลาออกได้หนึ่งปี', icon: 'moneybag' },
    { days: 1095, name: 'อิสระสามปี', icon: 'plane' },
    { days: 1825, name: 'อิสระห้าปี', icon: 'house' },
    { days: 3650, name: 'อิสระสิบปี', icon: 'gem' },
    { days: 9125, name: 'เกษียณได้แล้วมั้ง', icon: 'lotus' }
];
export const levelFor = days => {
    const d = Math.max(0, days || 0), index = LEVELS.findLastIndex(l => d >= l.days);
    const level = LEVELS[index], next = LEVELS[index + 1] || null;
    return { index, level, next, progress: next ? (d - level.days) / (next.days - level.days) : 1 };
};

/* ── Streaks ── */
// Longest run of consecutive numbers, and the run that ends at `end`.
const runs = (numbers, end) => {
    const set = new Set(numbers);
    let best = 0, current = 0;
    for (const n of set) if (!set.has(n - 1)) { let k = 1; while (set.has(n + k)) k++; best = Math.max(best, k); }
    while (set.has(end - current)) current++;
    return { best, current };
};
export const weekStreak = (transactions, today, shown = 12) => {
    const now = weekNumber(dayNumber(today));
    const saved = new Set(upTo(transactions, today).filter(r => isDeposit(r.t)).map(r => weekNumber(r.day)));
    const savedThisWeek = saved.has(now);
    // The running week only breaks a streak once it is over.
    const { best, current } = runs(saved, savedThisWeek ? now : now - 1);
    const weeks = Array.from({ length: shown }, (_, i) => { const w = now - shown + 1 + i; return { start: fromDayNumber(w * 7 - 3), saved: saved.has(w) }; });
    return { current, best, savedThisWeek, weeks, daysLeft: (now + 1) * 7 - 3 - dayNumber(today) };
};

const cycleAt = (rangeFor, anchor, today) => {
    const { startDate, endDate } = rangeFor(anchor), start = dayNumber(startDate), end = dayNumber(endDate), now = dayNumber(today);
    return { start, end, startDate, endDate, started: now >= start, ended: now >= end };
};
const shiftMonth = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
// First of the month that names the billing cycle containing `today`.
export const runningAnchor = (rangeFor, today) => {
    const month = shiftMonth(today, 0);
    return cycleAt(rangeFor, month, today).started ? month : shiftMonth(month, -1);
};
const inCycle = (rows, c) => rows.filter(r => r.day >= c.start && r.day < c.end);
const cycleTotals = rows => {
    const income = sum(rows.filter(r => r.t.Type === 'Income').map(r => r.t)), saved = sum(rows.map(r => r.t).filter(isJar), signed);
    return { income, saved, rate: income > 0 ? saved / income * 100 : null };
};
export const cycleStreak = (transactions, rangeFor, today) => {
    const rows = upTo(transactions, today); let anchor = runningAnchor(rangeFor, today), streak = 0;
    const saved = a => cycleTotals(inCycle(rows, cycleAt(rangeFor, a, today))).saved > 0;
    if (!saved(anchor)) anchor = shiftMonth(anchor, -1);
    while (saved(anchor)) { streak++; anchor = shiftMonth(anchor, -1); }
    return streak;
};

/* ── Quests of one billing cycle. Status: done, active, waiting (nothing to do yet), failed, none (cannot be scored) ── */
const PAY_FIRST_DAYS = 3, EGGS_PER_CYCLE = 4;
const cleanDays = (rows, c, now) => {
    if (!rows.length) return { value: 0, todayClean: false };
    // Bills linked to a fixed cost are not a spending decision, so they do not spoil the day.
    const spent = new Set(rows.filter(r => r.t.Type === 'Expense' && !r.t.FixedCostID).map(r => r.day));
    let value = 0;
    for (let d = Math.max(c.start, rows[0].day); d < Math.min(c.end, now); d++) if (!spent.has(d)) value++;
    return { value, todayClean: now < c.end && !spent.has(now) };
};
export const cycleQuests = ({ transactions, rangeFor, anchor, today, eggs }) => {
    const all = upTo(transactions, today), now = dayNumber(today), c = cycleAt(rangeFor, anchor, today), rows = inCycle(all, c);
    const back = k => cycleAt(rangeFor, shiftMonth(anchor, -k), today);
    const past = [1, 2, 3].map(back).filter(p => p.ended).map(p => ({ c: p, rows: inCycle(all, p) })).filter(p => p.rows.length);
    const average = values => values.reduce((s, v) => s + v, 0) / values.length;
    const list = [];
    const add = (id, status, progress, extra = {}) => list.push({ id, status: c.started ? status : 'waiting', progress: status === 'done' ? 1 : clamp(progress || 0, 0, 1), ...extra });

    const deposits = all.filter(r => isDeposit(r.t)).map(r => r.day), paydays = rows.filter(r => r.t.Type === 'Income').map(r => r.day);
    const daysLeft = paydays.length ? paydays.at(-1) + PAY_FIRST_DAYS - now : -1;
    add('payFirst', paydays.some(p => deposits.some(d => d >= p && d <= p + PAY_FIRST_DAYS)) ? 'done' : daysLeft >= 0 ? 'active' : !c.ended ? 'waiting' : paydays.length ? 'failed' : 'none',
        0, { daysLeft, hadIncome: paydays.length > 0 });

    const totals = cycleTotals(rows), rates = past.map(p => cycleTotals(p.rows).rate).filter(r => r !== null);
    const averageRate = rates.length ? average(rates) : null;
    const rateTarget = clamp(averageRate === null ? 0 : Math.floor(averageRate / 5) * 5 + 5, 10, 50);
    add('rate', totals.rate === null ? (c.ended ? 'none' : 'waiting') : totals.rate >= rateTarget ? 'done' : c.ended ? 'failed' : 'active',
        totals.rate / rateTarget, { value: totals.rate ?? 0, target: rateTarget, average: averageRate, needed: Math.max(0, totals.income * rateTarget / 100 - totals.saved) });

    const history = past.map(p => cleanDays(all, p.c, now).value), clean = cleanDays(all, c, now);
    const cleanTarget = history.length ? clamp(Math.floor(average(history)) + 1, 3, 15) : 5;
    const possible = clean.value + Math.max(0, c.end - now) - (clean.todayClean || c.ended ? 0 : 1);
    add('noSpend', !all.length ? 'none' : clean.value >= cleanTarget ? 'done' : possible < cleanTarget ? 'failed' : 'active',
        clean.value / cleanTarget, { value: clean.value, target: cleanTarget, todayClean: clean.todayClean });

    const spentBefore = (list, limit) => sum(list.filter(r => r.t.Type === 'Expense' && r.day <= limit).map(r => r.t));
    const prev = back(1), prevRows = inCycle(all, prev), elapsed = Math.min(now, c.end - 1) - c.start;
    const spent = spentBefore(rows, now), prevTotal = spentBefore(prevRows, prev.end);
    const diff = (c.ended ? prevTotal : spentBefore(prevRows, prev.start + elapsed)) - spent;
    add('spendLess', !prevTotal ? 'none' : spent >= prevTotal ? 'failed' : c.ended ? 'done' : 'active',
        (elapsed + 1) / (c.end - c.start), { diff, spent, previous: prevTotal });

    const missing = JARS.filter(type => !rows.some(r => r.t.Type === type && !r.t.IsDeduct));
    add('jars', !missing.length ? 'done' : c.ended ? 'failed' : 'active', (3 - missing.length) / 3, { value: 3 - missing.length, target: 3, missing });

    if (eggs) {
        const progress = eggProgress(eggs, transactions), opened = progress.eggs.filter(e => e.openedDay >= c.start && e.openedDay < c.end).length;
        const target = Math.min(EGGS_PER_CYCLE, opened + eggs.count - progress.opened);
        add('eggs', opened >= target ? 'done' : c.ended ? 'failed' : 'active', opened / target, { value: opened, target });
    }
    return list;
};

/* ── Egg bank: a total split into shuffled amounts. Which eggs are open lives in the saved entries' notes ── */
const hash = text => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const EGG_COUNTS = [20, 50, 100], EGG_MIN_AVERAGE = 10;
export const eggAmounts = ({ goal, set, count, total }) => {
    const average = total / count, step = average >= 1000 ? 100 : average >= 50 ? 10 : 1;
    // Smallest egg about a fifth of the average, largest almost twice it.
    const amounts = Array.from({ length: count }, (_, i) => Math.max(step, Math.round(average * (0.2 + 1.6 * i / (count - 1)) / step) * step));
    let rest = total - amounts.reduce((s, n) => s + n, 0);
    for (let i = count - 1; Math.abs(rest) >= step; i = i > count / 2 ? i - 1 : count - 1) { const d = Math.sign(rest) * step; amounts[i] += d; rest -= d; }
    amounts[count - 1] += rest;
    const next = random(hash([goal, set, count, total].join('|')));
    for (let i = count - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [amounts[i], amounts[j]] = [amounts[j], amounts[i]]; }
    return amounts;
};
export const eggTag = ({ set, count, total }, egg) => `ไข่ออม ${egg}/${count} ชุด ${set} รวม ${total}`;
export const parseEggTag = text => {
    const m = /ไข่ออม (\d+)\/(\d+) ชุด (\d+) รวม (\d+)/.exec(String(text ?? ''));
    if (!m) return null;
    const [egg, count, set, total] = m.slice(1).map(Number);
    return egg >= 1 && egg <= count && count >= 2 && set >= 1 && total >= count ? { set, count, total, egg } : null;
};
export const eggKey = s => [s.goal, s.set, s.count, s.total].join('|');
const eggEntries = transactions => transactions.filter(t => t.Type === 'Saving' && !t.IsDeduct).map(t => ({ t, tag: parseEggTag(t.Description) })).filter(e => e.tag);
// Sets found in the entries, the most recently used last.
export const eggSets = transactions => {
    const sets = new Map();
    eggEntries(transactions).map(e => ({ ...e, time: +parseDate(e.t.Date) })).sort((a, b) => a.time - b.time).forEach(({ t, tag }) => {
        const s = { goal: t.Category, set: tag.set, count: tag.count, total: tag.total }, key = eggKey(s);
        sets.delete(key); sets.set(key, s);
    });
    return [...sets.values()];
};
export const eggProgress = (set, transactions) => {
    const key = eggKey(set), eggs = eggAmounts(set).map((amount, i) => ({ number: i + 1, amount, openedAmount: null, openedDay: null }));
    eggEntries(transactions).filter(({ t, tag }) => eggKey({ goal: t.Category, ...tag }) === key).forEach(({ t, tag }) => {
        const egg = eggs[tag.egg - 1];
        if (egg.openedAmount === null) { egg.openedAmount = Number(t.Amount); egg.openedDay = dayNumber(parseDate(t.Date)); }
    });
    const open = eggs.filter(e => e.openedAmount !== null);
    return { eggs, opened: open.length, saved: open.reduce((s, e) => s + e.openedAmount, 0), done: open.length === set.count };
};

/* ── Time machine: monthly deposits at a steady yearly return ── */
export const projectGrowth = ({ start, monthly, rate, years }) => {
    const i = Math.pow(1 + rate / 100, 1 / 12) - 1, points = [{ year: 0, paid: start, value: start }];
    for (let month = 1, value = start; month <= years * 12; month++) {
        value = value * (1 + i) + monthly;
        if (month % 12 === 0) points.push({ year: month / 12, paid: start + monthly * month, value });
    }
    return points;
};

// Up to three finished cycles before today, skipping any from before the user started recording.
const finishedCycles = (rows, rangeFor, today) => [1, 2, 3].map(k => inCycle(rows, cycleAt(rangeFor, shiftMonth(runningAnchor(rangeFor, today), -k), today))).filter(r => r.length);
export const investHabit = (transactions, rangeFor, today) => {
    const rows = upTo(transactions, today), cycles = finishedCycles(rows, rangeFor, today);
    const invested = list => sum(list.map(r => r.t).filter(t => t.Type === 'Investment'), signed);
    return { monthly: cycles.length ? Math.max(0, cycles.reduce((s, c) => s + invested(c), 0) / cycles.length) : 0, invested: invested(rows) };
};
// Spending worth trimming: categories bought often, not bills or a yearly lump sum.
const TRIM = 0.2, TRIM_MIN_PER_CYCLE = 4, TRIM_STEP = 50;
export const trimIdeas = (transactions, rangeFor, today) => {
    const cycles = finishedCycles(upTo(transactions, today), rangeFor, today), byCategory = new Map();
    cycles.flat().filter(r => r.t.Type === 'Expense' && !r.t.FixedCostID).forEach(({ t }) => {
        const c = byCategory.get(t.Category) || { total: 0, count: 0 };
        c.total += Number(t.Amount) || 0; c.count++; byCategory.set(t.Category, c);
    });
    return [...byCategory].filter(([, c]) => c.count / cycles.length >= TRIM_MIN_PER_CYCLE)
        .map(([category, c]) => ({ category, monthly: Math.round(c.total / cycles.length * TRIM / TRIM_STEP) * TRIM_STEP }))
        .filter(i => i.monthly > 0).sort((a, b) => b.monthly - a.monthly).slice(0, 3);
};

/* ── Badges: the first date each condition was ever met, so a later withdrawal does not take one away ── */
const WEALTH = [['w10k', 1e4, 'coin', 'หมื่นแรก'], ['w50k', 5e4, 'cash', 'ห้าหมื่น'], ['w100k', 1e5, 'moneybag', 'แสนแรก'], ['w500k', 5e5, 'bank', 'ครึ่งล้าน'], ['w1m', 1e6, 'gem', 'ล้านแรก']];
const STREAKS = [['streak4', 4, 'fire', 'ไฟติดแล้ว'], ['streak12', 12, 'gym', 'วินัยเหล็ก'], ['streak26', 26, 'ring', 'แต่งงานกับการออม']];
export const badges = ({ transactions, goals, rangeFor, today }) => {
    const rows = upTo(transactions, today), jar = rows.filter(r => isJar(r.t)), list = [];
    const add = (id, name, icon, hint, earned, progress = 0) => list.push({ id, name, icon, hint, earned: earned || null, progress: earned ? 1 : clamp(progress, 0, 1) });

    add('first', 'หยอดครั้งแรก', 'pig', 'เก็บเงินครั้งแรก ประเภทไหนก็ได้', jar.find(r => isDeposit(r.t))?.date);
    add('invest', 'นักลงทุนมือใหม่', 'invest', 'ลงทุนครั้งแรก', jar.find(r => r.t.Type === 'Investment' && isDeposit(r.t))?.date);

    let total = 0; const running = jar.map(r => ({ date: r.date, total: total += signed(r.t) }));
    for (const [id, amount, icon, name] of WEALTH) add(id, name, icon, `เงินเก็บสะสมแตะ ${amount.toLocaleString('th-TH')} บาท`, running.find(r => r.total >= amount)?.date, total / amount);

    const kinds = new Set(); let variety = null;
    for (const r of jar) if (r.t.Type === 'Investment' && isDeposit(r.t)) { kinds.add(r.t.Category); if (kinds.size >= 3) { variety = r.date; break; } }
    add('variety', 'ไข่หลายตะกร้า', 'cart', 'ลงทุนครบ 3 หมวด', variety, kinds.size / 3);

    const weeks = new Map(); // week -> first deposit date
    for (const r of jar) if (isDeposit(r.t) && !weeks.has(weekNumber(r.day))) weeks.set(weekNumber(r.day), r.date);
    let best = 0, run = 0, last = null; const reached = new Map();
    for (const [w, date] of weeks) { run = last === w - 1 ? run + 1 : 1; last = w; best = Math.max(best, run); if (!reached.has(run)) reached.set(run, date); }
    for (const [id, n, icon, name] of STREAKS) add(id, name, icon, `เก็บเงินติดกัน ${n} สัปดาห์`, reached.get(n), best / n);

    let goalDate = null, goalBest = 0;
    for (const g of goals) {
        const target = Number(g.TargetAmount); if (!(target > 0)) continue;
        let saved = 0;
        for (const r of jar) if (r.t.Type === 'Saving' && r.t.Category === g.GoalName) {
            saved += signed(r.t); goalBest = Math.max(goalBest, saved / target);
            if (saved >= target) { if (!goalDate || r.date < goalDate) goalDate = r.date; break; }
        }
    }
    add('goal', 'ถึงเส้นชัย', 'target', 'ออมครบเป้าหมายแรก', goalDate, goalBest);

    let rateDate = null, rateBest = 0;
    if (rows.length) for (let a = runningAnchor(rangeFor, rows[0].date); ; a = shiftMonth(a, 1)) {
        const c = cycleAt(rangeFor, a, today); if (!c.ended) break;
        const { rate } = cycleTotals(inCycle(rows, c)); rateBest = Math.max(rateBest, (rate || 0) / 30);
        if (rate >= 30) { rateDate = fromDayNumber(c.end - 1); break; }
    }
    add('rate30', 'รอบทองคำ', 'sun', 'เก็บได้ 30% ของรายรับในรอบเดียว', rateDate, rateBest);

    let eggDate = null, eggBest = 0;
    for (const s of eggSets(rows.map(r => r.t))) {
        const p = eggProgress(s, rows.map(r => r.t)); eggBest = Math.max(eggBest, p.opened / s.count);
        const end = p.done && fromDayNumber(Math.max(...p.eggs.map(e => e.openedDay)));
        if (end && (!eggDate || end < eggDate)) eggDate = end;
    }
    add('eggs', 'กวาดเกลี้ยงรัง', 'box', 'เปิดไข่ออมครบหนึ่งชุด', eggDate, eggBest);
    return list;
};
