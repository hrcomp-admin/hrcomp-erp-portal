import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
const $=id=>document.getElementById(id);
const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let epoch=0,busy=false;
function status(text,error=false){$('account-status').textContent=text;$('account-status').classList.toggle('error',error);}
function hide(text){epoch++;$('account-body').hidden=true;for(const id of ['emp-no','emp-name','user-role','account-email'])$(id).textContent='';status(text,true);}
async function load(){if(busy)return;busy=true;const n=++epoch;$('account-refresh').disabled=true;$('account-body').hidden=true;status('계정정보 확인 중입니다.');try{
 const {data:{user},error}=await client.auth.getUser();if(error||!user?.id||!user.email)throw Error('AUTH');
 const {data,error:rpcError}=await client.rpc('rpc_hrcomp_my_account');if(rpcError||!data||Number(data.erp_id)!==1||!['ADMIN','USER','VIEWER'].includes(data.user_role)||data.email!==user.email)throw Error('ACCOUNT');
 const current=await client.auth.getUser();if(n!==epoch)return;if(current.error||current.data.user?.id!==user.id||current.data.user?.email!==user.email)throw Error('SESSION');
 $('emp-no').textContent=data.emp_no??'';$('emp-name').textContent=data.emp_name??'';$('user-role').textContent=data.user_role;$('account-email').textContent=data.email;$('sync-note').hidden=data.email_sync_required!==true;$('account-body').hidden=false;status('');
 }catch{if(n===epoch)hide('계정정보를 조회할 수 없습니다. 포털 로그인 및 DB 연결 상태를 확인하십시오.');}finally{busy=false;$('account-refresh').disabled=false;}}
$('account-refresh').onclick=load;$('account-close').onclick=()=>{window.close();if(!window.closed)location.replace('./index.html');};
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'||event==='USER_UPDATED')hide('계정 상태가 변경되었습니다. 다시 로그인하거나 새로고침하십시오.');});
void load();
