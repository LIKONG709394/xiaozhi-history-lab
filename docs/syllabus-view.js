// Two-stage Hong Kong Chinese History syllabus browser with collapsible card-based exam summaries.
import {$, el, readingLink} from './ui.js';
import {junior, senior, textQuery} from './syllabus.js';

export function createSyllabusView({onPickTopic, onReadText, onTrackChange}) {
  let stageKey = 'junior';
  let seniorVersion = 'current';
  let gradeFilter = '';
  let seniorSection = '';
  let pickedSyllabus = null;
  let examOpen = false;

  function chooseTrack(stage, version = seniorVersion) {
    if (stageKey !== stage || seniorVersion !== version) {
      pickedSyllabus = null;
      gradeFilter = '';
      seniorSection = '';
      stageKey = stage;
      seniorVersion = version;
    }
  }

  function toggleGroup(id, options, current, pick, runtimeState, sourceMode) {
    const box = $(id);
    if (!box) return;
    box.replaceChildren(...options.map(([value, label]) => {
      const b = el('button', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(current === value));
      b.onclick = () => {
        pick(value);
        render(runtimeState, sourceMode);
        if (onTrackChange) onTrackChange();
        $(id).children[options.findIndex(o => o[0] === value)]?.focus({preventScroll: true});
      };
      return b;
    }));
    box.hidden = !options.length;
  }

  function examCard() {
    const container = $('stage-exam');
    if (!container) return;
    const details = el('details', undefined, 'exam-card');
    details.open = examOpen;
    details.ontoggle = () => { examOpen = details.open; };

    const summary = el('summary', undefined, 'exam-summary');
    const body = el('div', undefined, 'exam-body');

    if (stageKey === 'junior') {
      const a = junior.assessment;
      summary.append(
        el('strong', '初中評估 · 校內測考'),
        el('span', '展開題型', 'exam-summary-meta')
      );
      body.append(el('p', a.summary));
      const ul = el('ul');
      for (const f of a.formats) ul.append(el('li', f));
      body.append(ul, readingLink('課程指引第 53 頁（評估）', junior.guide.url + '#page=55'));
    } else {
      const v = senior.versions.find(x => x.key === seniorVersion);
      summary.append(
        el('strong', '文憑試 · ' + v.label),
        el('span', '卷一 70% · 卷二 30%', 'exam-summary-meta')
      );
      body.append(el('p', v.applies, 'exam-applies'));
      body.append(el('p', v.assessment.summary));

      const paperList = el('div', undefined, 'exam-paper-list');
      for (const p of v.assessment.papers) {
        const paper = el('div', undefined, 'exam-paper');
        const head = el('div', undefined, 'exam-paper-head');
        head.append(
          el('strong', p.name),
          el('span', p.weight + ' · ' + p.time, 'exam-paper-meta')
        );
        paper.append(head, el('p', p.detail, 'exam-paper-detail'));
        paperList.append(paper);
      }
      body.append(paperList);
      body.append(el('p', v.electiveRule, 'exam-elective'));
      const ul = el('ul');
      for (const f of v.assessment.formats) ul.append(el('li', f));
      body.append(ul, readingLink(v.guide.title, v.guide.url));
    }

    details.append(summary, body);
    container.replaceChildren(details);
  }

  function textRow(text, topicTitle, topicId) {
    const row = el('li', undefined, 'text-row');
    const name = el('span', textQuery(text), 'text-name');
    if (text.modern) name.append(el('small', '近代文獻'));
    row.append(name, el('small', text.why, 'text-why'));

    const actions = el('span', undefined, 'text-actions');
    const read = el('button', '讀原文');
    read.type = 'button';
    read.onclick = () => onReadText(textQuery(text));
    const study = el('button', '用此書研習');
    study.type = 'button';
    study.onclick = () => onPickTopic(textQuery(text) + topicTitle, '', topicId);
    actions.append(read, study);
    row.append(actions);
    return row;
  }

  function topicBlock(x) {
    const item = el('details', undefined, 'topic-item');
    const summary = el('summary');
    summary.append(el('span', x.title));
    const n = x.texts.filter(t => !t.modern).length + (x.extensionTexts || []).length;
    summary.append(el('small', n ? n + ' 部古籍' : '近現代'));
    item.append(summary, el('p', x.content, 'topic-content'));

    const pick = el('button', '以此課題研習', 'preset-chip');
    pick.type = 'button';
    pick.onclick = () => onPickTopic(x.title, '', x.id);
    item.append(pick);

    const all = [...x.texts];
    if (all.length) {
      const ul = el('ul', undefined, 'text-list');
      for (const t of all) ul.append(textRow(t, x.title, x.id));
      item.append(ul);
    } else {
      item.append(el('p', '本課題屬近現代史，史料多為近代文獻、報刊和檔案，不屬古籍，部分仍受版權保護。可用「使用自備史料」貼上有出處的材料研習。', 'muted'));
    }

    if (x.extension) {
      item.append(el('p', '延伸部分：' + x.extension, 'topic-extension'));
      if (x.extensionTexts?.length) {
        const ul = el('ul', undefined, 'text-list');
        for (const t of x.extensionTexts) ul.append(textRow(t, x.title, x.id));
        item.append(ul);
      }
    }
    return item;
  }

  function periodBlock(key, label, small, topics, links, expanded, extra) {
    const section = el('details', undefined, 'period');
    section.dataset.period = key;
    section.open = expanded.has(key);
    const head = el('summary');
    head.append(el('small', small), el('strong', label), el('span', topics.length + ' 個課題'));
    section.append(head);
    if (extra) section.append(extra);
    for (const x of topics) section.append(topicBlock(x));
    section.append(links);
    return section;
  }

  function showResources({chapters, index, directory}, presets, runtimeState, sourceMode) {
    if (stageKey === 'junior') {
      toggleGroup('reading-grades', ['', '中一', '中二', '中三'].map(g => [g, g || '全部']), gradeFilter, g => { gradeFilter = g; }, runtimeState, sourceMode);
      $('senior-version').hidden = true;
    } else {
      toggleGroup('senior-version', senior.versions.map(v => [v.key, v.label + '（' + v.applies.replace(/年度中四起，/, '中四起·') + '）']), seniorVersion, v => chooseTrack('senior', v), runtimeState, sourceMode);
      toggleGroup('reading-grades', [['', '全部'], ['必修', '必修（卷一）'], ['選修', '選修（卷二）']], seniorSection, v => { seniorSection = v; }, runtimeState, sourceMode);
    }

    $('bookshelf-intro').textContent = stageKey === 'junior'
      ? '依《中國歷史科課程指引（中一至中三）》排列。展開課題，可讀原文或帶入研習。'
      : '依高中課程指引及 2025 年優化框架排列，涵蓋必修部分與選修單元。';

    examCard();

    const list = $('source-topics');
    const expanded = new Set([...list.querySelectorAll('details.period[open]')].map(d => d.dataset.period));
    list.replaceChildren();

    if (stageKey === 'junior') {
      for (const p of junior.periods) {
        if (gradeFilter && p.grade !== gradeFilter) continue;
        const links = el('div', undefined, 'edb-links');
        links.append(readingLink('課程指引第 ' + p.page + ' 頁', p.guideUrl));
        const books = el('div', undefined, 'edb-chapters');
        for (const n of p.chapters) {
          const chapter = chapters?.find(x => x.no === n);
          if (!chapter) continue;
          const a = readingLink(chapter.title, chapter.url);
          a.prepend(el('small', String(n).padStart(2, '0') + '　'));
          books.append(a);
        }
        const extra = el('div');
        extra.append(el('p', p.focus + ' · 建議 ' + p.lessons + ' 節', 'muted'));
        const block = periodBlock(p.period, p.period, p.grade, p.topics, links, expanded, extra);
        if (books.children.length) block.append(el('h3', '教育局《古物新知》'), books);

        const matches = presets.filter(t => t.course?.guidePage === p.page);
        if (matches.length) {
          block.append(el('h3', '本站史料研習'));
          for (const {topic, need, reading, provider, course} of matches) {
            const button = el('button', undefined, 'preset-chip');
            button.type = 'button';
            const title = el('span', topic, 'reading-title');
            title.prepend(el('span', course.unit, 'reading-unit'));
            title.append(el('small', reading + ' · ' + provider, 'reading-work'));
            button.append(title, el('span', '↗', 'pick-arrow'));
            button.onclick = () => onPickTopic(topic, need, null);
            block.append(button);
          }
        }
        list.append(block);
      }
    } else {
      const v = senior.versions.find(x => x.key === seniorVersion);
      const page = n => v.guide.url + '#page=' + (n + v.pageOffset);
      if (seniorSection !== '選修') {
        for (const part of v.compulsory) {
          list.append(el('h3', part.part, 'stage-part'));
          for (const p of part.periods) {
            const links = el('div', undefined, 'edb-links');
            links.append(readingLink((v.key === 'current' ? '課程指引第 ' : '優化框架第 ') + p.page + ' 頁', page(p.page)));
            const extra = p.lessons ? el('p', '建議 ' + p.lessons + ' 課時', 'muted') : null;
            list.append(periodBlock(v.key + p.period, p.period, '必修', p.topics, links, expanded, extra));
          }
        }
      }
      if (seniorSection !== '必修') {
        list.append(el('h3', v.electiveRule, 'stage-part'));
        for (const e of v.electives) {
          const links = el('div', undefined, 'edb-links');
          links.append(readingLink((v.key === 'current' ? '課程指引第 ' : '優化框架第 ') + e.page + ' 頁', page(e.page)));
          list.append(periodBlock(v.key + 'e' + e.no, e.title, '單元' + e.no, e.topics, links, expanded, el('p', e.aim, 'muted')));
        }
      }
    }

    $('edb-directory').replaceChildren(readingLink('資源冊目錄', index), readingLink('教育局中史資源', directory));
  }

  function render(runtimeState, sourceMode) {
    if (!runtimeState?.libraries) return;
    const supplementary = sourceMode === 'discover';
    $('library-list').replaceChildren(...runtimeState.libraries.map(({name, institution, url, note}) => {
      const link = el('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.append(el('small', institution), el('strong', name + ' ↗'), el('span', note));
      return link;
    }));
    $('source-rules').replaceChildren(...(runtimeState.sourceRules || []).map(rule => el('li', rule)));
    const topics = (runtimeState.catalogue || []).filter(c => c.supplementary === supplementary);
    if (runtimeState.curriculum) showResources(runtimeState.curriculum, topics, runtimeState, sourceMode);
  }

  return {
    getState: () => ({stageKey, seniorVersion, gradeFilter, seniorSection}),
    chooseTrack,
    restoreTrack(course, runtimeState, sourceMode) {
      if (!course?.stage) return;
      chooseTrack(course.stage, course.version);
      render(runtimeState, sourceMode);
    },
    clearPicked: () => { pickedSyllabus = null; },
    setPicked: item => { pickedSyllabus = item; },
    syllabusFor: topic => pickedSyllabus && topic.includes(pickedSyllabus.topic.replace(/^《[^》]*》/, '')) ? pickedSyllabus.id : undefined,
    render
  };
}
