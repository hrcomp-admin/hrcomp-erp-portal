// HR COMP in-portal personal account dialog. Existing password/recovery pages remain unchanged.
export function createAccountPopup(getClient, openPassword) {
  const $ = id => document.getElementById(id)
  const dialog = $('account-popup-dialog'), body = $('ap-overview'), status = $('ap-status')
  const refresh = $('ap-refresh'), password = $('ap-password')
  let epoch = 0, userId = null, busy = false
  function say(message, error = false) {
    status.textContent = message
    status.classList.toggle('error', error)
  }
  function clear() {
    body.hidden = true
    for (const id of ['ap-emp-no','ap-emp-name','ap-role','ap-email']) $(id).textContent = ''
    $('ap-sync-note').hidden = true
    password.disabled = true
  }
  function reset() {
    ++epoch; userId = null; busy = false
    clear(); say(''); refresh.disabled = false
    if (dialog.open) dialog.close()
  }
  async function load() {
    if (!userId || busy || !dialog.open) return
    const expected = userId, ticket = ++epoch, client = getClient()
    const current = () => ticket === epoch && userId === expected && dialog.open
    busy = true; refresh.disabled = true; clear(); say('계정정보 확인 중입니다.')
    try {
      const {data:{user},error} = await client.auth.getUser()
      if (!current()) return
      if (error || user?.id !== expected || !user.email) throw Error('AUTH')
      const {data,error:rpcError} = await client.rpc('rpc_hrcomp_my_account')
      if (!current()) return
      if (rpcError || !data || Number(data.erp_id)!==1 || !['ADMIN','USER','VIEWER'].includes(data.user_role) || data.email !== user.email) throw Error('ACCOUNT')
      const verified = await client.auth.getUser()
      if (!current()) return
      if (verified.error || verified.data.user?.id !== expected || verified.data.user?.email !== user.email) throw Error('SESSION')
      $('ap-emp-no').textContent = data.emp_no ?? ''
      $('ap-emp-name').textContent = data.emp_name ?? ''
      $('ap-role').textContent = data.user_role
      $('ap-email').textContent = data.email
      $('ap-sync-note').hidden = data.email_sync_required !== true
      body.hidden = false; password.disabled = false; say('')
    } catch {
      if (current()) { clear(); say('계정정보를 조회할 수 없습니다. 포털 로그인 및 DB 연결 상태를 확인하십시오.',true) }
    } finally { if (current()) { busy = false; refresh.disabled = false } }
  }
  function open(expectedUserId) {
    if (!expectedUserId || dialog.open) return
    reset(); userId = expectedUserId
    dialog.showModal(); void load()
  }
  $('ap-close').addEventListener('click', reset)
  refresh.addEventListener('click', () => void load())
  password.addEventListener('click', () => {
    if (dialog.open && userId && !busy && !body.hidden) openPassword()
  })
  dialog.addEventListener('cancel', event => { event.preventDefault(); reset() })
  dialog.addEventListener('close', () => { if (!dialog.open && userId) reset() })
  return {open,reset}
}
