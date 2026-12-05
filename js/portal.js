// HR COMP WEB ERP 통합 포털 — 기존 인증/DB 메뉴 + 독립 delivery Dashboard 표시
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

const root = document.querySelector('#groups')
const authPanel = document.querySelector('#auth-panel')
const status = document.querySelector('#portal-status')
const logoutButton = document.querySelector('#logout-button')
const passwordChangeButton = document.querySelector('#password-change-button')
const userLabel = document.querySelector('#user-label')
const openedTabs = new Map()
const content = document.querySelector('#portal-content')
const workspace = document.querySelector('.portal-workspace')
const dashboardMenu = document.querySelector('#dashboard-menu')
const dashboardOpenTab = document.querySelector('#dashboard-open-tab')
const dashboardFrame = document.querySelector('#dashboard-frame')
const dashboardPlaceholder = document.querySelector('#dashboard-placeholder')
const sidebarCollapse = document.querySelector('#sidebar-collapse')
const sidebarExpand = document.querySelector('#sidebar-expand')
const mobile = window.matchMedia('(max-width: 700px)')
let client
let authenticated = false
let dashboardRow = null
let authEpoch = 0
// One cache-busting version per portal document, stable during F/UP and detail work.
const dashboardLoadVersion = Date.now().toString(36)

function setStatus(message, isError = false) {
  status.textContent = message
  status.classList.toggle('error', isError)
}
function setSidebarCollapsed(collapsed) {
  workspace.classList.toggle('sidebar-collapsed', collapsed)
  sidebarExpand.hidden = !collapsed
  sidebarExpand.setAttribute('aria-expanded', String(!collapsed))
}
sidebarCollapse.addEventListener('click', () => { setSidebarCollapsed(true); sidebarExpand.focus() })
sidebarExpand.addEventListener('click', () => { setSidebarCollapsed(false); sidebarCollapse.focus() })
mobile.addEventListener('change', event => setSidebarCollapsed(event.matches))
setSidebarCollapsed(mobile.matches)

// The existing DB-authorized delivery row is the only allowed iframe source.
// Do not hard-code a permission or load a default URL before menu authorization.
function isDashboardRow(row) {
  try {
    const url = new URL(row.web_url)
    return url.origin === 'https://hrcomp-admin.github.io' &&
      !url.username && !url.password &&
      /^\/hrcomp-delivery-pages(?:\/(?:index\.html|delivery\.html)?)?$/.test(url.pathname)
  } catch { return false }
}
function dashboardUrl(row) {
  const url = new URL(row.web_url)
  url.searchParams.set('_portal_v', dashboardLoadVersion)
  return url
}
function openModule(row) {
  if (!authenticated) { showLogin('로그인 세션이 종료되었습니다.'); return }
  let url
  try { url = isDashboardRow(row) ? dashboardUrl(row) : new URL(row.web_url) } catch { setStatus('등록된 WEB 주소가 올바르지 않습니다.', true); return }
  if (url.protocol !== 'https:') { setStatus('HTTPS 주소만 실행할 수 있습니다.', true); return }
  const tabName = 'hrcomp_erp_' + String(row.menu_code).replace(/[^a-zA-Z0-9_]/g, '_')
  const tab = window.open(url.href, tabName)
  if (tab) { openedTabs.set(tabName, tab); tab.focus(); setStatus('') }
  else setStatus('팝업이 차단되었습니다. 브라우저의 새 탭 허용 설정을 확인하십시오.', true)
}
function clearDashboard(message) {
  dashboardFrame.hidden = true
  dashboardFrame.removeAttribute('src')
  dashboardMenu.removeAttribute('aria-current')
  dashboardPlaceholder.textContent = message
  dashboardPlaceholder.hidden = false
}
function showDashboard() {
  if (!authenticated || !dashboardRow || dashboardRow.web_enabled_yn !== 'Y') return
  const url = dashboardUrl(dashboardRow)
  dashboardPlaceholder.hidden = true
  dashboardFrame.hidden = false
  dashboardMenu.setAttribute('aria-current', 'page')
  // Clicking Dashboard again must not discard an in-progress F/UP edit.
  if (dashboardFrame.getAttribute('src') !== url.href) dashboardFrame.src = url.href
  if (mobile.matches) setSidebarCollapsed(true)
}
function setDashboard(row) {
  dashboardRow = row && row.web_enabled_yn === 'Y' ? row : null
  dashboardMenu.disabled = !dashboardRow
  dashboardOpenTab.disabled = !dashboardRow
  if (dashboardRow) showDashboard()
  else clearDashboard('접근 가능한 Dashboard가 없습니다.')
}
dashboardMenu.addEventListener('click', showDashboard)
dashboardOpenTab.addEventListener('click', () => { if (dashboardRow) openModule(dashboardRow) })
// Existing delivery uses window.close(), which cannot close a nested iframe.
// Adapt only this close action in the trusted same-origin embedded view.
// Do not alter delivery or common_v2 source, CSS, or other actions.
dashboardFrame.addEventListener('load', () => {
  if (!authenticated || !dashboardRow || dashboardFrame.hidden) return
  try {
    if (dashboardFrame.contentWindow.location.origin !== location.origin) return
    const doc = dashboardFrame.contentDocument
    if (!doc || doc.documentElement.dataset.portalCloseBound === '1') return
    doc.documentElement.dataset.portalCloseBound = '1'
    doc.addEventListener('click', event => {
      const target = event.target instanceof doc.defaultView.Element ? event.target : null
      if (!target?.closest('button[data-action="close"]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      clearDashboard('Dashboard가 닫혔습니다. 왼쪽 Dashboard 메뉴를 선택하면 다시 열립니다.')
      setSidebarCollapsed(false)
      dashboardMenu.focus()
    }, true)
  } catch { /* Cross-origin preview: standalone open remains available. */ }
})

function emailFallbackEnabled() {
  return new URLSearchParams(location.search).get('login') === 'email'
}
function showLogin(message = '') {
  authEpoch += 1
  authenticated = false
  dashboardRow = null
  dashboardMenu.disabled = true
  dashboardOpenTab.disabled = true
  clearDashboard('Dashboard를 준비하고 있습니다.')
  root.replaceChildren()
  content.hidden = true
  document.body.classList.remove('portal-ready')
  logoutButton.hidden = true
  passwordChangeButton.hidden = true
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
  root.replaceChildren()
  const grouped = new Map()
  const permittedRows = rows.filter(row => row.web_group && row.web_url)
  const deliveryRow = permittedRows.find(row => isDashboardRow(row) && row.web_enabled_yn === 'Y')
  for (const row of permittedRows) {
    if (row === deliveryRow) continue // Dashboard top-level entry replaces the same existing delivery row.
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
    section.open = groupName === names[0]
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
      el.disabled = !enabled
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
  setStatus(rows.length ? '' : '접근 가능한 WEB 업무 메뉴가 없습니다.')
  setDashboard(deliveryRow)
}

async function loadPortal() {
  const epoch = ++authEpoch
  const { data: { user }, error: userError } = await client.auth.getUser()
  if (epoch !== authEpoch) return
  if (userError || !user) { showLogin(); return }
  const { data, error } = await client.rpc('rpc_web_portal_menu_query')
  if (epoch !== authEpoch) return
  if (error) throw error
  authenticated = true
  authPanel.hidden = true
  content.hidden = false
  document.body.classList.add('portal-ready')
  logoutButton.hidden = false
  passwordChangeButton.hidden = false
  userLabel.textContent = ''
  const { data: employee, error: employeeError } = await client
    .from('md_employee')
    .select('emp_no, emp_name')
    .eq('auth_user_id', user.id)
    .eq('active_yn', 'Y')
    .maybeSingle()
  if (epoch !== authEpoch || !authenticated) return
  if (employeeError) {
    console.warn('Portal employee label:', employeeError.message)
  } else if (employee) {
    userLabel.textContent = [employee.emp_no, employee.emp_name].filter(Boolean).join('-')
  }
  renderMenus(data || [])
}

passwordChangeButton.addEventListener('click', () => {
  if (!authenticated) { showLogin('로그인이 필요합니다.'); return }
  const url = new URL('./password.html?mode=change', location.href)
  const tab = window.open(url.href, 'hrcomp_erp_password_change')
  if (tab) { openedTabs.set('hrcomp_erp_password_change', tab); tab.focus() }
  else setStatus('팝업이 차단되었습니다. 브라우저의 새 탭 허용 설정을 확인하십시오.', true)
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
  })
  try { await loadPortal() }
  catch (error) {
    console.error('Portal initialization:', error)
    showLogin('메뉴 조회에 실패했습니다. 관리자에게 문의하십시오.')
  }
}
initialize()
