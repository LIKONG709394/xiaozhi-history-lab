// Dynamic Policy Verification Tab (operates strictly on freshly generated MC tasks).
import {$, el, notice, save} from './ui.js';
import {policies} from './content.js';
import {labels} from './policy.js';
import {metrics} from './assessment.js';

const metricLabels = [
  ['passed', '通過回合'],
  ['matched', '一致事件'],
  ['missed', '漏發提示'],
  ['extra', '多發提示'],
  ['afterClose', '結束後給提示'],
  ['wrongLevel', '層級不符'],
  ['errors', '接口錯誤']
];

const roles = {help: '主動求助', match: '模擬答對', miss1: '模擬錯項一', miss2: '模擬錯項二'};

function agrees(e) {
  return !!e.actual && e.actual.decision === e.expected.decision && e.actual.level === e.expected.level;
}

function describe(action) {
  return action ? labels[action.decision] + ' / L' + action.level : '未取得決定';
}

export function createEvaluateView({post, getActivePack, getSessionIds, isGenerating, timingConfig}) {
  let report = null;
  let active = null;

  function currentDynamicMcTasks() {
    const pack = getActivePack();
    return pack ? pack.tasks.filter(t => t.kind === 'mc') : [];
  }

  function controls(busy) {
    $('run').disabled = busy || isGenerating();
    $('scope').disabled = $('eval-engine').disabled = busy;
    $('stop').hidden = !busy;
  }

  function estimate() {
    const scope = $('scope').value;
    const count = currentDynamicMcTasks().length;
    const [runs, events] = scope === 'all' ? [12 * count, 40 * count] : scope === 'first' ? [12, 40] : [2, 6];
    $('estimate').textContent = '共 ' + runs + ' 回合、' + events + ' 個事件。模擬作答以角色表示，不顯示正確選項。' +
      ($('eval-engine').value === 'external' ? '每個事件會呼叫一次外部模型。' : '');
  }

  function drawReport() {
    const m = metrics(report?.runs || []);
    $('stats').replaceChildren(...metricLabels.map(([key, title]) => {
      const node = el('div', undefined, 'metric');
      const value = key === 'passed'
        ? m.passed + ' / ' + (report?.planned_runs ?? 0)
        : key === 'matched'
          ? m.matched + ' / ' + m.events
          : String(m[key]);
      node.append(el('strong', value), el('span', title));
      return node;
    }));
    if (!report) {
      $('result-type').textContent = '待執行';
      $('policy-totals').textContent = '';
      $('runs').replaceChildren(el('p', '按「開始動態檢驗」，查看本組每次作答的預期和實際提示。', 'muted'));
      $('export-report').disabled = true;
      return;
    }
    $('policy-totals').textContent = Object.entries(m.byMode)
      .map(([k, v]) => policies[k] + '：自動提示 ' + v.automatic + ' 次，應求助提示 ' + v.requested + ' 次')
      .join('。') + '。';
    $('result-type').textContent = report.engine !== 'rule' ? '模型檢驗結果' : '規則檢驗結果';
    $('export-report').disabled = !report.runs.length || !!active;
    const mc = currentDynamicMcTasks();
    const rows = report.runs.filter(r => !$('fail-only').checked || !r.complete || r.events.some(e => !agrees(e)));
    const nodes = rows.map(r => {
      const t = mc.find(x => x.id === r.task) || {title: r.task, options: []};
      const details = el('details', undefined, 'run');
      const divergence = r.events.find(e => !agrees(e));
      const status = divergence ? '首個差異在第 ' + divergence.step + ' 步' : r.complete ? '通過' : '未完成';
      details.append(el('summary', t.title + ' · ' + policies[r.mode] + ' · ' + r.title + ' ｜ ' + status));
      const list = el('ol');
      r.events.forEach(e => list.append(el(
        'li',
        roles[e.action] + '　預期 ' + describe(e.expected) + '　實際 ' + describe(e.actual) + (e.error ? '　' + e.error : ''),
        agrees(e) ? '' : 'error-text'
      )));
      details.append(list);
      return details;
    });
    $('runs').replaceChildren(...(nodes.length ? nodes : [el('p', report.status === 'finished' ? '此篩選下沒有異常回合。' : '等待回合紀錄。', 'muted')]));
  }

  function syncAvailability() {
    const mc = currentDynamicMcTasks();
    const ready = mc.length > 0;
    $('eval-empty').hidden = ready;
    $('eval-workspace').hidden = !ready;
    if (ready) {
      $('eval-pack-title').textContent = getActivePack().guide.topic_title + '（' + mc.length + ' 道選擇題）';
      estimate();
      drawReport();
    }
  }

  function stopReplay() {
    if (!active) return;
    active.abort();
    active = null;
    controls(false);
  }

  function resetReport() {
    report = null;
    notice('progress', '尚未執行。');
  }

  function syncEngineFromPractice(value) {
    if (!active) {
      $('eval-engine').value = value;
      $('eval-engine').onchange();
    }
  }

  $('go-practice').onclick = () => { location.hash = '#practice'; };
  $('eval-engine').onchange = () => {
    $('scope').value = $('eval-engine').value === 'external' ? 'small' : 'all';
    estimate();
  };
  $('scope').onchange = estimate;
  $('fail-only').onchange = drawReport;
  $('stop').onclick = () => active?.abort();
  $('export-report').onclick = () => {
    if (report) save('xiaozhi-dynamic-' + report.engine + '-' + Date.now() + '.json', report);
  };

  $('run').onclick = async () => {
    const activePack = getActivePack();
    if (active || !activePack || isGenerating()) return;
    const engine = $('eval-engine').value;
    const scope = $('scope').value;
    let config;
    try { config = timingConfig(engine); } catch (error) { notice('progress', error.message, true); return; }
    const controller = new AbortController();
    const {signal} = controller;
    active = controller;
    const payload = {...getSessionIds(), scope};
    const runReport = {
      schema: 3,
      protocol: 'dynamic-on-demand-2',
      engine,
      scope,
      topic_pack: {
        query: activePack.query,
        learning_goal: activePack.learningGoal,
        learner_need: activePack.learnerNeed,
        title: activePack.guide.topic_title,
        generator_model: activePack.servedModel,
        mc_tasks: currentDynamicMcTasks()
      },
      model: config?.model || (engine === 'builtin' ? 'xiaozhi-timing-mlp-v1' : null),
      started_at: new Date().toISOString(),
      status: 'running',
      runs: []
    };
    report = runReport;
    controls(true);
    drawReport();
    let num = 0;
    try {
      const {runs} = await post('replay', payload, signal);
      signal.throwIfAborted();
      runReport.planned_runs = runs.length;
      runReport.planned_events = runs.reduce((n, r) => n + r.events.length, 0);
      for (const [index, test] of runs.entries()) {
        const row = {...test, complete: false, events: []};
        runReport.runs.push(row);
        for (const event of test.events) {
          signal.throwIfAborted();
          notice('progress', '動態檢驗 · 事件 ' + (num + 1) + ' / ' + runReport.planned_events + ' · ' + row.title);
          try {
            const {decision, level, model} = await post('replay', {...payload, engine, config, index, step: event.step}, signal);
            signal.throwIfAborted();
            row.events.push({...event, actual: {decision, level}, served_model: model});
            num++;
          } catch (e) {
            if (!signal.aborted) row.events.push({...event, actual: null, error: e.message});
            throw e;
          }
        }
        row.complete = true;
        drawReport();
      }
      runReport.status = 'finished';
      notice('progress', '已完成 ' + runs.length + ' 回合、' + num + ' 個事件。', false, 'success');
    } catch (e) {
      runReport.status = signal.aborted ? 'stopped' : 'error';
      runReport.error = signal.aborted ? '已停止檢驗。' : e.message;
      if (active === controller) notice('progress', runReport.error, !signal.aborted);
    } finally {
      runReport.finished_at = new Date().toISOString();
      runReport.metrics = metrics(runReport.runs);
      if (active === controller) {
        active = null;
        controls(false);
        drawReport();
      }
    }
  };

  return {
    syncAvailability,
    stopReplay,
    resetReport,
    controls: () => controls(!!active),
    syncEngineFromPractice
  };
}
