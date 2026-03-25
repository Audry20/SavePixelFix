/* ============================================================
   script.js — SafePixelFix v1.1
   Logique principale 100% client-side :
     • Moteur i18n (utilise window.I18N de i18n.js)
     • Drag & Drop + sélection fichiers
     • Quota journalier (localStorage)
     • Conversion HEIC → JPG/PNG/WebP/AVIF (heic2any)
     • Compression (browser-image-compression)
     • Slider qualité + estimation live
     • Génération ZIP (JSZip)
     • PWA Service Worker
     • Partage natif (Web Share API)
   Auteur : Audry Blaise | Licence : MIT
   ============================================================ */

'use strict';

/* ════════════════════════════════════════════════════════════
   SECTION 1 — MOTEUR i18n
   Dépend de window.I18N (chargé depuis i18n.js avant ce script)
   ════════════════════════════════════════════════════════════ */

/** Langue active */
let currentLang = 'fr';

/**
 * Retourne la chaîne traduite pour une clé donnée.
 * Repli sur le français si la clé est absente dans la langue active.
 * @param {string} key
 * @returns {string}
 */
function t(key) {
  const lang = window.I18N[currentLang];
  const fallback = window.I18N.fr;
  return (lang && lang[key] !== undefined) ? lang[key] : (fallback[key] || key);
}

/**
 * Applique les traductions à tous les éléments [data-i18n].
 * Gère aussi les attributs [aria-label] pour l'accessibilité.
 */
function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (val !== undefined) el.textContent = val;
  });

  // Mettre à jour document.title en FR/EN/ES...
  document.title = 'SafePixelFix – ' + t('heroLine1') + ' ' + t('heroLine2');
}

/**
 * Change la langue active et re-rend l'interface.
 * @param {string} code - Code ISO 2 lettres (fr, en, es, pt, ar, sw)
 */
function setLang(code) {
  if (!window.I18N[code]) return;
  currentLang = code;

  const langData = window.I18N[code];

  // 1. Mettre à jour html lang + direction
  document.documentElement.lang = code;
  document.documentElement.setAttribute('data-lang', code);
  document.body.style.direction = langData.dir || 'ltr';
  document.body.setAttribute('dir', langData.dir || 'ltr');

  // 2. Mettre à jour le bouton déclencheur
  const flagEl    = document.getElementById('lang-flag');
  const currentEl = document.getElementById('lang-current');
  if (flagEl)    flagEl.textContent    = langData.flag;
  if (currentEl) currentEl.textContent = langData.name;

  // 3. Coches actives dans le menu
  document.querySelectorAll('.lang-opt').forEach(btn => {
    const btnCode = btn.getAttribute('data-lang-code');
    btn.classList.toggle('active', btnCode === code);
  });

  // 4. Sauvegarder la préférence
  try { localStorage.setItem('spf_lang', code); } catch (_) {}

  // 5. Re-rendre toutes les chaînes
  applyTranslations();

  // 6. Actualiser la jauge de quota
  updateQuotaDisplay();

  // Fermer le dropdown
  closeLangMenu();
}


/* ════════════════════════════════════════════════════════════
   SECTION 2 — DROPDOWN LANGUE
   ════════════════════════════════════════════════════════════ */

const langTrigger = document.getElementById('lang-trigger');
const langMenu    = document.getElementById('lang-menu');

/**
 * Ouvre/ferme le menu de langue.
 */
function toggleLangMenu() {
  const isOpen = langMenu.classList.contains('open');
  isOpen ? closeLangMenu() : openLangMenu();
}

function openLangMenu() {
  langMenu.classList.add('open');
  langTrigger.setAttribute('aria-expanded', 'true');
  langTrigger.closest('.lang-dd').classList.add('open');
}

function closeLangMenu() {
  langMenu.classList.remove('open');
  langTrigger.setAttribute('aria-expanded', 'false');
  langTrigger.closest('.lang-dd').classList.remove('open');
}

// Événements dropdown langue
if (langTrigger) {
  langTrigger.addEventListener('click', e => { e.stopPropagation(); toggleLangMenu(); });
  langTrigger.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleLangMenu(); }
    if (e.key === 'Escape') closeLangMenu();
  });
}

// Clic sur les options de langue
document.querySelectorAll('.lang-opt').forEach(btn => {
  btn.addEventListener('click', () => setLang(btn.getAttribute('data-lang-code')));
});

// Fermer en cliquant en dehors
document.addEventListener('click', e => {
  if (!e.target.closest('.lang-dd')) closeLangMenu();
});


/* ════════════════════════════════════════════════════════════
   SECTION 3 — QUOTA JOURNALIER
   Limite : 30 images par jour, stockée en localStorage
   ════════════════════════════════════════════════════════════ */

const QUOTA_MAX = 30;
let   quotaToday = 0;

/**
 * Lit le quota du jour depuis localStorage.
 * Remet à zéro si le jour a changé.
 */
function loadQuota() {
  try {
    const stored = JSON.parse(localStorage.getItem('spf_quota') || '{"d":"","n":0}');
    const today  = new Date().toDateString();
    quotaToday   = (stored.d === today) ? (stored.n || 0) : 0;
  } catch (_) {
    quotaToday = 0;
  }
}

/**
 * Incrémente le compteur de quota et le sauvegarde.
 * @param {number} count - Nombre d'images à décompter
 */
function incrementQuota(count) {
  quotaToday += count;
  try {
    localStorage.setItem('spf_quota', JSON.stringify({
      d: new Date().toDateString(),
      n: quotaToday,
    }));
  } catch (_) {}
  updateQuotaDisplay();
}

/** Met à jour l'affichage de la barre de quota. */
function updateQuotaDisplay() {
  const fill  = document.getElementById('quota-fill');
  const count = document.getElementById('quota-count');
  const pct   = Math.min(quotaToday / QUOTA_MAX * 100, 100);

  if (fill)  fill.style.width = pct + '%';
  if (count) count.textContent = quotaToday + ' / ' + QUOTA_MAX;

  // Couleur d'alerte si proche de la limite
  if (fill) {
    fill.style.background = pct >= 90
      ? 'linear-gradient(90deg, #F87171, #EF4444)'
      : 'linear-gradient(90deg, var(--indigo), var(--cyan))';
  }
}


/* ════════════════════════════════════════════════════════════
   SECTION 4 — ÉTAT VIDE / NON-VIDE
   ════════════════════════════════════════════════════════════ */

let hasFiles = false;  // true quand au moins 1 fichier est chargé

/**
 * Bascule l'état "vide" de l'interface.
 * @param {boolean} empty
 */
function setEmpty(empty) {
  hasFiles = !empty;
  document.body.classList.toggle('empty', empty);
  const sectFiles = document.getElementById('sect-files');
  if (sectFiles) sectFiles.style.display = empty ? 'none' : '';
}


/* ════════════════════════════════════════════════════════════
   SECTION 5 — ZONE DE DÉPÔT (DRAG & DROP)
   ════════════════════════════════════════════════════════════ */

const dropZone  = document.getElementById('drop-zone');
const dropWrap  = document.getElementById('drop-wrap');
const fileInput = document.getElementById('file-input');

// Clic sur la zone ou le bouton "Choisir des fichiers"
if (dropZone)  dropZone.addEventListener('click',   () => fileInput && fileInput.click());
if (dropZone)  dropZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput && fileInput.click(); }
});

const chooseBtn = document.getElementById('choose-files-btn');
if (chooseBtn) {
  chooseBtn.addEventListener('click', e => {
    e.stopPropagation();
    fileInput && fileInput.click();
  });
}

// Drag events
if (dropZone) {
  dropZone.addEventListener('dragover',  onDragOver);
  dropZone.addEventListener('dragleave', onDragLeave);
  dropZone.addEventListener('drop',      onDrop);
}

function onDragOver(e) {
  e.preventDefault();
  dropWrap && dropWrap.classList.add('over');
}

function onDragLeave() {
  dropWrap && dropWrap.classList.remove('over');
}

function onDrop(e) {
  e.preventDefault();
  onDragLeave();
  if (e.dataTransfer && e.dataTransfer.files.length) {
    handleFiles(e.dataTransfer.files);
  }
}

// Input fichier natif
if (fileInput) {
  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length) {
      handleFiles(fileInput.files);
    }
    // Réinitialiser l'input pour permettre de re-sélectionner le même fichier
    fileInput.value = '';
  });
}


/* ════════════════════════════════════════════════════════════
   SECTION 6 — GESTION DES FICHIERS
   ════════════════════════════════════════════════════════════ */

/** @type {Array<{file: File, originalSize: number, converted: Blob|null, outputName: string}>} */
let fileItems = [];

/** Format de sortie sélectionné */
let selectedFormat = 'jpg';

/** Qualité sélectionnée (0–1) */
let selectedQuality = 0.85;

/**
 * Traite une FileList entrante.
 * Valide le quota, la limite de 4 images, et crée les cartes.
 * @param {FileList} fileList
 */
function handleFiles(fileList) {
  if (!fileList || !fileList.length) return;

  // Vérification du quota
  if (quotaToday >= QUOTA_MAX) {
    showToast(t('errQuota'), 'error');
    return;
  }

  // Limite 4 images max
  const total = fileItems.length + fileList.length;
  if (total > 4) {
    showToast(t('errLimit'), 'error');
  }

  // Ajouter seulement ce qui reste de disponible
  const slots     = 4 - fileItems.length;
  const toProcess = Array.from(fileList).slice(0, slots);

  if (!toProcess.length) return;

  // Afficher les cartes
  setEmpty(false);

  toProcess.forEach(file => {
    const item = {
      file,
      originalSize: file.size,
      converted:    null,
      outputName:   '',
    };
    fileItems.push(item);

    const idx = fileItems.length - 1;
    addFileCard(file, idx);
  });

  // Mettre à jour l'estimation
  updateEstimate();
  updateActionBar();
}

/**
 * Crée et insère une carte fichier dans la grille.
 * @param {File} file
 * @param {number} idx - Index dans fileItems
 */
function addFileCard(file, idx) {
  const grid = document.getElementById('files-grid');
  if (!grid) return;

  const isHeic = /\.(heic|heif)$/i.test(file.name);
  const ext    = file.name.split('.').pop().toUpperCase();

  const card = document.createElement('article');
  card.className     = 'file-card';
  card.dataset.idx   = idx;
  card.setAttribute('role', 'listitem');

  card.innerHTML = `
    <div class="file-thumb">
      <div class="thumb-shimmer" id="shimmer-${idx}"></div>
      <div class="thumb-bg" id="thumb-bg-${idx}"></div>
      <div class="thumb-icon" id="thumb-icon-${idx}" style="display:none">
        <svg style="width:28px;height:28px;color:#fff;" fill="none" stroke="currentColor"
             stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round"
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2
               l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01"/>
        </svg>
      </div>
      <span class="thumb-fmt">${ext}</span>
      <button class="thumb-remove" type="button"
              aria-label="Supprimer ${escHtml(file.name)}"
              onclick="removeCard(${idx})">
        <svg fill="none" stroke="currentColor" stroke-width="2.5"
             viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
        </svg>
      </button>
    </div>
    <div class="file-body">
      <div class="file-name" title="${escHtml(file.name)}">${escHtml(file.name)}</div>
      <div class="file-size-row">
        <span class="file-size">${formatBytes(file.size)}</span>
        <span class="savings-badge" id="badge-${idx}">
          <svg class="check-anim" viewBox="0 0 12 12" aria-hidden="true">
            <path class="check-path" d="M2 6l3 3 5-5"/>
          </svg>
          <span class="badge-txt" id="badge-txt-${idx}"></span>
        </span>
      </div>
      <div class="file-prog-track">
        <div class="file-prog-fill" id="prog-${idx}"></div>
      </div>
      <div class="file-status" id="status-${idx}">
        <div class="status-dot"></div>
        <span id="status-txt-${idx}">${t('statusLoading')}</span>
      </div>
    </div>
  `;

  grid.appendChild(card);

  // Générer la miniature si possible
  if (!isHeic) {
    generateThumbnail(file, idx);
  } else {
    // Pour HEIC, afficher icône générique
    const shim  = document.getElementById(`shimmer-${idx}`);
    const icon  = document.getElementById(`thumb-icon-${idx}`);
    const bg    = document.getElementById(`thumb-bg-${idx}`);
    if (shim)  shim.remove();
    if (bg)    bg.style.background = 'linear-gradient(145deg,#0d1118,#1a1f2e)';
    if (icon)  icon.style.display  = 'flex';
    setCardStatus(idx, t('statusLoading'));
  }
}

/**
 * Génère une miniature via FileReader + <img>.
 * @param {File} file
 * @param {number} idx
 */
function generateThumbnail(file, idx) {
  const reader = new FileReader();

  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const shimmer = document.getElementById(`shimmer-${idx}`);
      const bg      = document.getElementById(`thumb-bg-${idx}`);
      if (shimmer) shimmer.remove();
      if (bg) {
        const imgEl = document.createElement('img');
        imgEl.src = e.target.result;
        imgEl.alt = '';
        imgEl.setAttribute('aria-hidden', 'true');
        bg.appendChild(imgEl);
      }
      setCardStatus(idx, t('statusReady'), 'done');
    };
    img.onerror = () => {
      handleThumbnailFallback(idx);
    };
    img.src = e.target.result;
  };

  reader.onerror = () => handleThumbnailFallback(idx);
  reader.readAsDataURL(file);
}

function handleThumbnailFallback(idx) {
  const shimmer = document.getElementById(`shimmer-${idx}`);
  const icon    = document.getElementById(`thumb-icon-${idx}`);
  const bg      = document.getElementById(`thumb-bg-${idx}`);
  if (shimmer) shimmer.remove();
  if (bg)    bg.style.background = 'linear-gradient(145deg,#0d1118,#1a1f2e)';
  if (icon)  icon.style.display  = 'flex';
  setCardStatus(idx, t('statusReady'), 'done');
}

/**
 * Met à jour le statut d'une carte fichier.
 * @param {number} idx
 * @param {string} text
 * @param {'done'|'error'|''} state
 */
function setCardStatus(idx, text, state = '') {
  const statusEl = document.getElementById(`status-${idx}`);
  const txtEl    = document.getElementById(`status-txt-${idx}`);
  if (txtEl)    txtEl.textContent = text;
  if (statusEl) {
    statusEl.className = 'file-status' + (state ? ' ' + state : '');
    const dotEl = statusEl.querySelector('.status-dot');
    if (dotEl && state) dotEl.style.animation = 'none';
  }

  // Finaliser la barre de progression si done
  if (state === 'done') {
    const prog = document.getElementById(`prog-${idx}`);
    if (prog) prog.classList.add('done');
  }
}

/**
 * Supprimer une carte par son index.
 * @param {number} idx
 */
function removeCard(idx) {
  const grid = document.getElementById('files-grid');
  if (grid) {
    const card = grid.querySelector(`[data-idx="${idx}"]`);
    if (card) card.remove();
  }
  // Marquer l'item comme supprimé
  if (fileItems[idx]) fileItems[idx] = null;

  // Vérifier si plus aucun fichier
  const remaining = fileItems.filter(Boolean);
  if (!remaining.length) {
    fileItems = [];
    clearAll();
  } else {
    updateEstimate();
    updateActionBar();
  }
}

/** Vide tout — état vide. */
function clearAll() {
  fileItems = [];
  const grid = document.getElementById('files-grid');
  if (grid) grid.innerHTML = '';
  setEmpty(true);
  if (fileInput) fileInput.value = '';
  updateEstimate();
}

// Wiring bouton "Tout effacer"
const btnClearAll = document.getElementById('btn-clear-all');
if (btnClearAll) btnClearAll.addEventListener('click', clearAll);


/* ════════════════════════════════════════════════════════════
   SECTION 7 — SÉLECTION DU FORMAT
   ════════════════════════════════════════════════════════════ */

const fmtPillsContainer = document.getElementById('fmt-pills');

if (fmtPillsContainer) {
  fmtPillsContainer.addEventListener('click', e => {
    const pill = e.target.closest('.fmt-pill');
    if (!pill) return;

    document.querySelectorAll('.fmt-pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    selectedFormat = pill.getAttribute('data-fmt') || 'jpg';
    updateEstimate();
    updateActionBar();
  });
}


/* ════════════════════════════════════════════════════════════
   SECTION 8 — SLIDER DE QUALITÉ
   ════════════════════════════════════════════════════════════ */

const qSlider = document.getElementById('q-slider');
const qVal    = document.getElementById('q-val');
const qDesc   = document.getElementById('q-desc');

if (qSlider) {
  qSlider.addEventListener('input', () => {
    const val = parseInt(qSlider.value, 10);
    if (qVal) qVal.textContent = val;

    // Mise à jour visuelle de la couleur du slider
    const pct = Math.round((val - 50) / 50 * 100);
    qSlider.style.setProperty('--pct', pct + '%');
    qSlider.setAttribute('aria-valuenow', val);

    // Description qualitative
    if (qDesc) {
      if (val <= 65)      qDesc.textContent = t('qualityDescLow');
      else if (val >= 90) qDesc.textContent = t('qualityDescHigh');
      else                qDesc.textContent = t('qualityDesc');
    }

    selectedQuality = val / 100;
    updateEstimate();
    updateActionBar();
  });
}

/**
 * Calcule et affiche l'estimation d'économie.
 * Basé sur la qualité sélectionnée et la taille originale totale.
 */
function updateEstimate() {
  const activeItems = fileItems.filter(Boolean);
  if (!activeItems.length) {
    setEstimate('—', '—', '—');
    return;
  }

  const totalOriginal = activeItems.reduce((s, item) => s + item.originalSize, 0);

  // Facteur de compression : AVIF est plus efficace, PNG moins
  const formatFactor = {
    jpg:  selectedQuality * 0.65,
    webp: selectedQuality * 0.55,
    avif: selectedQuality * 0.45,
    png:  selectedQuality * 0.85,
  }[selectedFormat] ?? selectedQuality * 0.6;

  const totalEstimated = Math.round(totalOriginal * formatFactor);
  const savedPct       = Math.round((1 - formatFactor) * 100);

  setEstimate(
    formatBytes(totalOriginal),
    formatBytes(totalEstimated),
    `${savedPct > 0 ? '−' : '+'}${Math.abs(savedPct)}%`
  );
}

function setEstimate(before, after, badge) {
  const befEl   = document.getElementById('est-bef');
  const aftEl   = document.getElementById('est-aft');
  const badgeEl = document.getElementById('est-badge');
  if (befEl)   befEl.textContent   = before;
  if (aftEl)   aftEl.textContent   = after;
  if (badgeEl) badgeEl.textContent = badge;
}

/** Met à jour la barre d'action (compteur + sous-titre). */
function updateActionBar() {
  const activeCount = fileItems.filter(Boolean).length;
  const countEl     = document.getElementById('act-count');
  const subEl       = document.getElementById('act-sub');

  if (countEl) countEl.textContent = activeCount;

  if (subEl) {
    const aftEl = document.getElementById('est-aft');
    const size  = aftEl ? aftEl.textContent : '—';
    subEl.textContent = t('actionSub')
      .replace('{format}',  selectedFormat.toUpperCase())
      .replace('{quality}', Math.round(selectedQuality * 100))
      .replace('{size}',    size);
  }
}


/* ════════════════════════════════════════════════════════════
   SECTION 9 — CONVERSION & COMPRESSION
   Utilise heic2any (HEIC) + browser-image-compression
   ════════════════════════════════════════════════════════════ */

const btnConvert = document.getElementById('btn-convert');
if (btnConvert) btnConvert.addEventListener('click', convertAll);

/**
 * Lance la conversion de toutes les images chargées.
 */
async function convertAll() {
  const active = fileItems
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item !== null);

  if (!active.length) {
    showToast(t('errNoFiles'), 'error');
    return;
  }

  // Vérifier quota
  if (quotaToday + active.length > QUOTA_MAX) {
    showToast(t('errQuota'), 'error');
    return;
  }

  // Désactiver le bouton pendant la conversion
  btnConvert.disabled = true;
  btnConvert.style.opacity = '0.7';

  runProgressBar(active.length * 900);

  let successCount = 0;

  for (const { item, idx } of active) {
    try {
      setCardStatus(idx, t('statusLoading'));

      let blob = item.file;
      const isHeic = /\.(heic|heif)$/i.test(item.file.name);

      /* ── Étape 1 : Conversion HEIC ── */
      if (isHeic) {
        setCardStatus(idx, t('statusConverting'));
        try {
          if (typeof heic2any === 'undefined') throw new Error('heic2any not loaded');
          blob = await heic2any({
            blob: item.file,
            toType: 'image/jpeg',
            quality: 0.92,
          });
          // heic2any peut retourner un tableau
          if (Array.isArray(blob)) blob = blob[0];
        } catch (heicErr) {
          console.warn('HEIC conversion error:', heicErr);
          setCardStatus(idx, t('errHeic'), 'error');
          showToast(`${t('errHeic')}: ${item.file.name}`, 'error');
          continue;
        }
      }

      /* ── Étape 2 : Compression ── */
      setCardStatus(idx, t('statusProcessing'));

      const mimeType = getMimeType(selectedFormat, blob.type);

      let compressedBlob;
      try {
        if (typeof imageCompression === 'undefined') {
          // Fallback : canvas natif
          compressedBlob = await compressViaCanvas(blob, mimeType, selectedQuality);
        } else {
          const opts = {
            maxSizeMB: 10,
            useWebWorker: true,
            fileType: mimeType,
            initialQuality: selectedQuality,
          };

          if (selectedFormat === 'avif') {
            // AVIF peut ne pas être supporté
            const supported = await checkAvifSupport();
            if (!supported) {
              opts.fileType = 'image/webp';
              showToast(t('errAVIFFallback'), 'info');
            }
          }

          const inputFile = new File([blob], `image.${selectedFormat}`, { type: mimeType });
          compressedBlob  = await imageCompression(inputFile, opts);
        }
      } catch (compErr) {
        console.warn('Compression error, trying canvas fallback:', compErr);
        compressedBlob = await compressViaCanvas(blob, mimeType, selectedQuality);
      }

      /* ── Étape 3 : Stocker + afficher résultat ── */
      const savedPct = Math.round((1 - compressedBlob.size / item.originalSize) * 100);
      item.converted = compressedBlob;

      // Générer le nom de sortie
      const baseName     = item.file.name.replace(/\.[^.]+$/, '');
      item.outputName    = `${baseName}_safepixelfix.${selectedFormat}`;

      // Afficher la miniature du résultat
      updateThumbnailAfterConversion(compressedBlob, idx);

      // Badge économies
      showSavingsBadge(idx, savedPct);
      setCardStatus(idx, t('statusReady'), 'done');
      successCount++;

    } catch (err) {
      console.error(`Error processing ${item.file.name}:`, err);
      setCardStatus(idx, `${t('errProcess')} ${item.file.name}`, 'error');
      showToast(`${t('errProcess')} ${item.file.name}`, 'error');
    }
  }

  // Incrémenter quota
  incrementQuota(successCount);

  btnConvert.disabled    = false;
  btnConvert.style.opacity = '';

  if (successCount > 0) {
    showToast(t('successDone'), 'success');
  }
}

/**
 * Met à jour la miniature après conversion.
 * @param {Blob} blob
 * @param {number} idx
 */
function updateThumbnailAfterConversion(blob, idx) {
  const bg = document.getElementById(`thumb-bg-${idx}`);
  if (!bg) return;

  const url = URL.createObjectURL(blob);
  // Supprimer ancien contenu
  bg.innerHTML = '';
  const img = document.createElement('img');
  img.src = url;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.onload = () => URL.revokeObjectURL(url);
  bg.appendChild(img);

  // Cacher l'icône générique si présente
  const icon = document.getElementById(`thumb-icon-${idx}`);
  if (icon) icon.style.display = 'none';
}

/**
 * Affiche le badge d'économie avec animation.
 * @param {number} idx
 * @param {number} pct - Pourcentage économisé
 */
function showSavingsBadge(idx, pct) {
  const badge = document.getElementById(`badge-${idx}`);
  const txt   = document.getElementById(`badge-txt-${idx}`);
  if (!badge || !txt) return;

  const label = pct > 0 ? `−${pct}%` : (pct === 0 ? '~0%' : `+${Math.abs(pct)}%`);
  txt.textContent = label;

  // Délai pour déclencher la transition CSS
  requestAnimationFrame(() => {
    requestAnimationFrame(() => badge.classList.add('show'));
  });
}

/**
 * Compression via Canvas natif (fallback si browser-image-compression absent).
 * @param {Blob} blob
 * @param {string} mimeType
 * @param {number} quality
 * @returns {Promise<Blob>}
 */
function compressViaCanvas(blob, mimeType, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width  = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      canvas.toBlob(result => {
        if (result) resolve(result);
        else reject(new Error('Canvas toBlob returned null'));
      }, mimeType, quality);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };

    img.src = url;
  });
}

/**
 * Retourne le MIME type correspondant au format sélectionné.
 * @param {string} fmt
 * @param {string} fallback
 * @returns {string}
 */
function getMimeType(fmt, fallback = 'image/jpeg') {
  const map = {
    jpg:  'image/jpeg',
    jpeg: 'image/jpeg',
    png:  'image/png',
    webp: 'image/webp',
    avif: 'image/avif',
  };
  return map[fmt.toLowerCase()] || fallback;
}

/**
 * Vérifie si le navigateur supporte le format AVIF.
 * @returns {Promise<boolean>}
 */
function checkAvifSupport() {
  return new Promise(resolve => {
    const img = new Image();
    img.onload  = () => resolve(true);
    img.onerror = () => resolve(false);
    // Petit pixel AVIF en base64
    img.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAABcAAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAMAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAAB9tZGF0EgAKBzgA';
  });
}


/* ════════════════════════════════════════════════════════════
   SECTION 10 — TÉLÉCHARGEMENT ZIP
   Utilise JSZip
   ════════════════════════════════════════════════════════════ */

const btnZip = document.getElementById('btn-zip');
if (btnZip) btnZip.addEventListener('click', downloadZip);

/**
 * Génère et télécharge un ZIP de toutes les images converties.
 */
async function downloadZip() {
  const converted = fileItems.filter(item => item && item.converted);

  if (!converted.length) {
    showToast(t('zipEmpty'), 'error');
    return;
  }

  // Si JSZip n'est pas chargé, téléchargement individuel
  if (typeof JSZip === 'undefined') {
    converted.forEach(item => downloadBlob(item.converted, item.outputName));
    showToast(t('successZip'), 'success');
    return;
  }

  runProgressBar(800);

  const zip = new JSZip();
  converted.forEach(item => {
    zip.file(item.outputName, item.converted);
  });

  try {
    const content = await zip.generateAsync({ type: 'blob' });
    downloadBlob(content, `SafePixelFix_${Date.now()}.zip`);
    showToast(t('successZip'), 'success');
  } catch (err) {
    console.error('ZIP error:', err);
    // Fallback individuel
    converted.forEach(item => downloadBlob(item.converted, item.outputName));
  }
}

/**
 * Déclenche le téléchargement d'un Blob.
 * @param {Blob} blob
 * @param {string} filename
 */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


/* ════════════════════════════════════════════════════════════
   SECTION 11 — BARRE DE PROGRESSION GLOBALE
   ════════════════════════════════════════════════════════════ */

let progressTimer = null;

/**
 * Anime la barre de progression en haut de page.
 * @param {number} durationMs
 */
function runProgressBar(durationMs) {
  const bar = document.getElementById('top-bar');
  if (!bar) return;

  // Réinitialiser
  clearTimeout(progressTimer);
  bar.style.width   = '0%';
  bar.style.opacity = '1';
  bar.classList.remove('done', 'fade-out');
  bar.classList.add('visible', 'running');

  let pct = 0;
  const step = setInterval(() => {
    pct += Math.random() * 10;
    if (pct >= 88) { pct = 88; clearInterval(step); }
    bar.style.width = pct + '%';
  }, 200);

  progressTimer = setTimeout(() => {
    clearInterval(step);
    bar.classList.add('done');
    bar.style.width = '100%';

    setTimeout(() => {
      bar.classList.add('fade-out');
      setTimeout(() => {
        bar.style.width   = '0%';
        bar.classList.remove('visible', 'running', 'done', 'fade-out');
      }, 600);
    }, 400);
  }, durationMs);
}


/* ════════════════════════════════════════════════════════════
   SECTION 12 — NOTIFICATIONS TOAST
   ════════════════════════════════════════════════════════════ */

/**
 * Affiche une notification toast.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 * @param {number} duration - ms (défaut 3500)
 */
function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className   = `toast ${type}`;
  toast.textContent = message;
  toast.setAttribute('role', 'alert');

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hiding');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  }, duration);
}


/* ════════════════════════════════════════════════════════════
   SECTION 13 — TEST HORS LIGNE
   ════════════════════════════════════════════════════════════ */

const btnTestOffline = document.getElementById('btn-test-offline');
if (btnTestOffline) {
  btnTestOffline.addEventListener('click', e => {
    e.stopPropagation();
    testOffline();
  });
}

function testOffline() {
  const isControlled = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  const msg = isControlled ? t('offlineOk') : t('offlineHint');
  const type = isControlled ? 'success' : 'info';
  showToast(msg, type, 4000);
}


/* ════════════════════════════════════════════════════════════
   SECTION 14 — PREMIUM (placeholder)
   ════════════════════════════════════════════════════════════ */

const btnPremium = document.getElementById('btn-premium');
if (btnPremium) {
  btnPremium.addEventListener('click', () => showToast(t('premComing'), 'info', 4000));
}


/* ════════════════════════════════════════════════════════════
   SECTION 15 — PARTAGE (Web Share API)
   ════════════════════════════════════════════════════════════ */

const btnShare = document.getElementById('btn-share');
if (btnShare) {
  btnShare.addEventListener('click', async e => {
    e.preventDefault();
    const shareData = {
      title: 'SafePixelFix',
      text:  t('shareText'),
      url:   window.location.href,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        if (err.name !== 'AbortError') console.warn('Share failed:', err);
      }
    } else {
      // Fallback : copier dans le presse-papiers
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('✅ URL copiée !', 'success');
      } catch (_) {
        showToast('Partagez : ' + window.location.href, 'info', 5000);
      }
    }
  });
}


/* ════════════════════════════════════════════════════════════
   SECTION 16 — COMPTEUR ANIMÉ (Hero)
   ════════════════════════════════════════════════════════════ */

/**
 * Anime un compteur numérique vers une valeur cible.
 * @param {HTMLElement} el
 * @param {number} target
 * @param {number} duration - ms
 */
function animateCounter(el, target, duration = 1800) {
  if (!el) return;
  const start = performance.now();
  const from  = parseInt(el.textContent.replace(/\D/g, ''), 10) || 0;

  (function tick(now) {
    const progress = Math.min((now - start) / duration, 1);
    // Courbe ease-out cubique
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = Math.round(from + (target - from) * eased);
    el.textContent = value.toLocaleString(currentLang);
    if (progress < 1) requestAnimationFrame(tick);
  })(start);
}


/* ════════════════════════════════════════════════════════════
   SECTION 17 — ENREGISTREMENT SERVICE WORKER (PWA)
   ════════════════════════════════════════════════════════════ */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      console.info('[SafePixelFix] SW enregistré :', reg.scope);
    } catch (err) {
      console.warn('[SafePixelFix] SW échec :', err);
    }
  });
}


/* ════════════════════════════════════════════════════════════
   SECTION 18 — UTILITAIRES
   ════════════════════════════════════════════════════════════ */

/**
 * Formate une taille en octets en unité lisible.
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (bytes === 0 || isNaN(bytes)) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go'];
  const i     = Math.floor(Math.log(bytes) / Math.log(1024));
  const val   = (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0);
  return `${val} ${units[i]}`;
}

/**
 * Échappe les caractères HTML spéciaux (XSS prevention).
 * @param {string} str
 * @returns {string}
 */
function escHtml(str) {
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#x27;');
}


/* ════════════════════════════════════════════════════════════
   SECTION 19 — INITIALISATION
   DOMContentLoaded : tout est wired ici
   ════════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {

  /* ── 1. Détecter la langue ── */
  let detectedLang = 'fr';
  try {
    const savedLang = localStorage.getItem('spf_lang');
    const urlLang   = new URLSearchParams(location.search).get('lang');
    const navLang   = (navigator.language || 'fr').slice(0, 2).toLowerCase();
    const supported = Object.keys(window.I18N || {});

    detectedLang = urlLang && supported.includes(urlLang) ? urlLang
      : savedLang && supported.includes(savedLang) ? savedLang
      : supported.includes(navLang) ? navLang
      : 'fr';
  } catch (_) {}

  setLang(detectedLang);

  /* ── 2. Quota ── */
  loadQuota();
  updateQuotaDisplay();

  /* ── 3. Compteur animé ── */
  setTimeout(() => {
    animateCounter(document.getElementById('ctr-users'), 12847, 2000);
  }, 600);

  /* ── 4. Service Worker ── */
  registerServiceWorker();

  /* ── 5. Prévenir quitter si fichiers chargés ── */
  window.addEventListener('beforeunload', e => {
    if (hasFiles) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ── 6. Body commence en état vide ── */
  setEmpty(true);

  console.info('[SafePixelFix v1.1] Initialisé. Langue :', detectedLang);
});
