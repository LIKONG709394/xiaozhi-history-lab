// One random, anonymous id per tab. It never goes in a URL or an export.
const service='https://xiaozhi-study-feedback.workspace-331033.chatgpt.site';
function visitId(key){
  const generated=crypto.randomUUID();
  try{
    const previous=sessionStorage.getItem(key);
    if(previous&&/^[a-f0-9-]{36}$/.test(previous))return previous;
    sessionStorage.setItem(key,generated);
  }catch{/* Storage disabled: keep this page in memory only. */}
  return generated;
}
const visit=visitId(location.pathname.endsWith('/survey.html')?'xiaozhi:anonymous-feedback:1':'xiaozhi-history-lab:visit:v1');

export async function callService(name,options={}){
  if(!/^[a-z-]+$/.test(name))throw Error('無效的研習操作。');
  const headers=new Headers(options.headers);
  headers.set('X-Xiaozhi-Visit',visit);
  try {
    const timeout=AbortSignal.timeout(name==='runtime'?22000:290000);
    const signal=options.signal?(AbortSignal.any?AbortSignal.any([options.signal,timeout]):options.signal):timeout;
    const response=await fetch(service+'/api/'+name,{...options,signal,headers,credentials:'omit',
      mode:'cors',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    if(response.headers.get('content-type')?.includes('application/json'))return response;
  } catch(error) {
    if(options.signal?.aborted)throw error;
  }
  throw Error('暫時無法連接研習服務。請稍後再試，或從頁底開啟原站。');
}
