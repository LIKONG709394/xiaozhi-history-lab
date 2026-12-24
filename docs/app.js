import {callService} from './service.js?v=1315a';
// 小智研習室 frontend coordinator (modularized in V13 UI refactor; zero innerHTML).
import {$, el, notice, safeJson, save, flashFilled, readingGuide, readingLink, syllabusLinks, rights, citation, courseBanner} from './ui.js';
import {setupResearch} from './research.js';
import {isHint} from './policy.js';
import {createSyllabusView} from './syllabus-view.js';
import {createEvaluateView} from './evaluate-view.js';

let runtimeState = {external_ready: false};
let activePack = null;
let session = null;
let lesson = null;
let pending = null;
let current = 0;
let pageIndex = 0;
let working = false;
let generatingTopic = false;
let chatting = false;
let stageConfirmed = false;
let plannerOpen = true;
let inlineReadingActive = false;
let clockTimer = null;
let chatRequest = null;
let answerRequest = null;
let generation = null;
let reading = null;
let selectionTimer = null;
const seenTexts = new Set();

const storageKey = 'xiaozhi-history-lab:study:v4';
const practiceTasks = () => activePack?.tasks || [];
const ids = () => ({sessionId: session.id, packId: activePack.packId});
const lessonKeys = data => ({packId: data.packId, sessionId: data.sessionId});
const timingConfig = engine => engine === 'builtin' ? {provider: 'builtin'} : null;
const generatorConfigPayload = () => null;

// Measure sticky header height for scroll offsets & sticky panels.
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--bar-height', entry.target.offsetHeight + 'px');
}).observe(document.querySelector('.top'));

function friendlyError(message, status) {
  if (status === 422 && /assignments|evidence_pair|reference_answer|source_id|mode_type|rubric_points/i.test(String(message || ''))) {
    return 'AI 剛剛生成的題目格式未通過史料核對，請再按一次重試，或調整題數設定。';
  }
  return message || '服務回應錯誤。';
}

async function post(name, payload, signal) {
  const response = await callService(name, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
    signal
  });
  const data = await response.json();
  const budget=response.headers.get('X-Xiaozhi-Remaining');
  if(budget!==null||response.status===429&&data.error?.includes('AI 請求已用完')){
    runtimeState.remaining=Math.min(runtimeState.remaining??Infinity,budget===null?0:Number(budget));
    updateRuntimeBadge();
  }
  if (!response.ok) {
    throw Object.assign(Error(friendlyError(data.error, response.status)), {status: response.status, recovery: data.recovery});
  }
  return data;
}

function updateRuntimeBadge() {
  const ready = !!runtimeState.external_ready && runtimeState.remaining > 0;
  const pill = $('runtime-pill');
  pill.classList.toggle('ready', ready);
  pill.textContent = ready
    ? '公開測試版 · 餘 ' + runtimeState.remaining + ' 次'
    : '公開測試版 · 僅供閱讀';
  $('pilot-message').hidden = ready;
  $('pilot-message').textContent = '本輪 AI 研習暫未開放或共用額度已用完。仍可從 15 條問題選一條，按「站內讀原文」免費試答。';
}

function showCatalogue() {
  if (!runtimeState?.libraries) return;
  research.describe(runtimeState.holdings);
  syllabusView.render(runtimeState, $('source-mode').value);
}

async function fetchRuntime() {
  try {
    const res = await callService('runtime');
    if (res.ok) {
      runtimeState = await res.json();
      showCatalogue();
    }
  } catch {
    const link=el('a','開啟研習原站');link.href='https://xiaozhi-history-class.workspace-331033.chatgpt.site/?sample=all';link.rel='noopener noreferrer';link.target='_blank';$('pilot-message').replaceChildren('未能連接研習服務。你仍可選讀問題，或試試 ',link,'。');$('pilot-message').hidden=false;$('runtime-pill').textContent='服務暫未連接';return;
  }
  updateRuntimeBadge();
}

const evaluateView = createEvaluateView({
  post,
  getActivePack: () => activePack,
  getSessionIds: ids,
  isGenerating: () => generatingTopic,
  timingConfig
});

const syllabusView = createSyllabusView({
  onPickTopic(topic, need, syllabusId) {
    fillTopic(topic, need, syllabusId);
  },
  onReadText(query) {
    readText(query);
  },
  onTrackChange() {
    stageConfirmed = true;
    syncFlow();
  }
});

const research = setupResearch({$, el, post, syncSourceMode, rights});

function route() {
  const target = ['practice', 'evaluate'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'practice';
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== target; });
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + target) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (target === 'evaluate') evaluateView.syncAvailability();
}
window.addEventListener('hashchange', route);

function syncSourceMode() {
  const mode = $('source-mode').value;
  $('manual-sources').hidden = mode !== 'provided';
  $('manual-sources').disabled = generatingTopic || mode !== 'provided';
  $('source-note').textContent = {
    auto: '填《書名》可加卷次。小智會自動讀取並在本頁顯示節錄，優先查漢籍庫及 CBETA，站內試讀亦會查同名古籍轉錄。',
    academic: '只選用學術庫及政府原文。找不到指定書目時，可另選補充版本。',
    selected: '已選用館內兩段節錄。甲段用於導讀，乙段留待練習。請確認兩段都符合課題。',
    discover: '此模式使用中文維基文庫的社群轉錄本。請再對照館藏影像或學術版本。',
    provided: '適合中國歷史課本、檔案或館藏。兩段文字將按原樣用於研習，來源由你核實。'
  }[mode];
  $('read-direct').hidden = ['provided', 'selected'].includes(mode);
}

$('source-mode').onchange = () => {
  research.clear();
  syncSourceMode();
  showCatalogue();
};

$('use-excerpts').onclick = () => {
  if (generatingTopic) return;
  research.clear();
  $('source-mode').value = 'provided';
  syncSourceMode();
  showCatalogue();
  $('library-box').open = false;
  $('source-title-1').focus();
};

syncSourceMode();

function openLibrarySearch() {
  $('advanced-options').open = true;
  $('library-box').open = true;
}

function remember() {
  if (!activePack) return;
  const {shortDrafts, chats, choices} = session;
  try {
    sessionStorage.setItem(storageKey, safeJson({...ids(), current, shortDrafts, chats, choices, transfer: session.transfer}));
  } catch { /* Private browsing may disable storage. */ }
}

function rememberLesson() {
  if (!lesson && !pending) return;
  const saved = {
    ...lessonKeys(lesson || pending),
    quote: $('quote-input').value,
    parallel_quote: $('parallel-input').value,
    summary: $('lesson-summary').value,
    confidence: $('confidence').value,
    plan: readPlan()
  };
  try { sessionStorage.setItem(storageKey, safeJson(saved)); } catch {}
}

function defaultFollowUps(task, state) {
  if (task.kind === 'short_answer') {
    return state.done
      ? ['這道短答題若在考試作答，還可怎樣深化？', '同時期還有甚麼相關史事可作比較？']
      : ['幫我拆解這段史料的關鍵句，不要直接給答案', '這題應該分哪兩個層次組織作答？'];
  }
  if (state.done) {
    return ['為甚麼另外兩個干擾項在材料中不成立？', '這段史料反映了當時怎樣的制度背景？'];
  }
  if (state.attempts > 0) {
    return ['我剛才的選擇忽略了材料哪處記載？', '引導我比較材料中的前後變化'];
  }
  return ['幫我拆解這段史料的關鍵詞', '讀這段材料時應該抓住哪個證據？'];
}

// Explicit learning flow state (replaces global MutationObserver).
function tutorStatus(state, text) {
  const chip = $('tutor-status');
  if (chip.dataset.state === state && chip.textContent === text) return;
  chip.dataset.state = state;
  chip.textContent = text;
  window.dispatchEvent(new CustomEvent('xiaozhi:status', {detail: {state, text}}));
}

function currentTrack() {
  const {stageKey} = syllabusView.getState();
  if (plannerOpen) return stageKey;
  const stage = lesson?.course?.stage || activePack?.guide?.course?.stage || pending?.study_guide?.course?.stage || stageKey;
  return stage === 'senior' ? 'senior' : 'junior';
}

function syncFlow() {
  const {stageKey, seniorVersion} = syllabusView.getState();
  const track = currentTrack();
  $('track-note').textContent = stageKey === 'junior'
    ? '初中導學 · 先找細節，再用自己的話解釋'
    : '高中 · ' + (seniorVersion === 'optimised' ? '優化課程' : '現行課程') + ' · 用證據立論，再檢視推論界限';
  document.body.dataset.track = track;
  document.body.dataset.viewMode = (!plannerOpen && (lesson || activePack || pending)) ? 'active' : 'planner';
  $('flow-track').textContent = track === 'senior' ? '高中 · 文憑試模式' : '初中 · 導學模式';
  for (const b of $('stage-choice').children) {
    b.setAttribute('aria-pressed', String(b.dataset.stage === stageKey));
  }

  let step = 1;
  if (!plannerOpen && (activePack || pending)) step = 4;
  else if (!plannerOpen && lesson) step = 3;
  else if (plannerOpen && inlineReadingActive) step = 3;
  else if (stageConfirmed || $('topic-input').value.trim().length >= 2) step = 2;

  for (const li of document.querySelectorAll('#flow-rail [data-step]')) {
    const n = Number(li.dataset.step);
    li.className = n < step ? 'done' : n === step ? 'current' : '';
    if (n === step) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  }

  if (generatingTopic) tutorStatus('busy', '小智正在準備…');
  else if (step === 1) tutorStatus('idle', '小智：先選學習階段');
  else if (step === 2) tutorStatus('idle', '小智：選好課題就開始');
  else if (step === 3) {
    if (plannerOpen && inlineReadingActive) {
      tutorStatus('idle', '小智：正在站內讀原文，可隨時編寫教材');
    } else {
      const act = lesson?.learning?.action;
      const label = ({fade: '已收起提示，試着自己修訂', restore: '先補一個小提示', scaffold: '換一個角度再試', prompt: '先處理一個難點'})[act];
      tutorStatus(lesson?.stage === 3 ? 'done' : label && !lesson?.learning?.faded ? 'hint' : 'wait', '小智：' + (lesson?.stage === 3 ? '準備獨立練習' : label || '先自己讀，我會等你'));
    }
  } else if (pending && !activePack) {
    tutorStatus('idle', '小智：準備好才開始計時');
  }
}

function ladderStatus(task, state) {
  if (state.done) return tutorStatus('done', '小智：這題完成了');
  const lines = task.kind === 'short_answer' ? ['一級構思線索', '二級答題框架'] : ['一級線索', '二級線索'];
  if (state.level) return tutorStatus('hint', '小智給了' + lines[Math.min(state.level, 2) - 1]);
  if (task.kind !== 'short_answer' && !task.hints_enabled) return tutorStatus('wait', '小智：這題不設提示，靠你自己推論');
  tutorStatus('wait', state.attempts ? '小智：再試一次，我先不提示' : '小智：先自己作答，我會等你');
}

function openPlanner() {
  plannerOpen = true;
  $('planner-card').hidden = false;
  $('lesson-panel').hidden = true;
  $('workspace-area').hidden = true;
  $('ready-panel').hidden = true;
  $('active-demand-bar').hidden = true;
  $('close-planner').hidden = !(activePack || lesson || pending);
  $('close-planner').textContent = '返回當前研習';
  syncFlow();
  $('topic-input').focus();
}

function closePlanner() {
  if (!activePack && !lesson && !pending) return;
  plannerOpen = false;
  $('planner-card').hidden = true;
  if (activePack) {
    $('active-demand-bar').hidden = false;
    $('workspace-area').hidden = false;
    const t = practiceTasks()[current];
    if (t && session?.states?.[current]) ladderStatus(t, session.states[current]);
  } else if (lesson) {
    $('lesson-panel').hidden = false;
  } else if (pending) {
    $('ready-panel').hidden = false;
  }
  syncFlow();
}

function fillTopic(topic, need = '', syllabusId = null) {
  if (generatingTopic) return;
  closeReader();
  dismissRescue();
  $('topic-status').hidden = true;
  research.clear();
  stageConfirmed = true;
  $('topic-input').value = topic;
  syllabusView.setPicked(syllabusId ? {id: syllabusId, topic} : null);
  const field = $('need-input');
  if (!field.value || runtimeState.catalogue?.some(c => c.need === field.value)) field.value = need;
  syncFlow();
  field.focus();
}

function readText(query) {
  closeReader();
  stageConfirmed = true;
  $('topic-input').value = query;
  syllabusView.clearPicked();
  syncFlow();
  $('topic-input').scrollIntoView({block: 'center'});
  $('read-direct').click();
}

function applyProgress(data) {
  if (data.tasks && activePack) {
    // Preserve the current item's identity for the request completion guard.
    data.tasks.forEach((next,i) => {
      if (activePack.tasks[i]?.locked && !next.locked) activePack.tasks[i] = next;
    });
  }
  session.revision = data.revision;
  session.events = data.events;
  session.states = data.states;
  if (data.settings) {
    $('mode').value = data.settings.mode;
    $('engine').value = data.settings.engine;
  }
  session.states.forEach((state, i) => {
    const t = practiceTasks()[i];
    if (state.previous) {
      if (t.kind === 'mc') {
        if (state.done || !session.choices[i]) session.choices[i] = state.previous;
      } else if (state.done || !session.shortDrafts[i]) {
        session.shortDrafts[i] = state.previous;
      }
    }
    if (state.done && !session.chats[i].length) session.followUps[i] = defaultFollowUps(t, state);
  });
  remember();
}

function leaveWorkspace() {
  clearInterval(clockTimer);
  evaluateView.stopReplay();
  cancelTutor();
  activePack = null;
  session = null;
  evaluateView.resetReport();
  $('workspace-area').hidden = $('active-demand-bar').hidden = $('hero-progress-row').hidden = true;
  $('engine').disabled = $('mode').disabled = false;
  $('topic-status').hidden = true;
  evaluateView.syncAvailability();
}

function openPack(data, saved = {}) {
  if (!data.startedAt) return ready(data);
  pending = null;
  lesson = null;
  plannerOpen = false;
  inlineReadingActive = false;
  stageConfirmed = true;
  $('ready-panel').hidden = $('lesson-panel').hidden = $('planner-card').hidden = true;
  $('study-guide').open = false;
  syllabusView.restoreTrack(data.study_guide?.course, runtimeState, $('source-mode').value);
  activePack = {
    guided: data.guided,
    plan: data.plan,
    learning: data.learning,
    lessonRef: data.lessonRef,
    packId: data.packId,
    query: data.topic,
    learningGoal: data.learning_goal,
    learnerNeed: data.learner_need,
    generatedAt: data.generatedAt,
    servedModel: data.model,
    guide: data.study_guide,
    tasks: data.tasks
  };
  current = data.tasks[saved.current] && !data.tasks[saved.current].locked ? saved.current : 0;
  session = {
    transfer: saved.transfer || data.tasks.map(() => ({})),
    id: data.sessionId,
    shortDrafts: saved.shortDrafts || data.tasks.map(() => ''),
    chats: saved.chats || data.tasks.map(() => []),
    choices: saved.choices || data.tasks.map(() => null),
    followUps: data.tasks.map(() => [])
  };
  $('topic-input').value = data.topic;
  $('need-input').value = data.learner_need;
  for (const radio of document.querySelectorAll('[name=goal]')) radio.checked = radio.value === data.learning_goal;
  $('topic-status').hidden = true;
  $('tutor-input').value = '';
  applyProgress(data);
  drawPackHeader();
  startClock(data);
  drawTask();
  evaluateView.syncAvailability();
  syncFlow();
  $('active-demand-bar').scrollIntoView({block: 'start'});
}

function openLesson(data, saved = {}) {
  research.clear(true);
  leaveWorkspace();
  lesson = data;
  pending = null;
  plannerOpen = false;
  inlineReadingActive = false;
  stageConfirmed = true;
  syllabusView.restoreTrack(data.course, runtimeState, $('source-mode').value);
  syllabusView.setPicked(data.course?.id ? {id: data.course.id, topic: data.topic} : null);
  $('ready-panel').hidden = $('planner-card').hidden = true;
  $('lesson-panel').hidden = false;
  if (data.source.origin === 'provided') {
    for (const n of [1, 2]) for (const field of ['title', 'text']) $('source-' + field + '-' + n).value = '';
    $('source-mode').value = 'auto';
    syncSourceMode();
    showCatalogue();
  }
  $('explain-reply').replaceChildren();
  $('explain-input').value = '';
  $('topic-input').value = data.topic;
  $('need-input').value = data.learner_need;
  for (const radio of document.querySelectorAll('[name=goal]')) radio.checked = radio.value === data.learning_goal;
  $('quote-input').value = data.learning.quote || saved.quote || '';
  $('parallel-input').value = data.parallel ? (data.learning.parallel_quote || saved.parallel_quote || '') : '';
  $('lesson-summary').value = data.learning.summary || saved.summary || data.learning.draft || '';
  $('confidence').value = data.learning.confidence || saved.confidence || '大致明白';
  fillPlan(saved.plan || {total: 3, mc: 2, difficulty: 'standard', minutes: 0});
  drawLesson(data.stage);
  syncFlow();
  rememberLesson();
}

function drawLesson(index) {
  pageIndex = index;
  const {lesson: l, source, parallel, scope, learning, stage} = lesson;
  $('banner-era').textContent = '史料研讀';
  $('banner-title').textContent = scope;
  $('banner-subtitle').textContent = '我的難點 · ' + lesson.learner_need;
  $('lesson-title').textContent = ['先釐清概念', '從原文找證據', '把證據連成解釋', '選擇你的練習'][index];
  $('lesson-path').replaceChildren(...['概念', '讀史料', '推論與小結', '練習設定'].map((name, i) => {
    const li = el('li', (i + 1) + '　' + name, i === index ? 'here' : i < stage ? 'visited' : '');
    if (i === index) li.setAttribute('aria-current', 'step');
    return li;
  }));

  const body = $('lesson-content');
  body.replaceChildren();
  const part = (name, text) => {
    const item = el('section', undefined, 'lesson-part');
    item.append(el('h3', name), el('p', text));
    body.append(item);
  };
  const guided = lesson.guided;

  if (index === 0) {
    if (lesson.course) body.append(courseBanner(lesson.course));
    part('這一課要解決甚麼？', l.diagnosis);
    part('先看背景', l.overview);
    if ([source, parallel].some(s => s?.provider?.includes('維基文庫'))) {
      part('補充版本', '本課包含中文維基文庫社群轉錄，請循出處核對該版本，不宜視為校勘定本。');
    }
    const grid = el('div', undefined, 'concept-grid');
    for (const c of l.concepts) {
      const box = el('div', undefined, 'concept-item');
      box.append(el('strong', c.term), el('span', c.meaning));
      grid.append(box);
    }
    body.append(grid, citation(source));
    if (parallel) body.append(citation(parallel));
  }

  const revising = guided && index === 2 && stage === 2;
  const selectableLesson = (index === 1 && stage === 1) || revising;

  if (index === 1 || index === 2) {
    const passageBox = (s, id, label) => {
      const box = el('div', undefined, 'source-box');
      const passage = el('blockquote', s.text);
      if (s.lang === 'en') passage.lang = 'en';
      passage.id = id;
      if (selectableLesson) passage.dataset.selectable = 'true';
      box.append(el('span', label, 'source-caption'), passage, citation(s));
      body.append(box);
    };
    passageBox(source, 'lesson-passage', parallel ? '甲　' + (source.role || source.title) : source.origin === 'provided' ? '自備節錄 · 未核實' : '史料原文節錄');
    if (parallel) passageBox(parallel, 'parallel-passage', '乙　' + (parallel.role || parallel.title));
    const quotes = () => part('你的摘錄', parallel ? '甲　' + learning.quote + '　／　乙　' + learning.parallel_quote : learning.quote);
    if (index === 1) {
      part('你先試一試', l.reading);
      if (stage > 1) quotes();
    } else {
      quotes();
      if (guided && stage === 2) {
        part('先自己解釋', '用你選的字句說說你的看法。可以直接反白原文修改摘錄。若仍未明白，可填「我不知道」取得一步提示。');
      } else {
        part('① 解讀原文', l.plain);
        part(parallel ? '② 對照「' + l.evidence + '」與「' + l.parallel_evidence + '」' : '② 從「' + l.evidence + '」作推論', l.reasoning);
        part('③ 哪一步可能推得太遠？', l.limit);
        part('換一段史料時', l.transfer);
      }
      $('check-label').textContent = l.check;
      if (stage > 2) part(learning.outcome === 'demonstrated' ? '示範前的嘗試' : '你的學習小結', learning.summary);
    }
  }

  if (index === 3) {
    if (guided) {
      const demo = learning.outcome === 'demonstrated';
      part(demo ? '示範後練習 · 仍需協助' : '撤去提示 · 換你獨立判斷', demo ? '先看看推理過程。這次記為看過示範，下一題再試。' : learning.supportNote || '你的解釋有證據支持。下一步試着自己找線索，先不看提示。');
      if (demo) {
        part('解讀原文', l.plain);
        part('示範推論', l.reasoning);
        part('推論界限', l.limit);
      } else {
        part('我的小結 · ' + learning.confidence, learning.summary);
      }
      part('如何檢查遷移？', '選至少兩道選擇題。答對第 1 題才會開啟第 2 題的史料，請自己選答、摘錄和解釋。若找不到未讀材料，這次只計作練習。');
    } else {
      part('我的小結 · ' + learning.confidence, learning.summary);
    }
    if (parallel) part('換一組史料試試', '練習會換用另外兩段史料。加入短答題，便可練習甲乙對讀。');
    body.append(el('p', '小智會參考你的難點、摘錄和小結設計練習。', 'muted'));
  }

  $('lesson-form').hidden = index === 3;
  $('lesson-help').hidden = stage === 3;
  $('explain-reply').replaceChildren();
  lastReading = null;
  $('explain-form').reset();
  $('explain-input').setCustomValidity('');
  syncReadingNeed();
  syncReadingExcerpts();
  $('lesson-help').open = false;
  $('plan-form').hidden = index !== 3;
  $('demo').hidden = !(revising && learning.rounds?.length >= 2 && !learning.faded);
  $('coach-note').hidden = !(revising && learning.prompt);
  const last = learning.rounds?.at(-1);
  const path = $('reasoning-path');
  path.hidden = !revising || !last;
  path.replaceChildren(...[['attribution', '分清出處'], ['evidence', '選取證據'], ['reasoning', '解釋理由']].map(([key, title]) => {
    const met = last?.[key] === true;
    return el('li', title + ' · ' + (met ? '已做到' : last?.[key] === false ? '待修訂' : '待確認'), met ? 'met' : '');
  }));
  const phase = last?.withdrawn ? '自主修訂' : last?.blank ? '再試一步' : ({evidence: '找證據', reasoning: '說明理由', attribution: '辨認出處'}[last?.gap] || '研讀');
  $('coach-note').textContent = learning.prompt ? [phase, learning.supportNote, learning.prompt].filter(Boolean).join('　') : '';
  $('quote-field').hidden = !revising && (index !== 1 || stage !== 1);
  $('parallel-field').hidden = !parallel || $('quote-field').hidden;
  document.querySelector('label[for="quote-input"]').textContent = parallel ? '甲段哪幾個字最能支持你的看法？' : '哪句話最能支持你的看法？';
  $('reflection-field').hidden = index !== 2 || stage !== 2;
  $('lesson-back').hidden = index === 0;
  $('lesson-next').textContent = guided && stage === index && index === 1
    ? '試着自己解釋'
    : guided && stage === index && index === 2
      ? '檢查我的推論'
      : index < stage ? '下一步' : ['跟着原文讀', '對照小智的示範', '完成學習，設定練習'][index];

  syncFlow();
  $('lesson-panel').scrollIntoView({block: 'start', behavior: 'instant'});
  body.focus({preventScroll: true});
}

// Highlight-to-quote support across lesson stage 1, stage 2 revision, and independent transfer MC.
function captureQuoteSelection() {
  const selection = getSelection();
  const picked = selection?.toString().trim() || '';
  if (picked.length < 2) return;

  if (!plannerOpen && lesson && ((lesson.stage === 1 && pageIndex === 1) || (lesson.guided && lesson.stage === 2 && pageIndex === 2))) {
    for (const [id, fieldId] of [['lesson-passage', 'quote-input'], ['parallel-passage', 'parallel-input']]) {
      const passage = $(id);
      const input = $(fieldId);
      if (passage && input && !input.disabled && passage.contains(selection.anchorNode) && passage.contains(selection.focusNode)) {
        const clipped = picked.slice(0, 160);
        if (input.value !== clipped) {
          input.value = clipped;
          flashFilled(input);
          syncReadingExcerpts();
          rememberLesson();
        }
        return;
      }
    }
  }

  if (!plannerOpen && activePack && !activePack.expired) {
    const t = practiceTasks()[current];
    const state = session?.states?.[current];
    if (activePack.guided && t?.mode_type === 'independent' && state && !state.done) {
      const passage = $('passage');
      const input = $('transfer-quote');
      if (passage && input && !input.disabled && passage.contains(selection.anchorNode) && passage.contains(selection.focusNode)) {
        const clipped = picked.slice(0, 160);
        if (input.value !== clipped) {
          input.value = clipped;
          session.transfer[current].citation = clipped;
          flashFilled(input);
          remember();
        }
      }
    }
  }
}

document.addEventListener('selectionchange', () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(captureQuoteSelection, 150);
});
document.addEventListener('mouseup', () => {
  clearTimeout(selectionTimer);
  captureQuoteSelection();
});
document.addEventListener('touchend', () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(captureQuoteSelection, 120);
});

$('lesson-back').onclick = () => drawLesson(pageIndex - 1);

let lastReading = null;
const readingHints = {
  auto: ['可以只貼原詞，也可以把它放在「」內再寫疑問。', '我讀到「……」，但不明白……'],
  word: ['只需寫下不懂的字詞。也可以帶入摘錄，再刪去已看懂的部分。', '這裏的「……」是甚麼意思？'],
  sentence: ['貼上讀不通的一句。若知道在哪裏讀不下去，也可以一併寫下來。', '「……」這句在說誰做了甚麼？'],
  reason: ['寫下你讀到的細節和初步想法，讓小智帶你核對兩者的關係。', '我讀到「……」，可以推論……嗎？']
};
const needMode = () => $('explain-form').elements.namedItem('reading-need').value;
function syncReadingNeed() {
  const [tip, example] = readingHints[needMode()];
  $('reading-tip').textContent = tip;
  $('explain-input').placeholder = example;
  $('explain-input').setCustomValidity('');
  $('explain-reply').replaceChildren();
  if (lastReading) {
    paintReading(lastReading.raw, needMode(), lastReading.data);
    $('reading-tip').textContent = '已切換讀法。沿用這次提問，毋須再送出。';
    $('explain-submit').textContent = '查看下方引導';
  } else $('explain-submit').textContent = '帶我讀第一步';
}
function syncReadingExcerpts() {
  const shown = pageIndex === 1 || pageIndex === 2;
  $('ask-first').hidden = !shown || !$('quote-input').value.trim();
  $('ask-first').textContent = lesson?.parallel ? '帶入甲段摘錄' : '帶入摘錄';
  $('ask-second').hidden = !shown || !lesson?.parallel || !$('parallel-input').value.trim();
}
$('explain-form').onchange = e => {
  if (e.target.name === 'reading-need') syncReadingNeed();
};
$('explain-input').oninput = () => {
  lastReading = null;
  syncReadingNeed();
};
for (const [id, field] of [['ask-first', 'quote-input'], ['ask-second', 'parallel-input']]) {
  $(field).addEventListener('input', syncReadingExcerpts);
  $(id).onclick = () => {
    const box = $('explain-input');
    const quote = '「' + $(field).value.trim() + '」';
    const next = box.value.trim().replace(/^「[^」]*」$/u, '');
    if ((quote + next).length > box.maxLength) {
      box.setCustomValidity('請縮短疑問，再帶入摘錄。');
      box.reportValidity();
      return;
    }
    box.value = quote + next;
    box.dispatchEvent(new Event('input'));
    box.focus();
    flashFilled(box);
  };
}

function paintReading(raw, mode, data) {
  const steps = readingGuide({question:raw, mode, data, lesson, index:pageIndex});
  if (steps) showReadingSteps(steps);
  else $('explain-reply').replaceChildren(
    el('small', (data.move || '閱讀引導') + (data.method === 'model' ? ' · AI 辨識提問' : ' · 分步引導'), 'tag'),
    el('p', data.explanation),
    el('p', data.follow_up, 'guiding-callout')
  );
  return !!steps;
}

function showReadingSteps(plan) {
  const card = el('section', undefined, 'reading-steps');
  card.append(el('strong', plan.title + (plan.where ? ' · ' + plan.where : ''), 'reading-label'));
  if (plan.aside) card.append(el('p', plan.aside, 'reading-line'));
  card.append(el('p',plan.step), el('p',plan.tryIt,'guiding-callout'));
  const smaller = el('details');
  smaller.append(el('summary', '還是有點難？再拆細一步'), el('p',plan.smaller));
  card.append(smaller);
  const next = pageIndex === 0 ? '跟着原文讀' : pageIndex === 2 && lesson.stage === 2 ? '試寫我的推論' : '回到原文找證據';
  const back = el('button',next,'ghost small-btn');
  back.type = 'button';
  back.onclick = () => {
    if (generatingTopic) return;
    if (pageIndex === 0) return $('lesson-next').click();
    const target = pageIndex === 2 && lesson.stage === 2 ? $('lesson-summary') : $('lesson-content');
    $('lesson-help').open = false;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center'});
  };
  card.append(back);
  $('explain-reply').replaceChildren(card);
}

$('explain-form').onsubmit = e => {
  e.preventDefault();
  const input = $('explain-input');
  const raw = input.value.trim();
  if (lastReading && raw === lastReading.raw) return $('explain-reply').scrollIntoView({block:'center'});
  if (!raw) {
    input.setCustomValidity('請先寫下想問的字詞或問題。');
    input.reportValidity();
    return;
  }
  const mode = needMode();
  const bare = [lesson.source,lesson.parallel].some(s => s?.text.includes(raw));
  const text = bare && raw.length <= 160 ? '「' + raw + '」' : raw;
  const lead = {auto:'',word:'我想弄懂字詞。',sentence:'我想讀通整句。',reason:'我想學習怎樣推論。'}[mode];
  const question = (lead + text).length <= 400 ? lead + text : text;
  if (question.length < 2) {
    input.setCustomValidity('請從原文選取這個字，或再寫幾個字說明疑問。');
    input.reportValidity();
    return;
  }
  $('explain-reply').replaceChildren();
  void operation('explain', {...lessonKeys(lesson), question}, '正在對照原文', data => {
    if (data.revision !== undefined) {
      lesson.revision = data.revision;
      lesson.learning.helpCount = data.helpCount;
    }
    if (paintReading(raw, mode, data)) {
      lastReading = {raw, data};
      $('explain-submit').textContent = '查看下方引導';
      $('reading-tip').textContent = '想換個角度？直接改選上方的讀法，毋須再送出。';
    }
    $('explain-reply').scrollIntoView({block: 'center'});
  });
};

$('review-lesson').onclick = () => drawLesson(0);
$('lesson-form').oninput = rememberLesson;
$('lesson-form').onsubmit = e => {
  e.preventDefault();
  if (generatingTopic) return;
  if (pageIndex < lesson.stage) return drawLesson(pageIndex + 1);
  const payload = {
    ...lessonKeys(lesson),
    revision: lesson.revision,
    quote: $('quote-input').value,
    ...(lesson.parallel ? {parallel_quote: $('parallel-input').value} : {}),
    summary: $('lesson-summary').value,
    confidence: $('confidence').value,
    demo: e.submitter?.id === 'demo'
  };
  void operation('advance', payload, '正在儲存學習進度', data => {
    lesson = data;
    $('explain-reply').replaceChildren();
    if (data.stage === 3) {
      $('difficulty').value = ({'仍需示範': 'basic', '大致明白': 'standard', '能獨立解釋': 'challenge'})[data.learning.confidence];
    }
    drawLesson(data.stage);
    if (data.learning.prompt) $('coach-note').scrollIntoView({block: 'center'});
    rememberLesson();
  });
};

function readPlan() {
  return {
    total: Number($('total').value),
    mc: Number($('mc-count').value),
    difficulty: $('difficulty').value,
    minutes: $('timing').value === 'timed' ? Number($('minutes').value) : 0
  };
}

function fillPlan(plan) {
  $('total').value = plan.total;
  $('mc-count').value = plan.mc;
  $('difficulty').value = plan.difficulty;
  $('timing').value = plan.minutes ? 'timed' : 'free';
  $('minutes').value = plan.minutes || 10;
  previewPlan();
}

function previewPlan() {
  const timed = $('timing').value === 'timed';
  $('minute-field').hidden = $('minutes').disabled = !timed;
  const total = Number($('total').value);
  $('mc-count').max = total;
  if (total > 0 && Number($('mc-count').value) > total) $('mc-count').value = total;
  const {mc, minutes} = readPlan();
  notice('plan-preview', '共 ' + total + ' 題　·　選擇題 ' + mc + ' 道　·　短答題 ' + (total - mc) + ' 道　·　' + (timed ? minutes + ' 分鐘' : '不限時'));
}

$('plan-form').oninput = () => { previewPlan(); rememberLesson(); };
$('plan-form').onsubmit = e => {
  e.preventDefault();
  void generatePractice(lessonKeys(lesson), readPlan());
};

function generatePractice(ref, plan) {
  return operation('generate-topic', {...ref, plan}, '正在依照教材與小結編寫 ' + plan.total + ' 道練習', data => openPack(data));
}

function ready(data) {
  leaveWorkspace();
  pending = data;
  lesson = null;
  plannerOpen = false;
  inlineReadingActive = false;
  stageConfirmed = true;
  $('lesson-panel').hidden = $('planner-card').hidden = true;
  $('ready-panel').hidden = false;
  $('banner-title').textContent = data.topic;
  $('banner-era').textContent = '限時練習';
  $('banner-subtitle').textContent = '準備好才開始計時。';
  $('ready-title').textContent = data.plan.mc + ' 道選擇題 · ' + (data.plan.total - data.plan.mc) + ' 道短答題 · ' + data.plan.minutes + ' 分鐘';
  syncFlow();
  rememberLesson();
  $('ready-panel').scrollIntoView({block: 'start'});
}

$('start-timer').onclick = () => operation('start', lessonKeys(pending), '正在開始練習', data => openPack(data));

function drawClock() {
  if (!activePack?.deadline) return;
  const seconds = Math.max(0, Math.ceil((activePack.deadline - Date.now() - activePack.offset) / 1000));
  const complete = session.states.every(s => s.done);
  $('time-left').textContent = complete ? '已完成全組' : seconds ? '剩餘 ' + String(Math.floor(seconds / 60)).padStart(2, '0') + ' : ' + String(seconds % 60).padStart(2, '0') : '時間已到';
  const achieved = session.states.filter(s => s.done && s.review?.status !== 'reviewed').length;
  $('time-note').textContent = complete || !seconds ? '已達標 ' + achieved + ' / ' + session.states.length + ' 題，可重溫紀錄或重做。' : '全組限時，離開本頁不會暫停。';
  if (!seconds && !activePack.expired) {
    activePack.expired = true;
    cancelTutor();
    clearInterval(clockTimer);
    drawTask();
  }
}

function startClock(data) {
  clearInterval(clockTimer);
  $('practice-clock').hidden = !data.deadline;
  if (!data.deadline) return;
  activePack.deadline = data.deadline;
  activePack.offset = data.serverTime - Date.now();
  clockTimer = setInterval(drawClock, 500);
  drawClock();
}

function drawPackHeader() {
  if (!activePack) {
    plannerOpen = true;
    $('banner-overline').textContent = '小智研習室';
    $('banner-era').textContent = '香港中學中國歷史科';
    $('banner-title').textContent = '從史料讀懂中國歷史';
    $('banner-subtitle').textContent = '先理清時代背景，再讀原文、找證據，最後用自己的話解釋。';
    $('hero-progress-row').hidden = true;
    $('active-demand-bar').hidden = true;
    $('planner-card').hidden = false;
    $('close-planner').hidden = true;
    $('workspace-area').hidden = true;
    syncFlow();
    return;
  }

  $('banner-overline').textContent = '自主練習 · ' + activePack.learningGoal;
  $('banner-era').textContent = activePack.guide.dynasty;
  $('banner-title').textContent = activePack.guide.topic_title;
  $('banner-subtitle').textContent = [
    ({basic: '基礎', standard: '進階', challenge: '挑戰'})[activePack.plan.difficulty],
    activePack.plan.mc + ' 道選擇題',
    (activePack.plan.total - activePack.plan.mc) + ' 道短答題',
    activePack.plan.minutes ? activePack.plan.minutes + ' 分鐘' : '不限時'
  ].join('　·　');
  $('hero-progress-row').hidden = false;

  $('summary-topic').textContent = '範圍：' + activePack.query;
  $('summary-goal').textContent = '目標：' + activePack.learningGoal;
  $('summary-need').textContent = activePack.learnerNeed ? '我的難點：' + activePack.learnerNeed : '研習方向：循證史料分析';
  $('active-demand-bar').hidden = false;
  $('close-planner').hidden = false;
  $('workspace-area').hidden = false;

  $('guide-meta').textContent = '出題引擎：' + (activePack.servedModel || 'DeepSeek');
  if (activePack.guide.course) $('guide-meta').append(syllabusLinks(activePack.guide.course));
  if (activePack.guide.targeted_diagnosis) {
    $('guide-diagnosis').hidden = false;
    $('guide-diagnosis').replaceChildren(el('strong', '這一課的重點'), el('span', activePack.guide.targeted_diagnosis));
  } else {
    $('guide-diagnosis').hidden = true;
  }
  $('guide-overview').textContent = activePack.guide.overview;
  const concepts = Array.isArray(activePack.guide.key_concepts) ? activePack.guide.key_concepts : [];
  if (concepts.length) {
    $('guide-concepts').hidden = false;
    $('guide-concepts').replaceChildren(...concepts.map(c => {
      const box = el('div', undefined, 'concept-item');
      box.append(el('strong', c.term), el('span', c.meaning));
      return box;
    }));
  } else {
    $('guide-concepts').hidden = true;
    $('guide-concepts').replaceChildren();
  }
  $('guide-points').replaceChildren(...activePack.guide.focus_points.map(pt => el('li', '讀史循證焦點：' + pt)));
}

function drawHintLadder(task, state) {
  const holder = $('hint-ladder');
  if (task.kind === 'short_answer') {
    const stages = [
      ['① 自主構思作答', state.level === 0 && !state.done, state.level > 0 || state.done],
      ['② 一級構思線索', state.level === 1 && !state.done, state.level > 1 || (state.done && state.level >= 1)],
      ['③ 二級答題框架', state.level === 2 && !state.done, state.done && state.level >= 2]
    ];
    holder.replaceChildren(...stages.map(([txt, active, passed]) =>
      el('span', txt, 'ladder-step' + (active ? ' active' : passed ? ' done-step' : ''))
    ));
    return;
  }
  if (!task.hints_enabled) {
    holder.replaceChildren(el('span', '獨立遷移選擇題 · 本題不設提示，檢驗自主史料推論', 'ladder-indep'));
    return;
  }
  const stages = [
    ['① 留白自改', state.level === 0 && !state.done, state.level > 0 || state.done],
    ['② 一級線索', state.level === 1 && !state.done, state.level > 1 || (state.done && state.level >= 1)],
    ['③ 二級線索', state.level === 2 && !state.done, state.done && state.level >= 2]
  ];
  holder.replaceChildren(...stages.map(([txt, active, passed]) =>
    el('span', txt, 'ladder-step' + (active ? ' active' : passed ? ' done-step' : ''))
  ));
}

function sharedTransferPending(task) {
  return activePack.guided && task.kind === 'short_answer' && practiceTasks().some((t, i) =>
    t.mode_type === 'independent' && !session.states[i].done &&
    (task.passage === t.passage || task.comparison?.text === t.passage)
  );
}

function drawTutor() {
  if (!activePack) return;
  const list = practiceTasks();
  const t = list[current];
  const state = session.states[current];
  const history = session.chats[current];
  const badge = $('tutor-stage-badge');
  if ((t.mode_type === 'independent' && !state.done) || sharedTransferPending(t)) {
    badge.textContent = '獨立遷移 · 答對後開放研討';
    badge.className = 'tag';
    $('tutor-log').replaceChildren(el('p', sharedTransferPending(t)
      ? '先完成共用這段材料的獨立題，再回來研討短答。'
      : '請先自行閱讀材料並作答。答對後可與小智討論證據。', 'muted'));
    $('tutor-suggestions').replaceChildren();
    $('tutor-input').disabled = $('tutor-send').disabled = true;
    $('tutor-clear').hidden = true;
    return;
  }
  if (state.done) {
    badge.textContent = session.states.some(s => !s.done) ? '本題已完成 · 全組完成後再深入研討' : '結題延伸模式 · 回顧判斷依據';
    badge.className = 'tag gold-tag';
  } else {
    badge.textContent = state.level ? '回看已取得的提示' : '自主嘗試 · 提問不會解鎖提示';
    badge.className = 'tag';
  }
  $('tutor-clear').hidden = history.length === 0;
  $('tutor-clear').disabled = chatting || working || generatingTopic;

  const log = $('tutor-log');
  const nodes = [];
  const intro = el('div', undefined, 'bubble assistant');
  intro.append(
    el('span', '小智導師 · ' + (state.done ? '延伸拓展' : '引導伴學'), 'bubble-role'),
    el('span', state.done
      ? (session.states.some(s => !s.done) ? '請先記下判斷依據，完成其餘題目後再一起討論。' : '你已完成本組。可以回顧證據，檢視哪些推論需要修正。')
      : (t.kind === 'short_answer'
          ? '構思短答題遇到瓶頸嗎？可以問我材料中的關鍵詞或答題切入角度——我會引導你組織論據，但不會直接替你寫出答案。'
          : (activePack.learning?.faded && !state.attempts && !state.level ? '你已能自行解釋，這題先自己試。需要線索時，請按「給我提示」。' : '你可以問我閱讀方法。需要下一步線索時，請先試答，再按「給我提示」。')))
  );
  nodes.push(intro);

  history.forEach(turn => {
    const b = el('div', undefined, 'bubble ' + turn.role);
    b.append(
      el('span', turn.role === 'user' ? '我的提問／想法' : ('小智導師' + (turn.model ? ' · ' + turn.model : '')), 'bubble-role'),
      el('span', turn.text)
    );
    nodes.push(b);
  });
  if (chatting) {
    const p = el('div', undefined, 'bubble assistant');
    p.append(el('span', '小智導師', 'bubble-role'), el('span', '正在閱讀本題情境並組織引導回覆…'));
    nodes.push(p);
  }
  log.replaceChildren(...nodes);
  log.scrollTop = log.scrollHeight;

  const suggestions = state.done && session.states.some(s => !s.done)
    ? []
    : session.followUps[current]?.length ? session.followUps[current] : defaultFollowUps(t, state);
  $('tutor-suggestions').replaceChildren(...suggestions.map(promptText => {
    const btn = el('button', promptText, 'chip');
    btn.type = 'button';
    btn.disabled = chatting || working || generatingTopic;
    btn.onclick = () => { void sendTutorMessage(promptText); };
    return btn;
  }));
  $('tutor-input').disabled = chatting || working || generatingTopic;
  $('tutor-send').disabled = chatting || working || generatingTopic;
}

function drawShortZone(task, state, busy) {
  const list = practiceTasks();
  const locked = sharedTransferPending(task);
  busy = busy || locked;
  notice('short-info', locked ? '請先完成使用相同材料的獨立題，再回來寫短答。' : '每次 4–800 字，最多 20 次批改。需要方向時可按「給我構思提示」。');
  $('short-question').textContent = task.question;
  $('short-input').placeholder = task.comparison ? '分別從甲、乙段各取一處證據，說明兩者的關係和推論界限。' : '先引用具體記載，再說明證據如何支持你的推論。';
  const shownHints = state.shown_hints;
  if (shownHints.length) {
    $('short-hints').hidden = false;
    $('short-hints').replaceChildren(...shownHints.map((h, idx) =>
      el('div', '構思提示 ' + (idx + 1) + ' · ' + h, 'short-hint-item')
    ));
  } else {
    $('short-hints').hidden = true;
    $('short-hints').replaceChildren();
  }

  const input = $('short-input');
  input.value = session.shortDrafts[current] || '';
  input.disabled = state.done || busy;
  $('short-count').textContent = Array.from(input.value).length + ' / 800 字 · 已批改 ' + state.attempts + ' / 20 次';
  $('short-help').disabled = state.done || busy || state.level >= 2 || (activePack.guided && state.lastHintAt === state.attempts);
  $('short-help').textContent = state.level >= 2 ? '已顯示全部構思提示' : '給我構思提示';
  $('short-submit').textContent = state.attempts&&!state.done?'提交修訂 · 再核對':'提交作答 · 循證點評';
  $('short-submit').disabled = state.done || busy || state.attempts >= 20;
  $('short-unlock').hidden = state.done || state.attempts < 2;
  $('short-unlock').disabled = busy;
  $('short-next').hidden = !state.done || current === list.length - 1;
  $('short-next').disabled = busy;

  const review = state.review;
  const box = $('short-review');
  if (!review) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  box.className = 'short-review ' + (review.status === 'mastered' ? 'mastered' : review.status === 'reviewed' ? 'reviewed' : 'revision');
  const nodes = [];
  if (review.unlocked) nodes.push(el('strong', review.status === 'mastered' ? '已達標' : '已查看參考，尚未達標'));
  if (Array.isArray(review.checks)) {
    const pills = el('div', undefined, 'check-pills');
    review.checks.forEach(c => {
      pills.append(el('span', (c.met ? '✓ ' : '○ ') + c.label, 'check-pill' + (c.met ? ' met' : '')));
    });
    nodes.push(pills);
  }
  nodes.push(el('p', review.feedback));
  if (!review.unlocked && review.guiding_question) {
    nodes.push(el('div', '引導修訂方向：' + review.guiding_question, 'guiding-callout'));
  }
  const guide = review.revisionGuide;
  if (guide && !review.unlocked) {
    const panel=el('div',undefined,'revise-panel');
    panel.append(el('strong',guide.heading),el('p',guide.step));
    if (guide.focus) {
      const focus=el('button','回到「'+guide.focus+'」修訂','small-btn');
      focus.type='button';
      focus.id='revise-focus';
      focus.disabled=busy;
      focus.onclick=()=>{
        const at=input.value.indexOf(guide.focus);
        input.focus();
        if(at>=0)input.setSelectionRange(at,at+guide.focus.length);
        else notice('short-info','這處文字已改動。請核對修改後的句子，再提交整篇。');
      };
      panel.append(focus);
    }
    const reviewSteps=el('details');
    reviewSteps.open=guide.repeating;
    reviewSteps.append(el('summary','修訂前自我核對'));
    for(const text of guide.check){
      const label=el('label'),c=el('input');
      c.type='checkbox';
      label.append(c,document.createTextNode(text));
      reviewSteps.append(label);
    }
    if(guide.extra)reviewSteps.append(el('p','再用相同方法核對「'+guide.extra+'」的依據。'));
    panel.append(reviewSteps);
    nodes.push(panel);
  }
  if (review.unlocked && review.reference_answer) {
    const ref = el('div', undefined, 'reference-box');
    ref.append(el('h4', '高分循證參考示例與評分要點'));
    if (Array.isArray(review.rubric_points) && review.rubric_points.length) {
      const ul = el('ul');
      review.rubric_points.forEach(pt => ul.append(el('li', pt)));
      ref.append(ul);
    }
    ref.append(el('p', review.reference_answer));
    nodes.push(ref);
  }
  box.replaceChildren(...nodes);
}

function drawTask() {
  if (!activePack) {
    drawPackHeader();
    return;
  }
  const list = practiceTasks();
  const t = list[current];
  const state = session.states[current];
  const done = state.done;
  const busy = working || generatingTopic;
  const completedCount = session.states.filter(x => x.done).length;

  $('hero-progress-text').textContent = '本組進度 ' + completedCount + ' / ' + list.length + ' 題';
  $('hero-progress').max = list.length;
  $('hero-progress').value = completedCount;

  const typeLabel = t.kind === 'short_answer' ? '史料短答' : (t.hints_enabled ? '引導史料選擇題' : '獨立遷移選擇題');
  $('topic').textContent = (t.groupName || activePack.guide.dynasty) + ' · ' + typeLabel;
  $('counter').textContent = '第 ' + (current + 1) + ' / ' + list.length + ' 題';
  drawHintLadder(t, state);
  ladderStatus(t, state);

  $('task-title').textContent = t.title;
  $('passage').textContent = t.passage;
  $('passage').lang = t.source.lang === 'en' ? 'en' : 'zh-Hant';
  if (activePack.guided && t.mode_type === 'independent' && !done) {
    $('passage').dataset.selectable = 'true';
  } else {
    delete $('passage').dataset.selectable;
  }
  $('task-source').replaceChildren(citation(t.source));
  const caption = s => s.origin === 'provided' ? '自備節錄 · 未核實' : '史料原文節錄';
  $('task-caption').textContent = (t.comparison ? '甲　' : '') + caption(t.source);
  $('comparison-panel').hidden = !t.comparison;
  $('comparison-caption').textContent = t.comparison ? '乙　' + caption(t.comparison) : '';
  $('comparison-passage').textContent = t.comparison?.text || '';
  $('comparison-source').replaceChildren(...(t.comparison ? [citation(t.comparison)] : []));

  if (t.kind === 'short_answer') {
    $('mc-zone').hidden = true;
    $('short-zone').hidden = false;
    drawShortZone(t, state, busy);
  } else {
    $('short-zone').hidden = true;
    $('mc-zone').hidden = false;
    $('question').textContent = t.question;
    const items = t.options.map(([id, txt], i) => {
      const label = el('label', undefined, 'choice');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'choice';
      radio.value = id;
      radio.required = true;
      radio.checked = session.choices[current] === id;
      radio.disabled = done || busy;
      radio.onchange = () => { session.choices[current] = id; remember(); };
      label.append(radio, el('span', String.fromCharCode(65 + i), 'letter'), el('span', txt));
      return label;
    });
    $('options').replaceChildren(...items);
    $('help').disabled = done || !t.hints_enabled || busy || (activePack.guided && (state.level >= 2 || state.lastHintAt === state.attempts));
    $('submit').disabled = done || busy;
    $('help').textContent = t.hints_enabled ? '給我提示' : '此題無提示';
    $('next').hidden = !done || current === list.length - 1;
    $('next').disabled = busy;

    const hint = isHint(state.decision);
    const independent = t.mode_type === 'independent';
    const assess = activePack.guided && independent && !done;
    $('transfer-fields').hidden = !assess;
    for (const [id, key] of [['quote', 'citation'], ['reason', 'reason'], ['confidence', 'certainty']]) {
      const field = $('transfer-' + id);
      field.required = !!assess;
      field.disabled = !assess || busy;
      field.value = session.transfer[current]?.[key] || '';
      field.oninput = () => { session.transfer[current][key] = field.value; remember(); };
    }
    if (activePack.guided && t.hints_enabled && state.lastHintAt === state.attempts) $('help').textContent = '先試答一次';
    const msg = done
      ? '答對了！' + (independent ? '先想想你採用了哪項證據，再展開解析。' : '請對照下方證據。')
      : hint ? '提示 ' + state.level + ' · ' + state.shown_hints.at(-1)
        : state.attempts ? '請回看上方史料細節，再嘗試判斷一次。'
          : independent ? (t.fresh ? '這段史料剛開啟。請獨立摘錄並說明你的判斷。' : '這段材料曾公開或未能確認是否讀過。請獨立練習，本題不計首次遷移。') : '選出最符合材料證據的一項。';
    notice('feedback', state.processPrompt || msg, false, done ? 'success' : hint ? 'hint' : '');

    $('explanation').replaceChildren();
    if (done) {
      const details = el('details', undefined, 'evidence-details');
      const solution = state.solution;
      if (state.firstTransfer) {
        const first = state.firstTransfer;
        if (first.degreeNote) $('explanation').append(el('p', first.degreeNote, 'guiding-callout'));
        if (first.revisionPrompt) {
          $('explanation').append(el('p', first.revisionPrompt, 'guiding-callout'));
        } else if (first.basisError || first.scopeError) {
          $('explanation').append(el('p', first.basisError
            ? '再想一步：哪一項是原文明載，哪一項還要查別的史料？'
            : '再想一步：你的說法和原文涉及的人、時間和地方是否一致？', 'guiding-callout'));
        }
        if (first.calibration) $('explanation').append(el('p', first.calibration, 'guiding-callout'));
        $('explanation').append(el('p', '首次摘錄：' + first.citation + '　你的理由：' + first.reason));
        $('explanation').append(
          el('p', first.label + ' · ' + first.certainty + ' · 共試答 ' + state.attempts + ' 次', 'guiding-callout'),
          el('p', '首次證據' + (first.evidence ? '切題' : '待檢查') + ' · 推論' + (first.reasoning ? '有根據' : first.strengths?.reasonable ? '主幹合理，局部待收窄' : '待補充') + ' · 出處' + (first.attribution ? '未見混淆' : '待辨認') + (first.conditional ? ' · 含待核條件' : ''))
        );
      }
      if (independent) $('explanation').append(el('p', '反思 · ' + solution.reflection, 'guiding-callout'));
      details.open = !independent;
      details.append(el('summary', '選項證據對照解析'));
      const grid = el('div', undefined, 'evidence-list');
      solution.options.forEach(([id, txt, note], idx) => {
        const ok = id === solution.correct;
        const row = el('div', undefined, 'evidence-row' + (ok ? ' is-correct' : ''));
        const head = el('div', undefined, 'evidence-head');
        head.append(el('span', String.fromCharCode(65 + idx) + ' · ' + txt), el('span', ok ? '材料支持' : '材料未支持', 'evidence-badge'));
        row.append(head, el('div', note, 'muted'));
        grid.append(row);
      });
      details.append(grid);
      $('explanation').append(details);
    }
  }

  $('mode').disabled = busy || session.events.length > 0;
  $('engine').disabled = $('mode').disabled;
  $('restart').disabled = generatingTopic;
  $('export-session').disabled = !session.events.length;
  $('topic-input').disabled = busy;
  $('need-input').disabled = busy;
  $('generate-topic').disabled = busy;
  $('adjust-plan').disabled = $('regenerate-same').disabled = busy;
  $('reopen-planner').disabled = busy;
  document.querySelectorAll('.preset-chip, [name=goal]').forEach(btn => { btn.disabled = busy; });

  const reviewed = session.states.filter(s => s.review?.status === 'reviewed').length;
  $('session-status').textContent = activePack.guided
    ? '已完成 ' + completedCount + ' / ' + list.length + ' 題 · 首次獨立答對且有理據 ' + session.states.filter(s => s.firstTransfer?.verified).length + ' 題 · 已看參考未達標 ' + reviewed + ' 題'
    : '已達標 ' + (completedCount - reviewed) + ' / ' + list.length + ' 題 · 已看參考未達標 ' + reviewed + ' 題 · 已記錄 ' + session.events.length + ' 個互動事件。';

  $('contents').replaceChildren(...list.map((item, i) => {
    const b = el('button', undefined, 'task-link' + (i === current ? ' current' : ''));
    b.disabled = busy || !!item.locked;
    const kindBadge = item.kind === 'short_answer'
      ? el('span', '短答', 'task-kind short-kind')
      : el('span', item.hints_enabled ? '引導' : '獨立', 'task-kind');
    b.append(el('span', String(i + 1).padStart(2, '0')), kindBadge, el('b', item.title));
    if (session.states[i].done) b.append(el('span', session.states[i].review?.status === 'reviewed' ? '已看參考' : '完成', 'done-pill'));
    if (i === current) b.setAttribute('aria-current', 'step');
    b.onclick = () => switchTask(i);
    return b;
  }));

  drawTutor();
  if (activePack.expired) {
    document.querySelectorAll('#exercise input,#exercise button,#short-form textarea,#short-form button,#tutor-panel button,#tutor-panel input').forEach(b => { b.disabled = true; });
    $('export-session').disabled = false;
  }
}

function cancelTutor() {
  chatRequest?.abort();
  chatRequest = null;
  chatting = false;
  $('tutor-input').value = '';
}

function switchTask(i) {
  if (working || generatingTopic || !practiceTasks()[i] || practiceTasks()[i].locked) return;
  cancelTutor();
  current = i;
  remember();
  drawTask();
}

function beginRequest() {
  const owner = session;
  const task = practiceTasks()[current];
  const controller = new AbortController();
  return {
    controller,
    signal: controller.signal,
    live: () => !controller.signal.aborted && session === owner && practiceTasks()[current] === task
  };
}

async function submitAction(action) {
  if (!activePack || activePack.expired || working || generatingTopic) return;
  const t = practiceTasks()[current];
  const state = session.states[current];
  const short = t.kind === 'short_answer';
  if (state.done || (action === 'help' && !t.hints_enabled)) return;
  const answer = session.shortDrafts[current].trim();
  if (short && action === 'submit' && (Array.from(answer).length < 4 || Array.from(answer).length > 800)) {
    notice('short-info', '請輸入 4 至 800 字的作答。', true);
    $('short-input').focus();
    return;
  }
  cancelTutor();
  const req = beginRequest();
  answerRequest = req.controller;
  working = true;
  drawTask();
  const status = short ? 'short-info' : 'feedback';
  notice(status, short && action === 'submit' ? '正在對照材料證據與推論準則批改…' : '正在核對研習進度…');
  let error;
  try {
    const engine = $('engine').value;
    const payload = {...ids(), revision: session.revision, task: t.id, action, engine, mode: $('mode').value};
    if (!short && activePack.guided && t.mode_type === 'independent') notice(status, '正在檢查證據與推論，請稍候…');
    if (!short) {
      payload.config = timingConfig(engine);
      if (activePack.guided && t.mode_type === 'independent') Object.assign(payload, session.transfer[current], {judgeConfig: generatorConfigPayload()});
    } else if (action === 'submit') {
      Object.assign(payload, {answer_text: answer, config: generatorConfigPayload()});
    } else if (action === 'unlock') {
      payload.unlock_reference = true;
    }
    const data = await post(short ? 'evaluate-short' : 'answer', payload, req.signal);
    if (!req.live()) return;
    applyProgress(data);
    session.followUps[current] = defaultFollowUps(t, session.states[current]);
  } catch (e) {
    error = e;
  } finally {
    if (req.live()) {
      answerRequest = null;
      working = false;
      drawTask();
      if (error) notice(status, error.message, true);
    }
  }
}

function setGenerating(busy) {
  if (busy) closeReader();
  generatingTopic = busy;
  $('read-direct').disabled = busy;
  $('source-mode').disabled = busy;
  research.busy(busy);
  $('use-excerpts').disabled = busy;
  syncSourceMode();
  for (const id of ['topic-input', 'need-input', 'generate-topic', 'close-planner', 'start-timer', 'change-topic', 'lesson-back', 'lesson-next', 'build-practice', 'review-lesson', 'adjust-plan']) {
    $(id).disabled = busy;
  }
  document.querySelectorAll('#stage-choice button, #senior-version button, #reading-grades button, .text-actions button, #trial-picker button, .preset-chip, [name=goal], #plan-form input, #plan-form select, #lesson-form input, #lesson-form textarea, #lesson-form select, #explain-input, #explain-form button, #explain-form input').forEach(b => {
    b.disabled = busy;
  });
  if (!busy) previewPlan();
  if (activePack) drawTask();
  evaluateView.controls();
  syncFlow();
}

const rescue = $('source-recovery');
const reader = $('inline-reader');

function closeReader() {
  reading?.abort();
  reading = null;
  inlineReadingActive = false;
  reader.hidden = true;
  reader.replaceChildren();
  $('read-direct').textContent = '站內讀原文';
  syncFlow();
}

for (const id of ['topic-input', 'source-mode']) {
  $(id).addEventListener(id === 'source-mode' ? 'change' : 'input', closeReader);
}

function printTexts(box, items) {
  for (const s of items || []) {
    seenTexts.add(s.text.slice(0, 160));
    if (seenTexts.size > 30) seenTexts.delete(seenTexts.values().next().value);
    const article = el('article', undefined, 'reading-piece');
    article.append(el('strong', s.title), el('blockquote', s.text), citation(s));
    box.append(article);
  }
}

$('read-direct').onclick = async () => {
  if (reading) { closeReader(); return; }
  const query = $('topic-input').value.trim();
  const mode = $('source-mode').value;
  dismissRescue();
  reader.hidden = false;
  reader.replaceChildren(el('p', query ? '正在讀取底本…' : '請先在課題欄填寫《書名》。'));
  if (!query) { $('topic-input').focus(); return; }
  const ctrl = reading = new AbortController();
  $('read-direct').textContent = '取消讀取';
  try {
    const data = await post('library', {action: 'reader', query, community: mode !== 'academic', communityOnly: mode === 'discover'}, ctrl.signal);
    if (ctrl !== reading) return;
    reader.replaceChildren(el('h3', data.preview.length ? '原文選讀 · ' + data.preview.length + ' 段' : '暫未取得原文'));
    if (data.preview.length) {
      inlineReadingActive = true;
      stageConfirmed = true;
      reader.append(el('p', '以下為底本節錄，未必涵蓋整個課題。書名連結只供查考。'));
    } else {
      inlineReadingActive = false;
    }
    printTexts(reader, data.preview);
    const trial=trials.find(t=>t[2]===query);
    if(trial && data.preview.length && ['auto','academic'].includes(mode))reader.append(selfCheck(trial,data.preview[0]));
    for (const text of data.notes) reader.append(el('p', text));
    syncFlow();
  } catch (e) {
    if (ctrl === reading) reader.replaceChildren(el('p', e.message));
  } finally {
    if (reading === ctrl) {
      reading = null;
      $('read-direct').textContent = '站內讀原文';
      reader.scrollIntoView({block: 'nearest'});
    }
  }
};

function dismissRescue() {
  rescue.hidden = true;
  rescue.replaceChildren();
}
$('topic-input').addEventListener('input', () => {
  dismissRescue();
  if ($('topic-input').value.trim().length >= 2) stageConfirmed = true;
  syncFlow();
});
$('source-mode').addEventListener('change', dismissRescue);

function showRescue(info, payload) {
  if (!info || payload.topic !== $('topic-input').value.trim()) return;
  const action = (text, fn, primary = false) => {
    const b = el('button', text, (primary ? 'primary' : 'ghost') + ' small-btn');
    b.type = 'button';
    b.onclick = () => {
      if (generatingTopic || $('topic-input').value.trim() !== payload.topic) return;
      dismissRescue();
      $('topic-status').hidden = true;
      fn();
    };
    return b;
  };
  rescue.hidden = false;
  rescue.append(el('h3', info.preview?.length ? '先讀已取得的原文' : info.corrections?.length ? '先核對書名' : '換個方法找原文'));
  if (info.preview?.length) {
    rescue.append(el('p', '以下只供閱讀，尚未確認能回答你的問題。可在課題補上人物、事件或卷次再試。'));
    printTexts(rescue, info.preview);
  }
  for (const c of info.corrections || []) {
    rescue.append(action('改為《' + c.name + '》並再查', () => {
      $('topic-input').value = c.topic;
      $('topic-form').requestSubmit();
    }, true));
  }
  if (info.leads && info.books.length) rescue.append(el('p', '以下是檢索線索，尚未確認與課題相符。'));
  for (const b of info.books) {
    const row = el('div', undefined, 'search-row');
    row.append(el('strong', '《' + b.title + '》' + (b.volume ? '卷' + b.volume : '')));
    if (b.link) row.append(readingLink(b.readable ? '查看底本' : '查看書目', b.link));
    row.append(action('館內查書', () => {
      openLibrarySearch();
      $('book-query').value = b.title;
      $('find-books').click();
      $('book-query').focus();
      $('library-box').scrollIntoView({block: 'center'});
    }));
    rescue.append(row);
  }
  if (info.supplement) {
    rescue.append(el('p', '補充選材會查閱中文維基文庫的社群轉錄本。選用後仍會核對原頁及版本，未能核對就停止。'));
  }
  const row = el('div', undefined, 'search-row');
  if (info.supplement) {
    row.append(action('試查補充版本', () => {
      $('source-mode').value = 'discover';
      $('source-mode').dispatchEvent(new Event('change'));
      $('topic-form').requestSubmit();
    }, true));
  }
  if (!info.books.length) {
    row.append(action('開啟專業史料館', () => {
      openLibrarySearch();
      $('book-query').focus();
      $('library-box').scrollIntoView({block: 'center'});
    }));
  }
  row.append(action('使用自備史料', () => $('use-excerpts').click()), action('修改課題', () => $('topic-input').focus()));
  rescue.append(row);
}

async function operation(routeName, payload, label, success) {
  if (working || generatingTopic) return;
  cancelTutor();
  evaluateView.stopReplay();
  const controller = new AbortController();
  generation = controller;
  setGenerating(true);
  dismissRescue();
  const generates = ['lesson', 'generate-topic', 'explain'].includes(routeName) || (routeName === 'advance' && lesson?.guided && lesson.stage === 2);
  $('topic-status').hidden = false;
  $('cancel-topic').hidden = !generates;
  const start = Date.now();
  const tick = () => notice('topic-status', label + ' · 已等候 ' + Math.floor((Date.now() - start) / 1000) + ' 秒' + (generates ? '，模型回應可能超過一分鐘。' : ''));
  tick();
  if (generates) $('topic-status').scrollIntoView({block: 'center'});
  const timer = setInterval(tick, 1000);
  try {
    if (generates) payload.config = generatorConfigPayload();
    const data = await post(routeName, payload, controller.signal);
    controller.signal.throwIfAborted();
    $('topic-status').hidden = true;
    evaluateView.resetReport();
    success(data);
  } catch (error) {
    $('topic-status').hidden = false;
    notice('topic-status', controller.signal.aborted ? '已取消生成。' : error.message, !controller.signal.aborted);
    if (routeName === 'lesson' && !controller.signal.aborted) showRescue(error.recovery, payload);
    $('topic-status').scrollIntoView({block: 'center'});
  } finally {
    clearInterval(timer);
    generation = null;
    $('cancel-topic').hidden = true;
    setGenerating(false);
  }
}

$('cancel-topic').onclick = () => generation?.abort();

async function sendTutorMessage(rawText) {
  if (!activePack || activePack.expired || chatting || working || generatingTopic) return;
  const text = rawText.trim();
  const t = practiceTasks()[current];
  if (!text || sharedTransferPending(t) || (t.mode_type === 'independent' && !session.states[current].done)) return;
  const req = beginRequest();
  chatRequest = req.controller;
  const log = session.chats[current];
  const history = log.slice(-6).map(({role, text: msg}) => ({role, text: msg}));
  log.push({role: 'user', text});
  $('tutor-input').value = '';
  chatting = true;
  drawTutor();
  try {
    const data = await post('interact', {...ids(), task: t.id, mode: $('mode').value, student_message: text, history, config: generatorConfigPayload()}, req.signal);
    if (!req.live()) return;
    log.push({role: 'assistant', text: data.reply, model: data.model});
    session.followUps[current] = data.follow_ups;
  } catch (error) {
    if (req.live()) log.push({role: 'assistant', text: '⚠ ' + error.message});
  } finally {
    if (req.live()) {
      chatRequest = null;
      chatting = false;
      remember();
      drawTutor();
    }
  }
}

async function restore() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(storageKey)); } catch { return; }
  if (!saved) return;
  setGenerating(true);
  try {
    const data = await post('resume', {sessionId: saved.sessionId, packId: saved.packId});
    if (data.phase === 'lesson') openLesson(data, saved);
    else openPack(data, saved);
  } catch (error) {
    if (error.status === 410) sessionStorage.removeItem(storageKey);
    $('topic-status').hidden = false;
    notice('topic-status', error.message, true);
  } finally {
    setGenerating(false);
  }
}

// Event Wiring
$('topic-input').addEventListener('focus', () => { stageConfirmed = true; syncFlow(); });
$('need-input').addEventListener('focus', () => { stageConfirmed = true; syncFlow(); });

for (const b of $('stage-choice').children) {
  b.onclick = () => {
    syllabusView.chooseTrack(b.dataset.stage);
    stageConfirmed = true;
    showCatalogue();
    syncFlow();
  };
}

$('topic-form').onsubmit = e => {
  e.preventDefault();
  if ((activePack || lesson) && !confirm('開始新一課會取代目前進度（包括未完成的教材小結或作答）。繼續嗎？')) return;
  const source_mode = $('source-mode').value;
  const excerpts = source_mode === 'provided'
    ? [1, 2].map(n => ({title: $('source-title-' + n).value.trim(), text: $('source-text-' + n).value.trim()}))
    : undefined;
  const {stageKey, seniorVersion} = syllabusView.getState();
  const topicText = $('topic-input').value.trim();
  void operation('lesson', {
    track: stageKey,
    version: stageKey === 'senior' ? seniorVersion : undefined,
    topic: topicText,
    syllabus: syllabusView.syllabusFor(topicText),
    learning_goal: document.querySelector('[name=goal]:checked').value,
    source_mode,
    excerpts,
    previewed: [...seenTexts],
    tickets: source_mode === 'selected' ? research.tickets() : undefined,
    learner_need: $('need-input').value.trim()
  }, source_mode === 'provided' ? '正在根據自備史料編寫教材' : '正在核對史料及編寫教材', data => openLesson(data));
};

$('change-topic').onclick = openPlanner;
$('reopen-planner').onclick = openPlanner;
$('close-planner').onclick = closePlanner;

$('regenerate-same').onclick = () => {
  if (!activePack || (session.events.length && !confirm('生成新題會取代目前的作答進度，繼續嗎？'))) return;
  void generatePractice(activePack.lessonRef, activePack.plan);
};

$('adjust-plan').onclick = () => {
  if (!activePack || (session.events.length && !confirm('將離開本次練習，請先匯出需要的紀錄。繼續嗎？'))) return;
  const plan = activePack.plan;
  void operation('resume', activePack.lessonRef, '正在讀取教材', data => openLesson(data, {plan}));
};

$('exercise').onsubmit = e => {
  e.preventDefault();
  if (session.choices[current]) void submitAction(session.choices[current]);
};
$('help').onclick = () => submitAction('help');
$('next').onclick = () => { if (current < practiceTasks().length - 1) switchTask(current + 1); };

$('short-input').oninput = () => {
  if (!activePack) return;
  session.shortDrafts[current] = $('short-input').value;
  remember();
  $('short-count').textContent = Array.from($('short-input').value).length + ' / 800 字 · 已批改 ' + session.states[current].attempts + ' / 20 次';
};
$('short-help').onclick = () => submitAction('help');
$('short-form').onsubmit = e => { e.preventDefault(); void submitAction('submit'); };
$('short-unlock').onclick = () => { void submitAction('unlock'); };
$('short-next').onclick = () => { if (current < practiceTasks().length - 1) switchTask(current + 1); };

$('tutor-form').onsubmit = e => {
  e.preventDefault();
  void sendTutorMessage($('tutor-input').value);
};
$('tutor-clear').onclick = () => {
  if (chatting || !activePack) return;
  session.chats[current] = [];
  remember();
  session.followUps[current] = defaultFollowUps(practiceTasks()[current], session.states[current]);
  drawTutor();
};

$('engine').onchange = () => evaluateView.syncEngineFromPractice($('engine').value);

$('restart').onclick = async () => {
  if (!activePack || generatingTopic) return;
  if (session.events.length && !confirm('重做將清空本組作答與批改進度。繼續嗎？')) return;
  cancelTutor();
  answerRequest?.abort();
  answerRequest = null;
  working = false;
  evaluateView.stopReplay();
  setGenerating(true);
  try {
    const data = await post('restart', ids());
    evaluateView.resetReport();
    openPack(data);
  } catch (e) {
    $('topic-status').hidden = false;
    notice('topic-status', e.message, true);
  } finally {
    setGenerating(false);
  }
};

$('export-session').onclick = () => {
  if (!activePack) return;
  save('xiaozhi-dynamic-session-' + Date.now() + '.json', {
    schema: activePack.guided ? 5 : 4,
    source: 'lesson_then_practice',
    plan: activePack.plan,
    learning: activePack.learning,
    deadline: activePack.deadline,
    demand: {
      topic: activePack.query,
      learning_goal: activePack.learningGoal,
      learner_need: activePack.learnerNeed,
      generated_at: activePack.generatedAt,
      generator_model: activePack.servedModel
    },
    study_guide: activePack.guide,
    tasks: activePack.tasks,
    progress: session.states,
    events: session.events,
    short_drafts: session.shortDrafts,
    tutor_dialogues: session.chats,
    transfer: session.states.map(s => s.firstTransfer || null)
  });
};

route();
drawPackHeader();
syncFlow();
void fetchRuntime();
// These are editable starting questions, never fixed answers or test items.
// id, track, topic, question, two self-check prompts, learning goal
const trials = [
  ["qin","junior","秦朝統一與郡縣制度","「車同軌」和「書同文字」分別統一了甚麼？我怎樣把它們和管治聯繫起來？","把兩個動詞附近的名詞分成交通和溝通兩組。","這段能否告訴你實行要多久？",1],
  ["han","junior","漢武帝與平準政策","為甚麼官府要在不同價錢買入或賣出貨物？我常把買賣方向弄反。","把價錢和官府的動作分兩行配對。","目的和市場實際變化各需要甚麼證據？",2],
  ["care","junior","北魏鰥寡救助與地方賑恤","北魏下令照顧哪些人？我怎樣分辨朝廷的要求和百姓真正得到的幫助？","先尋找受助者，再圈出描述處境的字。","有沒有寫出實際收到幫助的人數？",0],
  ["canal","junior","隋代開通濟渠工程與社會動員","百餘萬人開渠代表甚麼規模？只看人數能知道百姓有多辛苦嗎？","分開摘錄人數、來源和任務。","工期和每人負擔有沒有交代？",3],
  ["sea","junior","唐代對外交通與海路","我讀不懂航線記錄，怎樣知道船先到哪裏、往哪個方向走？","找出起點，把沿途地點按原文次序寫下。","里數和日數分別量度甚麼？",1],
  ["night","junior","宋代城市與商業","夜市開到甚麼時候？一條街的見聞可以代表整個宋朝嗎？","找出表示時刻和地點的字。","作者寫的是一個地方，還是全國各地？",3],
  ["farm","junior","元代勸農與農戶生計","我記不住各種農副業。可以按防饑和日常衣食把措施分類嗎？","找出措施旁邊表示目的的字，把相關活動連起來。","有沒有實際收成或收入的記錄？",1],
  ["river","junior","元代渾河決隄與軍民修治","為甚麼要調派軍士修堤？我怎樣分辨已採取的行動和建議？","先找事件，再圈出表示行動進度的字。","有沒有交代修堤結束時的情況？",0],
  ["reform","senior","南朝齊梁之際革除弊政","齊梁之際為甚麼要革除舊制？政令能否證明問題已經解決？","把批評舊制和要求行動的字詞分開。","甚麼記錄可以查證政令執行到哪一步？",2],
  ["talent","senior","隋煬帝訪求人才與入仕","從訪求人才的命令，能否看出當時朝廷重視哪些條件？","圈出每一項資格，分辨對品行和才能的要求。","候選條件能否告訴你實際獲任命者的背景？",0],
  ["grain","senior","隋末倉儲與饑民救濟","倉庫充裕，為何百姓仍得不到救濟？如何區分官吏的顧慮與制度成效？","依次列出民眾處境、可用資源和官吏行動。","作者交代了哪一層原因？哪一層仍要另查？",2],
  ["liao","senior","遼代賦稅制度探源","「無所於考」是指甚麼無從查證？能否據此推斷當時沒有登記制度？","先查這四個字前面的主語。","史家查不到某項資料，可以排除哪些說法？",3],
  ["land","senior","元代土地經理制度與稅收公平","同一項土地政策為何可能減輕不公，亦可能帶來新問題？","把強者與弱者的土地和稅負並列。","文中哪個詞令後果帶有條件？",2],
  ["ming","senior","明代賦役與一條鞭法","我能看出徵收方式有變，但怎樣判斷農戶的實際負擔有沒有下降？","找出計算和繳納賦役的字詞。","比較改革前後，還缺哪些數量或生活資料？",0],
  ["republic","senior","辛亥革命與臨時約法","「主權屬於國民全體」可以支持甚麼政治理念？能證明人人都已參政嗎？","找出條文的主體和它所擁有的權利。","要驗證這項權利如何行使，還需哪一類史料？",3]
];
function chooseTrial(entry, focus = true) {
  if (!entry || generatingTopic) return;
  const [id,stage,topic,need,,,goal] = entry;
  syllabusView.chooseTrack(stage);
  $('source-mode').value = 'auto';
  closeReader();
  dismissRescue();
  research.clear();
  syllabusView.clearPicked();
  $('topic-status').hidden = true;
  $('topic-input').value = topic;
  $('need-input').value = need;
  document.querySelectorAll('[name=goal]')[goal].checked = true;
  stageConfirmed = true;
  syncSourceMode();
  showCatalogue();
  syncFlow();
  $('trial-picker').open = false;
  if (focus) {
    $('need-input').focus();
    $('topic-input').scrollIntoView({block:'center'});
  }
}
function showTrialList(stage) {
  const list = $('trial-list');
  for (const b of document.querySelectorAll('[data-trial-filter]')) {
    b.setAttribute('aria-pressed',String(b.dataset.trialFilter === stage));
  }
  list.replaceChildren();
  for (const entry of trials.filter(t=>stage==='all'||stage===t[1])) {
    const b = el('button',undefined,'trial-pick');
    b.type = 'button';
    b.dataset.trial = entry[0];
    b.disabled = generatingTopic;
    b.append(el('small',(entry[1]==='junior'?'初中':'高中')+' · '+entry[2]),el('span',entry[3]));
    b.onclick = () => chooseTrial(entry);
    list.append(b);
  }
  list.scrollTop = 0;
}
function selfCheck(entry,source) {
  const box=el('section',undefined,'trial-check');
  box.append(el('strong','讀一讀，自己試答'),el('p',entry[3]),el('p',entry[4]));
  const label=el('label','從上方摘錄連續原字');
  const input=el('input');
  input.maxLength=160;
  label.append(input);
  const b=el('button','核對摘錄','small-btn');
  b.type='button';
  const feedback=el('p','只核對原字，不作 AI 評分。','muted');
  feedback.setAttribute('aria-live','polite');
  const follow=el('div');
  follow.hidden=true;
  const reason=el('label','再想一想。'+entry[5]);
  const draft=el('textarea');
  draft.rows=3;
  draft.maxLength=800;
  draft.placeholder='我引用這句，因為……。這段話還不能告訴我……';
  reason.append(draft);
  follow.append(reason,el('small','這份試答只留在本頁。關閉試讀或切換課題後會清除。'));
  input.oninput=()=>{follow.hidden=true;feedback.textContent='修改後請再核對。';};
  b.onclick=()=>{
    const excerpt=input.value.trim();
    const ok=(excerpt.match(/\p{Script=Han}/gu)||[]).length>=2 && source.text.includes(excerpt);
    follow.hidden=!ok;
    feedback.textContent=ok?'原文中找到這段字。現在用自己的話解釋。':'請從同一段連續摘錄至少兩個中文字，保留原字形和標點。';
    if(ok)draft.focus();
  };
  box.append(label,b,feedback,follow);
  return box;
}
for (const b of document.querySelectorAll('[data-trial-filter]')) {
  b.onclick=()=>showTrialList(b.dataset.trialFilter);
}
showTrialList('all');
const sample = new URLSearchParams(location.search).get('sample');
const example = trials.find(t=>t[0]===sample);
if (example) {
  chooseTrial(example,false);
  const clean=new URL(location.href);
  clean.searchParams.delete('sample');
  history.replaceState(null,'',clean);
} else {
  if (sample==='all') $('trial-picker').open=true;
  void restore();
}
