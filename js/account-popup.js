import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js'

// In-portal account management. Standalone email confirmation and recovery stay separate.
export function mountAccountPopup({root,client,company,expectedUserId,onClose,onPasswordChanged,onAuthLost}) {
  root.innerHTML = `<div class="account-popup-head"><h2 id="account-popup-title">내 계정관리</h2><button type="button" data-action="close">닫기</button></div>
  <p id="ap-loading" role="status">계정정보 확인 중입니다.</p>
  <section id="ap-overview" hidden><dl class="account-details"><dt>ERP</dt><dd id="ap-company"></dd><dt>사번</dt><dd id="ap-emp-no"></dd><dt>성명</dt><dd id="ap-emp-name"></dd><dt>접속권한</dt><dd id="ap-role"></dd></dl><p>ERP 및 접속권한은 조회 전용입니다.</p>
  <div class="account-row"><div><strong>업무용 이메일</strong><div id="ap-email" class="account-value"></div><p id="ap-pending" hidden></p></div><button type="button" data-action="email">이메일 변경</button></div>
  <div class="account-row"><div><strong>비밀번호</strong><p>현재 비밀번호 확인 후 변경합니다.</p></div><button type="button" data-action="password">비밀번호 변경</button></div><div class="actions"><button type="button" data-action="refresh">계정정보 새로고침</button></div></section>
  <section id="ap-email-view" hidden><div class="email-current"><span>현재 이메일</span><strong id="ap-current-email"></strong></div><form id="ap-email-form"><p>기존 및 신규 이메일 인증을 완료한 뒤 계정정보를 새로고침하십시오.</p><label for="ap-email-password">현재 비밀번호</label><input id="ap-email-password" type="password" autocomplete="current-password" required><label for="ap-new-email">신규 이메일</label><input id="ap-new-email" type="email" autocomplete="off" maxlength="100" required><div class="actions"><button type="button" data-action="back">취소</button><button class="primary" type="submit">인증 메일 발송</button></div></form><div id="ap-email-done" class="actions" hidden><button type="button" data-action="back">내 계정관리</button></div></section>
  <section id="ap-password-view" hidden><p>현재 비밀번호를 확인한 뒤 변경합니다.</p><form id="ap-password-form"><label for="ap-current-password">현재 비밀번호</label><input id="ap-current-password" type="password" autocomplete="current-password" required><label for="ap-new-password">신규 비밀번호</label><input id="ap-new-password" type="password" autocomplete="new-password" minlength="8" required><label for="ap-confirm-password">비밀번호 확인</label><input id="ap-confirm-password" type="password" autocomplete="new-password" minlength="8" required><div class="actions"><button type="button" data-action="back">취소</button><button type="submit" class="primary">변경저장</button></div></form></section><div id="ap-message" class="message" role="status" aria-live="polite"></div>`
  const $=id=>root.querySelector('#'+id)
  let profile=null, busy=false, closed=false, view='overview', requestedEmail=null
  const say=(text,error=false)=>{if(!closed){$('ap-message').textContent=text;$('ap-message').classList.toggle('error',error)}}
  const consistent=p=>!!p&&p.syncRequired===false
  function setBusy(v){busy=v;if(closed)return;for(const el of root.querySelectorAll('button,input'))el.disabled=v;root.querySelector('[data-action="email"]').disabled=v||!consistent(profile)}
  function clearForms(){$('ap-email-form')?.reset();$('ap-password-form')?.reset()}
  function renderView(next){if(closed)return;clearForms();view=next;$('account-popup-title').textContent={overview:'내 계정관리',email:'이메일 변경',password:'비밀번호 변경'}[next];$('ap-overview').hidden=next!=='overview'||!profile;$('ap-email-view').hidden=next!=='email';$('ap-password-view').hidden=next!=='password';$('ap-email-form').hidden=false;$('ap-email-done').hidden=true;say('')}
  async function readProfile(){
    const {data,error}=await client.auth.getUser();const user=data?.user
    if(closed||error||!user?.id||user.id!==expectedUserId||!user.email||!user.email_confirmed_at)throw Error('AUTH')
    let {data:p,error:pe}=await client.rpc('rpc_hrcomp_my_account')
    if(closed||pe||Number(p?.erp_id)!==1||!['ADMIN','USER','VIEWER'].includes(p.user_role)||p.email!==user.email)throw Error('ACCOUNT')
    // Only the confirmed AUTH identity can be synchronized by this RPC. No caller-supplied email.
    if(p.email_sync_required===true){
      const sync=await client.rpc('rpc_hrcomp_my_account_email_sync');if(closed||sync.error)throw Error('SYNC');
      const result=await client.rpc('rpc_hrcomp_my_account');p=result.data;if(closed||result.error||Number(p?.erp_id)!==1||p.email!==user.email||!['ADMIN','USER','VIEWER'].includes(p.user_role))throw Error('ACCOUNT');
    }
    const verified=await client.auth.getUser();if(closed||verified.error||verified.data?.user?.id!==expectedUserId||verified.data.user.email!==user.email)throw Error('SESSION')
    return {user,company:{company_code:'HRCOMP',company_name:'HR COMP ERP',user_role:p.user_role},employee:{emp_no:p.emp_no,emp_name:p.emp_name},syncRequired:p.email_sync_required}
  }
  function display(p){profile=p;$('ap-company').textContent=p.company.company_name;$('ap-emp-no').textContent=p.employee.emp_no;$('ap-emp-name').textContent=p.employee.emp_name;$('ap-role').textContent=p.company.user_role;$('ap-email').textContent=p.user.email;$('ap-current-email').textContent=p.user.email;const pending=typeof p.user.new_email==='string'?p.user.new_email.trim():'';$('ap-pending').hidden=!pending;$('ap-pending').textContent=pending?'인증 대기 중: '+pending:'';$('ap-loading').hidden=true;renderView('overview');if(!consistent(p))say('인증 이메일과 사원 이메일이 일치하지 않습니다. 관리자에게 정합성 확인을 요청하십시오.',true);else if(requestedEmail===p.user.email.toLowerCase()){requestedEmail=null;say('이메일 변경 및 사원정보 반영이 완료되었습니다.')}}
  async function load(){if(busy||closed)return;setBusy(true);try{const p=await readProfile();if(!closed)display(p)}catch(e){if(!closed){profile=null;clearForms();$('ap-overview').hidden=true;$('ap-email-view').hidden=true;$('ap-password-view').hidden=true;$('ap-loading').hidden=false;$('ap-loading').textContent=e.message==='SYNC'?'확정된 이메일의 사원정보 반영에 실패했습니다. 다시 열어 확인하거나 회사 ADMIN에게 문의하십시오.':'유효한 회사 로그인 및 사원 연결이 필요합니다.'}}finally{setBusy(false)}}
  async function change(kind){
    if(closed||busy||!profile||view!==kind)return
    const shown=profile,isEmail=kind==='email',current=$(isEmail?'ap-email-password':'ap-current-password').value,value=$(isEmail?'ap-new-email':'ap-new-password').value
    const email=isEmail?value.trim().toLowerCase():null
    if(isEmail){if(!consistent(shown)||!current||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>100||email===shown.user.email.trim().toLowerCase()){say('현재와 다른 유효한 이메일 및 현재 비밀번호를 입력하십시오.',true);return}}
    else if(!current||value.length<8||/\s/.test(value)||value===current||value!==$('ap-confirm-password').value){say('현재와 다른 8자 이상의 공백 없는 비밀번호를 입력하고 확인값을 일치시키십시오.',true);return}
    if(!window.confirm(isEmail?'이메일 변경 인증을 요청하시겠습니까?':'비밀번호를 실제로 저장하시겠습니까? 변경 후 다시 로그인합니다.'))return
    setBusy(true);say('');let reauth, passwordSaved=false
    try{
      const fresh=await readProfile();if(closed||fresh.user.email!==shown.user.email||(isEmail&&!consistent(fresh)))throw Error('SESSION')
      reauth=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'hrcomp-account-reauth'}})
      const {data,error}=await reauth.auth.signInWithPassword({email:fresh.user.email,password:current})
      if(error||data?.user?.id!==fresh.user.id){say('현재 비밀번호 또는 인증 상태를 확인하십시오.',true);return}
      if(isEmail){const {error:check}=await reauth.rpc('rpc_my_account_email_check',{p_email:email});if(check){say('신규 이메일을 사용할 수 없거나 계정 상태가 유효하지 않습니다.',true);return}}
      const verified=await readProfile();if(closed||verified.user.email!==fresh.user.email||(isEmail&&!consistent(verified)))throw Error('SESSION')
      const result=await (isEmail?reauth.auth.updateUser({email},{emailRedirectTo:new URL('./account-email-confirm.html',location.href).href}):reauth.auth.updateUser({password:value}))
      if(result.error){say(isEmail?'인증 메일 요청에 실패했습니다. 이메일 주소 및 인증 설정을 확인하십시오.':'비밀번호 저장에 실패했습니다. 인증 상태를 확인하십시오.',true);return}
      if(isEmail){requestedEmail=email;if(!closed){clearForms();$('ap-email-form').hidden=true;$('ap-email-done').hidden=false;say('이메일 변경 요청이 접수되었습니다. 기존 및 신규 이메일 인증 완료 후 내 계정관리에서 계정정보를 새로고침하십시오.')}}else passwordSaved=true
    }catch{say('계정 상태 확인에 실패했습니다. 포털에서 다시 로그인한 뒤 시도하십시오.',true)}
    finally{clearForms();if(reauth){try{await reauth.auth.signOut({scope:'local'})}catch{}}if(passwordSaved&&!closed){await onPasswordChanged();}setBusy(false)}
  }
  root.querySelector('[data-action="close"]').onclick=()=>{if(!busy&&!closed)onClose()}
  root.querySelector('[data-action="refresh"]').onclick=()=>void load()
  root.querySelector('[data-action="email"]').onclick=()=>{if(!busy&&!closed&&consistent(profile))renderView('email')}
  root.querySelector('[data-action="password"]').onclick=()=>{if(!busy&&!closed&&profile)renderView('password')}
  for(const b of root.querySelectorAll('[data-action="back"]'))b.onclick=()=>{if(!busy&&!closed){renderView('overview');void load()}}
  $('ap-email-form').onsubmit=e=>{e.preventDefault();void change('email')};$('ap-password-form').onsubmit=e=>{e.preventDefault();void change('password')}
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{if(!closed&&(event==='SIGNED_OUT'||(session?.user?.id&&session.user.id!==expectedUserId))){dispose();onAuthLost?.()}})
  function dispose(){if(closed)return;closed=true;profile=null;clearForms();subscription.unsubscribe()}
  void load();return {dispose,isBusy:()=>busy}
}

// Match existing portal controller contract. All changes happen inside the native dialog.
export function createAccountPopup(getClient,onPasswordChanged){
 const dialog=document.getElementById('account-popup-dialog'),host=document.getElementById('account-popup-host');let controller=null;
 function reset(){controller?.dispose();controller=null;if(dialog.open)dialog.close();host.replaceChildren()}
 function open(id){if(!id||dialog.open)return;reset();dialog.showModal();controller=mountAccountPopup({root:host,client:getClient(),company:null,expectedUserId:id,onClose:reset,onPasswordChanged,onAuthLost:reset})}
 dialog.oncancel=e=>{e.preventDefault();if(!controller?.isBusy())reset()};dialog.onclose=()=>{if(!dialog.open&&controller)reset()};return {open,reset};
}
