import {mountSupportApproval} from './support-approval.js?v=20261214-h57'

// Only pending requests or unexpired approved/active maintenance are actionable.
export function isOpenSupportRequest(row, now = Date.now()) {
  if (row.status === 'PENDING') return true
  if (!['APPROVED','ACTIVE'].includes(row.status)) return false
  const expires = Date.parse(row.expires_at)
  return Number.isFinite(expires) && expires > now
}

export function createSupportInbox(getClient) {
  const button = document.getElementById('support-approval-button')
  const dialog = document.getElementById('support-approval-dialog')
  const host = document.getElementById('support-approval-host')
  const template = document.getElementById('support-approval-template')
  let uid=null, epoch=0, timer=null, controller=null, loading=false, queued=false
  let expiryTimer=null
  function hideButton() {
    clearTimeout(expiryTimer); expiryTimer=null
    button.hidden=true; button.textContent='유지보수관리'
  }
  function close(refresh=true) {
    controller?.dispose(); controller=null
    if(dialog.open)dialog.close()
    host.replaceChildren()
    if(refresh&&uid){void refreshCount();if(!button.hidden)button.focus()}
  }
  function reset() {
    ++epoch;uid=null;loading=false;queued=false
    clearInterval(timer);timer=null;close(false);hideButton()
  }
  function applyRows(rows) {
    clearTimeout(expiryTimer);expiryTimer=null
    const now=Date.now(), open=rows.filter(r=>isOpenSupportRequest(r,now))
    const pending=open.filter(r=>r.status==='PENDING').length
    button.textContent=pending?`유지보수관리 (${pending})`:'유지보수관리'
    button.hidden=open.length===0
    // Remove expired approvals locally even between the periodic server checks.
    const deadlines=open.filter(r=>r.status!=='PENDING').map(r=>Date.parse(r.expires_at))
    if(deadlines.length){
      expiryTimer=setTimeout(()=>{applyRows(rows);void refreshCount()},Math.min(2147483647,Math.max(1,Math.min(...deadlines)-now+10)))
    }
  }
  async function refreshCount() {
    if(!uid)return
    if(loading){queued=true;return}
    const token=epoch,id=uid;loading=true
    try {
      const c=getClient(),{data,error}=await c.auth.getUser()
      if(epoch!==token)return
      if(error||data?.user?.id!==id){reset();return}
      const ctx=await c.rpc('rpc_hrcomp_portal_context')
      if(epoch!==token)return
      if(ctx.error)throw ctx.error
      if(Number(ctx.data?.erp_id)!==1||ctx.data.user_id!==id||ctx.data.user_role!=='ADMIN'){reset();return}
      const res=await c.rpc('rpc_support_request_query',{p_erp_id:1})
      if(epoch!==token)return
      if(res.error||!Array.isArray(res.data)||res.data.some(r=>Number(r.erp_id)!==1))throw Error('QUERY')
      applyRows(res.data)
    } catch(error) {
      if(epoch===token){hideButton();console.warn('Maintenance status refresh failed:',error?.message||'QUERY')}
    } finally {
      if(epoch===token){loading=false;if(queued){queued=false;void refreshCount()}}
    }
  }
  async function start(id,role) {
    reset();if(role!=='ADMIN'||!id)return
    uid=id
    await refreshCount()
    if(uid===id&&timer===null)timer=setInterval(()=>{if(!document.hidden)void refreshCount()},30000)
  }
  button.onclick=()=>{
    if(!uid||button.hidden||dialog.open)return
    host.replaceChildren(template.content.cloneNode(true));dialog.showModal()
    controller=mountSupportApproval({root:host.firstElementChild,client:getClient(),code:'HRCOMP',expectedCompanyId:1,expectedUserId:uid,onClose:()=>close(),onAuthLost:()=>reset()})
  }
  dialog.oncancel=e=>{e.preventDefault();if(!controller?.isBusy())close()}
  dialog.onclose=()=>{if(!dialog.open&&controller)close()}
  window.addEventListener('focus',()=>void refreshCount())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshCount()})
  // The approval controller already emits this notification after a successful action.
  if(typeof BroadcastChannel!=='undefined'){
    try{const channel=new BroadcastChannel('hrcomp_support_changed_v1');channel.onmessage=e=>{if(e.data?.type==='SUPPORT_CHANGED')void refreshCount()}}catch{}
  }
  return {start,reset}
}
