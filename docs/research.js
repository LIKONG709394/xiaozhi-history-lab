// The browser holds references to short-lived server excerpts, never an editable citation.
export function setupResearch({$,el,post,syncSourceMode,rights}){
  const field=$('research'),out=$('research-results'),status=$('research-status'),q=$('book-query');
  const shelf=$('source-shelf'),mode=$('source-mode'),opt=$('selected-mode');
  let selected=[],request,busy=false,lastBooks;
  const note=text=>{status.textContent=text;};
  const button=(label,action,primary=false)=>{
    const b=el('button',label,(primary?'primary':'ghost')+' small-btn');
    b.type='button'; b.onclick=action;return b;
  };
  function link(item){
    const a=el('a',item.title+' ↗');
    a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  const row=()=>el('div',undefined,'search-row');
  function updateShelf(){
    shelf.hidden=!selected.length;
    shelf.replaceChildren();
    if(selected.length){
      shelf.append(el('strong',selected.length===1?'已選甲段，請再選乙段或移除甲段':'本課選段 · 30 分鐘內有效'));
      selected.forEach((s,i)=>{
        const r=row();
        r.append(el('strong',i?'乙':'甲'),link(s),el('span',s.text.slice(0,16)+'…'),
          button('移除'+(i?'乙':'甲')+'段',()=>{selected.splice(i,1);updateShelf();}));
        shelf.append(r);
      });
      if(selected.length===2)shelf.append(button('對調甲乙',()=>{selected.reverse();updateShelf();}));
    }
    opt.hidden=opt.disabled=selected.length!==2;
    if(selected.length===2)mode.value='selected';
    else if(mode.value==='selected')mode.value='auto';
    for(const b of out.querySelectorAll('[data-excerpt]')){
      const i=selected.findIndex(s=>s.text===b.dataset.excerpt);
      b.textContent=i>=0?(i?'已選乙段':'已選甲段'):selected.length===2?'已選滿兩段':selected.length?'選作乙段':'選作甲段';
      b.disabled=i>=0||selected.length===2;
    }
    syncSourceMode();
  }
  function enter(input,submit){
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}};
  }
  function group(title,hits){
    if(!hits?.length)return;
    out.append(el('h4',title));
    for(const hit of hits){
      const box=el('article',undefined,'record');
      box.append(link(hit),el('small',hit.provider+' · '+hit.detail));
      if(hit.readable===false)box.append(el('small','此版本僅有書目，未取得可展示的正文。'));
      if(hit.readable){
        const r=row(),v=el('input'),term=el('input');
        v.value='1';v.inputMode='numeric';v.maxLength=3;v.setAttribute('aria-label','卷次');
        term.placeholder='卷內關鍵詞（可留空）';term.maxLength=40;term.setAttribute('aria-label','卷內關鍵詞');
        const open=()=>{
          if(!/^[1-9]\d{0,2}$/.test(v.value)){v.focus();note('請輸入 1 至 999 的卷次。');return;}
          run({action:'volume',id:hit.id,volume:Number(v.value),query:term.value.trim()},hit.title);
        };
        enter(v,open);enter(term,open);
        r.append(el('span','卷次'),v,term,button('查原卷',open,true));
        box.append(r);
      }
      out.append(box);
    }
  }
  function passages(payload,title,{count,passages}){
    const offset=payload.offset||0;
    const back=()=>run(lastBooks||{action:'catalogue',query:q.value.trim()||title});
    if(payload.action==='volume')out.append(button('返回書目',back));
    note((title?'《'+title+'》查卷 '+payload.volume:'CBETA 佛典')+' · '+(count?
      '可選節錄 '+(offset+1)+'–'+(offset+passages.length)+' / '+count+'。可直接閱讀，書名連結供查考。':
      '暫無符合條件的連續節錄。請改用較短的詞、異體字或其他卷檔。'));
    for(const hit of passages){
      const box=el('article',undefined,'record');
      const choose=button('選作甲段',()=>{
        if(selected.length>=2||selected.some(s=>s.text===hit.text))return;
        selected.push(hit);updateShelf();
        if(selected.length===2){
          if(!$('topic-input').value.trim())$('topic-input').value=selected[0].title.slice(0,80);
          shelf.scrollIntoView({block:'center'});
        }
      },true);
      choose.dataset.excerpt=hit.text;
      box.append(link(hit),el('small',hit.provider+' · '+hit.version),el('blockquote',hit.text),el('small',hit.context),choose);
      rights(box,hit);
      out.append(box);
    }
    const pages=row();
    if(offset>0)pages.append(button('上一頁',()=>run({...payload,offset:offset-12},title)));
    if(offset+12<count)pages.append(button('下一頁',()=>run({...payload,offset:offset+12},title)));
    out.append(pages);
    updateShelf();
  }
  function stop(){
    request?.abort();request=null;$('stop-search').hidden=true;
  }
  async function run(payload,title=''){
    if(busy)return;
    stop();
    if(!payload.query&&payload.action!=='volume'){note('先輸入書名、人名或關鍵詞。');q.focus();return;}
    const ctrl=request=new AbortController();
    $('stop-search').hidden=false;
    note('正在查閱資料庫…');
    try{
      const data=await post('library',{...payload,community:mode.value!=='academic'},ctrl.signal);
      if(request!==ctrl)return;
      out.replaceChildren();out.scrollTop=0;
      if(data.passages)passages(payload,title,data);
      else if(payload.action==='archives'){
        note(data.items.length?'香港政府檔案處 · 顯示 '+data.items.length+' 條館藏線索，請按檔號查閱。':'未取得匹配檔案。請改用繁體地名或到下方檔案館查詢。');
        group('檔案目錄',data.items);
      }else{
        lastBooks=payload;
        const offset=payload.offset||0;
        const pages=row(),total=Math.ceil(Math.max(data.count,data.nationalCount)/16);
        if(offset)pages.append(button('上一頁',()=>run({...payload,offset:offset-16})));
        if(total>1)pages.append(el('span','第 '+(offset/16+1)+' / '+total+' 頁'));
        if(offset+16<Math.max(data.count,data.nationalCount))pages.append(button('下一頁',()=>run({...payload,offset:offset+16})));
        if(total>1)out.append(pages);
        note('「'+payload.query+'」 · 學術書目 '+data.count+' 筆'+(data.supplementCount?'，已核對補充轉錄 1 筆':'')+'，國家珍貴古籍名錄 '+data.nationalCount+' 筆。'+
          (data.count||data.nationalCount?'各庫每頁最多 16 筆。卷次按電子底本查找，請核對實際卷名。':'可試異名、作者或下方館藏入口。'));
        if(!offset&&data.suggestions?.length){
          out.append(el('h4','有沒有想找的書名？'));
          for(const s of data.suggestions)out.append(button('查《'+s.title+'》',()=>{q.value=s.title;run({action:'catalogue',query:s.title});}));
        }
        if(!offset)group('相關文獻線索',data.related);
        group('可查版本與書目',data.items);
        group('國家珍貴古籍名錄 · 點書名核對原頁',data.national);
      }
    }catch(e){
      if(request===ctrl)note(e.message||'資料庫暫時未能連線。');
    }finally{if(request===ctrl)stop();}
  }
  for(const [id,action] of [['find-books','catalogue'],['find-cbeta','cbeta'],['find-grs','archives']])
    $(id).onclick=()=>run({action,query:q.value.trim()});
  enter(q,()=>$('find-books').click());
  $('stop-search').onclick=()=>{stop();note('已取消查詢。');};
  $('topic-form').addEventListener('submit',e=>{
    if(selected.length===1){
      e.preventDefault();e.stopImmediatePropagation();
      if($('advanced-options'))$('advanced-options').open=true;
      $('library-box').open=true;shelf.scrollIntoView({block:'center'});
    }
  },true);
  return {
    describe(h){if(h)$('holdings').textContent='漢籍庫及中國哲學書電子化計劃共 '+(h.kanripo+h.ctp).toLocaleString('en')+' 筆書目，另有國圖 '+h.nlc.toLocaleString('en')+' 筆名錄線索。可輸入繁簡書名、作者或名錄編號。';},
    clear(reset=false){stop();selected=[];if(reset){lastBooks=null;out.replaceChildren();q.value='';note('');}updateShelf();},
    busy(value){busy=value;field.disabled=value;shelf.inert=value;if(value&&request){stop();note('已停止檢索。');}},
    tickets:()=>selected.map(s=>s.ticket)
  };
}
