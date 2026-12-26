// ==========================================================
// app.js — Interfaz y controladores de Tus Notas (PWA + SQLite)
// ==========================================================

const RING_CIRCUMFERENCE = 2 * Math.PI * 27.68;

let state = {
  selectedSemestreId: 'todos',
  activeSubjectId: null,
  config: {},
  semestres: [],
};

// --- Elementos DOM ---
const $ = (id) => document.getElementById(id);

const desktopBlock = $('desktop-block');
const appShell = $('app-shell');
const onboardingOverlay = $('onboarding-overlay');
const loadingOverlay = $('loading-overlay');
const loadingText = $('loading-text');
const loadingSpinner = $('loading-spinner');

// --- Bloqueo para PC / Escritorio ---
function isDesktopViewport() {
  return window.innerWidth >= 768;
}

function enforceMobileOnly() {
  const blocked = isDesktopViewport();
  desktopBlock.classList.toggle('active', blocked);
  appShell.classList.toggle('blocked', blocked);
}

enforceMobileOnly();
window.addEventListener('resize', enforceMobileOnly);

const overallScoreEl = $('overall-score');
const ringProgress = $('ring-progress');
const currentSemEl = $('current-semester');
const creditsTextEl = $('credits-text');
const chipsRow = $('chips-row');
const subjectsList = $('subjects-list');
const subjectsCountEl = $('subjects-count');

const avatarBtn = $('btn-avatar');
const drawer = $('drawer');
const drawerAvatar = $('drawer-avatar');
const drawerName = $('drawer-name');
const scrim = $('scrim');
const fabToggle = $('fab-toggle');
const fabMenu = $('fab-menu');
const toastEl = $('toast');

ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;

// --- Toast ---
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

// --- Escape HTML ---
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

// --- Overlays: FAB menu & Drawer ---
function closeOverlays() {
  fabMenu.classList.remove('open');
  fabToggle.classList.remove('open');
  fabToggle.setAttribute('aria-expanded', 'false');
  drawer.classList.remove('open');
  scrim.classList.remove('open');
}

function toggleFabMenu() {
  const willOpen = !fabMenu.classList.contains('open');
  closeOverlays();
  if (willOpen) {
    fabMenu.classList.add('open');
    fabToggle.classList.add('open');
    fabToggle.setAttribute('aria-expanded', 'true');
    scrim.classList.add('open');
  }
}

function openDrawer() {
  closeOverlays();
  drawer.classList.add('open');
  scrim.classList.add('open');
}

function openModal(id) {
  closeOverlays();
  $(id).classList.add('open');
}

function closeModal(id) {
  $(id).classList.remove('open');
}

// --- Renderizado principal ---
function getMaxGrade() {
  return Number(state.config.nota_maxima) || 20;
}

function getPassGrade() {
  return Number(state.config.nota_aprobatoria) || 10;
}

function getTotalCreditsGoal() {
  return Number(state.config.creditos_carrera) || 200;
}

function setRing(score, maxGrade) {
  const ratio = Math.max(0, Math.min(1, score / maxGrade));
  ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - ratio)}`;
}

function renderAll() {
  state.config = NotasDB.getConfigMap();
  state.semestres = NotasDB.getSemestres();

  const maxGrade = getMaxGrade();
  const passGrade = getPassGrade();
  const totalGoal = getTotalCreditsGoal();

  // Avatar & usuario (siempre primera letra del nombre)
  const nombreUsuario = (state.config.nombre_usuario || 'Estudiante').trim();
  const init = nombreUsuario ? nombreUsuario[0].toUpperCase() : 'E';
  avatarBtn.textContent = init;
  drawerAvatar.textContent = init;
  drawerName.textContent = nombreUsuario;
  const drawerSub = document.querySelector('.drawer-user-sub');
  if (drawerSub) {
    drawerSub.textContent = state.config.nombre_carrera
      ? state.config.nombre_carrera
      : 'Guardado en tu teléfono';
  }

  // Semestre actual
  const actual = state.semestres.find((s) => s.es_actual === 1) || state.semestres.at(-1);
  currentSemEl.textContent = actual ? String(actual.numero) : '-';

  // Todas las asignaturas para estadísticas globales
  const allSubjects = NotasDB.getAsignaturasConNotas(null);
  const avg = allSubjects.length
    ? allSubjects.reduce((sum, s) => sum + s.nota_final, 0) / allSubjects.length
    : 0;

  overallScoreEl.textContent = `${avg.toFixed(1)}/${maxGrade}`;
  setRing(avg, maxGrade);

  const earnedCredits = allSubjects
    .filter((s) => s.nota_final >= passGrade)
    .reduce((sum, s) => sum + (Number(s.creditos) || 0), 0);
  creditsTextEl.textContent = `${earnedCredits} / ${totalGoal} completados`;

  renderChips();
  renderSubjects();
}

function renderChips() {
  chipsRow.innerHTML = '';

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'chip chip-all' + (state.selectedSemestreId === 'todos' ? ' active' : '');
  allBtn.textContent = 'Todos';
  allBtn.addEventListener('click', () => {
    state.selectedSemestreId = 'todos';
    renderChips();
    renderSubjects();
  });
  chipsRow.appendChild(allBtn);

  for (const sem of state.semestres) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isShort = String(sem.numero).length <= 2;
    btn.className =
      'chip' +
      (isShort ? ' chip-num' : '') +
      (state.selectedSemestreId === sem.id ? ' active' : '');
    btn.textContent = String(sem.numero);
    btn.title = sem.nombre;
    btn.addEventListener('click', () => {
      state.selectedSemestreId = sem.id;
      renderChips();
      renderSubjects();
    });
    chipsRow.appendChild(btn);
  }
}

function renderSubjects() {
  const maxGrade = getMaxGrade();
  const passGrade = getPassGrade();
  const semId = state.selectedSemestreId === 'todos' ? null : state.selectedSemestreId;
  const list = NotasDB.getAsignaturasConNotas(semId);

  subjectsCountEl.textContent = `${list.length} ${list.length === 1 ? 'materia' : 'materias'}`;
  subjectsList.innerHTML = '';

  if (list.length === 0) {
    subjectsList.innerHTML = `
      <div class="empty-state">
        No hay asignaturas aquí todavía.<br />
        Toca el botón <strong>+</strong> para agregar una.
      </div>
    `;
    return;
  }

  for (const subj of list) {
    const pct = Math.max(0, Math.min(100, Math.round((subj.nota_final / maxGrade) * 100)));
    const passed = subj.nota_final >= passGrade;
    const scoreFormatted = subj.nota_final.toFixed(1).replace('.', ',');
    const subInfo = subj.tiene_evaluaciones
      ? `Sem. ${subj.semestre_numero} · ${subj.creditos} UC · ${subj.porcentaje_evaluado}% eval.`
      : `Sem. ${subj.semestre_numero} · ${subj.creditos} UC`;

    const card = document.createElement('article');
    card.className = 'subject-card';
    card.innerHTML = `
      <div class="subject-badge ${passed ? '' : 'failed'}">${escapeHtml(subj.simbolo)}</div>
      <div class="subject-name">${escapeHtml(subj.nombre)}</div>
      <div class="subject-sub">${escapeHtml(subInfo)}</div>
      <div class="subject-score-row">
        <span class="subject-score">${scoreFormatted}</span>
        <span class="subject-max">/ ${maxGrade}</span>
      </div>
      <div class="subject-status ${passed ? '' : 'failed'}">${passed ? 'aprobado' : 'reprobado'}</div>
      <div class="progress-track">
        <div class="progress-fill ${passed ? '' : 'failed'}" style="width: ${pct}%"></div>
      </div>
      <div class="progress-pct">${pct} %</div>
    `;
    card.addEventListener('click', () => openDetailModal(subj.id));
    subjectsList.appendChild(card);
  }
}

// --- Modal Asignatura (Crear / Editar) ---
function fillSemesterSelect(selectEl, selectedId) {
  selectEl.innerHTML = state.semestres
    .map(
      (s) =>
        `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.nombre)}${s.es_actual ? ' (actual)' : ''}</option>`
    )
    .join('');
}

function openNewSubjectModal() {
  $('modal-subject-title').textContent = 'Nueva Asignatura';
  $('subj-id').value = '';
  $('subj-name').value = '';
  $('subj-symbol').value = '%';
  $('subj-credits').value = '4';
  $('subj-grade').value = '';
  $('subj-grade').max = String(getMaxGrade());
  $('btn-delete-subject').style.display = 'none';

  const actual = state.semestres.find((s) => s.es_actual === 1) || state.semestres[0];
  const defaultSemId =
    state.selectedSemestreId !== 'todos' ? state.selectedSemestreId : actual?.id;
  fillSemesterSelect($('subj-semester'), defaultSemId);

  openModal('modal-subject');
  setTimeout(() => $('subj-name').focus(), 50);
}

function openEditSubjectModal(subjId) {
  const subj = NotasDB.getAsignaturasConNotas(null).find((s) => s.id === subjId);
  if (!subj) return;

  $('modal-subject-title').textContent = 'Editar Asignatura';
  $('subj-id').value = String(subj.id);
  $('subj-name').value = subj.nombre;
  $('subj-symbol').value = subj.simbolo;
  $('subj-credits').value = String(subj.creditos);
  $('subj-grade').value = subj.nota_manual !== null ? String(subj.nota_manual) : '';
  $('subj-grade').max = String(getMaxGrade());
  $('btn-delete-subject').style.display = 'inline-flex';
  fillSemesterSelect($('subj-semester'), subj.semestre_id);

  closeModal('modal-detail');
  openModal('modal-subject');
}

// --- Modal Detalle y Evaluaciones ---
function openDetailModal(subjId) {
  state.activeSubjectId = subjId;
  renderDetailModal();
  openModal('modal-detail');
}

function renderDetailModal() {
  const subj = NotasDB.getAsignaturasConNotas(null).find(
    (s) => s.id === state.activeSubjectId
  );
  if (!subj) return;

  const maxGrade = getMaxGrade();
  $('detail-title').textContent = subj.nombre;
  $('detail-meta').textContent = `Semestre ${subj.semestre_numero} · ${subj.creditos} UC`;
  $('detail-pct-info').textContent = subj.tiene_evaluaciones
    ? `${subj.porcentaje_evaluado}% evaluado`
    : 'Nota manual (agrega cortes abajo)';
  $('detail-score').textContent = `${subj.nota_final.toFixed(1)}/${maxGrade}`;
  $('eval-grade').max = String(maxGrade);

  const evals = NotasDB.getEvaluaciones(subj.id);
  const evalList = $('eval-list');
  evalList.innerHTML = '';

  if (evals.length === 0) {
    evalList.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0;">Aún no hay evaluaciones. Puedes agregar parciales, quizzes o proyectos.</div>`;
    return;
  }

  for (const ev of evals) {
    const aporte = (ev.nota * ev.porcentaje) / 100;
    const row = document.createElement('div');
    row.className = 'eval-item';
    row.innerHTML = `
      <div class="eval-meta">
        <strong>${escapeHtml(ev.nombre)}</strong>
        <span>Vale ${ev.porcentaje}% · Aporta ${aporte.toFixed(2)} pts</span>
      </div>
      <div class="eval-right">
        <strong>${Number(ev.nota).toFixed(1)}</strong>
        <button class="eval-del" type="button" title="Eliminar evaluación">×</button>
      </div>
    `;
    row.querySelector('.eval-del').addEventListener('click', async () => {
      await NotasDB.deleteEvaluacion(ev.id);
      renderAll();
      renderDetailModal();
      showToast('Evaluación eliminada');
    });
    evalList.appendChild(row);
  }
}

// --- Modal Ajustes ---
function openSettingsModal() {
  const maxVal = Number(state.config.nota_maxima) || 20;
  $('cfg-name').value = state.config.nombre_usuario || 'Estudiante';
  $('cfg-career').value = state.config.nombre_carrera || '';
  $('cfg-credits').value = state.config.creditos_carrera || '200';
  $('cfg-max').value = String(maxVal);
  $('cfg-pass').max = String(maxVal);
  $('cfg-pass').value = state.config.nota_aprobatoria || '10';
  openModal('modal-settings');
}

// --- Exportar respaldo (.tusnotas) ---
function exportBackup() {
  const bytes = NotasDB.exportSqliteBytes();
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fecha = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `tus-notas-${fecha}.tusnotas`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Respaldo descargado (.tusnotas)');
}

// --- Eventos ---
fabToggle.addEventListener('click', toggleFabMenu);
scrim.addEventListener('click', closeOverlays);
$('btn-open-drawer').addEventListener('click', openDrawer);
avatarBtn.addEventListener('click', openSettingsModal);

$('btn-new-subject').addEventListener('click', openNewSubjectModal);
$('btn-new-semester').addEventListener('click', () => {
  const nextNum = (state.semestres.at(-1)?.numero || 0) + 1;
  $('sem-num').value = String(nextNum);
  $('sem-name').value = `Semestre ${nextNum}`;
  $('sem-current').checked = true;
  openModal('modal-semester');
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

// Guardar asignatura
$('form-subject').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('subj-id').value;
  const payload = {
    semestre_id: Number($('subj-semester').value),
    nombre: $('subj-name').value,
    simbolo: $('subj-symbol').value,
    creditos: Number($('subj-credits').value),
    nota_manual: $('subj-grade').value,
  };

  if (id) {
    await NotasDB.updateAsignatura(Number(id), payload);
    showToast('Asignatura actualizada');
  } else {
    await NotasDB.addAsignatura(payload);
    showToast('Asignatura guardada');
  }

  closeModal('modal-subject');
  renderAll();
});

// Eliminar asignatura
$('btn-delete-subject').addEventListener('click', async () => {
  const id = Number($('subj-id').value);
  if (!id) return;
  if (!confirm('¿Eliminar esta asignatura y sus evaluaciones?')) return;
  await NotasDB.deleteAsignatura(id);
  if (state.activeSubjectId === id) state.activeSubjectId = null;
  closeModal('modal-subject');
  renderAll();
  showToast('Asignatura eliminada');
});

// Editar desde detalle
$('btn-edit-from-detail').addEventListener('click', () => {
  if (state.activeSubjectId) openEditSubjectModal(state.activeSubjectId);
});

// Agregar evaluación (validando no superar 100% ni escala máxima)
$('form-eval').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.activeSubjectId) return;

  const pct = Number($('eval-pct').value);
  const nota = Number($('eval-grade').value);
  const maxGrade = getMaxGrade();
  const evalsActuales = NotasDB.getEvaluaciones(state.activeSubjectId);
  const pctActual = evalsActuales.reduce((sum, ev) => sum + Number(ev.porcentaje), 0);

  if (Number.isNaN(pct) || pct <= 0) {
    showToast('El porcentaje debe ser mayor a 0');
    return;
  }
  if (pctActual + pct > 100.01) {
    showToast(`Te pasas del 100% (disponible: ${Math.max(0, 100 - pctActual).toFixed(0)}%)`);
    return;
  }
  if (Number.isNaN(nota) || nota < 0 || nota > maxGrade) {
    showToast(`La nota debe estar entre 0 y ${maxGrade}`);
    return;
  }

  await NotasDB.addEvaluacion({
    asignatura_id: state.activeSubjectId,
    nombre: $('eval-name').value,
    porcentaje: pct,
    nota,
  });
  e.target.reset();
  renderAll();
  renderDetailModal();
  showToast('Evaluación agregada');
});

// Crear semestre
$('form-semester').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const sem = await NotasDB.addSemestre(
      Number($('sem-num').value),
      $('sem-name').value.trim(),
      $('sem-current').checked
    );
    state.selectedSemestreId = sem.id;
    closeModal('modal-semester');
    renderAll();
    showToast(`${sem.nombre} creado`);
  } catch (err) {
    alert('No se pudo crear el semestre (¿ya existe ese número?).');
  }
});

// Drawer acciones
$('menu-settings').addEventListener('click', openSettingsModal);
$('menu-about').addEventListener('click', () => openModal('modal-about'));

// --- Lector de README dentro de la app ---
function renderSimpleMarkdown(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inList = false;

  const formatInline = (text) =>
    escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }
    if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${formatInline(line.slice(3))}</h2>`;
    } else if (line.startsWith('# ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h1>${formatInline(line.slice(2))}</h1>`;
    } else if (line.startsWith('- ')) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${formatInline(line.slice(2))}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${formatInline(line)}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

$('btn-open-readme').addEventListener('click', async () => {
  closeModal('modal-about');
  openModal('modal-readme');
  const box = $('readme-body');
  box.textContent = 'Cargando…';
  try {
    const res = await fetch('./README.md');
    if (!res.ok) throw new Error('No encontrado');
    const text = await res.text();
    box.innerHTML = renderSimpleMarkdown(text);
  } catch (_) {
    box.textContent = 'No se pudo cargar el README en este momento.';
  }
});

// --- Instalar PWA en pantalla principal ---
let deferredInstallPrompt = null;
const installBtn = $('menu-install');
const obInstallBtn = $('ob-install-btn');

function isRunningStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function syncInstallButtonsVisibility() {
  const hide = isRunningStandalone();
  if (installBtn) installBtn.style.display = hide ? 'none' : 'flex';
  if (obInstallBtn) obInstallBtn.style.display = hide ? 'none' : 'inline-flex';
}

syncInstallButtonsVisibility();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  syncInstallButtonsVisibility();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (installBtn) installBtn.style.display = 'none';
  if (obInstallBtn) obInstallBtn.style.display = 'none';
  showToast('¡App instalada!');
});

async function handleInstallClick() {
  closeOverlays();
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (outcome === 'accepted') {
      if (installBtn) installBtn.style.display = 'none';
      if (obInstallBtn) obInstallBtn.style.display = 'none';
    }
  } else if (isIOS()) {
    openModal('modal-install-ios');
  } else {
    showToast('Abre el menú del navegador y elige "Instalar app" o "Agregar a pantalla principal"');
  }
}

if (installBtn) {
  installBtn.addEventListener('click', handleInstallClick);
}
if (obInstallBtn) {
  obInstallBtn.addEventListener('click', handleInstallClick);
}
$('menu-export').addEventListener('click', () => {
  closeOverlays();
  exportBackup();
});
$('menu-import').addEventListener('click', () => {
  closeOverlays();
  $('import-file-input').click();
});
$('import-file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    await NotasDB.importSqliteFile(file);
    state.selectedSemestreId = 'todos';
    renderAll();
    showToast('Respaldo importado correctamente');
  } catch (err) {
    alert('El archivo seleccionado no es un respaldo válido (.tusnotas).');
  }
  e.target.value = '';
});

const RESET_PHRASE = 'Estoy seguro de eliminar todo';

$('menu-reset-empty').addEventListener('click', () => {
  openModal('modal-reset-1');
});

$('btn-reset-step1-confirm').addEventListener('click', () => {
  closeModal('modal-reset-1');
  $('reset-confirm-input').value = '';
  $('btn-reset-final').disabled = true;
  openModal('modal-reset-2');
  setTimeout(() => $('reset-confirm-input').focus(), 50);
});

$('reset-confirm-input').addEventListener('input', () => {
  const matches = $('reset-confirm-input').value.trim() === RESET_PHRASE;
  $('btn-reset-final').disabled = !matches;
});

$('form-reset-confirm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('reset-confirm-input').value.trim() !== RESET_PHRASE) return;
  closeModal('modal-reset-2');
  await NotasDB.resetAllData(false);
  state.selectedSemestreId = 'todos';
  showOnboarding();
  showToast('Todos los datos fueron eliminados');
});

// Guardar ajustes
$('cfg-max').addEventListener('input', () => {
  const maxVal = Number($('cfg-max').value) || 20;
  $('cfg-pass').max = String(maxVal);
});

$('form-settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  const maxVal = Number($('cfg-max').value) || 20;
  const passVal = Math.min(maxVal, Math.max(0, Number($('cfg-pass').value) || 0));

  const nombre = $('cfg-name').value.trim() || 'Estudiante';
  await NotasDB.setConfig('nombre_usuario', nombre);
  await NotasDB.setConfig('avatar_inicial', nombre[0].toUpperCase());
  await NotasDB.setConfig('nombre_carrera', $('cfg-career').value.trim());
  await NotasDB.setConfig('creditos_carrera', Number($('cfg-credits').value) || 200);
  await NotasDB.setConfig('nota_aprobatoria', passVal);
  await NotasDB.setConfig('nota_maxima', maxVal);
  closeModal('modal-settings');
  renderAll();
  showToast('Ajustes guardados');
});

// Cerrar modal tocando el fondo oscuro
document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
});

// --- Onboarding Wizard (primera vez) ---
let obStep = 1;
const OB_TOTAL_STEPS = 4;

function updateOnboardingStep(step) {
  obStep = Math.max(1, Math.min(OB_TOTAL_STEPS, step));
  document.querySelectorAll('.ob-step').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.step) === obStep);
  });
  const obBrand = $('ob-brand');
  if (obBrand) {
    obBrand.classList.toggle('hidden-brand', obStep === 1);
  }
  $('ob-step-label').textContent = `Paso ${obStep} de ${OB_TOTAL_STEPS}`;
  $('ob-progress-fill').style.width = `${(obStep / OB_TOTAL_STEPS) * 100}%`;
  $('ob-back').style.visibility = obStep === 1 ? 'hidden' : 'visible';
  $('ob-next').style.display = obStep < OB_TOTAL_STEPS ? 'inline-flex' : 'none';
  $('ob-finish').style.display = obStep === OB_TOTAL_STEPS ? 'inline-flex' : 'none';
}

function showOnboarding() {
  updateOnboardingStep(1);
  $('ob-name').value = '';
  $('ob-avatar-preview').textContent = '?';
  $('ob-career').value = '';
  $('ob-credits').value = '200';
  $('ob-total-sem').value = '8';
  $('ob-current-sem').value = '1';
  $('ob-include-sem0').checked = false;
  $('ob-max').value = '20';
  $('ob-pass').value = '10';
  document.querySelectorAll('.ob-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.max === '20');
  });
  onboardingOverlay.classList.remove('hidden');
}

function updateAvatarPreview() {
  const name = $('ob-name').value.trim();
  $('ob-avatar-preview').textContent = name ? name[0].toUpperCase() : '?';
}

$('ob-name').addEventListener('input', updateAvatarPreview);

document.querySelectorAll('.ob-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.ob-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    $('ob-max').value = pill.dataset.max;
    $('ob-pass').value = pill.dataset.pass;
  });
});

// Desmarcar pill activa si el usuario edita la escala manualmente
function syncScalePills() {
  const maxV = $('ob-max').value;
  const passV = $('ob-pass').value;
  document.querySelectorAll('.ob-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.max === maxV && p.dataset.pass === passV);
  });
}
$('ob-max').addEventListener('input', syncScalePills);
$('ob-pass').addEventListener('input', syncScalePills);

$('ob-include-sem0').addEventListener('change', () => {
  const minSem = $('ob-include-sem0').checked ? 0 : 1;
  $('ob-current-sem').min = String(minSem);
  const cur = parseInt($('ob-current-sem').value, 10);
  if (!Number.isNaN(cur) && cur < minSem) {
    $('ob-current-sem').value = String(minSem);
  }
});

$('ob-back').addEventListener('click', () => updateOnboardingStep(obStep - 1));
$('ob-next').addEventListener('click', () => {
  if (obStep === 2 && !$('ob-name').value.trim()) {
    $('ob-name').focus();
    showToast('Escribe tu nombre para continuar');
    return;
  }
  if (obStep === 3) {
    const totalSem = Number($('ob-total-sem').value);
    const includeSem0 = $('ob-include-sem0').checked;
    const minSem = includeSem0 ? 0 : 1;
    const parsedCur = parseInt($('ob-current-sem').value, 10);
    if (!totalSem || totalSem < 1) {
      $('ob-total-sem').focus();
      return;
    }
    if (Number.isNaN(parsedCur) || parsedCur < minSem || parsedCur > totalSem) {
      $('ob-current-sem').value = String(
        Math.min(totalSem, Math.max(minSem, Number.isNaN(parsedCur) ? minSem : parsedCur))
      );
    }
  }
  updateOnboardingStep(obStep + 1);
});

$('onboarding-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nombre = $('ob-name').value.trim() || 'Estudiante';
  const avatar = nombre[0].toUpperCase();
  const carrera = $('ob-career').value.trim();
  const creditosCarrera = Number($('ob-credits').value) || 200;
  const totalSemestres = Number($('ob-total-sem').value) || 8;
  const incluirSemestre0 = $('ob-include-sem0').checked;
  const parsedActual = parseInt($('ob-current-sem').value, 10);
  const semestreActual = Number.isNaN(parsedActual) ? (incluirSemestre0 ? 0 : 1) : parsedActual;
  const notaMaxima = Number($('ob-max').value) || 20;
  const parsedPass = Number($('ob-pass').value);
  const notaAprobatoria = Math.min(
    notaMaxima,
    Math.max(0, Number.isNaN(parsedPass) ? Math.round(notaMaxima / 2) : parsedPass)
  );

  await NotasDB.completarOnboarding({
    nombre,
    avatar,
    carrera,
    creditosCarrera,
    notaMaxima,
    notaAprobatoria,
    totalSemestres,
    semestreActual,
    incluirSemestre0,
  });

  onboardingOverlay.classList.add('hidden');
  state.selectedSemestreId = 'todos';
  renderAll();
  showToast(`¡Bienvenido, ${nombre}!`);
});

// --- Service Worker (PWA Offline + Auto-actualización) ---
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let swRefreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Comprobar actualizaciones al abrir y al volver a la app
        reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  });
}

// --- Arranque ---
(async () => {
  try {
    await NotasDB.initDatabase();
    loadingOverlay.classList.add('hidden');
    const cfg = NotasDB.getConfigMap();
    if (cfg.onboarding_completado !== '1') {
      showOnboarding();
    } else {
      renderAll();
    }
  } catch (err) {
    loadingSpinner.style.display = 'none';
    loadingText.className = 'loading-error';
    loadingText.textContent =
      'No se pudieron cargar tus datos. Revisa tu conexión la primera vez o abre la app desde su enlace web.';
  }
})();
