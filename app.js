/* 株・配当・暗号資産 確定申告防衛チェッカー — pure logic + thin UI. localStorage key: stock_crypto_tax_checker_v1 */
(function (root) {
  'use strict';
  var STORE_KEY = 'stock_crypto_tax_checker_v1';
  var num = function (v) { v = Number(v); return isFinite(v) ? v : 0; };
  var pos = function (v) { v = num(v); return v > 0 ? v : 0; };
  // 令和8年分 特定親族特別控除（参考目安）: 合計所得金額の上限(円) → 控除額(円)
  var TOKUTEI_TABLE = [[850000, 630000], [900000, 610000], [950000, 510000], [1000000, 410000], [1050000, 310000], [1100000, 210000], [1150000, 110000], [1200000, 60000], [1230000, 30000]];
  var DEFAULTS = { basicDeduction: 1040000, tax: 0.20315, fuyoLimit: 620000, tokuteiLimit: 1230000, crypto20: 200000 };
  function salaryIncome(salary) { // 給与所得（令和7年分以降の給与所得控除・参考目安）
    var x = pos(salary), d;
    if (x <= 1625000) d = 650000;
    else if (x <= 1800000) d = x * 0.4 - 100000;
    else if (x <= 3600000) d = x * 0.3 + 80000;
    else if (x <= 6600000) d = x * 0.2 + 440000;
    else if (x <= 8500000) d = x * 0.1 + 1100000;
    else d = 1950000;
    return Math.max(0, Math.round(x - d));
  }
  function dependencyStatus(G, limits) {
    limits = limits || DEFAULTS; G = num(G);
    if (G <= limits.fuyoLimit) return { kind: 'fuyo', label: '扶養控除（特定扶養）の対象', deduction: 630000 };
    for (var i = 0; i < TOKUTEI_TABLE.length; i++) if (G <= TOKUTEI_TABLE[i][0] && G <= limits.tokuteiLimit) return { kind: 'tokutei', label: '特定親族特別控除', deduction: TOKUTEI_TABLE[i][1] };
    return { kind: 'none', label: '控除なし（扶養外れ）', deduction: 0 };
  }
  function incomeTax(taxable) { // 所得税＋復興（総合課税の簡易計算）
    var t = pos(taxable), b = [[1950000, .05, 0], [3300000, .10, 97500], [6950000, .20, 427500], [9000000, .23, 636000], [18000000, .33, 1536000]], i;
    for (i = 0; i < b.length; i++) if (t <= b[i][0]) return Math.round((t * b[i][1] - b[i][2]) * 1.021);
    return Math.round((t * .40 - 2796000) * 1.021);
  }
  function analyze(inp) {
    var o = Object.assign({}, DEFAULTS, inp || {});
    var isDependent = o.attr === 'student' || o.attr === 'dependent';
    var salary = pos(o.salary), misc = num(o.misc), crypto = num(o.crypto);
    var gain = num(o.stockGain), divD = pos(o.divDomestic), divO = pos(o.divOther);
    var parentRate = (num(o.parentIncomeRatePct) + num(o.parentResidentRatePct === undefined || o.parentResidentRatePct === '' ? 10 : o.parentResidentRatePct)) / 100;
    var base = salaryIncome(salary) + Math.max(0, misc + crypto); // 雑所得の損失は他と通算しない（簡易）
    var div = divD + divO;
    var rate = o.tax;
    // 申告不要: 特定口座分は合計所得に入らない
    var G0 = base;
    // 申告分離（配当も分離を選択）: 譲渡損と配当を通算
    var sepNet = gain < 0 ? Math.max(0, div + gain) : gain + div;
    var Gsep = base + sepNet;
    var offset = gain < 0 ? Math.min(-gain, div) : 0;
    var refundSep = Math.round(offset * rate);
    // 総合課税（配当のみ総合、譲渡損益は申告不要のままの簡易）
    var Gcomp = base + div;
    var taxable = Math.max(0, Gcomp - num(o.basicDeduction));
    var credit = Math.round(divD * 0.10);
    var taxCalc = Math.max(0, incomeTax(taxable) - credit);
    var withheldIT = Math.round(div * 0.15315);
    var refundComp = Math.max(0, withheldIT - taxCalc);
    var st0 = dependencyStatus(G0, o), stSep = dependencyStatus(Gsep, o), stComp = dependencyStatus(Gcomp, o);
    var parentLoss = function (st) { return isDependent ? Math.round(Math.max(0, st0.deduction - st.deduction) * parentRate) : 0; };
    var opts = [
      { key: 'none', label: '申告しない（申告不要）', G: G0, filingBenefit: 0, parentLoss: 0 },
      { key: 'sep', label: '申告分離課税（損益通算・繰越）', G: Gsep, filingBenefit: refundSep, parentLoss: parentLoss(stSep) },
      { key: 'comp', label: '総合課税（配当控除）', G: Gcomp, filingBenefit: refundComp, parentLoss: parentLoss(stComp) }
    ];
    opts.forEach(function (x) { x.net = x.filingBenefit - x.parentLoss; x.status = dependencyStatus(x.G, o); });
    var best = opts[0];
    opts.forEach(function (x) { if (x.net > best.net) best = x; });
    // 20万円ルール・住民税
    var otherIncome = Math.max(0, misc) + Math.max(0, crypto);
    var alerts = [];
    var mustFile = false, residentOnly = false;
    if (crypto < 0) alerts.push('暗号資産の損失は株式等と損益通算できず、翌年への繰越もできません（雑所得）。');
    if (otherIncome > o.crypto20) { mustFile = true; alerts.push('給与以外の所得（暗号資産・副業の雑所得）が20万円を超えるため、確定申告が必要です。'); }
    else if (otherIncome > 0 && o.refund) alerts.push('還付申告（医療費控除・ふるさと納税・源泉還付等）をする場合、20万円以下の雑所得・暗号資産利益も合算申告が必須です（20万円ルールは無効）。');
    else if (otherIncome > 0) { residentOnly = true; alerts.push('所得税の申告は不要でも、住民税の申告は別途必要です（20万円ルールは所得税のみ）。'); }
    if (isDependent && salary === 0 && otherIncome > 0) alerts.push('給与収入がない被扶養者は20万円特例の対象外です。本人の基礎控除・親の扶養判定で確認してください。');
    if (o.nationalHealth) alerts.push('国保加入世帯は、申告により国民健康保険料が上がる可能性があります。');
    if (isDependent && st0.kind !== stSep.kind) alerts.push('申告すると扶養区分が「' + st0.label + '」→「' + stSep.label + '」に変わる可能性があります。');
    var verdict;
    if (mustFile) verdict = 'mustfile';
    else if (best.key === 'sep') verdict = 'sep';
    else if (best.key === 'comp') verdict = 'comp';
    else if (residentOnly) verdict = 'resident';
    else verdict = 'none';
    return { salaryIncome: salaryIncome(salary), base: base, G0: G0, Gsep: Gsep, Gcomp: Gcomp, options: opts, best: best.key,
      verdict: verdict, alerts: alerts, mustFile: mustFile, residentOnly: residentOnly, isDependent: isDependent, parentRate: parentRate,
      deadlines: { lastTrade: '2026-12-28', lastDelivery: '2026-12-30', filing: '2027-03-15' } };
  }
  var VERDICT = { none: '申告しない（申告不要）が有利', sep: '申告分離課税で損益通算・繰越が有利', comp: '総合課税（配当控除）が有利', mustfile: '確定申告必須（20万円超等）', resident: '住民税のみ申告必須' };
  var api = { analyze: analyze, salaryIncome: salaryIncome, dependencyStatus: dependencyStatus, incomeTax: incomeTax, TOKUTEI_TABLE: TOKUTEI_TABLE, VERDICT: VERDICT, STORE_KEY: STORE_KEY, DEFAULTS: DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TaxCheck = api;

  if (typeof document === 'undefined') return;
  var $ = function (id) { return document.getElementById(id); };
  var yen = function (n) { return Math.round(n).toLocaleString() + '円'; };
  var FIELDS = ['attr', 'salary', 'misc', 'stockGain', 'divDomestic', 'divOther', 'crypto', 'refund', 'nationalHealth', 'parentIncomeRatePct', 'parentResidentRatePct', 'basicDeduction', 'tokuteiLimit', 'fuyoLimit'];
  function read() { var o = {}; FIELDS.forEach(function (f) { var e = $(f); if (e) o[f] = e.type === 'checkbox' ? e.checked : (e.tagName === 'SELECT' ? e.value : e.value); }); return o; }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function render() {
    var r = analyze(read());
    var h = '<div class="badge">' + VERDICT[r.verdict] + '</div>';
    h += '<div class="card"><h3>世帯トータル損益の比較 <span class="tag">参考目安（2026年12月時点）</span></h3><table><tr><th>選択肢</th><th>合計所得</th><th>扶養区分</th><th>還付等</th><th>親の増税</th><th>世帯損益</th></tr>';
    r.options.forEach(function (x) { h += '<tr' + (x.key === r.best ? ' class="best"' : '') + '><td>' + x.label + '</td><td>' + yen(x.G) + '</td><td>' + (r.isDependent ? x.status.label : '—') + '</td><td>' + yen(x.filingBenefit) + '</td><td>' + yen(x.parentLoss) + '</td><td>' + yen(x.net) + '</td></tr>'; });
    h += '</table></div>';
    if (r.alerts.length) h += '<div class="card warn"><h3>⚠ アラート</h3><ul>' + r.alerts.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
    h += '<div class="card"><h3>年内損出しリマインダー</h3><ul><li>国内株 年内最終約定日：2026-12-28（月）／受渡：12-30（水）</li><li>確定申告期限：2027-03-15</li></ul>' +
      '<a href="https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('株・暗号資産 年内損出し最終約定日') + '&dates=20261228/20261229" target="_blank" rel="noopener">12/28をカレンダーに追加</a> ・ ' +
      '<a href="https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('確定申告期限') + '&dates=20270315/20270316" target="_blank" rel="noopener">3/15をカレンダーに追加</a></div>';
    $('result').innerHTML = h;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(read())); } catch (e) {}
  }
  var CHECK = '□ 特定口座の年間取引報告書で損益を確認\n□ 親（扶養者）に合計所得金額の見込みを共有\n□ 12/28までに損出し要否を判断\n□ 暗号資産の年間損益を計算（20万円以下でも住民税申告）\n□ 還付申告予定があれば雑所得も合算';
  function init() {
    try { var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); if (s) FIELDS.forEach(function (f) { var e = $(f); if (e && s[f] !== undefined) { if (e.type === 'checkbox') e.checked = !!s[f]; else e.value = s[f]; } }); } catch (e) {}
    FIELDS.forEach(function (f) { var e = $(f); if (e) e.addEventListener('input', render); });
    $('copy').addEventListener('click', function () { try { navigator.clipboard.writeText(CHECK); $('copy').textContent = 'コピーしました'; } catch (e) { window.prompt('コピーしてください', CHECK); } });
    render();
  }
  document.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
