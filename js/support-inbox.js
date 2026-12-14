// HR COMP company ADMIN request inbox. Read-only until production access cutover.
// Server-side identity and role checks remain authoritative; never grant access from this UI.
export function createSupportInbox(getClient) {
  const $ = id => document.getElementById(id)
  const button = $('support-inbox-button'), dialog = $('support-inbox-dialog')
  const message = $('support-inbox-message'), body = $('support-inbox-rows')
  const reload = $('support-inbox-refresh')
  const statusLabels = {PENDING:'승인대기', APPROVED:'승인완료', ACTIVE:'진행중', CLOSED:'종료', REJECTED:'거절', REVOKED:'권한회수', EXPIRED:'기간만료', CANCELLED:'취소'}
  const modeLabels = {READ:'조회', WRITE:'수정·개발'}
  let epoch = 0, userId = null, loading = false, timer = null
  const formatDate = value => {
    if (!value) return '—'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ko-KR', {timeZone:'Asia/Seoul'})
  }
  const say = (text, error = false) => {
    message.textContent = text
    message.classList.toggle('error', error)
  }
  function reset() {
    ++epoch; userId = null; loading = false
    if (timer !== null) { clearInterval(timer); timer = null }
    button.hidden = true; button.textContent = '유지보수 요청'
    body.replaceChildren(); say(''); reload.disabled = false
    if (dialog.open) dialog.close()
  }
  async function refresh() {
    if (!userId || loading) return
    const ticket = epoch, expectedUser = userId, client = getClient()
    const current = () => ticket === epoch && expectedUser === userId
    loading = true; reload.disabled = true
    try {
      const {data:{user},error:authError} = await client.auth.getUser()
      if (!current()) return
      if (authError || user?.id !== expectedUser) { reset(); return }
      const {data:account,error:accountError} = await client.rpc('rpc_hrcomp_my_account')
      if (!current()) return
      if (accountError || Number(account?.erp_id) !== 1) { reset(); return }
      if (account.user_role !== 'ADMIN') { reset(); return }
      button.hidden = false
      const {data:rows,error} = await client.rpc('rpc_support_request_query', {p_erp_id:1})
      if (!current()) return
      if (error || !Array.isArray(rows)) throw new Error('REQUEST_QUERY')
      // Server returns the requested ERP only; reject unexpected scope rather than rendering it.
      if (rows.some(row => Number(row.erp_id) !== 1)) throw new Error('REQUEST_SCOPE')
      body.replaceChildren()
      for (const row of rows) {
        const tr = document.createElement('tr')
        for (const value of [formatDate(row.requested_at),row.requester_name || '—',row.purpose || '—',modeLabels[row.requested_mode] || '—',statusLabels[row.status] || row.status || '—',formatDate(row.expires_at)]) {
          const td = document.createElement('td'); td.textContent = String(value); tr.append(td)
        }
        body.append(tr)
      }
      const pending = rows.filter(row => row.status === 'PENDING').length
      button.textContent = `유지보수 요청 (${pending})`
      button.classList.toggle('has-pending', pending > 0)
      say(rows.length ? `승인대기 ${pending}건 · 전체 ${rows.length}건` : '등록된 유지보수 요청이 없습니다.')
    } catch {
      if (!current()) return
      body.replaceChildren(); button.textContent = '유지보수 요청 (조회 오류)'
      button.classList.remove('has-pending'); say('유지보수 요청 조회에 실패했습니다. 새로고침하거나 DB 연결 상태를 확인하십시오.', true)
    } finally {
      if (current()) { loading = false; reload.disabled = false }
    }
  }
  async function start(id) {
    reset(); userId = id
    await refresh()
    if (userId === id && timer === null) timer = setInterval(() => { if (!document.hidden) void refresh() }, 30000)
  }
  button.addEventListener('click', () => { if (!userId || button.hidden) return; if (!dialog.open) dialog.showModal(); void refresh() })
  reload.addEventListener('click', () => void refresh())
  $('support-inbox-close').addEventListener('click', () => dialog.close())
  window.addEventListener('focus', () => { if (userId) void refresh() })
  return {start,reset}
}
