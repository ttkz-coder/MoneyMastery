// Money Mastery quest page. Reads the app's `mm:render` data, draws #quest-page and the dashboard strip,
// and saves entries only through window.mmApp. The numbers come from quest-core.js.
import * as core from './quest-core.js?v=1';

const $ = id => document.getElementById(id);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const JAR_NAMES = { Saving: 'ออม', Investment: 'ลงทุน', FreeCashFlow: 'ทุนสำรอง' };
let app = null, data = null, today = new Date(), drawn = '';

const baht = n => Math.round(n).toLocaleString('th-TH');
const icon = (name, size = '') => `<i class="i3d i3d-${name} ${size}" aria-hidden="true"></i>`;
const dateText = (d, options = { day: 'numeric', month: 'short', year: '2-digit' }) => d.toLocaleDateString('th-TH', options);
const inputDate = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const spanText = days => {
    if (days < 60) return `${baht(days)} วัน`;
    const months = Math.floor(days / 30.44);
    if (months < 24) { const rest = Math.floor(days - months * 30.44); return `${months} เดือน${rest ? ` ${rest} วัน` : ''}`; }
    return `${Math.floor(months / 12).toLocaleString('th-TH')} ปี${months % 12 ? ` ${months % 12} เดือน` : ''}`;
};
const timeBought = (amount, dailySpend) => {
    const hours = amount / dailySpend * 24;
    if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} นาที`;
    return hours < 48 ? `${hours.toLocaleString('th-TH', { maximumFractionDigits: hours < 10 ? 1 : 0 })} ชั่วโมง` : `${(hours / 24).toLocaleString('th-TH', { maximumFractionDigits: 1 })} วัน`;
};

/* ── Kept on this device: the chosen egg set, and which wins were already celebrated ── */
let store = null;
const loadStore = () => {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(app.CACHE_KEY + ':quest-v1')); } catch { /* unreadable: start clean */ }
    store = { active: raw?.active || null, closed: Array.isArray(raw?.closed) ? raw.closed : [], seen: raw?.seen || null };
};
const saveStore = () => { try { localStorage.setItem(app.CACHE_KEY + ':quest-v1', JSON.stringify(store)); } catch (e) { console.warn('Quest state not saved', e); } };

/* ── Hero: freedom days and level ── */
const heroHTML = () => {
    const f = core.freedom(data.transactions, today), l = core.levelFor(f.days), known = f.days !== null;
    const next = l.next && known ? `อีก ${baht(Math.max(0, l.next.days * f.dailySpend - f.wealth))} บาท ถึงเลเวล “${l.next.name}”` : l.next ? `เลเวลถัดไป “${l.next.name}”` : 'เลเวลสูงสุดแล้ว ไปเที่ยวเถอะ';
    return `<section class="retro-panel quest-hero" aria-label="วันอิสรภาพ">
        <div class="quest-hero-top">
            <div class="quest-hero-days"><h3>วันอิสรภาพ</h3>
                <p class="quest-days ${known ? '' : 'is-unknown'}"><strong>${known ? baht(Math.floor(f.days)) : '—'}</strong> วัน</p>
                <p class="quest-note">${known ? `ถ้าพรุ่งนี้ไม่มีรายได้เลย เงินเก็บเลี้ยงชีวิตคุณได้ราว ${spanText(f.days)}` : `ต้องมีรายจ่ายบันทึกไว้อย่างน้อย 14 วันถึงจะคำนวณได้${f.sampleDays < 14 ? ` ตอนนี้มี ${f.sampleDays} วัน` : ''}`}</p>
            </div>
            <div class="quest-level">${icon(l.level.icon)}<div><span>เลเวล ${l.index + 1}</span><strong>${l.level.name}</strong></div></div>
        </div>
        <div class="quest-bar" role="progressbar" aria-label="ความคืบหน้าถึงเลเวลถัดไป" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(l.progress * 100)}"><span style="width:${l.progress * 100}%"></span></div>
        <p class="quest-next">${next}</p>
        <ol class="quest-path" aria-label="เลเวลทั้งหมด">${core.LEVELS.map((v, i) => `<li class="${i <= l.index ? 'is-reached' : ''} ${i === l.index ? 'is-now' : ''}" title="${v.name} (${v.days.toLocaleString('th-TH')} วัน)">${icon(v.icon)}<span>${v.days < 365 ? v.days + ' วัน' : v.days / 365 + ' ปี'}</span></li>`).join('')}</ol>
        <dl class="quest-facts">
            <div><dt>เงินเก็บสะสม</dt><dd>${baht(f.wealth)} ฿</dd></div>
            <div><dt>ใช้เฉลี่ยวันละ</dt><dd>${known ? baht(f.dailySpend) + ' ฿' : '—'}</dd></div>
            <div><dt>เก็บ 100 บาท ซื้อเวลาได้</dt><dd>${known ? timeBought(100, f.dailySpend) : '—'}</dd></div>
        </dl>
        <details class="quest-how"><summary>คิดจากอะไร</summary><p>ออม + ลงทุน + ทุนสำรอง หักยอดที่ถอน แล้วหารด้วยรายจ่ายเฉลี่ยต่อวันใน ${f.sampleDays} วันล่าสุด (สูงสุด 90 วัน) ใช้ยอดเงินที่ใส่เข้าไป ไม่ใช่มูลค่าตลาดของหุ้นหรือ Bitcoin เก็บเพิ่มก็อยู่ได้นานขึ้น ใช้น้อยลงก็เช่นกัน</p></details>
    </section>`;
};

/* ── Cycle quests and streak ── */
const QUESTS = {
    payFirst: { icon: 'cashfly', title: () => 'จ่ายตัวเองก่อน', text: q => ({
        done: 'เก็บเงินภายใน 3 วันหลังเงินเข้า ไวกว่าร้านค้าอีก', active: q.daysLeft ? `เงินเข้าแล้ว เหลือ ${q.daysLeft} วันก่อนมันหาทางออกเอง` : 'เงินเข้าแล้ว วันนี้วันสุดท้ายที่จะเก็บให้ทัน',
        waiting: q.hadIncome ? 'รอบก่อนหน้านี้ไม่ทัน รอเงินเข้าครั้งถัดไปแล้วเก็บภายใน 3 วัน' : 'พอเงินเข้า เก็บทันทีภายใน 3 วัน', failed: 'เงินเข้าแล้วไม่ได้เก็บภายใน 3 วัน', none: 'รอบนี้ไม่มีรายรับบันทึกไว้' }[q.status]) },
    rate: { icon: 'pie', title: q => `เก็บให้ได้ ${q.target}% ของรายรับ`, text: q => {
        const before = q.average === null ? '' : ` · เฉลี่ยที่ผ่านมา ${Math.round(q.average)}%`, now = q.value.toLocaleString('th-TH', { maximumFractionDigits: 1 });
        return { done: `เก็บได้ ${now}% แล้ว${before}`, active: `ตอนนี้ ${now}% ขาดอีก ${baht(Math.ceil(q.needed))} บาท${before}`, waiting: 'รอรายรับของรอบนี้ก่อน' + before, failed: `ทำได้ ${now}%${before}`, none: 'รอบนี้ไม่มีรายรับบันทึกไว้' }[q.status];
    } },
    noSpend: { icon: 'shop', title: q => `วันไม่ควักเงิน ${q.target} วัน`, text: q => q.status === 'none' ? 'เริ่มบันทึกรายการก่อน แล้วจะนับให้' : `ได้แล้ว ${q.value} จาก ${q.target} วัน` + (q.status !== 'active' ? '' : q.todayClean ? ' · วันนี้ยังรอด อย่าเพิ่งเปิดแอปส้ม' : ' · วันนี้ควักไปแล้ว พรุ่งนี้เอาใหม่') },
    spendLess: { icon: 'scales', title: () => 'ใช้น้อยกว่ารอบก่อน', text: q => ({
        done: `ประหยัดกว่ารอบก่อน ${baht(q.diff)} บาท`, active: q.diff > 0 ? `ถึงวันเดียวกัน ใช้น้อยกว่ารอบก่อน ${baht(q.diff)} บาท` : q.diff < 0 ? `ถึงวันเดียวกัน ใช้มากกว่ารอบก่อน ${baht(-q.diff)} บาท เบรกหน่อยไหม` : 'ใช้เท่ารอบก่อนพอดี',
        failed: `ใช้เกินรอบก่อนไปแล้ว ${baht(q.spent - q.previous)} บาท`, none: 'ยังไม่มีรอบก่อนให้เทียบ' }[q.status]) },
    jars: { icon: 'stack', title: () => 'หยอดครบสามกระปุก', text: q => q.missing.length ? 'ยังขาด ' + q.missing.map(t => JAR_NAMES[t]).join(' และ ') : 'ออม ลงทุน ทุนสำรอง ได้ครบทุกใบ' },
    eggs: { icon: 'box', title: q => `เปิดไข่ออม ${q.target} ฟอง`, text: q => `เปิดแล้ว ${q.value} จาก ${q.target} ฟอง` }
};
const STATUS = { done: 'สำเร็จ', active: 'กำลังทำ', waiting: 'รออยู่', failed: 'พลาด', none: 'ไม่นับ' };
const questsFor = anchor => core.cycleQuests({ transactions: data.transactions, rangeFor: app.rangeFor, anchor, today, eggs: currentEggs() });
const questScore = list => { const counted = list.filter(q => q.status !== 'none'); return { done: counted.filter(q => q.status === 'done').length, total: counted.length }; };
const questAction = q => {
    if (q.status !== 'active') return '';
    const type = q.id === 'jars' ? q.missing.find(t => t !== 'Saving' || data.goals.length) || 'Investment' : data.goals.length ? 'Saving' : 'FreeCashFlow';
    if (['payFirst', 'rate', 'jars'].includes(q.id)) return `<button type="button" class="quest-go" data-draft="${type}">เก็บ${q.id === 'jars' ? JAR_NAMES[type] : 'เลย'}</button>`;
    return q.id === 'eggs' ? '<button type="button" class="quest-go" data-scroll="quest-eggs">ไปที่รัง</button>' : '';
};
const questRowHTML = q => {
    const def = QUESTS[q.id], behind = q.id === 'spendLess' && q.status === 'active' && q.diff < 0;
    const waiting = q.status === 'waiting' && today < data.startDate;
    return `<li class="quest-row" data-status="${q.status}">${icon(q.status === 'done' ? 'ok' : def.icon)}<div class="quest-row-copy"><strong>${def.title(q)}</strong><span>${waiting ? 'รอบนี้ยังไม่เริ่ม' : def.text(q)}</span>
        ${q.status === 'active' && q.id !== 'payFirst' ? `<div class="quest-bar ${behind ? 'is-behind' : ''}" aria-hidden="true"><span style="width:${q.progress * 100}%"></span></div>` : ''}</div>
        ${questAction(q) || `<em>${STATUS[q.status]}</em>`}</li>`;
};
const questsHTML = () => {
    const list = questsFor(data.currentDate), score = questScore(list), last = new Date(data.endDate); last.setDate(last.getDate() - 1);
    return `<section class="retro-panel quest-list" aria-label="ภารกิจของรอบบัญชี"><div class="quest-head"><h3>${icon('game')} ภารกิจประจำรอบ</h3><b>${score.done}/${score.total}</b></div>
        <p class="quest-note">${dateText(data.startDate, { day: 'numeric', month: 'short' })} – ${dateText(last)} · เป้าขยับตามฝีมือคุณ 3 รอบก่อน</p><ul>${list.map(questRowHTML).join('')}</ul></section>`;
};
const streakHTML = () => {
    const s = core.weekStreak(data.transactions, today), cycles = core.cycleStreak(data.transactions, app.rangeFor, today);
    const text = s.savedThisWeek ? 'สัปดาห์นี้เก็บแล้ว ไฟยังลุก' : s.current ? (s.daysLeft > 1 ? `สัปดาห์นี้ยังไม่ได้เก็บ เหลืออีก ${s.daysLeft} วันก่อนไฟดับ` : 'วันนี้วันสุดท้ายก่อนไฟดับ เก็บสักนิดก็ยังดี') : 'เก็บเงินสักครั้งในสัปดาห์นี้เพื่อจุดไฟ';
    return `<section class="retro-panel quest-streak ${s.current ? '' : 'is-cold'}" aria-label="ความต่อเนื่องในการเก็บเงิน">${icon('fire', 'i3d-hero')}
        <p class="quest-streak-count"><strong>${s.current}</strong> สัปดาห์ติด</p><p class="quest-note">${text}</p>
        <ol class="quest-weeks" aria-label="12 สัปดาห์ล่าสุด">${s.weeks.map((w, i) => `<li class="${w.saved ? 'is-saved' : ''} ${i === s.weeks.length - 1 ? 'is-now' : ''}" title="สัปดาห์ ${dateText(w.start)}"><span class="sr-only">${dateText(w.start)} ${w.saved ? 'เก็บแล้ว' : 'ไม่ได้เก็บ'}</span></li>`).join('')}</ol>
        <dl class="quest-facts"><div><dt>สถิติสูงสุด</dt><dd>${s.best} สัปดาห์</dd></div><div><dt>เงินเก็บเป็นบวกติดกัน</dt><dd>${cycles} รอบ</dd></div></dl></section>`;
};

/* ── Egg bank ── */
const goalName = g => String(g.GoalName ?? '');
const goalLeft = g => (Number(g.TargetAmount) || 0) - data.transactions.filter(t => t.Type === 'Saving' && t.Category === goalName(g)).reduce((s, t) => s + (t.IsDeduct ? -1 : 1) * Number(t.Amount), 0);
const currentEggs = () => {
    const names = new Set(data.goals.map(goalName)), usable = s => s && names.has(s.goal) && !store.closed.includes(core.eggKey(s));
    return usable(store.active) ? store.active : core.eggSets(data.transactions).filter(usable).at(-1) || null;
};
// Saved but not in the loaded data yet (the refresh after saving failed): keep these shut to a second tap.
const justOpened = new Map();
const eggState = set => {
    const p = core.eggProgress(set, data.transactions);
    for (const egg of p.eggs) {
        const amount = justOpened.get(core.eggKey(set) + '#' + egg.number);
        if (egg.openedAmount === null && amount) { egg.openedAmount = amount; p.opened++; p.saved += amount; }
    }
    p.done = p.opened === set.count;
    return p;
};
const eggDraft = { goal: '', count: 50, total: '' };
const nextSetNumber = goal => 1 + Math.max(0, ...[...core.eggSets(data.transactions), store.active, ...store.closed.map(k => { const p = k.split('|'); return { goal: p.slice(0, -3).join('|'), set: Number(p.at(-3)) }; })].filter(s => s?.goal === goal).map(s => s.set));
const eggSetup = () => {
    const goal = data.goals.find(g => goalName(g) === eggDraft.goal), total = Math.round(Number(eggDraft.total));
    if (!goal) return { error: 'เลือกเป้าหมายก่อน' };
    if (!(total >= eggDraft.count * core.EGG_MIN_AVERAGE)) return { error: `ไข่ ${eggDraft.count} ฟองต้องมียอดรวมอย่างน้อย ${baht(eggDraft.count * core.EGG_MIN_AVERAGE)} บาท` };
    if (total > 1e8) return { error: 'ยอดรวมสูงสุด 100 ล้านบาท' };
    const set = { goal: eggDraft.goal, set: nextSetNumber(eggDraft.goal), count: eggDraft.count, total }, amounts = core.eggAmounts(set);
    return { set, min: Math.min(...amounts), max: Math.max(...amounts) };
};
const eggTint = number => 'egg-' + number % 5;
const eggHint = () => { const s = eggSetup(); return s.error || `แต่ละฟองมีเงิน ${baht(s.min)} ถึง ${baht(s.max)} บาท เปิดครบทุกฟองได้ ${baht(s.set.total)} บาทพอดี`; };
const eggsHTML = () => {
    const head = (note, extra = '') => `<div class="quest-head"><h3>${icon('box')} ไข่ออมเงิน</h3>${extra}</div><p class="quest-note">${note}</p>`;
    const wrap = inner => `<section class="retro-panel quest-eggs" id="quest-eggs" aria-label="ไข่ออมเงิน">${inner}</section>`;
    const set = currentEggs();
    if (set) {
        const p = eggState(set);
        return wrap(head(`${app.escapeHtml(set.goal)} · ชุดที่ ${set.set}`, p.done ? '' : '<button type="button" class="quest-link" data-egg="close">เลิกชุดนี้</button>') + `
            <div class="egg-status"><p><strong>${p.opened}</strong>/${set.count} ฟอง</p><p><strong>${baht(p.saved)}</strong> จาก ${baht(set.total)} บาท</p></div>
            <div class="quest-bar" role="progressbar" aria-label="ไข่ที่เปิดแล้ว" aria-valuemin="0" aria-valuemax="${set.count}" aria-valuenow="${p.opened}"><span style="width:${p.opened / set.count * 100}%"></span></div>
            ${p.done ? `<div class="egg-done">${icon('gem', 'i3d-hero')}<p>เปิดครบทั้งรัง เก็บได้ ${baht(p.saved)} บาท โดยไม่รู้สึกตัว</p><button type="button" class="quest-primary" data-egg="close">เริ่มรังใหม่</button></div>`
                : `<button type="button" class="quest-primary" data-egg="random">สุ่มให้หนึ่งฟอง</button><p class="quest-note">หรือแตะฟองที่ถูกชะตา ยอดข้างในสุ่มไว้แล้ว</p>`}
            <ul class="egg-grid" data-count="${set.count}">${p.eggs.map(e => `<li>${e.openedAmount === null ? `<button type="button" class="egg ${eggTint(e.number)}" data-egg="${e.number}" aria-label="ไข่ฟองที่ ${e.number} ยังไม่เปิด">${e.number}</button>` : `<span class="egg is-open" role="img" aria-label="ไข่ฟองที่ ${e.number} เก็บแล้ว ${baht(e.openedAmount)} บาท">${icon('coin')}<b>${e.openedAmount >= 1e4 ? app.shortMoney(e.openedAmount) : baht(e.openedAmount)}</b></span>`}</li>`).join('')}</ul>`);
    }
    const goals = data.goals.filter(g => goalName(g) && goalLeft(g) >= core.EGG_COUNTS[0] * core.EGG_MIN_AVERAGE), pitch = 'แบ่งเงินก้อนใหญ่เป็นไข่หลายฟอง แตะหนึ่งฟองเมื่อพร้อมเก็บ แล้วลุ้นว่าวันนี้เท่าไร';
    if (!goals.length) return wrap(head(pitch) + `<div class="egg-done">${icon('target', 'i3d-hero')}<p>${data.goals.length ? 'ทุกเป้าหมายใกล้ครบหรือครบหมดแล้ว ตั้งเป้าใหม่เพื่อวางไข่รังต่อไป' : 'ไข่ต้องมีเป้าหมายให้ฟัก สร้างเป้าหมายออมเงินก่อนหนึ่งอัน'}</p><button type="button" class="quest-primary" data-egg="goal">สร้างเป้าหมาย</button></div>`);
    if (!goals.some(g => goalName(g) === eggDraft.goal)) { eggDraft.goal = goalName(goals[0]); eggDraft.total = Math.floor(goalLeft(goals[0])); }
    const peek = `<ul class="egg-grid egg-peek" aria-hidden="true">${[7, 23, 4, 18, 31].map(n => `<li><span class="egg ${eggTint(n)}">${n}</span></li>`).join('')}</ul>`;
    return wrap(head(pitch) + `<div class="egg-start">${peek}<form id="egg-form" class="egg-form" novalidate>
        <fieldset><legend>เก็บเข้าเป้าหมายไหน</legend><div class="quest-chips">${goals.map(g => `<label><input type="radio" name="goal" value="${app.escapeHtml(goalName(g))}" ${goalName(g) === eggDraft.goal ? 'checked' : ''}><span>${app.escapeHtml(goalName(g))} <small>เหลือ ${baht(goalLeft(g))}</small></span></label>`).join('')}</div></fieldset>
        <fieldset><legend>จำนวนไข่</legend><div class="quest-chips">${core.EGG_COUNTS.map(n => `<label><input type="radio" name="count" value="${n}" ${n === eggDraft.count ? 'checked' : ''}><span>${n} ฟอง</span></label>`).join('')}</div></fieldset>
        <label class="egg-total">ยอดรวมทั้งรัง (บาท)<input type="number" name="total" class="retro-input" inputmode="numeric" min="0" step="1" value="${eggDraft.total}"></label>
        <p id="egg-hint" class="quest-note" aria-live="polite">${eggHint()}</p><button type="submit" class="quest-primary">วางไข่</button></form></div>`);
};
const redrawEggs = () => { const el = $('quest-eggs'); if (el) el.outerHTML = eggsHTML(); };
// Shelve every set known so far, or an older one found in the entries would take this one's place.
const closeEggs = () => {
    const keys = [currentEggs(), ...core.eggSets(data.transactions)].filter(Boolean).map(core.eggKey);
    store.closed = [...new Set([...store.closed, ...keys])]; store.active = null; saveStore(); redrawEggs();
};

const dialog = (id, label) => {
    let el = $(id);
    if (!el) {
        el = document.createElement('dialog'); el.id = id; el.className = 'quest-dialog'; el.setAttribute('aria-label', label);
        el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) el.close(); });
        document.body.append(el);
    }
    return el;
};
let eggTimer = 0;
const openEgg = (set, egg) => {
    const el = dialog('egg-dialog', 'เปิดไข่ออมเงิน'), { dailySpend } = core.freedom(data.transactions, today), size = egg.amount / (set.total / set.count);
    el.innerHTML = `<div class="quest-dialog-body"><div class="egg-stage" aria-hidden="true"><i class="i3d i3d-coin"></i><span class="egg egg-big ${eggTint(egg.number)}">${egg.number}</span></div>
        <div class="egg-reveal" aria-live="polite"></div></div>`;
    const reveal = () => {
        if (!el.open) return;
        el.classList.add('is-cracked');
        el.querySelector('.egg-reveal').innerHTML = `<p class="quest-note">${size < 0.6 ? 'ฟองนี้ใจดี' : size > 1.4 ? 'โดนฟองใหญ่ สูดหายใจลึก ๆ' : 'กำลังดี'}</p><p class="egg-amount"><strong>${baht(egg.amount)}</strong> บาท</p>
            <p class="quest-note">เข้า “${app.escapeHtml(set.goal)}”${dailySpend ? ` · ซื้อเวลาอิสระเพิ่ม ${timeBought(egg.amount, dailySpend)}` : ''}</p>
            <button type="button" class="quest-primary" data-save>โอนเข้าบัญชีออมแล้ว บันทึกเลย</button><button type="button" class="quest-secondary" data-close>เก็บกลับเข้ารัง</button>
            <button type="button" class="quest-link" data-edit>แก้ยอดหรือวันที่ก่อนบันทึก</button>`;
        const entry = { Type: 'Saving', Category: set.goal, Amount: egg.amount, Description: core.eggTag(set, egg.number) };
        el.querySelector('[data-edit]').addEventListener('click', () => { el.close(); app.openDraft({ ...entry, Date: inputDate(new Date()) }); });
        el.querySelector('[data-save]').addEventListener('click', async () => {
            el.close(); // The app's loading cover and messages sit below an open dialog.
            if (!await app.saveEntry({ ...entry, Date: inputDate(new Date()) + 'T12:00:00', Mood: '', IsDeduct: false }, `🪙 ไข่ฟองที่ ${egg.number} เก็บแล้ว ${baht(egg.amount)} บาท`)) return;
            justOpened.set(core.eggKey(set) + '#' + egg.number, egg.amount); redrawEggs();
            if (!$('win-dialog')?.open) confetti();
        });
        el.querySelector('[data-save]').focus({ preventScroll: true });
    };
    clearTimeout(eggTimer); el.classList.remove('is-cracked'); el.showModal();
    if (reduceMotion.matches) reveal(); else eggTimer = setTimeout(reveal, 950);
};

/* ── Time machine ── */
const plan = { monthly: null, rate: 8, years: 10, trims: new Set() };
let growthChart = null;
const machineInputs = () => ({ habit: core.investHabit(data.transactions, app.rangeFor, today), ideas: core.trimIdeas(data.transactions, app.rangeFor, today) });
const machineHTML = () => {
    const { habit, ideas } = machineInputs();
    if (plan.monthly === null) plan.monthly = Math.round(habit.monthly / 100) * 100 || 3000;
    const slider = (key, label, unit, min, max, step) => `<div class="machine-field"><label for="machine-${key}">${label}</label><span><input type="number" id="machine-${key}" class="retro-input" data-plan="${key}" inputmode="decimal" min="${min}" max="${key === 'monthly' ? 1e7 : max}" step="${key === 'monthly' ? 'any' : step}" value="${plan[key]}"> ${unit}</span>
        <input type="range" data-plan="${key}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${plan[key]}"></div>`;
    return `<section class="retro-panel quest-machine" aria-label="ไทม์แมชชีนเงินลงทุน"><div class="quest-head"><h3>${icon('invest')} ไทม์แมชชีนเงินลงทุน</h3></div>
        <p class="quest-note">เริ่มจากต้นทุนที่ลงไว้แล้ว ${baht(habit.invested)} บาท${habit.monthly ? ` · ช่วงหลังคุณลงทุนเฉลี่ยรอบละ ${baht(habit.monthly)} บาท` : ''}</p>
        <div class="machine-body"><div class="machine-controls">${slider('monthly', 'ลงทุนเดือนละ', 'บาท', 0, Math.max(20000, Math.ceil(habit.monthly * 3 / 1000) * 1000), 100)}${slider('rate', 'ผลตอบแทนต่อปี', '%', 0, 15, 0.5)}${slider('years', 'นานแค่ไหน', 'ปี', 1, 40, 1)}
            ${ideas.length ? `<fieldset><legend>ถ้าลดสิ่งเหล่านี้ลง 20% แล้วโยกมาลงทุน</legend><div class="quest-chips">${ideas.map(i => `<label><input type="checkbox" data-trim="${app.escapeHtml(i.category)}" ${plan.trims.has(i.category) ? 'checked' : ''}><span>${app.escapeHtml(i.category)} <small>+${baht(i.monthly)}/เดือน</small></span></label>`).join('')}</div></fieldset>` : ''}</div>
        <div class="machine-result"><div id="machine-summary" aria-live="polite"></div><div class="machine-chart"><canvas id="machine-chart" role="img" aria-label="กราฟเงินที่ใส่เองเทียบกับมูลค่ารวม มีตัวเลขรายปีในตารางด้านล่าง"></canvas></div>
            <details class="quest-how"><summary>ดูตัวเลขรายปี</summary><div class="machine-table"><table><thead><tr><th>ปีที่</th><th>เงินที่ใส่เอง</th><th>มูลค่ารวม</th></tr></thead><tbody id="machine-rows"></tbody></table></div></details></div></div>
        <p class="quest-note">เป็นการสมมติว่าผลตอบแทนเท่ากันทุกปี ของจริงขึ้นลงและขาดทุนได้ ยังไม่หักเงินเฟ้อ ภาษี และค่าธรรมเนียม</p></section>`;
};
const drawMachine = () => {
    if (!$('machine-summary')) return;
    const { habit, ideas } = machineInputs(), extra = ideas.filter(i => plan.trims.has(i.category)).reduce((s, i) => s + i.monthly, 0);
    const base = { start: Math.max(0, habit.invested), rate: plan.rate, years: plan.years };
    const points = core.projectGrowth({ ...base, monthly: plan.monthly + extra }), end = points.at(-1), without = core.projectGrowth({ ...base, monthly: plan.monthly }).at(-1);
    const milestone = [1e5, 5e5, 1e6, 2e6, 3e6, 5e6, 1e7, 2e7, 3e7, 5e7, 1e8].findLast(m => m > base.start && m <= end.value), hit = milestone && points.find(p => p.value >= milestone);
    $('machine-summary').innerHTML = `<p class="quest-note">อีก ${plan.years} ปี (พ.ศ. ${today.getFullYear() + 543 + plan.years}) อาจมี</p><p class="machine-value"><strong>${baht(end.value)}</strong> บาท</p>
        <p class="quest-note">ใส่เอง ${baht(end.paid)} · เงินงอกเอง <b>${baht(end.value - end.paid)}</b>${hit ? ` · แตะ ${baht(milestone)} บาท ในปีที่ ${hit.year}` : ''}</p>
        ${extra ? `<p class="machine-extra">โยกมาเดือนละ ${baht(extra)} บาท ได้เพิ่มอีก ${baht(end.value - without.value)} บาท</p>` : ''}`;
    $('machine-rows').innerHTML = points.slice(1).map(p => `<tr><td>${p.year}</td><td>${baht(p.paid)}</td><td>${baht(p.value)}</td></tr>`).join('');
    if (typeof Chart !== 'function') return;
    const css = getComputedStyle(document.documentElement), token = n => css.getPropertyValue(n).trim(), dark = document.documentElement.classList.contains('dark');
    const series = [['มูลค่ารวม', 'value', dark ? '#12b886' : '#0e9f6e'], ['เงินที่ใส่เอง', 'paid', dark ? '#8b6cf5' : '#793cf0']];
    const datasets = series.map(([label, key, color]) => ({ label, data: points.map(p => p[key]), borderColor: color, backgroundColor: color + '1a', fill: 'origin', borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: color, tension: 0 }));
    const labels = points.map(p => p.year ? 'ปีที่ ' + p.year : 'วันนี้'), ink = token('--text-muted'), grid = token('--rp-grid');
    if (growthChart?.canvas !== $('machine-chart')) { growthChart?.destroy(); growthChart = null; }
    if (!growthChart) growthChart = new Chart($('machine-chart'), { type: 'line', data: { labels, datasets }, options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'line', boxWidth: 24, padding: 16 } }, tooltip: app.chartTooltip },
        scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } }, y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5, callback: n => app.shortMoney(n) } } } } });
    Object.assign(growthChart.data, { labels, datasets });
    const o = growthChart.options; o.plugins.legend.labels.color = o.scales.x.ticks.color = o.scales.y.ticks.color = ink; o.scales.y.grid.color = grid;
    growthChart.update('none');
};

/* ── Badges ── */
const badgeList = () => core.badges({ transactions: data.transactions, goals: data.goals, rangeFor: app.rangeFor, today });
const badgesHTML = () => {
    const list = badgeList(), earned = list.filter(b => b.earned).sort((a, b) => b.earned - a.earned), locked = list.filter(b => !b.earned).sort((a, b) => b.progress - a.progress);
    const item = b => `<li class="${b.earned ? 'is-earned' : ''}">${icon(b.icon)}<div><strong>${b.name}</strong><span>${b.hint}</span>${b.earned ? `<em>ได้เมื่อ ${dateText(b.earned)}</em>` : `<div class="quest-bar" role="progressbar" aria-label="ความคืบหน้า" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(b.progress * 100)}"><span style="width:${b.progress * 100}%"></span></div>`}</div></li>`;
    const near = locked.slice(0, 4), far = locked.slice(4);
    return `<section class="retro-panel quest-badges" aria-label="เหรียญตรา"><div class="quest-head"><h3>${icon('gem')} เหรียญตรา</h3><b>${earned.length}/${list.length}</b></div><p class="quest-note">ได้แล้วได้เลย ถอนเงินทีหลังก็ไม่ริบคืน</p>
        <ul>${[...earned, ...near].map(item).join('')}</ul>${far.length ? `<details class="quest-how"><summary>ดูอีก ${far.length} เหรียญที่รออยู่</summary><ul>${far.map(item).join('')}</ul></details>` : ''}</section>`;
};

/* ── Celebrations: each win once per device; the first visit only takes note of what is already there ── */
const confetti = () => {
    if (reduceMotion.matches) return;
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), colors = ['#f5c451', '#7c3aed', '#3569f5', '#10b981', '#ff6fa8'];
    canvas.className = 'quest-confetti'; canvas.width = innerWidth; canvas.height = innerHeight;
    (document.querySelector('dialog[open]') || document.body).append(canvas); // Inside an open dialog, or it would sit underneath.
    const bits = Array.from({ length: 110 }, (_, i) => ({ x: innerWidth / 2, y: innerHeight * 0.45, vx: (Math.random() - 0.5) * 15, vy: -Math.random() * 15 - 4, r: Math.random() * 6, spin: (Math.random() - 0.5) * 0.4, size: 5 + Math.random() * 6, color: colors[i % 5] }));
    const start = performance.now();
    const frame = now => {
        const age = now - start; g.clearRect(0, 0, canvas.width, canvas.height);
        if (age > 2400 || !canvas.isConnected) return canvas.remove();
        g.globalAlpha = Math.min(1, (2400 - age) / 600);
        for (const b of bits) { b.vy += 0.38; b.vx *= 0.985; b.x += b.vx; b.y += b.vy; b.r += b.spin; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.color; g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2); g.restore(); }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
};
const showWins = wins => {
    const el = dialog('win-dialog', 'ยินดีด้วย');
    el.innerHTML = `<div class="quest-dialog-body"><h3>${wins.length > 1 ? `ได้มาทีเดียว ${wins.length} อย่าง` : wins[0].heading}</h3><ul class="${wins.length > 1 ? 'is-many' : ''}">${wins.map(w => `<li>${icon(w.icon)}<div><strong>${w.name}</strong><span>${w.text}</span></div></li>`).join('')}</ul><button type="button" class="quest-primary" data-close>ไปต่อ</button></div>`;
    el.showModal(); confetti();
};
const checkWins = () => {
    // Wait for a quiet moment: nothing is marked as seen, so the next render picks it up.
    if (!data.transactions.length || document.querySelector('dialog[open], .modal-backdrop.open')) return;
    const anchor = core.runningAnchor(app.rangeFor, today), cycle = inputDate(app.rangeFor(anchor).startDate), quests = questsFor(anchor), earned = badgeList().filter(b => b.earned);
    const level = core.levelFor(core.freedom(data.transactions, today).days), done = quests.filter(q => q.status === 'done').map(q => q.id), seen = store.seen, wins = [];
    if (seen) {
        if (level.index > seen.level) wins.push({ heading: 'เลเวลอัป!', icon: level.level.icon, name: `เลเวล ${level.index + 1} ${level.level.name}`, text: `เงินเก็บเลี้ยงชีวิตได้ ${level.level.days.toLocaleString('th-TH')} วันแล้ว` });
        earned.filter(b => !seen.badges.includes(b.id)).forEach(b => wins.push({ heading: 'ได้เหรียญใหม่!', icon: b.icon, name: b.name, text: b.hint }));
        if (seen.cycle < cycle && seen.cycle.slice(8) === cycle.slice(8)) { // A changed cutoff day is not a finished cycle.
            const last = questScore(questsFor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1)));
            if (last.done) wins.push({ heading: 'ปิดรอบแล้ว!', icon: 'game', name: `ภารกิจรอบก่อนสำเร็จ ${last.done}/${last.total}`, text: 'รอบใหม่เริ่มแล้ว เป้าขยับตามฝีมือคุณ' });
        }
    }
    const before = seen?.cycle === cycle ? seen.quests : [], fresh = done.filter(id => !before.includes(id));
    store.seen = { cycle, level: Math.max(level.index, seen?.level ?? 0), badges: [...new Set([...(seen?.badges || []), ...earned.map(b => b.id)])], quests: [...new Set([...before, ...done])] };
    if (JSON.stringify(store.seen) !== JSON.stringify(seen)) saveStore();
    if (wins.length) showWins(wins);
    else if (seen && fresh.length) app.showToast(`🎮 ภารกิจสำเร็จ: ${fresh.map(id => QUESTS[id].title(quests.find(q => q.id === id))).join(', ')}`, 'success', 5000);
};

/* ── Drawing ── */
const drawTeaser = () => {
    const el = $('quest-teaser'); el.hidden = !data.transactions.length; if (el.hidden) return;
    const f = core.freedom(data.transactions, today), l = core.levelFor(f.days), s = core.weekStreak(data.transactions, today), score = questScore(questsFor(core.runningAnchor(app.rangeFor, today)));
    el.innerHTML = `${icon(l.level.icon)}<span class="quest-teaser-main"><strong>${f.days === null ? `เลเวล ${l.index + 1} ${l.level.name}` : `อิสรภาพ ${baht(Math.floor(f.days))} วัน`}</strong><small>${f.days === null ? 'บันทึกรายจ่ายครบ 14 วันแล้วจะเห็นวันอิสรภาพ' : `เลเวล ${l.index + 1} · ${l.level.name}`}</small></span>
        <span class="quest-teaser-stat">${icon('fire')}<b>${s.current}</b><small>สัปดาห์ติด</small></span><span class="quest-teaser-stat">${icon('game')}<b>${score.done}/${score.total}</b><small>ภารกิจ</small></span><i class="ph-bold ph-caret-right" aria-hidden="true"></i>`;
};
const drawPage = () => {
    $('quest-root').innerHTML = `${heroHTML()}<div class="quest-columns">${questsHTML()}${streakHTML()}</div>${eggsHTML()}${machineHTML()}${badgesHTML()}`;
    $('quest-fallback').hidden = true; drawMachine();
};
let lastTransactions = null, lastGoals = null;
const update = detail => {
    if (!detail || !window.mmApp) return;
    app = window.mmApp; data = detail; today = new Date();
    if (!store) loadStore();
    if (data.transactions !== lastTransactions) justOpened.clear(); // Fresh data already holds the saved eggs.
    // Redraw only for new data, another cycle or a new day, so typing in the page's own fields is never lost.
    const sign = [+data.startDate, +data.endDate, inputDate(today)].join();
    if (data.page === 'quest-page' && (sign !== drawn || data.transactions !== lastTransactions || data.goals !== lastGoals || !$('quest-root').childElementCount)) { drawPage(); drawn = sign; lastGoals = data.goals; lastTransactions = data.transactions; }
    if (data.page === 'dashboard-page') drawTeaser();
    checkWins();
};

$('quest-teaser').addEventListener('click', () => app.openPage('quest-page'));
const root = $('quest-root');
root.addEventListener('click', e => {
    const button = e.target.closest('button'); if (!button) return;
    if (button.dataset.draft) app.openDraft({ Type: button.dataset.draft });
    else if (button.dataset.scroll) $(button.dataset.scroll).scrollIntoView({ behavior: 'smooth', block: 'start' });
    else if (button.dataset.egg) {
        const what = button.dataset.egg, set = currentEggs();
        if (what === 'goal') return app.openGoalSettings();
        if (!set) return;
        const p = eggState(set), shut = p.eggs.filter(egg => egg.openedAmount === null);
        if (what === 'close') { if (p.done || !p.opened || confirm('เลิกชุดนี้ใช่ไหม เงินที่เก็บไปแล้วยังอยู่ในเป้าหมายครบ แต่ไข่ที่เหลือจะหายไป')) closeEggs(); }
        else { const egg = what === 'random' ? shut[Math.floor(Math.random() * shut.length)] : shut.find(egg => egg.number === Number(what)); if (egg) openEgg(set, egg); }
    }
});
root.addEventListener('input', e => {
    const el = e.target;
    if (el.closest('#egg-form')) {
        if (el.name === 'goal') { eggDraft.goal = el.value; eggDraft.total = Math.floor(goalLeft(data.goals.find(g => goalName(g) === el.value))); el.form.elements.total.value = eggDraft.total; }
        else if (el.name === 'count') eggDraft.count = Number(el.value);
        else eggDraft.total = el.value;
        $('egg-hint').textContent = eggHint();
    } else if (el.dataset.plan) {
        const key = el.dataset.plan, value = Number(el.value);
        if (el.value === '' || !Number.isFinite(value)) return;
        const range = root.querySelector(`[type=range][data-plan=${key}]`);
        plan[key] = Math.min(key === 'monthly' ? 1e7 : Number(range.max), Math.max(Number(range.min), key === 'years' ? Math.round(value) : value));
        root.querySelectorAll(`[data-plan=${key}]`).forEach(other => { if (other !== el) other.value = plan[key]; });
        drawMachine();
    } else if (el.dataset.trim) { if (el.checked) plan.trims.add(el.dataset.trim); else plan.trims.delete(el.dataset.trim); drawMachine(); }
});
// A number typed outside the limits snaps to the value in use when the field is left.
root.addEventListener('change', e => { if (e.target.dataset.plan) e.target.value = plan[e.target.dataset.plan]; });
root.addEventListener('submit', e => {
    if (e.target.id !== 'egg-form') return;
    e.preventDefault();
    const s = eggSetup(); if (s.error) { app.showToast(s.error, 'error'); return e.target.elements.total.focus(); }
    store.active = s.set; saveStore(); redrawEggs(); $('quest-eggs').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
new MutationObserver(() => { if (app) drawMachine(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('mm:render', e => update(e.detail));
if (window.__mmLastRender) update(window.__mmLastRender);
