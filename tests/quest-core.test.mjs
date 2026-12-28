// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    freedom, levelFor, LEVELS, weekStreak, cycleStreak, cycleQuests, projectGrowth,
    eggAmounts, eggTag, parseEggTag, eggSets, eggProgress, badges, investHabit, trimIdeas, runningAnchor
} from '../quest-core.js';

const tx = (Date, Type, Amount, extra = {}) => ({ ID: Date + Type + Amount, Date: Date + 'T12:00:00', Type, Amount, Category: Type, Description: '', IsDeduct: false, ...extra });
const day = s => new Date(s + 'T09:00:00');
// Billing cycles that start on the 10th, like the app's default.
const rangeFor = d => ({ startDate: new Date(d.getFullYear(), d.getMonth(), 10), endDate: new Date(d.getFullYear(), d.getMonth() + 1, 10) });
const anchor = (y, m) => new Date(y, m - 1, 1);
const quest = (id, opts) => cycleQuests({ rangeFor, eggs: null, ...opts }).find(q => q.id === id);

test('freedom divides all money put away by the average daily spend', () => {
    const rows = [tx('2026-01-01', 'Saving', 1000), tx('2026-01-02', 'Investment', 3000), tx('2026-01-03', 'FreeCashFlow', 500),
        tx('2026-01-04', 'Saving', 500, { IsDeduct: true }), tx('2026-01-01', 'Expense', 1000), tx('2026-01-20', 'Expense', 1000)];
    const f = freedom(rows, day('2026-01-20'));
    assert.equal(f.wealth, 4000);
    assert.equal(f.dailySpend, 100); // 2,000 over the 20 days since the first record
    assert.equal(f.days, 40);
});

test('freedom looks at the last 90 days of spending only', () => {
    const rows = [tx('2025-01-01', 'Expense', 999999), tx('2026-06-01', 'Expense', 9000), tx('2026-06-01', 'Saving', 1000)];
    assert.equal(freedom(rows, day('2026-06-30')).dailySpend, 100);
});

test('freedom ignores entries dated after today', () => {
    const rows = [tx('2026-01-01', 'Expense', 2000), tx('2026-01-01', 'Saving', 100), tx('2026-02-01', 'Saving', 5000), tx('2026-02-01', 'Expense', 5000)];
    const f = freedom(rows, day('2026-01-20'));
    assert.equal(f.wealth, 100);
    assert.equal(f.dailySpend, 100);
});

test('freedom has no day count with under 14 days of records or no spending', () => {
    assert.equal(freedom([tx('2026-01-01', 'Expense', 100), tx('2026-01-01', 'Saving', 100)], day('2026-01-13')).days, null);
    assert.equal(freedom([tx('2026-01-01', 'Saving', 100)], day('2026-03-01')).days, null);
    assert.equal(freedom([], day('2026-03-01')).days, null);
});

test('freedom never goes below zero days', () => {
    const rows = [tx('2026-01-01', 'Investment', 100, { IsDeduct: true }), tx('2026-01-01', 'Expense', 100)];
    assert.equal(freedom(rows, day('2026-02-01')).days, 0);
});

test('levelFor picks the highest level reached and the progress to the next one', () => {
    assert.equal(levelFor(0).index, 0);
    assert.equal(levelFor(null).index, 0);
    const l = levelFor(60);
    assert.equal(l.level.days, 30);
    assert.equal(l.next.days, 90);
    assert.equal(l.progress, 0.5);
    const top = levelFor(1e6);
    assert.equal(top.index, LEVELS.length - 1);
    assert.equal(top.next, null);
    assert.equal(top.progress, 1);
});

test('weekStreak counts Monday-to-Sunday weeks with a deposit', () => {
    // 2026-03-02 is a Monday.
    const rows = [tx('2026-03-01', 'Saving', 1), tx('2026-03-02', 'Investment', 1), tx('2026-03-15', 'FreeCashFlow', 1)];
    const s = weekStreak(rows, day('2026-03-15'));
    assert.equal(s.current, 3);
    assert.equal(s.savedThisWeek, true);
});

test('weekStreak stays alive while the running week still has time', () => {
    const rows = [tx('2026-03-04', 'Saving', 1), tx('2026-03-11', 'Saving', 1)];
    const s = weekStreak(rows, day('2026-03-17'));
    assert.equal(s.current, 2);
    assert.equal(s.savedThisWeek, false);
    assert.equal(s.daysLeft, 6, 'Tuesday to Sunday, today included');
    assert.equal(weekStreak(rows, day('2026-03-22')).daysLeft, 1);
    assert.equal(weekStreak(rows, day('2026-03-23')).current, 0);
});

test('weekStreak ignores withdrawals and future deposits, and remembers the best run', () => {
    const rows = [tx('2026-01-05', 'Saving', 1), tx('2026-01-12', 'Saving', 1), tx('2026-01-19', 'Saving', 1),
        tx('2026-03-04', 'Saving', 1, { IsDeduct: true }), tx('2026-03-30', 'Saving', 1)];
    const s = weekStreak(rows, day('2026-03-05'));
    assert.equal(s.current, 0);
    assert.equal(s.best, 3);
    assert.equal(s.weeks.length, 12);
    assert.equal(s.weeks.at(-1).saved, false);
});

test('cycleStreak counts billing cycles with positive net saving', () => {
    const rows = [tx('2026-01-15', 'Saving', 100), tx('2026-02-15', 'Investment', 100), tx('2026-03-15', 'Saving', 100)];
    assert.equal(cycleStreak(rows, rangeFor, day('2026-03-20')), 3);
    assert.equal(cycleStreak(rows, rangeFor, day('2026-04-12')), 3, 'a new cycle has not failed yet');
    assert.equal(cycleStreak(rows, rangeFor, day('2026-05-12')), 0);
    assert.equal(cycleStreak([], rangeFor, day('2026-05-12')), 0);
});

test('payFirst wants a deposit within three days of any income', () => {
    const income = [tx('2026-03-12', 'Income', 50), tx('2026-03-25', 'Income', 30000)];
    const at = (extra, today) => quest('payFirst', { transactions: [...income, ...extra], anchor: anchor(2026, 3), today: day(today) });
    assert.equal(at([], '2026-03-13').daysLeft, 2);
    assert.equal(at([], '2026-03-20').status, 'waiting', 'missed one, but the next income is another chance');
    assert.equal(at([tx('2026-03-28', 'Investment', 1)], '2026-03-28').status, 'done');
    assert.equal(at([tx('2026-03-24', 'Investment', 1)], '2026-03-26').status, 'active');
    assert.equal(at([tx('2026-03-29', 'Investment', 1)], '2026-04-20').status, 'failed');
});

test('payFirst accepts a deposit just after the cycle ended', () => {
    const rows = [tx('2026-04-09', 'Income', 30000), tx('2026-04-10', 'Saving', 500)];
    assert.equal(quest('payFirst', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-04-20') }).status, 'done');
});

test('payFirst waits for income, and is not scored when a finished cycle had none', () => {
    const rows = [tx('2026-03-11', 'Expense', 50)];
    assert.equal(quest('payFirst', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-20') }).status, 'waiting');
    assert.equal(quest('payFirst', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-05-20') }).status, 'none');
});

test('rate aims one 5% step above the average of the last three finished cycles', () => {
    const past = [[12, 1200], [1, 1200], [2, 1200]].flatMap(([m, saved]) => {
        const d = `${m === 12 ? 2025 : 2026}-${String(m).padStart(2, '0')}-15`;
        return [tx(d, 'Income', 10000), tx(d, 'Saving', saved)];
    });
    const now = [tx('2026-03-15', 'Income', 20000), tx('2026-03-16', 'Investment', 1000)];
    const q = quest('rate', { transactions: [...past, ...now], anchor: anchor(2026, 3), today: day('2026-03-20') });
    assert.equal(q.target, 15);
    assert.equal(q.value, 5);
    assert.equal(q.needed, 2000);
    assert.equal(q.status, 'active');
    const done = quest('rate', { transactions: [...past, ...now, tx('2026-03-17', 'Saving', 2000)], anchor: anchor(2026, 3), today: day('2026-03-20') });
    assert.equal(done.status, 'done');
});

test('rate target starts at 10% without history and stops at 50%', () => {
    const now = [tx('2026-03-15', 'Income', 1000)];
    assert.equal(quest('rate', { transactions: now, anchor: anchor(2026, 3), today: day('2026-03-20') }).target, 10);
    const rich = [tx('2026-02-15', 'Income', 1000), tx('2026-02-15', 'Saving', 900), ...now];
    assert.equal(quest('rate', { transactions: rich, anchor: anchor(2026, 3), today: day('2026-03-20') }).target, 50);
});

test('noSpend counts finished days without spending, leaving linked bills out', () => {
    // First record is 03-10; finished days are 10-14. Spending on 11 and 13, a linked bill on 12.
    const rows = [tx('2026-03-10', 'Income', 1), tx('2026-03-11', 'Expense', 1), tx('2026-03-12', 'Expense', 1, { FixedCostID: 'F1' }), tx('2026-03-13', 'Expense', 1)];
    const q = quest('noSpend', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-15') });
    assert.equal(q.value, 3);
    assert.equal(q.target, 5);
    assert.equal(q.todayClean, true);
    assert.equal(q.status, 'active');
});

test('noSpend does not count days before the first record', () => {
    const rows = [tx('2026-03-20', 'Expense', 1)];
    assert.equal(quest('noSpend', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-22') }).value, 1);
});

test('noSpend fails once the days left cannot reach the target', () => {
    const rows = Array.from({ length: 28 }, (_, i) => { const d = new Date(2026, 2, 10 + i); return tx(`2026-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 'Expense', 1); });
    assert.equal(quest('noSpend', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-04-07') }).status, 'failed');
});

test('spendLess compares with the previous cycle on the same day, and settles when the cycle ends', () => {
    const prev = [tx('2026-02-11', 'Expense', 500), tx('2026-03-05', 'Expense', 500)];
    const run = (rows, today) => quest('spendLess', { transactions: [...prev, ...rows], anchor: anchor(2026, 3), today: day(today) });
    const lead = run([tx('2026-03-11', 'Expense', 300)], '2026-03-15');
    assert.equal(lead.status, 'active');
    assert.equal(lead.diff, 200);
    assert.equal(run([tx('2026-03-11', 'Expense', 700)], '2026-03-15').diff, -200);
    assert.equal(run([tx('2026-03-11', 'Expense', 1001)], '2026-03-15').status, 'failed');
    assert.equal(run([tx('2026-03-11', 'Expense', 700)], '2026-04-10').status, 'done');
});

test('spendLess has nothing to compare without a recorded previous cycle', () => {
    assert.equal(quest('spendLess', { transactions: [tx('2026-03-11', 'Expense', 1)], anchor: anchor(2026, 3), today: day('2026-03-15') }).status, 'none');
});

test('jars wants a deposit in saving, investment and reserve', () => {
    const rows = [tx('2026-03-11', 'Saving', 1), tx('2026-03-11', 'FreeCashFlow', 1, { IsDeduct: true })];
    const q = quest('jars', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-15') });
    assert.equal(q.value, 1);
    assert.deepEqual(q.missing, ['Investment', 'FreeCashFlow']);
    assert.equal(quest('jars', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-04-15') }).status, 'failed');
});

test('a cycle that has not started has only waiting quests', () => {
    const rows = [tx('2026-03-11', 'Income', 1)];
    const list = cycleQuests({ transactions: rows, rangeFor, anchor: anchor(2026, 8), today: day('2026-03-15'), eggs: null });
    assert.ok(list.length && list.every(q => q.status === 'waiting'));
});

test('eggAmounts are repeatable, positive and add up to the total', () => {
    for (const [count, total] of [[20, 1000], [50, 10000], [100, 12345], [100, 500000], [20, 200]]) {
        const a = eggAmounts({ goal: 'ญี่ปุ่น', set: 1, count, total });
        assert.equal(a.length, count);
        assert.equal(a.reduce((s, n) => s + n, 0), total, `${count}/${total}`);
        assert.ok(a.every(n => Number.isInteger(n) && n > 0));
        assert.deepEqual(a, eggAmounts({ goal: 'ญี่ปุ่น', set: 1, count, total }));
    }
});

test('eggAmounts are shuffled, varied and different for another set', () => {
    const a = eggAmounts({ goal: 'รถ', set: 1, count: 50, total: 10000 });
    assert.ok(Math.max(...a) >= 4 * Math.min(...a));
    assert.notDeepEqual(a, [...a].sort((x, y) => x - y));
    assert.notDeepEqual(a, eggAmounts({ goal: 'รถ', set: 2, count: 50, total: 10000 }));
});

test('the egg tag survives a round trip and later edits around it', () => {
    const tag = eggTag({ set: 2, count: 50, total: 10000 }, 17);
    assert.deepEqual(parseEggTag(tag), { set: 2, count: 50, total: 10000, egg: 17 });
    assert.deepEqual(parseEggTag('โอนแล้ว ' + tag + ' จาก KBank'), { set: 2, count: 50, total: 10000, egg: 17 });
    assert.equal(parseEggTag('ซื้อไข่ไก่ 30 ฟอง'), null);
    assert.equal(parseEggTag(tag.replace('17/50', '51/50')), null);
});

test('egg sets are rebuilt from saved entries alone, so another device sees the same eggs', () => {
    const set = { goal: 'ญี่ปุ่น', set: 1, count: 20, total: 1000 };
    const rows = [tx('2026-03-01', 'Saving', 70, { Category: 'ญี่ปุ่น', Description: eggTag(set, 3) }), tx('2026-03-08', 'Saving', 40, { Category: 'ญี่ปุ่น', Description: eggTag(set, 9) }),
        tx('2026-03-09', 'Saving', 40, { Category: 'ญี่ปุ่น', Description: 'ออมปกติ' }), tx('2026-03-09', 'Expense', 40, { Category: 'ญี่ปุ่น', Description: eggTag(set, 4) })];
    assert.deepEqual(eggSets(rows).map(({ goal, set, count, total }) => ({ goal, set, count, total })), [set]);
    const p = eggProgress(set, rows);
    assert.equal(p.opened, 2);
    assert.equal(p.saved, 110);
    assert.equal(p.eggs[2].openedAmount, 70);
    assert.equal(p.eggs[3].openedAmount, null);
    assert.equal(p.done, false);
});

test('an egg saved twice counts once', () => {
    const set = { goal: 'A', set: 1, count: 20, total: 1000 };
    const rows = [1, 2].map(i => tx('2026-03-0' + i, 'Saving', 40 + i * 10, { Category: 'A', Description: eggTag(set, 5) }));
    assert.equal(eggProgress(set, rows).opened, 1);
    assert.equal(eggProgress(set, rows).saved, 50);
});

test('the egg quest asks for four eggs a cycle and only exists with an active set', () => {
    const set = { goal: 'A', set: 1, count: 20, total: 1000 };
    const rows = [tx('2026-03-01', 'Saving', 50, { Category: 'A', Description: eggTag(set, 1) }), tx('2026-03-12', 'Saving', 50, { Category: 'A', Description: eggTag(set, 2) })];
    const q = quest('eggs', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-15'), eggs: set });
    assert.equal(q.value, 1);
    assert.equal(q.target, 4);
    assert.equal(quest('eggs', { transactions: rows, anchor: anchor(2026, 3), today: day('2026-03-15') }), undefined);
});

test('projectGrowth compounds a yearly rate and separates money put in from growth', () => {
    const flat = projectGrowth({ start: 1000, monthly: 100, rate: 0, years: 2 });
    assert.deepEqual(flat.map(p => Math.round(p.value)), [1000, 2200, 3400]);
    const lump = projectGrowth({ start: 1000, monthly: 0, rate: 10, years: 2 });
    assert.equal(Math.round(lump[2].value), 1210);
    assert.equal(lump[2].paid, 1000);
});

test('badges give the date each one was first earned and keep it after a withdrawal', () => {
    const rows = [tx('2026-01-15', 'Saving', 6000), tx('2026-02-15', 'Investment', 5000), tx('2026-03-01', 'Saving', 6000, { IsDeduct: true })];
    const list = badges({ transactions: rows, goals: [], rangeFor, today: day('2026-03-05') });
    const by = Object.fromEntries(list.map(b => [b.id, b]));
    assert.equal(by.first.earned.getDate(), 15);
    assert.equal(by.first.earned.getMonth(), 0);
    assert.equal(by.w10k.earned.getMonth(), 1);
    assert.equal(by.w50k.earned, null);
    assert.equal(by.w50k.progress, 5000 / 50000);
});

test('badges cover goals, streaks, variety, saving rate and finished egg sets', () => {
    const set = { goal: 'A', set: 1, count: 20, total: 1000 };
    const eggs = eggAmounts(set).map((n, i) => tx('2026-01-12', 'Saving', n, { ID: 'e' + i, Category: 'A', Description: eggTag(set, i + 1) }));
    const invest = ['VOO', 'BTC', 'AMZN'].map((c, i) => tx(`2026-01-${19 + i * 7 > 31 ? '31' : 19 + i * 7}`, 'Investment', 100, { Category: c }));
    const rows = [tx('2026-01-12', 'Income', 3000), ...eggs, ...invest, tx('2026-02-04', 'Saving', 1, { Category: 'A' })];
    const by = Object.fromEntries(badges({ transactions: rows, goals: [{ GoalName: 'A', TargetAmount: 1000 }], rangeFor, today: day('2026-02-20') }).map(b => [b.id, b]));
    assert.ok(by.goal.earned);
    assert.ok(by.eggs.earned);
    assert.ok(by.variety.earned);
    assert.ok(by.rate30.earned, '1,301 of 3,000 in a finished cycle');
    assert.ok(by.streak4.earned);
    assert.equal(by.streak12.earned, null);
    const early = Object.fromEntries(badges({ transactions: rows, goals: [], rangeFor, today: day('2026-02-05') }).map(b => [b.id, b]));
    assert.equal(early.rate30.earned, null, 'an unfinished cycle does not count yet');
});

test('investHabit averages net investing over the last finished cycles that have records', () => {
    const rows = [tx('2026-01-15', 'Investment', 3000), tx('2026-02-15', 'Investment', 2000), tx('2026-02-16', 'Investment', 500, { IsDeduct: true }), tx('2026-03-15', 'Investment', 99999)];
    const h = investHabit(rows, rangeFor, day('2026-03-20'));
    assert.equal(h.monthly, 2250);
    assert.equal(h.invested, 104499);
    assert.equal(investHabit([], rangeFor, day('2026-03-20')).monthly, 0);
});

test('trimIdeas offers a fifth of the biggest frequent spending, never bills or one-off payments', () => {
    const many = (category, amount, n, extra) => Array.from({ length: n }, (_, i) => tx(`2026-02-${11 + i}`, 'Expense', amount, { Category: category, ...extra }));
    const rows = [...many('กาแฟ', 80, 10), ...many('อาหาร', 300, 10), ...many('ค่าเทอม', 50000, 1), ...many('ค่าน้ำ', 900, 4, { FixedCostID: 'F' }), ...many('ลูกอม', 5, 5)];
    assert.deepEqual(trimIdeas(rows, rangeFor, day('2026-03-20')), [{ category: 'อาหาร', monthly: 600 }, { category: 'กาแฟ', monthly: 150 }]);
});

test('runningAnchor names the cycle that contains today', () => {
    assert.equal(runningAnchor(rangeFor, day('2026-03-09')).getMonth(), 1);
    assert.equal(runningAnchor(rangeFor, day('2026-03-10')).getMonth(), 2);
    assert.equal(runningAnchor(rangeFor, day('2026-01-05')).getFullYear(), 2025);
});

test('someone with no records is not judged for spending today', () => {
    assert.equal(quest('noSpend', { transactions: [], anchor: anchor(2026, 3), today: day('2026-03-15') }).status, 'none');
    assert.equal(freedom([], day('2026-03-15')).sampleDays, 0);
});
