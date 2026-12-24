// Shared DOM, citation, rights and visual feedback helpers (strictly textContent-based, no innerHTML).
export const $ = id => document.getElementById(id);

export function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

export function notice(id, message, error = false, tone = '') {
  const node = $(id);
  if (!node) return;
  node.textContent = message;
  node.classList.toggle('error', error);
  node.classList.toggle('hint-notice', !error && tone === 'hint');
  node.classList.toggle('success-notice', !error && tone === 'success');
}

export function safeJson(data) {
  return JSON.stringify(data, null, 2).replace(/sk-[a-z0-9_-]{8,}/ig, '[已隱藏]');
}

export function save(name, data) {
  const url = URL.createObjectURL(new Blob([safeJson(data)], {type: 'application/json'}));
  const a = el('a');
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function flashFilled(input) {
  if (!input) return;
  input.classList.remove('quote-filled');
  void input.offsetWidth;
  input.classList.add('quote-filled');
  clearTimeout(input._fillTimer);
  input._fillTimer = setTimeout(() => input.classList.remove('quote-filled'), 700);
}

export function readingLink(text, url) {
  const a = el('a', text + ' ↗');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

export function syllabusLinks(course) {
  const links = el('div', undefined, 'edb-links');
  if (course.guideUrl && course.guidePage) {
    links.append(readingLink((course.version === 'optimised' ? '優化框架第 ' : '課程指引第 ') + course.guidePage + ' 頁', course.guideUrl));
  }
  if (course.resource) links.append(readingLink(course.resource.title, course.resource.url));
  return links;
}

export function variantNote(text) {
  if (typeof text !== 'string') return '';
  const pairs = [
    ['㨿', '據'], ['竒', '奇'], ['畧', '略'],
    ['徃', '往'],
    ['爲', '為'], ['㸃', '點'], ['毎', '每'], ['纔', '才'], ['閙', '鬧'], ['絶', '絕'], ['歳', '歲']
  ]
    .filter(([v]) => text.includes(v))
    .map(([v, c]) => `「${v}」同「${c}」`);
  return pairs.length ? `字形提示　原文${pairs.join('、')}，請保留原字。` : '';
}

export function rights(box, s) {
  if (s.origin === 'provided') return;
  const url = s.url || '';
  const provider = s.provider || '';
  const cb = /CBETA/i.test(provider) || url.includes('cbeta.');
  const ws = url.includes('wikisource.org');
  if (url.startsWith('https://github.com/daizhige-org/')) {
    box.append(readingLink('殆知閣 · 資料來源與使用說明', 'https://daizhige.org/about'));
  }
  if (ws && s.rootRevision && s.rootRevision !== s.revision) {
    box.append(readingLink('總目與公有領域標記', 'https://zh.wikisource.org/w/index.php?oldid=' + s.rootRevision));
  }
  if (!cb && !ws && !url.includes('kanripo') && !/Kanripo/i.test(provider)) return;
  const line = el('small', (cb ? 'CBETA 財團法人佛教電子佛典基金會' : ws ? '中文維基文庫貢獻者' : 'Kanseki Repository 漢籍リポジトリ') + ' · 節錄及排版整理 · ');
  line.append(readingLink(cb ? 'CC BY-NC-SA 4.0' : 'CC BY-SA 4.0', cb ? 'https://creativecommons.org/licenses/by-nc-sa/4.0/' : 'https://creativecommons.org/licenses/by-sa/4.0/'));
  if (cb) {
    line.append(' · 非賣品，限非營利用途。保留實質內容，轉載請附版本與版權說明。錯誤請通知基金會，使用風險由使用者承擔。', readingLink('版權及例外', 'https://www.cbeta.org/copyright'));
  }
  box.append(line);
}

export function citation(source) {
  const box = el('div', undefined, 'citation');
  const label = source.origin === 'provided' ? '自備 · 未核實' : source.origin === 'matched' ? '原頁逐字擷取' : '人工核對節錄';
  const row = el('div', undefined, 'source-byline');
  row.append(el('span', label, 'source-stamp' + (source.origin === 'provided' ? ' pending' : '')));
  if (source.url) {
    const link = el('a', source.title + ' ↗');
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    row.append(link);
  } else {
    row.append(el('strong', source.title));
  }
  const edition = source.url
    ? [source.provider || '中文維基文庫', source.version, source.revision ? '版本 ' + String(source.revision).slice(0, 10) : ''].filter(Boolean).join(' · ') + '　'
    : '';
  box.append(row);
  if (edition || source.context) box.append(el('small', (edition + (source.context || '')).trim()));
  if ((source.identity && source.identity !== '書名相同') || source.script) {
    box.append(el('small', ['書名核對：' + (source.identity || '書名相同'), source.script].filter(Boolean).join(' · '), 'variant-note'));
  }
  const note = variantNote(source.text);
  if (note) box.append(el('small', note, 'variant-note'));
  rights(box, source);
  return box;
}

export function courseBanner(course) {
  const block = el('aside', undefined, 'edb-note');
  block.append(
    el('strong', course.grade + ' · ' + course.unit),
    el('p', course.focus),
    el('strong', '本站史料研習'),
    el('p', course.activity)
  );
  if (course.formats?.length) {
    block.append(el('strong', course.stage === 'senior' ? '對應文憑試題型' : '對應校內測考題型'));
    const ul = el('ul');
    for (const f of course.formats) ul.append(el('li', f));
    block.append(ul);
  }
  block.append(syllabusLinks(course));
  return block;
}

// Only use the learner's question, visible excerpts and the server's permitted reading move.
// These are reading aids, never generated translations, suggested evidence or scoring keys.
const readingModes = {word: '讀懂字詞', sentence: '讀通句子', reason: '從記載作推論'};
const readingMoves = new Set(['讀懂詞句','重新起步','連接理由','補上推理','選取證據','檢查推論範圍',
  '分辨因果','組織說明','辨認記錄者','追問用意','對照記載','梳理先後','判斷可信程度']);

export function readingFocus(question, texts) {
  const raw = question.trim();
  const exact = raw.match(/[「『“"]([^」』”"\n]{1,160})[」』”"]/u)?.[1]?.trim();
  const found = s => !!s && texts.some(t => t.includes(s));
  if (exact) return found(exact) ? exact : '';
  if (found(raw)) return raw;
  // Recognise a copied phrase even without corner brackets. Never fuzzy-match a quotation.
  const chunks = raw.match(/[\p{Script=Han}]+/gu) || [];
  for (let n = Math.min(16, raw.length); n >= 2; n--) {
    for (const chunk of chunks) {
      for (let i = 0; i + n <= chunk.length; i++) {
        const part = chunk.slice(i, i + n);
        if (found(part)) return part;
      }
    }
  }
  return '';
}

function wordClue(focus, text) {
  // Short lexical notes, restricted to the attested expression and the student's own focus.
  const notes = [
    ['車同軌','軌','這裏的「軌」可從車輪在地上留下的痕跡來理解。想像一輛車在泥路上駛過，會留下甚麼？'],
    ['書同文字','書','試把「書」讀作「書寫」這個動作。後面的「文字」和這個動作有甚麼關係？'],
    ['貴即賣之','即','這裏的「即」可試讀成「就」。先找出在甚麼情況下，後面的動作才會發生。'],
    ['賤則買之','則','這裏的「則」可試讀成「就」。把它前面的情況和後面的動作分開。'],
    ['貴即賣之','貴','先想想買賣貨物時會說的「貴」。它是在形容人的身分，還是在談價錢？'],
    ['賤則買之','賤','把「賤」和買賣時說的「貴」放在一起讀。兩個字形容的情況有何不同？'],
    ['耀兵','耀','試從「展示」去理解「耀」。再讀後面的「兵」，想想展示的對象是甚麼。'],
    ['三更','更','古人把一夜分為五更。「更」讀作計時的單位。把文中的數字放在時間線上。'],
    ['五更','更','古人把一夜分為五更。先畫出五格，再把這個時間放進相應的一格。']
  ];
  const note = notes.find(([phrase, key]) => text.includes(phrase) && focus.includes(key) &&
    (focus.includes(phrase) || phrase.includes(focus)));
  return note?.[2];
}

export function readingGuide({question, mode, data, lesson, index}) {
  if (!lesson.guided || lesson.learning?.faded || lesson.stage >= 3 || !readingMoves.has(data.move)) return null;
  const texts = [lesson.source?.text, lesson.parallel?.text].filter(Boolean);
  const focus = readingFocus(question, texts);
  const raw = question.trim();
  const source = texts.find(t => focus && t.includes(focus));
  const senior = lesson.course?.stage === 'senior';
  const tag = focus ? '「' + focus + '」' : '';
  const label = texts.length > 1 && source ? (source === texts[1] ? '乙段' : '甲段') : '';
  const q = raw.replace(/[「『“"][^」』”"]*[」』”"]/gu,'');
  const sentence = /整句|句子|句意|斷句|断句|連起來|连起来|讀不通|读不通|字都|逐字|主語|主语/.test(q);
  const why = /推論|推论|推理|聯繫|联系|關聯|關連|有甚麼用|有什麼用|原因|目的|重要|為何|怎樣幫|有何幫助|意義|意义|證明|证明|影響|影响|作用|關係|关系|為什麼|為甚麼|为什么|有何意義|反映|代表|用意/.test(q);
  const wording = /詞義|字義|不認識|怎樣讀|怎麼讀|看不懂|讀不懂|不明白|唔明|意思|何意|何解|解[釋释]|怎麼解/.test(q);
  let kind = mode;
  if (mode === 'auto') {
    if (sentence) kind = 'sentence';
    else if (why && ['讀懂詞句','重新起步','連接理由','分辨因果'].includes(data.move)) kind = 'reason';
    else if (focus && !why && (wording || raw === focus || raw === tag || data.move === '重新起步')) kind = focus.length > 8 ? 'sentence' : 'word';
    else if (data.move === '讀懂詞句') kind = 'word';
    else if (['連接理由','補上推理','選取證據','檢查推論範圍','分辨因果','組織說明'].includes(data.move)) kind = 'reason';
    else if (data.move === '重新起步') kind = 'sentence';
    else return null; // Retain dedicated provenance, comparison and purpose prompts.
  }
  if (!Object.hasOwn(readingModes,kind)) return null;
  const title = readingModes[kind];
  const where = label + tag;
  const line = source?.split(/[。！？；，、\n]/u).find(s => s.includes(focus))?.trim();
  const aside = line && line !== focus && line.length <= 34 && index > 0 ? line : '';
  const result = (step, tryIt, smaller) => ({title, where, aside, step, tryIt, smaller});
  const tracks = source?.includes('車同軌') && ['車','同','軌','車同','同軌','車同軌'].includes(focus);
  const parallel = tracks && source.includes('書同文字') && index > 0;
  if (kind === 'word') {
    const note = source && wordClue(focus,source);
    if (tracks && focus.includes('軌')) {
      return result(note, '兩個車輪各留下一道痕跡。試用手指在桌上畫出來，「同」可能指哪一處要相同？',
        senior ? '把「同」看作一個動作。它作用在哪個字上？再分開寫下字面意思和可能的政策用意。'
          : '想像兩輛車一闊一窄，沿着同一對車轍前進。哪一輛的車輪可能對不準？先說出你看到的差別。');
    }
    if (!note && aside) {
      const blank = aside.replace(focus, '＿＿');
      return result('先把疑詞遮住，試讀這個填詞練習。　' + blank,
        senior ? '空位需要甚麼詞性？試填一個意思相近的白話詞，再用相鄰的字核對。' : '空位要填人或物、動作，還是一種情況？先選一類，試填一個你熟悉的詞。',
        '把你填的詞讀給同桌聽，再讀一次原句。兩句說的是同一個人、同一件事嗎？');
    }
    return result(note || (focus ? '把' + tag + '放回原句，先遮住最難的一個字。讀讀空位兩旁的字。'
      : '先找出第一個令你停下來的字。用手指遮住它，讀一遍前後的字。'),
      senior ? '試用一個白話詞填入空位。你能指出哪個上下文線索支持這個讀法嗎？' : '試換一個平日會用的詞，讀一次整句。哪裏變得通順了？',
      '先看空位要填的是人或物、動作，還是一種情況。只選一類，再試填一個詞。');
  }
  if (kind === 'sentence') {
    if (tracks) return result('把這三個字分開讀。先找出「車」指的東西，再把「同」當作一個動作，最後看看「軌」。',
      '試填一句白話：「要讓不同車輛的＿＿變得＿＿。」你會怎樣填？',
      parallel ? '對照旁邊的「書同文字」。兩句都有「同」，試分別圈出它後面的字，再說兩句各自談甚麼。' :
        '先用鉛筆圈起「同」，把它前後的字各讀一次。哪邊說的是車，哪邊說的是要比較的地方？');
    if (source && /貴即賣之|賤則買之/.test(source) && /貴|賤|賣|買/.test(focus))
      return result('把句子分成「在甚麼情況下」和「做甚麼」兩部分，先從你選的那半句開始。',
        '試說「當＿＿的時候，官府就＿＿」。你會把哪個動作放在第二格？',
        '用手指在「即」或「則」前停一停，先讀左邊的情況，再讀右邊的動作。');
    const connector = focus.match(/故|遂|乃|則|若|雖|然後|而|不|未|無/u)?.[0];
    if (connector) {
      const negated = /不|未|無/.test(connector);
      return result('請在你選的那一句圈起「' + connector + '」，把前後兩部分分開讀。',
        negated ? '先遮住這個字，再放回去。句意有甚麼改變？它否定的是哪個動作或說法？'
          : '先用白話各說一次，兩部分是在交代先後、說明條件，還是在對照兩件事？',
        senior ? '假如換一個連接方法，原來的意思會改變嗎？指出令你這樣判斷的字。'
          : '先讀前半句，說出你認得的人或事。再讀後半句，看看有沒有換了主角。');
    }
    return result('先只讀' + (tag || '你卡住的那一句') + '。找出它在說誰或甚麼，再圈出動作或狀態。',
      senior ? '用白話重組這句話。哪些成分是原文明說的，哪些是你按照上下文補上的？' : '試說「這句在說＿＿，它做了＿＿或有＿＿的情況」。哪一格還填不到？',
      '如果句首沒有說明是誰，退回上一句找人名或稱呼。找不到就先留空，別猜一個人填上去。');
  }
  if (tracks) return result('先想像兩地的車輪間距不同。一輛車駛到另一地，要沿着當地已有的車轍走。',
    senior ? '這個情境能幫你提出甚麼政策動機？若要判斷各地實行的成效，還要查哪一類記錄？'
      : '如果車輪對不準路上的痕跡，行車會遇到甚麼困難？再想想，這和「同」有甚麼關係？',
    '把紙分成兩欄。左邊只寫原文規定了甚麼，右邊寫你預計會有的影響。哪一欄需要再找史料核對？');
  if (data.move === '檢查推論範圍' || /代表|全部|全國|全国|所有|普遍/.test(q))
    return result('在' + (tag || '你選的記載') + '旁寫下它涉及的地方、時間和人物。再圈出你自己說法中的範圍詞。',
      '兩邊的範圍相同嗎？哪一個詞令你的判斷比記載走得更遠？',
      senior ? '試找一個能檢驗這個概括的不同個案。甚麼情況會令你修改判斷？' : '把說法中的地點換成另一處。手上的原文也提到那裏嗎？');
  return result('先把' + (tag || '你找到的細節') + '用白話寫在左邊，右邊寫一個你想解釋的結果。',
    senior ? '從記載推到結果，需要哪個條件成立？這個條件能在原文核對嗎？' : '試說「因為＿＿，所以我想到＿＿」。哪個字支持你填進第二格的想法？',
    data.move === '分辨因果' ? '假設沒有這項做法，結果還會一樣嗎？再回頭核對原文。'
      : '試遮住你選的那一句。如果同學追問你的根據，你會少了哪一項資料？');
}
