/* ============================================================
 * DeepSeek 默认搜索 —— content script
 * 作用：当访问 https://chat.deepseek.com/?q=<问题> 时，
 *       自动把问题填入输入框并发送，得到一个新会话
 *       （地址栏随后变成 https://chat.deepseek.com/a/chat/s/<uuid>）。
 * 说明：
 *  - Chrome 不能由扩展直接修改“默认搜索引擎”，需要在设置里手动添加
 *    https://chat.deepseek.com/?q=%s 并设为默认（见 README.md）。
 *  - 未登录时会暂存问题，登录成功返回后自动补发一次（10 分钟内有效）。
 * ============================================================ */
(() => {
  'use strict';
  if (window.__dsDefaultSearchLoaded) return;
  window.__dsDefaultSearchLoaded = true;

  const PENDING_KEY = 'ds-default-search-pending-v1';
  const PENDING_TTL = 10 * 60 * 1000; // 未登录时暂存问题的有效期
  const WAIT_INPUT_TIMEOUT = 25000;   // 等输入框出现的最长时间
  const LOG = (...a) => console.log('[DeepSeek默认搜索]', ...a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- 0. 读取 URL 里的问题 ---------- */
  // 诊断标记：便于在电视/桌面端确认脚本确实注入（页面 html 属性）
  try { document.documentElement.setAttribute('data-ds-default-search', '1'); } catch (e) { /* ignore */ }

  // DeepSeek 前端启动后会把地址栏的 ?q= 清掉，所以除了 location，
  // 还要用 Navigation Timing 记录的最初 URL 兜底（该记录不会被 replaceState 改写）。
  const urlQuery = (() => {
    try {
      const u = new URL(location.href);
      const q = (u.searchParams.get('q') || u.searchParams.get('prompt') || '').trim();
      if (q) return q;
    } catch (e) { /* ignore */ }
    try {
      const entries = performance.getEntriesByType('navigation');
      for (const e of entries) {
        const u = new URL(e.name);
        const q = (u.searchParams.get('q') || u.searchParams.get('prompt') || '').trim();
        if (q) return q;
      }
    } catch (e) { /* ignore */ }
    return '';
  })();

  function readPending() {
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.q) return null;
      if (Date.now() - data.ts > PENDING_TTL) {
        localStorage.removeItem(PENDING_KEY);
        return null;
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  function writePending(q) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify({ q, ts: Date.now() }));
    } catch (e) { /* ignore */ }
  }

  function clearPending() {
    try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ }
  }

  /* ---------- 1. 通用小工具 ---------- */
  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.01;
  }

  function waitFor(fn, timeout, interval = 250) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        let v = null;
        try { v = fn(); } catch (e) { v = null; }
        if (v) return resolve(v);
        if (Date.now() - started > timeout) return resolve(null);
        setTimeout(tick, interval);
      };
      tick();
    });
  }

  /* ---------- 2. 找到 DeepSeek 输入框（多重兜底，抗改版） ---------- */
  const INPUT_SELECTORS = [
    'textarea#chat-input',
    'textarea[placeholder*="给 DeepSeek 发送消息"]',
    'textarea[placeholder*="DeepSeek"]',
    'textarea[placeholder*="发送"]',
    'textarea[data-testid*="chat"]',
    'textarea[data-testid*="input"]',
    'textarea',
    '[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]'
  ];

  function findInput() {
    for (const sel of INPUT_SELECTORS) {
      const list = [...document.querySelectorAll(sel)].filter(isVisible);
      if (list.length) return list[list.length - 1];
    }
    return null;
  }

  /* ---------- 3. 填入文本（兼容 React 受控组件） ---------- */
  function setInputValue(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      let ok = false;
      try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
      if (!ok) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', {
          bubbles: true, cancelable: true, inputType: 'insertText', data: text
        }));
      }
    } else {
      el.textContent = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  /* ---------- 4. 发送 ---------- */
  function pressEnter(el) {
    el.focus();
    const opts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true
    };
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    el.dispatchEvent(new KeyboardEvent('keypress', opts));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  /* ---------- 4.1 找“发送”按钮 ----------
   * 实测（狐猴 Chromium 110 + 2026 版 DeepSeek）：合成 KeyboardEvent 回车
   * 不会触发发送，必须直接点击发送按钮。DeepSeek 用自家 ds-button 组件，
   * 发送按钮是页面上唯一的 圆形主按钮（div.ds-button--circle.ds-button--primary），
   * 位于输入框右侧/下方。这里按“选择器 + 几何位置”双重定位，抗小改版。 */
  const SEND_SELECTORS = [
    'div.ds-button--circle',
    'div[class*="ds-button--circle"]',
    'div[class*="ds-button--primary"]',
    'button[aria-label*="发送"]',
    'button[aria-label*="Send"]'
  ];

  function isDisabled(el) {
    if (!el) return true;
    if (el.getAttribute('aria-disabled') === 'true') return true;
    if (/disabled/i.test(String(el.className))) return true;
    const st = getComputedStyle(el);
    return st.pointerEvents === 'none' || st.display === 'none';
  }

  function findSendButton(input) {
    const rect = input.getBoundingClientRect();
    const cands = [];
    for (const sel of SEND_SELECTORS) {
      for (const el of document.querySelectorAll(sel)) {
        if (!isVisible(el) || isDisabled(el)) continue;
        if (el.contains(input) || input.contains(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 12 || r.height < 12) continue;
        // 发送按钮应位于输入框右侧或下方附近
        const dy = Math.abs((r.top + r.height / 2) - (rect.top + rect.height / 2));
        const dx = Math.abs(r.left - rect.right);
        if (dy > rect.height + 80) continue;           // 离输入框太远，不是发送按钮
        cands.push({ el, score: dx + dy });
      }
      if (cands.length) break;
    }
    cands.sort((a, b) => a.score - b.score);
    return cands.length ? cands[0].el : null;
  }

  // 等按钮可用后点击一次；返回是否点到
  async function clickSend(input) {
    const btn = await waitFor(() => findSendButton(input), 3000, 100);
    if (!btn) return false;
    try {
      btn.focus && btn.focus();
      btn.click();
      LOG('已点击发送按钮');
      return true;
    } catch (e) {
      LOG('点击发送按钮失败', e);
      return false;
    }
  }

  function looksSent(input) {
    // 成功信号：输入框被清空 / 出现停止生成按钮 / 地址栏已变成会话链接
    try {
      if (location.pathname.startsWith('/a/chat/')) return true;
      if (input && input.isConnected && input.tagName === 'TEXTAREA' && input.value.trim() === '') return true;
      const txt = (document.body && document.body.innerText) || '';
      if (/停止生成|停止输出|Stop generating/i.test(txt)) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  /* ---------- 5. 页面提示条 ---------- */
  function toast(msg, ms = 3500) {
    try {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:18px;transform:translateX(-50%);pointer-events:none;';
      const root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      const box = document.createElement('div');
      box.textContent = msg;
      box.style.cssText = [
        'max-width:78vw',
        'padding:10px 16px',
        'border-radius:10px',
        'background:rgba(20,20,24,.92)',
        'color:#fff',
        'font:14px/1.5 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
        'box-shadow:0 6px 24px rgba(0,0,0,.35)',
        'white-space:pre-wrap',
        'word-break:break-word'
      ].join(';');
      root.appendChild(box);
      document.documentElement.appendChild(host);
      setTimeout(() => { try { host.remove(); } catch (e) { /* ignore */ } }, ms);
    } catch (e) { /* ignore */ }
  }

  /* ---------- 6. 主流程 ---------- */
  async function main() {
    let query = urlQuery;
    let isResume = false;

    if (!query) {
      const pending = readPending();
      if (pending) {
        query = pending.q;
        isResume = true;
        LOG('发现未登录时暂存的问题，准备补发');
      }
    }
    if (!query) return;

    LOG('检测到问题：', query.slice(0, 80));

    const input = await waitFor(findInput, WAIT_INPUT_TIMEOUT);
    if (!input) {
      // 判断是否停在登录页
      const bodyText = (document.body && document.body.innerText) || '';
      const hasLogin = /登录|登入|log\s*in|sign\s*in/i.test(bodyText) ||
        !!document.querySelector('input[type="password"], input[placeholder*="手机号"], input[placeholder*="Phone"], input[placeholder*="email"]');
      if (hasLogin) {
        writePending(query);
        toast('请先登录 DeepSeek（免费）。登录后会自动把刚才的问题发出去，不用再重复输入。', 6000);
      } else {
        writePending(query);
        toast('没找到 DeepSeek 输入框。请确认已登录，或稍后刷新本页重试。', 6000);
      }
      return;
    }

    clearPending();

    if (isResume) {
      toast('已登录，正在发送刚才搜索的问题……', 2500);
    }

    // 等页面再稳定一点（输入框刚出现时按钮状态可能还没就绪）
    await sleep(300);

    setInputValue(input, query);
    await sleep(250);

    // 点一下输入框，触发焦点与按钮状态刷新
    try { input.click(); } catch (e) { /* ignore */ }
    await sleep(150);

    // 优先点击发送按钮（实测合成回车对 DeepSeek 无效）
    let sent = false;
    if (await clickSend(input)) {
      await sleep(1200);
      sent = looksSent(input);
    }
    if (!sent && (await clickSend(input))) {
      await sleep(1500);
      sent = looksSent(input);
    }
    if (!sent) {
      // 最后兜底：回车
      pressEnter(input);
      await sleep(1500);
      sent = looksSent(input);
    }

    if (looksSent(input)) {
      toast('已发送给 DeepSeek', 2500);
      // 发送成功后地址栏会变成 /a/chat/s/<uuid>；若仍带 ?q= 就清掉
      setTimeout(() => {
        try {
          const u = new URL(location.href);
          if (u.searchParams.has('q') || u.searchParams.has('prompt')) {
            u.searchParams.delete('q');
            u.searchParams.delete('prompt');
            history.replaceState(history.state, '', u.pathname + u.search + u.hash);
          }
        } catch (e) { /* ignore */ }
      }, 1500);
    } else {
      // 发送失败：保留已填好的问题，提示用户手动回车
      toast('问题已填入输入框，但没有自动发送。请按一下回车发送。', 6000);
    }
  }

  // 页面加载早期 document.body 可能还不存在，等 DOM 可用再跑
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main, { once: true });
  } else {
    main();
  }
})();
