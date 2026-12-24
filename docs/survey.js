import {callService} from './service.js?v=1315a';
const $=s=>document.querySelector(s), form=$('#trial'), status=$('#status');
const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
const scale={'1':'非常不同意','2':'不同意','3':'中立','4':'同意','5':'非常同意',na:'未能判斷'};
function question(target,key,text,options){
  const group=make('fieldset'), grid=make('div');
  group.append(make('legend',text),grid);
  grid.className=options===scale?'scale':'choices';
  for(const [code,label] of Object.entries(options)){
    const row=make('label'),input=make('input');
    input.type='radio';input.name=key;input.value=code;input.required=key!=='scenario';
    row.append(input,make('span',label));grid.append(row);
  }
  $(target).append(group);
}
function comment(target,key,text,placeholder){
  const label=make('label',text+'（選填）'),input=make('input');
  label.className='comment';
  input.name=key;input.type='text';input.maxLength=240;input.placeholder=placeholder;
  label.append(input);$(target).append(label);
}
question('#context','track','你試用哪個學段？',{junior:'初中',senior:'高中',both:'兩者都試過',other:'未選擇／不清楚'});
question('#context','device','你主要使用哪種裝置？',{phone:'手機',tablet:'平板電腦',computer:'電腦',other:'其他'});
question('#context','browser','你使用哪個瀏覽器？',{chrome:'Chrome',safari:'Safari',edge:'Edge',firefox:'Firefox',other:'其他',unsure:'不清楚'});
question('#context','reached','這一次你最遠試到哪一步？',{home:'首頁或選課題',reading:'查閱或試讀原文',lesson:'研讀教材或向小智提問',guided:'有提示的練習',independent:'獨立閱讀新材料作答',revision:'短答或修訂',finish:'完成一課'});
question('#context','issue','有沒有遇到問題？如有多項，請選最影響你的一項。',{none:'沒有遇到',unsure:'不確定',loading:'一直等候或連接失敗',source:'原文讀不到或對錯書',controls:'按鈕或輸入沒有反應',layout:'文字或版面顯示異常',progress:'進度遺失或重複',grading:'批改或提示與題目不符',quota:'AI 額度已用完',other:'其他問題'});
question('#bug','place','在哪裏發生？',{home:'選課題',source:'查閱原文',lesson:'研讀教材',hints:'向小智提問',practice:'練習作答',results:'批改或修訂',other:'其他位置'});
question('#bug','impact','對你有甚麼影響？',{minor:'可以照常繼續',delay:'需要繞路或重做',stopped:'無法繼續'});
question('#bug','recovery','後來怎樣了？',{self:'自然恢復或用其他方法繼續',reload:'重新整理後恢復',restart:'要開新一課才恢復',failed:'試過仍未恢復',untried:'沒有再試'});
comment('#bug','steps','當時按了甚麼？原本預計會怎樣？結果如何？','例如按「站內讀原文」，等了一分鐘仍未顯示原文');
question('#help','timing','需要幫忙時，第一次提示何時出現？',{early:'太早，還未及自己想',right:'剛好',late:'太遲，已卡住一段時間',absent:'有需要但沒有出現',unsure:'記不清楚',na:'沒有需要／未試過'});
question('#help','leakage','你還未作答時，小智有沒有直接說出答案？',{never:'沒有',once:'有一次',often:'多於一次',unsure:'不確定',na:'未用過提示'});
question('#help','withdrawal','當你逐漸懂得作答，小智何時減少提示？',{early:'太早，仍然需要提示',right:'剛好能自己完成下一步',late:'太遲，已能自己處理',never:'一直沒有減少',unsure:'未察覺',na:'未到這一步'});
question('#help','next_step','看過提示後，我知道要回到原文哪一處找證據。',scale);
question('#help','reasoning','這一課幫助我分清原文明說的內容和自己的推論。',scale);
question('#help','independence','換了新材料，我能在沒有提示下解釋自己的判斷。',scale);
question('#case','scenario','只根據這份命令，以下哪個判斷最有根據？',{implemented:'各縣已經依令發放糧食。',intention:'官府有意賑災，實際執行情況仍待查證。',universal:'所有災民都已取得足夠糧食。',unsure:'不肯定',na:'略過這一題'});
question('#experience','ease','我容易找到下一步要按的地方。',scale);
question('#experience','comfort','在我的裝置上，閱讀畫面上的文字很舒適。',scale);
question('#experience','reuse','下次研讀中國歷史材料時，我願意再用小智。',scale);
comment('#experience','improve','如果只可改一個地方，你希望改甚麼？為甚麼？','提示、原文、批改或操作都可以');
let current=0,busy=false;
const value=k=>form.elements.namedItem(k).value;
const hasLesson=()=>!['home','reading'].includes(value('reached'));
const panels=[0,1,2].map(n=>$('#part'+n));
function adapt(){
  for(const [selector,hide] of [['#bug',['','none','unsure'].includes(value('issue'))],['#help',!hasLesson()],['#case',value('reached')==='home']]){
    const block=$(selector);block.hidden=hide;
    block.querySelectorAll('input').forEach(el=>{el.disabled=hide;});
  }
  $('#part1 h2').textContent=hasLesson()?'小智何時應該幫忙？':'你會怎樣判斷這份材料？';
  form.querySelectorAll('li')[1].textContent=value('reached')==='home'?'02　免答':'02　學習體驗';
}
function show(index){
  current=index;
  panels.forEach((s,i)=>{s.hidden=i!==index;});
  form.querySelectorAll('li').forEach((li,i)=>{if(index===i)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');});
  $('.back').hidden=!index;$('.go').textContent=index===2?'送出問卷':'下一步　→';
  status.textContent='';adapt();
  panels[index].querySelector('h2').focus({preventScroll:true});
  form.scrollIntoView({block:'start'});
}
form.addEventListener('change',adapt);
$('.back').addEventListener('click',()=>show(current===2&&value('reached')==='home'?0:current-1));
form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const invalid=panels[current].querySelector('input:enabled:invalid');
  if(invalid){status.textContent='請先完成本頁的必答題。';invalid.focus();invalid.reportValidity();return;}
  if(current!==2){show(current===0&&value('reached')==='home'?2:current+1);return;}
  const body=Object.fromEntries(new FormData(form));
  body.consent=form.elements.consent.checked;body.edition='13.15a';
  if(!Object.hasOwn(body,'scenario')&&body.reached!=='home')body.scenario='na';
  for(const k of ['improve','steps']){
    if(/[\p{Cc}\p{Cf}<>@]|^\s*[=+\-]|https?:|www\.|(?:\d[\s()+-]*){7}|(?:api[_ -]?key|gh[pousr]_|github_pat_|sk-[a-z\d-]{6})|(?:我叫|學號|姓名|電話|微信|電郵)/iu.test((body[k]||'').normalize('NFKC'))){
      show(k==='steps'?0:2);status.textContent='請刪除留言中的個人資料、網址或特殊符號。';form.elements.namedItem(k).focus();return;
    }
  }
  busy=true;
  const freeze=Array.from(form.querySelectorAll('input:enabled,button'));
  freeze.forEach(el=>{el.disabled=true;});
  status.textContent='正在送出，請稍候…';
  try{
    const res=await callService('feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    const result=await res.json();
    if(!res.ok||!result.ok){status.textContent=result.error||'尚未確認收件，請稍後再試。';return;}
    $('#receipt').textContent=result.duplicate?'此分頁的問卷已經收到，沒有重複計算或覆蓋原來的回覆。':'已收到你的問卷。你可以關閉此頁，返回原來的研習分頁。';
    form.reset();form.hidden=true;$('#thanks').hidden=false;$('#thanks h2').focus();
  }catch{status.textContent='尚未確認收件。你的選項仍在本頁，請稍後再按「送出問卷」，毋須重新填寫。';}
  finally{busy=false;freeze.forEach(el=>{el.disabled=false;});}
});
adapt();
