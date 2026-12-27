// HR COMP WEB ERP 통합 포털 — 기존 인증/DB 메뉴 + 업무·경영 Dashboard 통합 표시
window.name = 'hrcomp_erp_portal'
if (typeof BroadcastChannel !== 'undefined') {
  const portalReturnChannel = new BroadcastChannel('hrcomp_erp_portal_return')
  portalReturnChannel.onmessage = event => {
    const { type, requestId } = event.data || {}
    if (!requestId) return
    if (type === 'FIND_PORTAL') {
      portalReturnChannel.postMessage({ type: 'PORTAL_PRESENT', requestId })
    } else if (type === 'FOCUS_PORTAL') {
      window.focus()
    }
  }
}
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js'
import { createSupportInbox } from './support-inbox.js?v=20261214-h58'
import { createAccountPopup } from './account-popup.js?v=20261214-h57'

const root = document.querySelector('#groups')
const authPanel = document.querySelector('#auth-panel')
const status = document.querySelector('#portal-status')
const logoutButton = document.querySelector('#logout-button')
const operationGuideButton = document.querySelector('#operation-guide-button')
const passwordChangeButton = document.querySelector('#password-change-button')
const userLabel = document.querySelector('#user-label')
const openedTabs = new Map()
const content = document.querySelector('#portal-content')
const workspace = document.querySelector('.portal-workspace')
const dashboardFrames = document.querySelector('#dashboard-frames')
const dashboardDefinitions = [
  { key: 'operation', code: 'odashboard', label: '업무 Dashboard', modules: ['odashboard', 'delivery', 'sdashboard'] },
  { key: 'management', code: 'mdashboard', label: '경영 Dashboard', modules: ['mdashboard', 'dashboard'] },
]
const frameByKey = new Map(dashboardDefinitions.map(d => [d.key, document.querySelector(`#dashboard-${d.key}-frame`)]))
const dashboardPlaceholder = document.querySelector('#dashboard-placeholder')
const sidebarCollapse = document.querySelector('#sidebar-collapse')
const sidebarExpand = document.querySelector('#sidebar-expand')
const workspaceToolbar = document.querySelector('.workspace-toolbar')
const mobile = window.matchMedia('(max-width: 700px)')
let client
let authenticated = false
const supportInbox = createSupportInbox(() => client)
let portalUserId = null
let portalRole = null
let menuFingerprint = null
let menuRefreshBusy = false
const accountPopup = createAccountPopup(() => client, async () => {
  try { await client.auth.signOut(); } catch(error) { console.error('Password sign out:',error) }
  for(const tab of openedTabs.values()) {try{if(!tab.closed)tab.close()}catch{}}
  openedTabs.clear();showLogin('비밀번호가 변경되었습니다. 새 비밀번호로 로그인하십시오.')
})
// Default portal reads the new ADMIN context. The check route remains read-only.
const adminMenuCheck = new URLSearchParams(location.search).get('admin-menu') === 'check'
let dashboardRows = new Map()
let selectedDashboards = new Set()
const dashboardChoices = new Map()
let authEpoch = 0
// One cache-busting version per portal document, stable during F/UP and detail work.
const dashboardLoadVersion = Date.now().toString(36)

function setStatus(message, isError = false) {
  status.textContent = message
  status.classList.toggle('error', isError)
}
function setSidebarCollapsed(collapsed) {
  workspace.classList.toggle('sidebar-collapsed', collapsed)
  workspaceToolbar.hidden = !collapsed
  sidebarExpand.hidden = !collapsed
  sidebarExpand.setAttribute('aria-expanded', String(!collapsed))
}
sidebarCollapse.addEventListener('click', () => { setSidebarCollapsed(true); sidebarExpand.focus() })
sidebarExpand.addEventListener('click', () => { setSidebarCollapsed(false); sidebarCollapse.focus() })
mobile.addEventListener('change', event => setSidebarCollapsed(event.matches))
setSidebarCollapsed(mobile.matches)

// Only menu rows returned by the authorized DB query may supply iframe URLs.
// Old URLs remain supported for the deployment transition; new names are canonical.
function dashboardDefinition(row) {
  const definition = dashboardDefinitions.find(d => d.code === row.menu_code)
  if (!definition || row.web_enabled_yn !== 'Y') return null
  try {
    const url = new URL(row.web_url)
    if (url.origin !== 'https://hrcomp-admin.github.io' || url.username || url.password) return null
    const valid = definition.modules.some(module => {
      const base = `/hrcomp-${module}-pages`
      return [base, `${base}/`, `${base}/index.html`, `${base}/${module}.html`].includes(url.pathname)
    })
    return valid ? definition : null
  } catch { return null }
}
// Independent inventory board: authorized DB row only; never embedded in an iframe.
function isStockboardRow(row) {
  if (row.menu_code !== 'stockboard' || row.web_enabled_yn !== 'Y') return false
  try {
    const url = new URL(row.web_url)
    const base = '/hrcomp-stockboard-pages'
    return url.origin === 'https://hrcomp-admin.github.io' && !url.username && !url.password &&
      [base, base + '/', base + '/index.html', base + '/stockboard.html'].includes(url.pathname)
  } catch { return false }
}
function dashboardUrl(row) {
  const url = new URL(row.web_url)
  url.searchParams.set('_portal_v', dashboardLoadVersion)
  return url
}
function openModule(row) {
  if (adminMenuCheck) return;
  if (!authenticated) { showLogin('로그인 세션이 종료되었습니다.'); return }
  let url
  try { url = new URL(row.web_url) } catch { setStatus('등록된 WEB 주소가 올바르지 않습니다.', true); return }
  if (url.protocol !== 'https:') { setStatus('HTTPS 주소만 실행할 수 있습니다.', true); return }
  const tabName = 'hrcomp_erp_' + String(row.menu_code).replace(/[^a-zA-Z0-9_]/g, '_')
  const tab = window.open(url.href, tabName)
  if (tab) { openedTabs.set(tabName, tab); tab.focus(); setStatus('') }
  else setStatus('팝업이 차단되었습니다. 브라우저의 새 탭 허용 설정을 확인하십시오.', true)
}
function clearDashboard(message) {
  for (const frame of frameByKey.values()) {
    frame.hidden = true
    frame.removeAttribute('src')
  }
  dashboardFrames.hidden = true
  dashboardFrames.classList.remove('dual')
  dashboardPlaceholder.textContent = message
  dashboardPlaceholder.hidden = false
}
function renderDashboards() {
  if (!authenticated) return
  if (adminMenuCheck) { clearDashboard('신규 ADMIN 메뉴 연계 확인 중 — 업무 실행은 기존 PORTAL을 사용하십시오.'); return; }
  const count = selectedDashboards.size
  dashboardFrames.hidden = count === 0
  dashboardFrames.classList.toggle('dual', count === 2)
  dashboardPlaceholder.hidden = count > 0
  if (!count) dashboardPlaceholder.textContent = '접근 가능한 Dashboard가 없습니다.'
  for (const [key, frame] of frameByKey) {
    const row = dashboardRows.get(key)
    const visible = !!row && selectedDashboards.has(key)
    frame.hidden = !visible
    if (!row) frame.removeAttribute('src')
    if (visible) {
      const url = dashboardUrl(row)
      // Keep iframe state while switching the selected Dashboard(s).
      if (frame.getAttribute('src') !== url.href) frame.src = url.href
    }
    const choice = dashboardChoices.get(key)
    if (choice) {
      choice.checked = visible
      choice.disabled = visible && count === 1
      choice.title = choice.disabled ? '최소 한 개의 Dashboard를 표시합니다.' : ''
    }
  }
}
function setDashboards(rows) {
  dashboardRows = rows
  selectedDashboards = new Set([...selectedDashboards].filter(key => rows.has(key)))
  if (!selectedDashboards.size && rows.size) {
    // Preserve the previous portal's default: operation, or management if permitted alone.
    selectedDashboards.add(rows.has('operation') ? 'operation' : 'management')
  }
  renderDashboards()
}
function toggleDashboard(key, checked) {
  if (!authenticated || !dashboardRows.has(key)) return
  if (checked) selectedDashboards.add(key)
  else if (selectedDashboards.size > 1) selectedDashboards.delete(key)
  renderDashboards()
}
function emailFallbackEnabled() {
  return new URLSearchParams(location.search).get('login') === 'email'
}
function showLogin(message = '') {
  supportInbox.reset()
  accountPopup.reset()
  portalUserId = null
  portalRole = null
  menuFingerprint = null
  authEpoch += 1
  authenticated = false
  dashboardRows.clear()
  selectedDashboards.clear()
  dashboardChoices.clear()
  clearDashboard('Dashboard를 준비하고 있습니다.')
  root.replaceChildren()
  content.hidden = true
  document.body.classList.remove('portal-ready')
  logoutButton.hidden = true
  passwordChangeButton.hidden = true
  operationGuideButton.hidden = true
  userLabel.textContent = ''
  authPanel.hidden = false
  authPanel.innerHTML = `
    <div class="login-card">
      <div class="login-brand">HR COMP</div>
      <h2>WEB ERP 로그인</h2>
      <p>등록된 사용자 계정으로 로그인하십시오.</p>
      <form id="login-form">
        <label for="login-id">${emailFallbackEnabled() ? '이메일 (검증용)' : '사번'}</label>
        <input id="login-id" type="${emailFallbackEnabled() ? 'email' : 'text'}" autocomplete="username" ${emailFallbackEnabled() ? '' : 'maxlength="20" autocapitalize="characters"'} required>
        <label for="login-password">비밀번호</label>
        <input id="login-password" type="password" autocomplete="current-password" required>
        <button type="submit" id="login-button">로그인</button>
        <div class="password-entry"><a href="./password.html?mode=reset" target="hrcomp_erp_password_reset" rel="noopener">비밀번호관리</a></div>
        <div id="login-message" role="alert"></div>
      </form>
    </div>`
  document.querySelector('#login-message').textContent = message
  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const button = document.querySelector('#login-button')
    const feedback = document.querySelector('#login-message')
    button.disabled = true
    feedback.textContent = ''
    try {
      const loginId = document.querySelector('#login-id').value.trim()
      const password = document.querySelector('#login-password').value
      if (emailFallbackEnabled()) {
        const { error } = await client.auth.signInWithPassword({ email: loginId, password })
        if (error) throw error
      } else {
        if (!/^HR[0-9]{3,}$/i.test(loginId)) throw new Error('사번 형식 오류')
        const response = await fetch(`${SUPABASE_URL}/functions/v1/employee-login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_PUBLISHABLE_KEY
          },
          body: JSON.stringify({ emp_no: loginId.toUpperCase(), password })
        })
        if (!response.ok) throw new Error(`사번 인증 실패 (${response.status})`)
        const result = await response.json()
        if (!result.access_token || !result.refresh_token) throw new Error('인증 세션 누락')
        const { error } = await client.auth.setSession({
          access_token: result.access_token,
          refresh_token: result.refresh_token
        })
        if (error) throw error
      }
      await loadPortal()
    } catch (error) {
      feedback.textContent = '로그인 또는 메뉴 조회에 실패했습니다. 계정과 권한을 확인하십시오.'
      console.error('Portal sign-in:', error)
    } finally {
      button.disabled = false
    }
  })
}

function renderMenus(rows) {
  const openGroups = new Set([...root.querySelectorAll("details.group[open]")].map(el => el.querySelector("summary")?.textContent))
  const hadGroups = root.childElementCount > 0
  root.replaceChildren()
  const grouped = new Map()
  const permittedRows = rows.filter(row => row.web_group && row.web_url)
  const authorizedDashboards = new Map()
  const stockboardRow = permittedRows.find(isStockboardRow)
  dashboardChoices.clear()
  for (const row of permittedRows) {
    const definition = dashboardDefinition(row)
    if (definition) authorizedDashboards.set(definition.key, row)
  }
  for (const row of permittedRows) {
    // Dashboard entries are rendered separately; stockboard opens an independent window.
    if (row.menu_code === 'todo' || row.menu_code === 'stockboard' || dashboardDefinitions.some(d => d.code === row.menu_code)) continue
    if (!grouped.has(row.web_group)) grouped.set(row.web_group, [])
    grouped.get(row.web_group).push(row)
  }
  const order = ['영업관리', '재고관리', '구매관리', '대금·마감', '기준정보', '운영·경영', '시스템관리']
  const names = [...grouped.keys()].sort((a,b) => {
    const ai = order.indexOf(a), bi = order.indexOf(b)
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.localeCompare(b, 'ko')
  })
  for (const groupName of names) {
    const section = document.createElement('details')
    section.className = 'group'
    section.open = hadGroups ? openGroups.has(groupName) : groupName === names[0]
    const heading = document.createElement('summary')
    heading.textContent = groupName
    section.append(heading)
    const list = document.createElement('div')
    list.className = 'items'
    for (const row of grouped.get(groupName).sort((a,b) => (a.web_sort_order ?? 999) - (b.web_sort_order ?? 999) || a.menu_id - b.menu_id)) {
      const el = document.createElement('button')
      el.type = 'button'
      const enabled = row.web_enabled_yn === 'Y'
      el.className = enabled ? 'item active' : 'item disabled'
      el.disabled = !enabled || adminMenuCheck
      el.setAttribute('aria-label', enabled ? `${row.menu_name} 실행` : `${row.menu_name} 준비 중`)
      const label = document.createElement('span')
      label.className = 'item-label'
      label.textContent = row.menu_name
      const state = document.createElement('span')
      state.className = 'status'
      state.textContent = enabled ? '↗' : '준비 중'
      el.append(label, state)
      if (enabled) el.addEventListener('click', () => {
        openModule(row)
        if (mobile.matches) setSidebarCollapsed(true)
      })
      list.append(el)
    }
    section.append(list)
    root.append(section)
  }
  if (authorizedDashboards.size || stockboardRow) {
    const section = document.createElement('details')
    section.className = 'group dashboard-group'
    section.open = true
    const heading = document.createElement('summary')
    heading.textContent = 'Dashboard'
    section.append(heading)
    const list = document.createElement('div')
    list.className = 'items'
    for (const definition of dashboardDefinitions) {
      if (!authorizedDashboards.has(definition.key)) continue
      const label = document.createElement('label')
      label.className = 'dashboard-choice'
      const input = document.createElement('input')
      input.type = 'checkbox'
      if (adminMenuCheck) { input.checked = true; input.disabled = true; }
      input.setAttribute('aria-label', definition.label)
      input.addEventListener('change', () => toggleDashboard(definition.key, input.checked))
      dashboardChoices.set(definition.key, input)
      const name = document.createElement('span')
      name.textContent = definition.label
      label.append(input, name)
      list.append(label)
    }
    if (authorizedDashboards.size > 1) {
      const hint = document.createElement('small')
      hint.className = 'dashboard-choice-hint'
      hint.textContent = '복수 선택 가능'
      list.append(hint)
    }
    if (stockboardRow) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'item active'
      button.disabled = adminMenuCheck
      button.setAttribute('aria-label', '재고현황판 독립 창 실행')
      const label = document.createElement('span')
      label.className = 'item-label'
      label.textContent = '재고현황판'
      const state = document.createElement('span')
      state.className = 'status'
      state.textContent = '↗'
      button.append(label, state)
      button.addEventListener('click', () => {
        openModule(stockboardRow)
        if (mobile.matches) setSidebarCollapsed(true)
      })
      list.append(button)
    }
    section.append(list)
    root.append(section)
  }
  setStatus(adminMenuCheck ? `신규 ADMIN 실제 DB 메뉴 연계 확인 · ${rows.length}개 · 업무 실행은 기존 PORTAL 사용` : (rows.length ? '' : '접근 가능한 WEB 업무 메뉴가 없습니다.'))
  setDashboards(authorizedDashboards)
  if (stockboardRow && !authorizedDashboards.size && !adminMenuCheck)
    dashboardPlaceholder.textContent = '왼쪽 Dashboard 메뉴에서 재고현황판을 실행하십시오.'
}

function checkedMenuRows(data, userId) {
  if (!data || Number(data.erp_id) !== 1 || data.user_id !== userId ||
      !['ADMIN','USER','VIEWER'].includes(data.user_role) || !Array.isArray(data.modules))
    throw new Error('업무 권한체계 확인 실패')
  return data.modules.filter(m => m && m.can_read === true).map((m,i) => ({
    menu_id:i+1,menu_code:m.module_code,menu_name:m.module_name,
    web_group:m.category,web_sort_order:m.display_order,web_url:m.web_url,web_enabled_yn:'Y'
  }))
}
async function getMenuContext(userId) {
  const {data,error} = await client.rpc('rpc_hrcomp_portal_context')
  if (error) throw error
  return {data,rows:checkedMenuRows(data,userId)}
}
function applyMenuContext(data,rows,userId) {
  const roleChanged = portalRole !== data.user_role || portalUserId !== userId
  const fingerprint = JSON.stringify(rows)
  portalUserId = userId
  portalRole = data.user_role
  operationGuideButton.hidden = adminMenuCheck
  userLabel.textContent = [data.emp_no,data.display_name].filter(Boolean).join('-')
  if (fingerprint !== menuFingerprint) {
    renderMenus(rows)
    menuFingerprint = fingerprint
  }
  if (roleChanged) {
    accountPopup.reset()
    void supportInbox.start(userId, adminMenuCheck ? null : data.user_role)
  }
}
async function loadPortal() {
  supportInbox.reset(); accountPopup.reset()
  portalUserId = null; portalRole = null; menuFingerprint = null
  operationGuideButton.hidden = true
  const epoch = ++authEpoch
  const {data:{user},error:userError} = await client.auth.getUser()
  if (epoch !== authEpoch) return
  if (userError || !user) { showLogin(); return }
  const {data,rows} = await getMenuContext(user.id)
  if (epoch !== authEpoch) return
  authenticated = true
  authPanel.hidden = true; content.hidden = false
  document.body.classList.add('portal-ready')
  logoutButton.hidden = false; passwordChangeButton.hidden = false
  applyMenuContext(data,rows,user.id)
}
async function refreshMenuContext() {
  if (!authenticated || !portalUserId || menuRefreshBusy || document.hidden) return
  const epoch = authEpoch, expected = portalUserId
  const current = () => epoch === authEpoch && authenticated && portalUserId === expected
  menuRefreshBusy = true
  try {
    const {data:{user},error} = await client.auth.getUser()
    if (!current()) return
    if (error || user?.id !== expected) { showLogin('로그인 세션을 다시 확인하십시오.'); return }
    const {data,rows} = await getMenuContext(expected)
    if (!current()) return
    applyMenuContext(data,rows,expected)
    if (status.dataset.menuRefreshError === 'Y') { setStatus(''); delete status.dataset.menuRefreshError }
  } catch(error) {
    if (!current()) return
    // Do not retain stale authorized menu after a failed authorization refresh.
    root.replaceChildren(); dashboardRows.clear(); selectedDashboards.clear(); dashboardChoices.clear()
    clearDashboard('메뉴 권한을 다시 확인하고 있습니다.')
    menuFingerprint = null; portalRole = null; supportInbox.reset(); accountPopup.reset()
    operationGuideButton.hidden = true
    status.dataset.menuRefreshError = 'Y'
    setStatus('신규 ADMIN 메뉴 조회 실패. 잠시 후 다시 확인하거나 새로고침하십시오.',true)
    console.error('Portal menu refresh:',error)
  } finally { menuRefreshBusy = false }
}
window.addEventListener('focus', () => void refreshMenuContext())
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshMenuContext() })
setInterval(() => void refreshMenuContext(), 30000)

operationGuideButton.addEventListener('click', () => {
  if (!authenticated || !portalRole || adminMenuCheck) return
  const name = 'hrcomp_erp_operation_guide'
  const existing = openedTabs.get(name)
  if (existing && !existing.closed) { existing.focus(); return }
  const tab = window.open(new URL('./operation-guide.html', location.href).href, name)
  if (tab) { openedTabs.set(name, tab); tab.focus(); setStatus('') }
  else setStatus('팝업이 차단되었습니다. 브라우저의 새 탭 허용 설정을 확인하십시오.', true)
})

passwordChangeButton.addEventListener('click', () => {
  if (!authenticated) { showLogin('로그인이 필요합니다.'); return }
  accountPopup.open(portalUserId)
})

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true
  try {
    const { error } = await client.auth.signOut()
    if (error) throw error
    for (const tab of openedTabs.values()) {
      try { if (!tab.closed) tab.close() } catch { /* 브라우저가 차단할 수 있음 */ }
    }
    openedTabs.clear()
    showLogin('로그아웃되었습니다.')
  } catch (error) {
    setStatus('로그아웃에 실패했습니다. 다시 시도하십시오.', true)
    console.error('Portal sign-out:', error)
  } finally {
    logoutButton.disabled = false
  }
})

async function initialize() {
  if (SUPABASE_URL.startsWith('REPLACE_') || SUPABASE_PUBLISHABLE_KEY.startsWith('REPLACE_')) {
    setStatus('js/supabase-config.js에 기존 Supabase URL과 공개 키를 설정하십시오.', true)
    return
  }
  client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  })
  client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') showLogin('로그인 세션이 종료되었습니다.')
    else if (event === 'USER_UPDATED') accountPopup.reset()
  })
  try { await loadPortal() }
  catch (error) {
    console.error('Portal initialization:', error)
    showLogin('메뉴 조회에 실패했습니다. 관리자에게 문의하십시오.')
  }
}
initialize()

