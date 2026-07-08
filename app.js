// Прототип: Полевой AI-агент (Этап 1+2 из PRD — чек-лист-бот + база решений + валидация,
// без ML/confidence score — они появляются на Этапе 3). Данные — в localStorage браузера.

const STORAGE_KEY = 'fieldAgentState_v1';

let DATA = loadData();
let UI = {
  view: DATA.currentRole === 'installer' ? 'installer-home' : 'engineer',
  wizard: null,
  selectedCaseId: null,
  engineerTab: 'escalations',
  kbFilterVendor: 'all',
  kbFilterJob: 'all',
  showDislikeBox: false,
  dislikeComment: '',
  draftEngineerNote: '',
};

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* corrupt storage, fall back to seed */ }
  return seedState();
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(DATA));
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
    d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function twoGisLink(geo) {
  return `https://2gis.kz/geo/${geo.lng},${geo.lat}`;
}

function twoGisStaticMapUrl(geo, w, h) {
  return `https://static.maps.2gis.com/1.0?center=${geo.lng},${geo.lat}&zoom=16&size=${w},${h}&markers=${geo.lng},${geo.lat}`;
}

function geoBlockHtml(geo, mapW, mapH) {
  return `<div class="map-preview">
    <img src="${twoGisStaticMapUrl(geo, mapW, mapH)}" alt="Карта 2ГИС" loading="lazy" onerror="this.remove()">
    <div class="geo-row">
      <span class="geo-chip">📍 ${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}</span>
      <a class="btn btn-sm" href="${twoGisLink(geo)}" target="_blank" rel="noopener noreferrer">Открыть в 2ГИС ↗</a>
    </div>
  </div>`;
}

function getInstaller(id) { return DATA.installers.find(i => i.id === id); }
function getCase(id) { return DATA.cases.find(c => c.id === id); }

function casesByInstaller(id) {
  return DATA.cases.filter(c => c.installerId === id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function computeFlagsForNewCase(newCase, existingCases) {
  const isNewPattern = !existingCases.some(c =>
    c.jobType === newCase.jobType && c.vendor === newCase.vendor &&
    (c.status === 'validated' || c.status === 'resolved_by_engineer'));
  const cutoff = new Date(newCase.createdAt);
  cutoff.setDate(cutoff.getDate() - 14);
  const repeatFlag = existingCases.some(c =>
    c.addressPortId === newCase.addressPortId && c.closure && c.closure.result === 'helped' &&
    new Date(c.createdAt) >= cutoff && new Date(c.createdAt) < new Date(newCase.createdAt));
  return { isNewPattern, repeatFlag };
}

function kbEntries() {
  return DATA.cases.filter(c => c.status === 'validated' || c.status === 'resolved_by_engineer')
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

function kbEntryHadLaterRepeat(entry) {
  return DATA.cases.some(c => c.id !== entry.id && c.addressPortId === entry.addressPortId &&
    new Date(c.createdAt) > new Date(entry.createdAt));
}

function statusBadge(status) {
  const map = {
    escalated: ['badge-escalated', 'Эскалировано'],
    closed_pending_validation: ['badge-pending', 'Ждёт валидации'],
    validated: ['badge-validated', 'Подтверждено'],
    disputed: ['badge-disputed', 'Спорно'],
    resolved_by_engineer: ['badge-resolved', 'Решено инженером'],
  };
  const [cls, label] = map[status] || ['badge-muted', status];
  return `<span class="badge ${cls}">${label}</span>`;
}

// ---------- РЕНДЕР ----------

function render() {
  const app = document.getElementById('app');
  app.innerHTML = renderTopbar() + '<main>' + renderView() + '</main>' + renderFooter();
}

function renderFooter() {
  return `<div class="footer-note">Прототип по PRD «AI-агент для выездных специалистов» · Этап 1+2 (чек-лист + валидация) · демо-данные хранятся локально в браузере</div>`;
}

function renderTopbar() {
  const roleSwitch = `
    <div class="role-switch">
      <button class="role-btn ${DATA.currentRole === 'installer' ? 'active' : ''}" data-act="switch-role" data-role="installer">Инсталлятор</button>
      <button class="role-btn ${DATA.currentRole === 'engineer' ? 'active' : ''}" data-act="switch-role" data-role="engineer">Инженер</button>
    </div>`;

  let rightSide = '';
  if (DATA.currentRole === 'installer') {
    const opts = DATA.installers.map(i => `<option value="${i.id}" ${i.id === DATA.currentInstallerId ? 'selected' : ''}>${esc(i.name)} (${i.status})</option>`).join('');
    rightSide = `<div class="installer-picker"><select data-act="pick-installer">${opts}</select></div>`;
  } else {
    rightSide = `<span class="badge badge-muted">Панель сетевого инженера</span>`;
  }

  return `<div class="topbar">
    <div class="brand"><span class="dot"></span> Полевой AI-агент</div>
    ${roleSwitch}
    ${rightSide}
  </div>`;
}

function renderView() {
  if (DATA.currentRole === 'installer') {
    if (UI.view === 'installer-new') return renderWizard();
    if (UI.view === 'installer-case') return renderInstallerCaseDetail();
    return renderInstallerHome();
  } else {
    if (UI.view === 'engineer-case') return renderEngineerCaseDetail();
    return renderEngineerHome();
  }
}

// ---------- ИНСТАЛЛЯТОР: ГЛАВНАЯ ----------

function renderInstallerHome() {
  const installer = getInstaller(DATA.currentInstallerId);
  const cases = casesByInstaller(DATA.currentInstallerId);
  const rows = cases.map(c => `
    <div class="case-row" data-act="open-installer-case" data-id="${c.id}">
      <div class="case-main">
        <div class="case-title">${esc(jobLabel(c.jobType))} · ${esc(vendorLabel(c.vendor))}</div>
        <div class="case-meta">${esc(c.addressPortId)} · ${fmtDate(c.createdAt)}</div>
      </div>
      <div class="case-flags">
        ${c.isNewPattern ? '<span class="badge badge-muted">новый паттерн</span>' : ''}
        ${statusBadge(c.status)}
      </div>
    </div>`).join('');

  return `
    <h1>Мои заявки</h1>
    <p class="subtitle">Вы вошли как <strong>${esc(installer.name)}</strong> · статус: <span class="badge badge-status-${installer.status}">${installer.status}</span></p>
    <button class="btn btn-primary btn-block" data-act="new-case">+ Новая заявка (диагностика на выезде)</button>
    <div class="card" style="margin-top:14px;">
      <h3>История заявок</h3>
      ${rows || '<div class="empty">Заявок пока нет — начните с новой диагностики.</div>'}
    </div>
  `;
}

function renderInstallerCaseDetail() {
  const c = getCase(UI.selectedCaseId);
  if (!c) { UI.view = 'installer-home'; return renderInstallerHome(); }
  return `
    <div class="back-link" data-act="back-installer-home">← К списку заявок</div>
    <div class="card">
      ${caseDetailBody(c)}
    </div>
  `;
}

function caseDetailBody(c) {
  const installer = getInstaller(c.installerId);
  const ch = c.checklist;
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
      <h2>${esc(jobLabel(c.jobType))} · ${esc(vendorLabel(c.vendor))}</h2>
      ${statusBadge(c.status)}
    </div>
    <div class="kv-grid">
      <div class="k">Адрес / порт</div><div>${esc(c.addressPortId)}</div>
      <div class="k">Модель ONU</div><div>${esc(c.equipmentModel || '—')}</div>
      <div class="k">Инсталлятор</div><div>${esc(installer ? installer.name : '—')} <span class="badge badge-status-${installer?.status}">${installer?.status || ''}</span></div>
      <div class="k">Создано</div><div>${fmtDate(c.createdAt)}</div>
      <div class="k">Сигнал (RX)</div><div>${esc(ch.signal)} ${c.autoFetched ? '<span class="badge badge-muted">API OLT</span>' : ''}</div>
      <div class="k">Статус ONU</div><div>${esc(ch.onuStatus)} ${c.autoFetched ? '<span class="badge badge-muted">API OLT</span>' : ''}</div>
      <div class="k">LOS-индикатор</div><div>${esc(ch.los)}</div>
      <div class="k">Оптика/коннектор</div><div>${esc(ch.fiberIntegrity)}</div>
      <div class="k">Фото</div><div>${ch.photoName ? '📷 ' + esc(ch.photoName) : '— не приложено'}</div>
      <div class="k">Геолокация</div><div>${ch.geo ? geoBlockHtml(ch.geo, 480, 200) : '—'}</div>
    </div>
    ${c.closure ? `
      <hr class="divider">
      <h3>Закрытие заявки</h3>
      <div class="kv-grid">
        <div class="k">Действие</div><div>${esc(closureLabel(c.closure.category))}</div>
        <div class="k">Результат</div><div>${c.closure.result === 'helped' ? '✅ Помогло' : '❌ Не помогло'}</div>
        ${c.closure.comment ? `<div class="k">Комментарий</div><div>${esc(c.closure.comment)}</div>` : ''}
      </div>` : ''}
    ${c.escalation ? `
      <hr class="divider">
      <h3>Контекст эскалации</h3>
      <div class="kv-grid">
        <div class="k">Причина</div><div>${esc(c.escalation.reason)}</div>
        <div class="k">Что проверено</div><div>${esc(c.escalation.note)}</div>
      </div>` : ''}
    ${c.engineerResolution ? `
      <hr class="divider">
      <h3>Решение инженера</h3>
      <div class="kv-grid">
        <div class="k">Комментарий</div><div>${esc(c.engineerResolution.engineerNote)}</div>
        <div class="k">Дата</div><div>${fmtDate(c.engineerResolution.resolvedAt)}</div>
      </div>` : ''}
    ${c.validation ? `
      <hr class="divider">
      <h3>Валидация инженером</h3>
      <div class="kv-grid">
        <div class="k">Оценка</div><div>${c.validation.verdict === 'like' ? '👍 Подтверждено' : '👎 Отклонено'}</div>
        ${c.validation.comment ? `<div class="k">Комментарий</div><div>${esc(c.validation.comment)}</div>` : ''}
      </div>` : ''}
    ${c.repeatFlag ? `<div class="auto-note" style="background:var(--warn-dim);color:var(--warn);margin-top:12px;">⚠ По этому адресу/порту уже было закрытие «помогло» за последние 14 дней — возможен повторный отказ.</div>` : ''}
  `;
}

// ---------- МАСТЕР ДИАГНОСТИКИ ----------

function newWizard() {
  return {
    stepIndex: 0,
    addressPortId: '', jobType: null, vendor: null, equipmentModel: '',
    signal: null, onuStatus: null, los: null, fiberIntegrity: null,
    photoName: null, geo: null, geoManual: { lat: '', lng: '' }, geoError: '',
    closureCategory: null, closureComment: '', closureResult: null,
  };
}

function buildStepList(w) {
  const steps = ['addressPortId', 'jobType', 'vendor', 'equipmentModel'];
  const vendor = w.vendor ? vendorMeta(w.vendor) : null;
  if (vendor && vendor.apiIntegrated) steps.push('oltAuto');
  else steps.push('signal', 'onuStatus');
  steps.push('los', 'fiberIntegrity', 'photo', 'geo', 'review', 'closure');
  return steps;
}

function isPhotoCritical(w) { return w.jobType === 'no_internet' || w.jobType === 'fiber_break'; }

function stepValid(w, key) {
  switch (key) {
    case 'addressPortId': return w.addressPortId.trim().length > 0;
    case 'jobType': return !!w.jobType;
    case 'vendor': return !!w.vendor;
    case 'equipmentModel': return true;
    case 'oltAuto': return !!w.signal && !!w.onuStatus;
    case 'signal': return !!w.signal;
    case 'onuStatus': return !!w.onuStatus;
    case 'los': return !!w.los;
    case 'fiberIntegrity': return !!w.fiberIntegrity;
    case 'photo': return isPhotoCritical(w) ? !!w.photoName : true;
    case 'geo': return !!w.geo;
    case 'review': return true;
    case 'closure':
      if (!w.closureCategory || !w.closureResult) return false;
      if (w.closureCategory === 'other' && w.closureComment.trim().length === 0) return false;
      return true;
    default: return true;
  }
}

function randomOf(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function autoFetchOlt(w) {
  w.signal = randomOf(SIGNAL_OPTIONS);
  w.onuStatus = randomOf(ONU_STATUS_OPTIONS.filter(o => !o.startsWith('Не проверялось')));
}

function renderWizard() {
  if (!UI.wizard) UI.wizard = newWizard();
  const w = UI.wizard;
  const steps = buildStepList(w);
  if (w.stepIndex >= steps.length) w.stepIndex = steps.length - 1;
  const key = steps[w.stepIndex];

  if (key === 'oltAuto' && (!w.signal || !w.onuStatus)) autoFetchOlt(w);

  const pct = Math.round(((w.stepIndex) / (steps.length - 1)) * 100);
  const canNext = stepValid(w, key);
  const isFirst = w.stepIndex === 0;
  const isReview = key === 'review';
  const isClosure = key === 'closure';

  return `
    <div class="back-link" data-act="wizard-cancel">← Отменить и вернуться к списку</div>
    <div class="card">
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${renderWizardStep(key, w)}
      <div class="btn-row">
        ${!isFirst ? '<button class="btn" data-act="wizard-back">Назад</button>' : ''}
        ${!isReview && !isClosure ? `<button class="btn btn-primary" data-act="wizard-next" ${canNext ? '' : 'disabled'}>Далее</button>` : ''}
        ${isReview ? `<button class="btn btn-primary" data-act="wizard-next">Продолжить к закрытию заявки</button>` : ''}
        ${isReview ? `<button class="btn btn-ghost" data-act="escalate-now">Эскалировать сейчас инженеру, без предложения решения</button>` : ''}
        ${isClosure ? `<button class="btn btn-primary" data-act="submit-closure" ${canNext ? '' : 'disabled'}>Закрыть заявку</button>` : ''}
      </div>
    </div>
  `;
}

function optionButtons(field, options, current, idKey) {
  return `<div class="option-grid">${options.map(opt => {
    const val = idKey ? opt.id : opt;
    const label = idKey ? opt.label : opt;
    const selected = current === val;
    return `<button type="button" class="option-btn ${selected ? 'selected' : ''}" data-act="wizard-set" data-field="${field}" data-value="${esc(val)}">${esc(label)}</button>`;
  }).join('')}</div>`;
}

function renderWizardStep(key, w) {
  switch (key) {
    case 'addressPortId':
      return `<div class="step-label">Адрес объекта / ID порта</div>
        <div class="step-hint">Нужно, чтобы отслеживать повторные обращения по тому же адресу</div>
        <input type="text" data-act="wizard-input" data-field="addressPortId" value="${esc(w.addressPortId)}" placeholder="напр. ул. Абая 12, порт 1/1/3">`;

    case 'jobType':
      return `<div class="step-label">Тип работы</div>${optionButtons('jobType', JOB_TYPES, w.jobType, true)}`;

    case 'vendor':
      return `<div class="step-label">Вендор оборудования</div>
        <div class="step-hint">Решения для разных вендоров не смешиваются в базе</div>
        ${optionButtons('vendor', VENDORS, w.vendor, true)}`;

    case 'equipmentModel':
      return `<div class="step-label">Модель ONU (если знаете)</div>
        <div class="step-hint">Необязательно, но помогает при устаревании записи после смены прошивки</div>
        <input type="text" data-act="wizard-input" data-field="equipmentModel" value="${esc(w.equipmentModel)}" placeholder="напр. Nokia G-140W-C">`;

    case 'oltAuto': {
      const vLabel = vendorLabel(w.vendor);
      return `<div class="step-label">Данные с OLT</div>
        <div class="auto-note">Автоматически получено через API OLT (демо, пилотный вендор — ${esc(vLabel)})
          <button class="btn btn-sm" data-act="wizard-refetch">↻ Обновить</button>
        </div>
        <div class="summary-box">
          <div class="row"><span class="k">Уровень сигнала (RX)</span><span>${esc(w.signal)}</span></div>
          <div class="row"><span class="k">Статус ONU</span><span>${esc(w.onuStatus)}</span></div>
        </div>
        <div class="pill-note">Для остальных вендоров эти же вопросы задаются вручную (graceful degradation).</div>`;
    }

    case 'signal':
      return `<div class="step-label">Уровень сигнала (RX)</div>
        <div class="step-hint">Нет API-доступа для этого вендора — заполните вручную</div>
        ${optionButtons('signal', SIGNAL_OPTIONS, w.signal, false)}`;

    case 'onuStatus':
      return `<div class="step-label">Статус ONU</div>${optionButtons('onuStatus', ONU_STATUS_OPTIONS, w.onuStatus, false)}`;

    case 'los':
      return `<div class="step-label">LOS-индикатор на ONU</div>${optionButtons('los', LOS_OPTIONS, w.los, false)}`;

    case 'fiberIntegrity':
      return `<div class="step-label">Целостность оптики / коннектора</div>${optionButtons('fiberIntegrity', FIBER_OPTIONS, w.fiberIntegrity, false)}`;

    case 'photo':
      return `<div class="step-label">Фото коннектора / сплиттера ${isPhotoCritical(w) ? '<span class="badge badge-escalated">обязательно</span>' : '<span class="badge badge-muted">опционально</span>'}</div>
        <input type="file" accept="image/*" data-act="wizard-photo">
        ${w.photoName ? `<div class="pill-note">📷 Прикреплено: ${esc(w.photoName)}</div>` : ''}`;

    case 'geo':
      return `<div class="step-label">Геолокация объекта <span class="badge badge-escalated">обязательно</span></div>
        ${w.geo ? geoBlockHtml(w.geo, 560, 220) :
          `<button class="btn" data-act="geo-request">📍 Определить местоположение</button>`}
        ${w.geoError ? `<div class="pill-note" style="color:var(--danger)">${esc(w.geoError)}</div>` : ''}
        <div class="step-hint" style="margin-top:10px;">Если геолокация недоступна — введите координаты вручную:</div>
        <div style="display:flex;gap:8px;">
          <input type="text" data-act="wizard-input" data-field="geoManualLat" value="${esc(w.geoManual.lat)}" placeholder="широта">
          <input type="text" data-act="wizard-input" data-field="geoManualLng" value="${esc(w.geoManual.lng)}" placeholder="долгота">
        </div>`;

    case 'review': {
      return `<div class="step-label">Сводка перед закрытием</div>
        <div class="summary-box">
          <div class="row"><span class="k">Адрес/порт</span><span>${esc(w.addressPortId)}</span></div>
          <div class="row"><span class="k">Тип работы</span><span>${esc(jobLabel(w.jobType))}</span></div>
          <div class="row"><span class="k">Вендор</span><span>${esc(vendorLabel(w.vendor))}</span></div>
          <div class="row"><span class="k">Сигнал</span><span>${esc(w.signal)}</span></div>
          <div class="row"><span class="k">Статус ONU</span><span>${esc(w.onuStatus)}</span></div>
          <div class="row"><span class="k">LOS</span><span>${esc(w.los)}</span></div>
          <div class="row"><span class="k">Оптика</span><span>${esc(w.fiberIntegrity)}</span></div>
          <div class="row"><span class="k">Фото</span><span>${w.photoName ? esc(w.photoName) : '—'}</span></div>
          <div class="row"><span class="k">Гео</span><span>${w.geo ? w.geo.lat.toFixed(4) + ', ' + w.geo.lng.toFixed(4) : '—'}</span></div>
        </div>`;
    }

    case 'closure': {
      return `<div class="step-label">Закрытие заявки — обязательная разметка</div>
        <div class="step-hint">Что было сделано?</div>
        ${optionButtons('closureCategory', CLOSURE_CATEGORIES, w.closureCategory, true)}
        ${w.closureCategory === 'other' ? `
          <label class="field-label">Комментарий (обязательно для «Другое»)</label>
          <textarea data-act="wizard-input" data-field="closureComment" placeholder="Опишите, что было сделано">${esc(w.closureComment)}</textarea>` :
          `<label class="field-label">Комментарий (опционально)</label>
          <textarea data-act="wizard-input" data-field="closureComment" placeholder="Дополнительный комментарий">${esc(w.closureComment)}</textarea>`}
        <div class="step-hint" style="margin-top:12px;">Результат</div>
        <div class="option-grid">
          <button type="button" class="option-btn ${w.closureResult === 'helped' ? 'selected' : ''}" data-act="wizard-set" data-field="closureResult" data-value="helped">✅ Помогло — проблема решена</button>
          <button type="button" class="option-btn ${w.closureResult === 'not_helped' ? 'selected' : ''}" data-act="wizard-set" data-field="closureResult" data-value="not_helped">❌ Не помогло — нужна эскалация</button>
        </div>`;
    }
    default: return '';
  }
}

function composeContextNote(w) {
  return `Сигнал: ${w.signal || '—'}; LOS: ${w.los || '—'}; ONU: ${w.onuStatus || '—'}; Оптика: ${w.fiberIntegrity || '—'}; ` +
    `Фото: ${w.photoName ? 'есть' : 'нет'}; Гео: ${w.geo ? 'есть' : 'нет'}` +
    (w.closureCategory ? `; Уже пробовали: ${closureLabel(w.closureCategory)}` : '');
}

function finalizeGeo(w) {
  if (!w.geo && w.geoManual.lat && w.geoManual.lng) {
    const lat = parseFloat(w.geoManual.lat), lng = parseFloat(w.geoManual.lng);
    if (!isNaN(lat) && !isNaN(lng)) w.geo = { lat, lng };
  }
}

function submitClosure() {
  const w = UI.wizard;
  finalizeGeo(w);
  const now = new Date().toISOString();
  const newCase = {
    id: uid('c'),
    installerId: DATA.currentInstallerId,
    addressPortId: w.addressPortId.trim(),
    jobType: w.jobType,
    vendor: w.vendor,
    equipmentModel: w.equipmentModel.trim(),
    checklist: { signal: w.signal, los: w.los, onuStatus: w.onuStatus, fiberIntegrity: w.fiberIntegrity, photoName: w.photoName, geo: w.geo },
    autoFetched: vendorMeta(w.vendor).apiIntegrated,
    closure: { category: w.closureCategory, comment: w.closureComment.trim(), result: w.closureResult },
    escalation: null,
    engineerResolution: null,
    validation: null,
    createdAt: now, updatedAt: now,
  };
  if (w.closureResult === 'not_helped') {
    newCase.status = 'escalated';
    newCase.escalation = { reason: 'Предложенное действие не помогло — требуется эскалация', note: composeContextNote(w) };
  } else {
    newCase.status = 'closed_pending_validation';
  }
  const flags = computeFlagsForNewCase(newCase, DATA.cases);
  newCase.isNewPattern = flags.isNewPattern;
  newCase.repeatFlag = flags.repeatFlag;
  DATA.cases.push(newCase);
  saveData();
  UI.wizard = null;
  UI.view = 'installer-home';
}

function escalateNow() {
  const w = UI.wizard;
  finalizeGeo(w);
  const now = new Date().toISOString();
  const newCase = {
    id: uid('c'),
    installerId: DATA.currentInstallerId,
    addressPortId: w.addressPortId.trim(),
    jobType: w.jobType,
    vendor: w.vendor,
    equipmentModel: w.equipmentModel.trim(),
    checklist: { signal: w.signal, los: w.los, onuStatus: w.onuStatus, fiberIntegrity: w.fiberIntegrity, photoName: w.photoName, geo: w.geo },
    autoFetched: vendorMeta(w.vendor).apiIntegrated,
    status: 'escalated',
    closure: null,
    escalation: { reason: 'Инсталлятор запросил эскалацию до завершения диагностики', note: composeContextNote(w) },
    engineerResolution: null,
    validation: null,
    createdAt: now, updatedAt: now,
  };
  const flags = computeFlagsForNewCase(newCase, DATA.cases);
  newCase.isNewPattern = flags.isNewPattern;
  newCase.repeatFlag = flags.repeatFlag;
  DATA.cases.push(newCase);
  saveData();
  UI.wizard = null;
  UI.view = 'installer-home';
}

// ---------- ИНЖЕНЕР ----------

function renderEngineerHome() {
  const escalations = DATA.cases.filter(c => c.status === 'escalated').sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const pending = DATA.cases.filter(c => c.status === 'closed_pending_validation')
    .sort((a, b) => (b.isNewPattern - a.isNewPattern) || (new Date(a.createdAt) - new Date(b.createdAt)));

  const tabs = `
    <div class="tabs">
      <button class="tab-btn ${UI.engineerTab === 'escalations' ? 'active' : ''}" data-act="engineer-tab" data-tab="escalations">Эскалации <span class="tab-count">${escalations.length}</span></button>
      <button class="tab-btn ${UI.engineerTab === 'validation' ? 'active' : ''}" data-act="engineer-tab" data-tab="validation">Очередь валидации <span class="tab-count">${pending.length}</span></button>
      <button class="tab-btn ${UI.engineerTab === 'kb' ? 'active' : ''}" data-act="engineer-tab" data-tab="kb">База решений</button>
      <button class="tab-btn ${UI.engineerTab === 'specialists' ? 'active' : ''}" data-act="engineer-tab" data-tab="specialists">Специалисты</button>
    </div>`;

  let body = '';
  if (UI.engineerTab === 'escalations') body = renderEscalationList(escalations);
  else if (UI.engineerTab === 'validation') body = renderValidationList(pending);
  else if (UI.engineerTab === 'kb') body = renderKbTab();
  else body = renderSpecialistsTab();

  return `<h1>Панель инженера</h1>${tabs}${body}`;
}

function caseRowHtml(c, actAttr) {
  const installer = getInstaller(c.installerId);
  return `<div class="case-row" data-act="${actAttr}" data-id="${c.id}">
    <div class="case-main">
      <div class="case-title">${esc(jobLabel(c.jobType))} · ${esc(vendorLabel(c.vendor))}</div>
      <div class="case-meta">${esc(c.addressPortId)} · ${esc(installer ? installer.name : '')} (${installer?.status || ''}) · ${fmtDate(c.createdAt)}</div>
    </div>
    <div class="case-flags">
      ${c.isNewPattern ? '<span class="badge badge-muted">новый паттерн</span>' : ''}
      ${c.repeatFlag ? '<span class="badge badge-pending">повтор по адресу</span>' : ''}
      ${statusBadge(c.status)}
    </div>
  </div>`;
}

function renderEscalationList(list) {
  return `<div class="card">
    <h3>Заявки, ожидающие решения инженера</h3>
    ${list.map(c => caseRowHtml(c, 'open-engineer-case')).join('') || '<div class="empty">Эскалаций нет — все типовые случаи закрываются на месте.</div>'}
  </div>`;
}

function renderValidationList(list) {
  return `<div class="card">
    <h3>Выборочная проверка закрытых заявок</h3>
    <p class="subtitle">Приоритет — новые паттерны и записи от менее опытных специалистов</p>
    ${list.map(c => caseRowHtml(c, 'open-engineer-case')).join('') || '<div class="empty">Очередь валидации пуста.</div>'}
  </div>`;
}

function renderKbTab() {
  const jobOpts = ['all', ...JOB_TYPES.map(j => j.id)];
  const vendorOpts = ['all', ...VENDORS.map(v => v.id)];
  let entries = kbEntries();
  if (UI.kbFilterVendor !== 'all') entries = entries.filter(e => e.vendor === UI.kbFilterVendor);
  if (UI.kbFilterJob !== 'all') entries = entries.filter(e => e.jobType === UI.kbFilterJob);

  const rows = entries.map(e => {
    const installer = getInstaller(e.installerId);
    const repeat = kbEntryHadLaterRepeat(e);
    return `<tr>
      <td>${esc(jobLabel(e.jobType))}</td>
      <td>${esc(vendorLabel(e.vendor))}${e.equipmentModel ? '<br><span style="color:var(--text-dim);font-size:11.5px">' + esc(e.equipmentModel) + '</span>' : ''}</td>
      <td>${e.closure ? esc(closureLabel(e.closure.category)) : esc(e.engineerResolution?.engineerNote || '—')}</td>
      <td>${statusBadge(e.status)}${repeat ? '<br><span class="badge badge-pending" style="margin-top:4px;">⚠ повтор позже</span>' : ''}</td>
      <td>${esc(installer ? installer.name : 'Инженер')} <span class="badge badge-status-${installer?.status || ''}">${installer?.status || ''}</span></td>
      <td>${fmtDate(e.updatedAt)}</td>
    </tr>`;
  }).join('');

  return `<div class="card">
    <h3>База решений (подтверждённые записи)</h3>
    <div class="filters">
      <select class="field-select" data-act="kb-filter" data-filter="vendor">
        ${vendorOpts.map(v => `<option value="${v}" ${UI.kbFilterVendor === v ? 'selected' : ''}>${v === 'all' ? 'Все вендоры' : vendorLabel(v)}</option>`).join('')}
      </select>
      <select class="field-select" data-act="kb-filter" data-filter="job">
        ${jobOpts.map(j => `<option value="${j}" ${UI.kbFilterJob === j ? 'selected' : ''}>${j === 'all' ? 'Все симптомы' : jobLabel(j)}</option>`).join('')}
      </select>
    </div>
    <div style="overflow-x:auto;">
      <table class="kb-table">
        <thead><tr><th>Симптом</th><th>Вендор/модель</th><th>Действие</th><th>Статус записи</th><th>Автор</th><th>Обновлено</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty">Нет записей по выбранным фильтрам.</td></tr>'}</tbody>
      </table>
    </div>
  </div>`;
}

function renderSpecialistsTab() {
  const rows = DATA.installers.map(i => {
    const mine = casesByInstaller(i.id);
    const closed = mine.filter(c => c.closure);
    const helped = closed.filter(c => c.closure.result === 'helped');
    const validated = mine.filter(c => c.validation);
    const liked = validated.filter(c => c.validation.verdict === 'like');
    return `<tr>
      <td>${esc(i.name)}</td>
      <td>
        <select class="field-select" data-act="set-status" data-id="${i.id}">
          ${SPECIALIST_STATUSES.map(s => `<option value="${s}" ${i.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td>${mine.length}</td>
      <td>${closed.length ? Math.round(helped.length / closed.length * 100) + '%' : '—'}</td>
      <td>${validated.length ? Math.round(liked.length / validated.length * 100) + '%' : '—'}</td>
    </tr>`;
  }).join('');

  return `<div class="card">
    <h3>Специалисты</h3>
    <p class="subtitle">Статус назначается вручную (Этап 1–2) — процент подтверждённых причин и объём выездов приведены как справка, автоматический расчёт статуса появится после накопления статистики</p>
    <div style="overflow-x:auto;">
      <table class="installer-table">
        <thead><tr><th>Имя</th><th>Статус</th><th>Заявок всего</th><th>% «помогло»</th><th>% подтверждено инженером</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>`;
}

function renderEngineerCaseDetail() {
  const c = getCase(UI.selectedCaseId);
  if (!c) { UI.view = 'engineer'; return renderEngineerHome(); }

  let actionBlock = '';
  if (c.status === 'escalated') {
    actionBlock = `
      <hr class="divider">
      <h3>Решение инженера</h3>
      <textarea data-act="engineer-note-input" placeholder="Что нужно сделать / что рекомендовать инсталлятору">${esc(UI.draftEngineerNote)}</textarea>
      <div class="btn-row">
        <button class="btn btn-primary" data-act="resolve-escalation" data-id="${c.id}" ${UI.draftEngineerNote.trim() ? '' : 'disabled'}>Отметить решённым и добавить в базу</button>
      </div>`;
  } else if (c.status === 'closed_pending_validation') {
    actionBlock = `
      <hr class="divider">
      <h3>Валидация</h3>
      <div class="btn-row">
        <button class="btn btn-primary" data-act="validate-like" data-id="${c.id}">👍 Подтвердить</button>
        <button class="btn btn-danger" data-act="toggle-dislike-box">👎 Отклонить</button>
      </div>
      ${UI.showDislikeBox ? `
        <label class="field-label">Комментарий (обязательно при отклонении)</label>
        <textarea data-act="dislike-comment-input" placeholder="Почему отклоняете это решение?">${esc(UI.dislikeComment)}</textarea>
        <div class="btn-row">
          <button class="btn btn-danger" data-act="validate-dislike" data-id="${c.id}" ${UI.dislikeComment.trim() ? '' : 'disabled'}>Подтвердить отклонение</button>
        </div>` : ''}`;
  }

  return `
    <div class="back-link" data-act="back-engineer-home">← К списку</div>
    <div class="card">
      ${caseDetailBody(c)}
      ${actionBlock}
    </div>
  `;
}

function resolveEscalation(id) {
  const c = getCase(id);
  if (!c || !UI.draftEngineerNote.trim()) return;
  c.status = 'resolved_by_engineer';
  c.engineerResolution = { engineerNote: UI.draftEngineerNote.trim(), resolvedAt: new Date().toISOString() };
  c.updatedAt = new Date().toISOString();
  saveData();
  UI.draftEngineerNote = '';
  UI.view = 'engineer'; UI.engineerTab = 'escalations';
}

function validateCase(id, verdict) {
  const c = getCase(id);
  if (!c) return;
  if (verdict === 'dislike' && !UI.dislikeComment.trim()) return;
  c.status = verdict === 'like' ? 'validated' : 'disputed';
  c.validation = { verdict, comment: verdict === 'dislike' ? UI.dislikeComment.trim() : '', validatedBy: 'Инженер (демо)', validatedAt: new Date().toISOString() };
  c.updatedAt = new Date().toISOString();
  saveData();
  UI.dislikeComment = ''; UI.showDislikeBox = false;
  UI.view = 'engineer'; UI.engineerTab = 'validation';
}

// ---------- СОБЫТИЯ ----------

document.addEventListener('DOMContentLoaded', () => {
  render();

  const app = document.getElementById('app');

  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;

    switch (act) {
      case 'switch-role':
        DATA.currentRole = t.dataset.role;
        UI.view = DATA.currentRole === 'installer' ? 'installer-home' : 'engineer';
        UI.wizard = null;
        saveData(); render(); return;

      case 'new-case':
        UI.wizard = newWizard(); UI.view = 'installer-new'; render(); return;

      case 'wizard-cancel':
        UI.wizard = null; UI.view = 'installer-home'; render(); return;

      case 'wizard-back': {
        const w = UI.wizard; w.stepIndex = Math.max(0, w.stepIndex - 1); render(); return;
      }

      case 'wizard-next': {
        const w = UI.wizard;
        const steps = buildStepList(w);
        const key = steps[w.stepIndex];
        if (!stepValid(w, key)) return;
        w.stepIndex = Math.min(steps.length - 1, w.stepIndex + 1);
        render(); return;
      }

      case 'wizard-refetch': {
        autoFetchOlt(UI.wizard); render(); return;
      }

      case 'wizard-set': {
        const w = UI.wizard;
        w[t.dataset.field] = t.dataset.value;
        render(); return;
      }

      case 'geo-request': {
        const w = UI.wizard;
        if (!navigator.geolocation) { w.geoError = 'Геолокация недоступна в этом браузере — введите координаты вручную'; render(); return; }
        navigator.geolocation.getCurrentPosition(
          (pos) => { w.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude }; w.geoError = ''; render(); },
          (err) => { w.geoError = 'Не удалось получить геолокацию (' + err.message + ') — введите координаты вручную'; render(); }
        );
        return;
      }

      case 'escalate-now':
        escalateNow(); render(); return;

      case 'submit-closure':
        if (!stepValid(UI.wizard, 'closure')) return;
        submitClosure(); render(); return;

      case 'open-installer-case':
        UI.selectedCaseId = t.dataset.id; UI.view = 'installer-case'; render(); return;

      case 'back-installer-home':
        UI.view = 'installer-home'; render(); return;

      case 'engineer-tab':
        UI.engineerTab = t.dataset.tab; render(); return;

      case 'open-engineer-case':
        UI.selectedCaseId = t.dataset.id; UI.view = 'engineer-case';
        UI.draftEngineerNote = ''; UI.showDislikeBox = false; UI.dislikeComment = '';
        render(); return;

      case 'back-engineer-home':
        UI.view = 'engineer'; render(); return;

      case 'resolve-escalation':
        resolveEscalation(t.dataset.id); render(); return;

      case 'toggle-dislike-box':
        UI.showDislikeBox = !UI.showDislikeBox; render(); return;

      case 'validate-like':
        validateCase(t.dataset.id, 'like'); render(); return;

      case 'validate-dislike':
        validateCase(t.dataset.id, 'dislike'); render(); return;
    }
  });

  app.addEventListener('input', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;

    if (act === 'wizard-input') {
      const w = UI.wizard;
      const field = t.dataset.field;
      const caret = t.selectionStart;
      if (field === 'geoManualLat') w.geoManual.lat = t.value;
      else if (field === 'geoManualLng') w.geoManual.lng = t.value;
      else w[field] = t.value;
      render();
      const el = document.querySelector(`[data-act="wizard-input"][data-field="${field}"]`);
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
      return;
    }
    if (act === 'engineer-note-input') {
      const caret = t.selectionStart;
      UI.draftEngineerNote = t.value;
      render();
      const el = document.querySelector('[data-act="engineer-note-input"]');
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
      return;
    }
    if (act === 'dislike-comment-input') {
      const caret = t.selectionStart;
      UI.dislikeComment = t.value;
      render();
      const el = document.querySelector('[data-act="dislike-comment-input"]');
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
      return;
    }
  });

  app.addEventListener('change', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;

    if (act === 'pick-installer') {
      DATA.currentInstallerId = t.value; saveData(); render(); return;
    }
    if (act === 'wizard-photo') {
      const file = t.files && t.files[0];
      UI.wizard.photoName = file ? file.name : null;
      render(); return;
    }
    if (act === 'kb-filter') {
      if (t.dataset.filter === 'vendor') UI.kbFilterVendor = t.value;
      else UI.kbFilterJob = t.value;
      render(); return;
    }
    if (act === 'set-status') {
      const inst = getInstaller(t.dataset.id);
      if (inst) { inst.status = t.value; saveData(); }
      render(); return;
    }
  });
});
