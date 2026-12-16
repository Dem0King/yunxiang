// 云祥家具城 商家管理后台核心逻辑（30秒极速上新 / 海报中心 / 品牌与门店设置 / 线上与草稿双模式）
(function (global) {
  'use strict';

  var YX = global.YX;
  var esc = YX.escapeHtml;

  var state = {
    authed: false,
    siteData: YX.normalizeSiteData({}),
    gallery: [],
    currentView: 'products',
    search: '',
    filterCat: 'all',
    filterSub: 'all',
    filterStatus: 'all',
    selectedIds: {},
    editingProductId: null,
    draftImages: [],
    draftImageMeta: {},
    draftVariants: [],
    draftSleepTags: [],
    draftPriceMode: 'consult',
    editingBrandId: null,
    posterType: 'store',
    collageIds: [],
    batchMode: 'single',
    batchItems: [],
    editingHotspotIdx: -1,
    draftHotspots: [],
    pendingIntent: null,
    lastPairCode: '',
    lastPairUrl: '',
    unusedFiles: []
  };

  function resolveThumb(src) {
    var s = YX.resolveImageUrl(src);
    var fb = YX.getFallbackRawUrl(s);
    return { primary: s, fallback: fb };
  }

  function imgHtml(src, alt, cls) {
    var info = resolveThumb(src);
    if (!info.primary) return '<div class="' + (cls || 'prod-thumb') + '" style="display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--text-muted)">无图</div>';
    var onErr = info.fallback ? 'this.onerror=null;this.src=\'' + esc(info.fallback) + '\'' : 'this.style.display=\'none\'';
    return '<img class="' + (cls || 'prod-thumb') + '" src="' + esc(info.primary) + '" alt="' + esc(alt) + '" onerror="' + onErr + '">';
  }

  // ── 登录与鉴权（支持自定义密码与加密配对码） ──
  async function verifyAndEnter(mode) {
    var pwd = document.getElementById('loginPassword').value.trim();
    var tokenInput = document.getElementById('loginToken').value.trim();
    var pairEl = document.getElementById('loginPairCode');
    var pairInput = pairEl ? pairEl.value.trim() : '';
    var errEl = document.getElementById('loginError');
    errEl.style.display = 'none';

    if (!pwd) {
      showLoginErr('请输入管理密码');
      return;
    }

    var tokenCandidate = tokenInput || YX.Storage.getToken();
    var latestData = await YX.Storage.loadSiteData({
      useApi: Boolean(tokenCandidate),
      preferDraft: YX.Storage.hasPendingDraft()
    });
    var expectedSha = YX.Storage.getEffectivePwdSha(latestData);
    var hash = await YX.Storage.sha256hex(pwd);
    if (hash !== expectedSha) {
      showLoginErr('管理密码错误，请重新输入');
      return;
    }

    if (mode === 'github') {
      var token = tokenCandidate;
      if (!token && pairInput) {
        try {
          token = await YX.Storage.decryptPairingCode(pairInput, pwd);
        } catch (err) {
          showLoginErr(err.message || '配对密文无效，请确认配对码完整且与管理密码一致');
          return;
        }
      }
      if (!token) {
        document.getElementById('tokenFieldGroup').hidden = false;
        showLoginErr('首次连接 GitHub 线上同步请填入令牌或粘贴配对密文，也可点下方进入本地草稿模式');
        return;
      }
      if (!token.startsWith('ghp_') && !token.startsWith('github_pat_')) {
        showLoginErr('令牌格式不正确，通常以 ghp_ 或 github_pat_ 开头');
        return;
      }
      YX.Storage.setToken(token);
      YX.Storage.setWorkMode('github');
    } else {
      YX.Storage.setWorkMode('draft');
    }

    sessionStorage.setItem('yx_admin_authed', '1');
    enterWorkspace();
  }

  function showLoginErr(msg) {
    var el = document.getElementById('loginError');
    el.textContent = msg;
    el.style.display = 'block';
  }

  async function enterWorkspace() {
    state.authed = true;
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('adminShell').classList.add('active');
    await reloadAllData();
    applyPendingIntent();
  }

  function applyPendingIntent() {
    if (!state.pendingIntent) return;
    var intent = state.pendingIntent;
    state.pendingIntent = null;
    if (global.history && global.history.replaceState) {
      global.history.replaceState(null, '', global.location.pathname);
    }
    if (intent.category && YX.CATEGORIES[intent.category]) {
      state.filterCat = intent.category;
      state.filterSub = intent.sub || 'all';
      switchView('products');
      renderAdminCategoryBar();
      renderProductTable();
    }
    if (intent.action === 'batch') {
      openBatchPhotoModal();
    } else if (intent.action === 'add') {
      openProductDrawer(null, null, {
        category: intent.category || state.filterCat,
        sub: intent.sub || state.filterSub
      });
    }
  }

  async function reloadAllData() {
    var mode = YX.Storage.getWorkMode();
    var isDraft = mode === 'draft' || YX.Storage.hasPendingDraft();
    var res = await Promise.all([
      YX.Storage.loadSiteData({ useApi: mode === 'github', preferDraft: isDraft }),
      YX.Storage.loadGalleryData({ useApi: mode === 'github', preferDraft: isDraft })
    ]);
    state.siteData = res[0];
    state.gallery = res[1];
    renderStatusBar();
    renderAllViews();
  }

  function renderStatusBar() {
    var mode = YX.Storage.getWorkMode();
    var hasToken = Boolean(YX.Storage.getToken());
    var hasDraft = YX.Storage.hasPendingDraft();
    var dot = document.getElementById('modeDot');
    var label = document.getElementById('modeLabel');
    var syncBtn = document.getElementById('syncDraftBtn');

    if (mode === 'github' && hasToken) {
      dot.className = 'mode-dot online';
      label.textContent = '已连接 GitHub 线上仓库（修改实时同步上线）';
    } else {
      dot.className = 'mode-dot';
      label.textContent = '本地草稿模式（改动保存在当前浏览器，可随时同步到 GitHub）';
    }
    syncBtn.style.display = (hasDraft || mode === 'draft') ? 'inline-flex' : 'none';
  }

  function renderAllViews() {
    renderKpis();
    renderAdminCategoryBar();
    renderProductTable();
    renderGalleryAdmin();
    renderBrandsAdmin();
    renderStoreSettingsForm();
    renderPosterSelectors();
    if (state.currentView === 'posters') renderActivePoster();
  }

  function switchView(view) {
    state.currentView = view;
    document.querySelectorAll('[data-view]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    ['products', 'posters', 'gallery', 'settings'].forEach(function (v) {
      var el = document.getElementById('view-' + v);
      if (el) el.style.display = v === view ? 'block' : 'none';
    });
    if (view === 'posters') renderActivePoster();
  }

  // ── 视图1：商品管理 ──
  function renderKpis() {
    var prods = state.siteData.products || [];
    var onCount = prods.filter(function (p) { return p.status !== 'off'; }).length;
    var offCount = prods.length - onCount;
    document.getElementById('kpiTotal').textContent = String(prods.length);
    document.getElementById('kpiOn').textContent = String(onCount);
    document.getElementById('kpiOff').textContent = String(offCount);
    document.getElementById('kpiGallery').textContent = String(state.gallery.length);
  }

  function renderAdminCategoryBar() {
    var counts = { all: 0 };
    Object.keys(YX.CATEGORIES).forEach(function (k) { counts[k] = 0; });
    (state.siteData.products || []).forEach(function (p) {
      counts.all++;
      if (counts[p.category] !== undefined) counts[p.category]++;
    });

    var pillsWrap = document.getElementById('adminCatPills');
    var keys = ['all'].concat(Object.keys(YX.CATEGORIES));
    pillsWrap.innerHTML = keys.map(function (k) {
      var name = k === 'all' ? '全部商品' : YX.CATEGORIES[k].name;
      var active = state.filterCat === k ? ' active' : '';
      return '<button type="button" class="cat-pill' + active + '" data-admin-cat="' + esc(k) + '">' + esc(name) + ' (' + (counts[k] || 0) + ')</button>';
    }).join('');

    var subWrap = document.getElementById('adminSubPills');
    var cat = YX.CATEGORIES[state.filterCat];
    if (!cat || !cat.subs || cat.subs.length === 0) {
      subWrap.hidden = true;
      subWrap.innerHTML = '';
    } else {
      subWrap.hidden = false;
      var subs = [{ id: 'all', name: '全部' + cat.name }].concat(cat.subs);
      subWrap.innerHTML = subs.map(function (s) {
        var active = state.filterSub === s.id ? ' active' : '';
        return '<button type="button" class="sub-pill' + active + '" data-admin-sub="' + esc(s.id) + '">' + esc(s.name) + '</button>';
      }).join('');
    }

    var singleBtn = document.getElementById('catAddSingleBtn');
    var batchBtn = document.getElementById('catBatchPhotoBtn');
    if (state.filterCat !== 'all' && cat) {
      singleBtn.textContent = '+ 添加「' + cat.name + '」商品';
      batchBtn.textContent = '批量拍图直传「' + cat.name + '」';
    } else {
      singleBtn.textContent = '+ 极速上新';
      batchBtn.textContent = '批量拍图建款';
    }
  }

  function getFilteredProducts() {
    var q = state.search.trim().toLowerCase();
    return state.siteData.products.filter(function (p) {
      if (state.filterCat !== 'all' && p.category !== state.filterCat) return false;
      if (state.filterCat !== 'all' && state.filterSub !== 'all' && p.sub !== state.filterSub) return false;
      if (state.filterStatus === 'on' && p.status === 'off') return false;
      if (state.filterStatus === 'off' && p.status !== 'off') return false;
      if (q) {
        var hay = [p.name, p.brand, p.model, p.tag, p.desc].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderProductTable() {
    var tbody = document.getElementById('productsTbody');
    var items = getFilteredProducts();
    updateBatchBar();

    if (items.length === 0) {
      var catName = state.filterCat !== 'all' ? YX.getCategoryName(state.filterCat) : '当前筛选';
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--text-secondary)">' +
        '<div style="margin-bottom:12px">「' + esc(catName) + '」下暂无商品</div>' +
        '<div style="display:inline-flex;gap:10px;flex-wrap:wrap;justify-content:center">' +
          '<button type="button" class="btn btn-primary btn-sm" id="emptyBatchBtn">批量拍图直传「' + esc(catName) + '」</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="emptyAddBtn">+ 单款详细录入</button>' +
        '</div>' +
      '</td></tr>';
      return;
    }

    tbody.innerHTML = items.map(function (p) {
      var isOn = p.status !== 'off';
      var catText = YX.getCategoryName(p.category) + (p.sub ? ' / ' + YX.getSubName(p.category, p.sub) : '');
      var checked = state.selectedIds[p.id] ? ' checked' : '';
      return '<tr draggable="true" data-id="' + esc(p.id) + '" class="' + (isOn ? '' : 'is-off') + '">' +
        '<td><div style="display:flex;align-items:center;gap:8px">' +
          '<input type="checkbox" class="row-check" data-check-id="' + esc(p.id) + '"' + checked + ' aria-label="选中">' +
          '<span class="drag-grip" title="拖拽调整顺序">⠿</span>' +
        '</div></td>' +
        '<td><div class="prod-cell">' +
          imgHtml(p.image, p.name, 'prod-thumb') +
          '<div>' +
            '<div class="prod-name">' + esc(p.name) + (p.tag ? ' <span style="font-size:12px;color:var(--brand-accent)">[' + esc(p.tag) + ']</span>' : '') + '</div>' +
            '<div class="prod-submeta">' + esc(p.brand) + (p.model ? ' · ' + esc(p.model) : '') + ' · ' + esc(YX.formatPrice(p)) + '</div>' +
          '</div>' +
        '</div></td>' +
        '<td>' + esc(catText) + '</td>' +
        '<td><span class="status-cell ' + (isOn ? 'on' : 'off') + '">' + (isOn ? '在售' : '已下架') + '</span></td>' +
        '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-outline btn-sm" data-move-dir="up" data-id="' + esc(p.id) + '" title="上移">↑</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-move-dir="down" data-id="' + esc(p.id) + '" title="下移">↓</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-edit-id="' + esc(p.id) + '">编辑</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-toggle-id="' + esc(p.id) + '">' + (isOn ? '下架' : '上架') + '</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-clone-id="' + esc(p.id) + '">复制</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-poster-id="' + esc(p.id) + '">价签</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-del-id="' + esc(p.id) + '">删除</button>' +
        '</div></td>' +
      '</tr>';
    }).join('');

    initRowDragDrop();
  }

  function updateBatchBar() {
    var count = Object.keys(state.selectedIds).filter(function (id) { return state.selectedIds[id]; }).length;
    var bar = document.getElementById('batchBar');
    bar.classList.toggle('active', count > 0);
    document.getElementById('batchCount').textContent = '已选 ' + count + ' 款商品';
  }

  function initRowDragDrop() {
    var tbody = document.getElementById('productsTbody');
    var draggingId = null;

    tbody.querySelectorAll('tr[data-id]').forEach(function (tr) {
      tr.addEventListener('dragstart', function (e) {
        draggingId = tr.dataset.id;
        tr.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      tr.addEventListener('dragend', function () {
        tr.classList.remove('dragging');
        draggingId = null;
      });
      tr.addEventListener('dragover', function (e) {
        e.preventDefault();
        if (!draggingId || draggingId === tr.dataset.id) return;
        var rect = tr.getBoundingClientRect();
        var srcRow = tbody.querySelector('tr[data-id="' + draggingId + '"]');
        if (!srcRow) return;
        if (e.clientY < rect.top + rect.height / 2) {
          tbody.insertBefore(srcRow, tr);
        } else {
          tbody.insertBefore(srcRow, tr.nextSibling);
        }
      });
      tr.addEventListener('drop', async function (e) {
        e.preventDefault();
        var orderIds = Array.from(tbody.querySelectorAll('tr[data-id]')).map(function (r) { return r.dataset.id; });
        var map = {};
        state.siteData.products.forEach(function (p) { map[p.id] = p; });
        var reordered = orderIds.map(function (id) { return map[id]; }).filter(Boolean);
        // 保留未在当前筛选视图中的商品
        state.siteData.products.forEach(function (p) {
          if (orderIds.indexOf(p.id) === -1) reordered.push(p);
        });
        state.siteData.products = reordered;
        await persistSiteData('调整商品展示排序');
        renderProductTable();
      });
    });
  }

  async function persistSiteData(commitMsg) {
    try {
      var res = await YX.Storage.saveSiteData(state.siteData, commitMsg);
      state.siteData = res.data;
      renderStatusBar();
      renderKpis();
      renderAdminCategoryBar();
      renderPosterSelectors();
      YX.showToast(res.mode === 'github' ? '已保存并同步至线上' : '已保存到本地草稿', 'success');
    } catch (e) {
      YX.showToast(e.message, 'error');
    }
  }

  // ── 极速发布 / 编辑商品抽屉 ──
  function openProductDrawer(productId, cloneFromId, preset) {
    var base = null;
    var lookupId = productId || cloneFromId;
    if (lookupId) {
      base = state.siteData.products.find(function (p) { return p.id === lookupId; });
    }

    var defaultCat = (preset && preset.category && preset.category !== 'all')
      ? preset.category
      : (state.filterCat !== 'all' ? state.filterCat : 'sofa');
    var defaultSub = (preset && preset.sub && preset.sub !== 'all')
      ? preset.sub
      : (state.filterCat !== 'all' && state.filterSub !== 'all' ? state.filterSub : '');

    state.editingProductId = productId || null;
    document.getElementById('drawerTitle').textContent = productId
      ? '编辑商品'
      : (cloneFromId ? '复制并发布相似新款' : ('添加到「' + YX.getCategoryName(defaultCat) + '」'));

    var p = base ? YX.normalizeProduct(base, 0) : YX.normalizeProduct({
      id: '',
      brand: '喜临门',
      name: '',
      category: defaultCat,
      sub: defaultSub,
      priceMode: 'consult',
      inStock: true,
      status: 'on',
      images: (preset && Array.isArray(preset.images)) ? preset.images : []
    }, 0);

    if (cloneFromId && !productId) {
      p.id = '';
      p.name = p.name + '（新款）';
    }

    state.draftImages = (p.images && p.images.length) ? p.images.slice() : (p.image ? [p.image] : []);
    state.draftImageMeta = p.imageMeta && typeof p.imageMeta === 'object' ? JSON.parse(JSON.stringify(p.imageMeta)) : {};
    state.draftVariants = Array.isArray(p.variants) ? p.variants.map(function (v) { return Object.assign({}, v); }) : [];
    state.draftSleepTags = Array.isArray(p.sleepTags) ? p.sleepTags.slice() : [];
    state.draftPriceMode = p.priceMode || 'consult';

    document.getElementById('fName').value = p.name;
    document.getElementById('fBrand').value = p.brand;
    document.getElementById('fModel').value = p.model || '';
    document.getElementById('fTag').value = p.tag || '';
    var availSel = document.getElementById('fAvailability');
    if (availSel) availSel.value = p.availability || 'pending';
    document.getElementById('fPrice').value = p.price || '';
    document.getElementById('fPriceUnit').value = p.priceUnit || '';
    document.getElementById('fSize').value = (p.specs && p.specs.size) || '';
    document.getElementById('fMaterial').value = (p.specs && p.specs.material) || '';
    document.getElementById('fColor').value = (p.specs && p.specs.color) || '';
    document.getElementById('fWarranty').value = (p.specs && p.specs.warranty) || '';
    document.getElementById('fDesc').value = p.desc || '';
    var usdzEl = document.getElementById('fArUsdz');
    var glbEl = document.getElementById('fArGlb');
    if (usdzEl) usdzEl.value = p.arUsdz || '';
    if (glbEl) glbEl.value = p.arGlb || '';
    document.getElementById('uploadStat').textContent = '';

    // 填充品类下拉
    var catSel = document.getElementById('fCategory');
    catSel.innerHTML = Object.keys(YX.CATEGORIES).map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(YX.CATEGORIES[k].name) + '</option>';
    }).join('');
    catSel.value = p.category;
    syncFormSubAndSizePresets(p.sub);
    renderSleepTagsField();
    syncFormBrandPicks();
    syncPriceModeUI();
    renderDraftThumbs();
    renderVariantsEditor();
    updateLivePreview();

    document.getElementById('productDrawer').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeProductDrawer() {
    document.getElementById('productDrawer').classList.remove('active');
    document.body.style.overflow = '';
  }

  function syncFormSubAndSizePresets(selectedSub) {
    var catId = document.getElementById('fCategory').value;
    var cat = YX.CATEGORIES[catId];
    var subSel = document.getElementById('fSub');
    if (cat && cat.subs) {
      subSel.innerHTML = '<option value="">默认 / 不细分</option>' +
        cat.subs.map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
        }).join('');
      subSel.value = selectedSub || '';
    }

    var sizePicks = document.getElementById('sizeQuickPicks');
    var presets = (cat && cat.sizePresets) || [];
    sizePicks.innerHTML = presets.map(function (sz) {
      return '<button type="button" class="pick-opt" data-fill-target="fSize" data-fill-val="' + esc(sz) + '">' + esc(sz) + '</button>';
    }).join('');

    var sleepField = document.getElementById('sleepTagsField');
    if (sleepField) sleepField.hidden = (catId !== 'mattress');
  }

  function renderSleepTagsField() {
    var grid = document.getElementById('sleepTagsGrid');
    var wrap = document.getElementById('sleepTagsField');
    if (!grid || !wrap) return;
    var catId = document.getElementById('fCategory').value;
    wrap.hidden = (catId !== 'mattress');
    grid.innerHTML = (YX.SLEEP_TAG_OPTIONS || []).map(function (opt) {
      var chk = state.draftSleepTags.indexOf(opt.id) !== -1 ? ' checked' : '';
      return '<label class="sleep-tag-opt">' +
        '<input type="checkbox" data-sleep-tag="' + esc(opt.id) + '"' + chk + '>' +
        '<span>' + esc(opt.label) + '</span>' +
      '</label>';
    }).join('');
  }

  function syncFormBrandPicks() {
    var brandsMap = {};
    YX.PRESET_BRANDS.forEach(function (b) { brandsMap[b] = true; });
    (state.siteData.brands || []).forEach(function (b) { if (b.name) brandsMap[b.name] = true; });
    document.getElementById('brandQuickPicks').innerHTML = Object.keys(brandsMap).map(function (b) {
      return '<button type="button" class="pick-opt" data-fill-target="fBrand" data-fill-val="' + esc(b) + '">' + esc(b) + '</button>';
    }).join('');
  }

  function syncPriceModeUI() {
    document.querySelectorAll('#priceModeSeg button').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.priceMode === state.draftPriceMode);
    });
    var priceRow = document.getElementById('priceInputsRow');
    priceRow.style.display = state.draftPriceMode === 'consult' ? 'none' : 'grid';
  }

  function renderDraftThumbs() {
    var wrap = document.getElementById('draftThumbGrid');
    if (state.draftImages.length === 0) {
      wrap.innerHTML = '';
      renderVariantsEditor();
      return;
    }
    wrap.innerHTML = state.draftImages.map(function (url, idx) {
      var meta = state.draftImageMeta[url] || {};
      var roleVal = meta.role || 'cover';
      return '<div class="thumb-item">' +
        imgHtml(url, '商品图' + (idx + 1), '') +
        '<select data-thumb-role="' + idx + '" style="width:100%;font-size:11px;padding:3px 4px;border:none;border-top:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--text-primary)">' +
          '<option value="cover"' + (roleVal === 'cover' ? ' selected' : '') + '>实拍(满幅)</option>' +
          '<option value="poster"' + (roleVal === 'poster' ? ' selected' : '') + '>海报(完整)</option>' +
          '<option value="detail"' + (roleVal === 'detail' ? ' selected' : '') + '>细节(完整)</option>' +
        '</select>' +
        '<div class="thumb-controls">' +
          '<button type="button" class="cover-btn" data-thumb-cover="' + idx + '">' + (idx === 0 ? '封面' : '设封面') + '</button>' +
          '<div>' +
            '<button type="button" data-thumb-left="' + idx + '">←</button> ' +
            '<button type="button" data-thumb-del="' + idx + '">删</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
    renderVariantsEditor();
  }

  function collectDrawerProduct() {
    var name = document.getElementById('fName').value.trim();
    var brand = document.getElementById('fBrand').value.trim() || '云祥严选';
    var model = document.getElementById('fModel').value.trim();
    var category = document.getElementById('fCategory').value;
    var sub = document.getElementById('fSub').value;
    var tag = document.getElementById('fTag').value.trim();
    var availSel = document.getElementById('fAvailability');
    var availability = availSel ? availSel.value : 'pending';
    var inStock = availability === 'in_stock';
    var price = document.getElementById('fPrice').value.trim();
    var priceUnit = document.getElementById('fPriceUnit').value.trim();
    var size = document.getElementById('fSize').value.trim();
    var material = document.getElementById('fMaterial').value.trim();
    var color = document.getElementById('fColor').value.trim();
    var warranty = document.getElementById('fWarranty').value.trim();
    var desc = document.getElementById('fDesc').value.trim();
    var usdzEl = document.getElementById('fArUsdz');
    var glbEl = document.getElementById('fArGlb');
    var cleanMeta = {};
    state.draftImages.forEach(function (u) {
      if (state.draftImageMeta[u]) cleanMeta[u] = state.draftImageMeta[u];
    });

    return YX.normalizeProduct({
      id: state.editingProductId || ('p' + Date.now()),
      brand: brand,
      name: name || '未命名商品',
      model: model,
      desc: desc,
      tag: tag,
      tagType: tag === '新品' ? 'new' : (tag ? 'hot' : ''),
      action: '咨询价格',
      category: category,
      sub: sub,
      priceMode: state.draftPriceMode,
      price: price,
      priceUnit: priceUnit,
      availability: availability,
      inStock: inStock,
      status: 'on',
      specs: { size: size, material: material, color: color, warranty: warranty },
      variants: state.draftVariants.slice(),
      sleepTags: category === 'mattress' ? state.draftSleepTags.slice() : [],
      arUsdz: usdzEl ? usdzEl.value.trim() : '',
      arGlb: glbEl ? glbEl.value.trim() : '',
      images: state.draftImages.slice(),
      image: state.draftImages[0] || '',
      imageMeta: cleanMeta,
      updatedAt: new Date().toISOString()
    }, 0);
  }

  function renderVariantsEditor() {
    var wrap = document.getElementById('variantsEditorList');
    if (!wrap) return;
    if (state.draftVariants.length === 0) {
      wrap.innerHTML = '<div class="field-hint">暂未单独设置多规格，顾客将看到上方统一的「尺寸规格」。</div>';
      return;
    }
    wrap.innerHTML = state.draftVariants.map(function (v, idx) {
      var pm = v.priceMode || 'consult';
      var imgOpts = '<option value="">不绑定切换图</option>' +
        state.draftImages.map(function (u, imgIdx) {
          var sel = v.image === u ? ' selected' : '';
          return '<option value="' + esc(u) + '"' + sel + '>绑定第 ' + (imgIdx + 1) + ' 张实拍</option>';
        }).join('');
      return '<div class="variant-row">' +
        '<input type="text" class="input" data-var-field="label" data-var-idx="' + idx + '" value="' + esc(v.label || '') + '" placeholder="规格/配色名">' +
        '<input type="text" class="input" data-var-field="size" data-var-idx="' + idx + '" value="' + esc(v.size || '') + '" placeholder="详细尺寸">' +
        '<select class="select" data-var-field="priceMode" data-var-idx="' + idx + '">' +
          '<option value="consult"' + (pm === 'consult' ? ' selected' : '') + '>到店咨询</option>' +
          '<option value="fixed"' + (pm === 'fixed' ? ' selected' : '') + '>一口价</option>' +
          '<option value="from"' + (pm === 'from' ? ' selected' : '') + '>起售价</option>' +
        '</select>' +
        '<input type="number" class="input" data-var-field="price" data-var-idx="' + idx + '" value="' + esc(v.price || '') + '" placeholder="价格(元)">' +
        '<div style="display:flex;align-items:center;gap:4px">' +
          '<input type="color" title="色卡圆点颜色" data-var-field="swatchColor" data-var-idx="' + idx + '" value="' + esc(v.swatchColor || '#8A5A3B') + '" style="width:36px;height:36px;padding:2px;border:1px solid var(--border-strong);border-radius:6px;background:#fff;cursor:pointer">' +
          (v.swatchColor ? '<button type="button" class="btn btn-outline btn-sm" style="padding:2px 6px" title="清除色点" data-var-clearcolor="' + idx + '">&times;</button>' : '') +
        '</div>' +
        '<select class="select" data-var-field="image" data-var-idx="' + idx + '">' + imgOpts + '</select>' +
        '<button type="button" class="btn btn-danger btn-sm" data-var-del="' + idx + '">删</button>' +
      '</div>';
    }).join('');
  }

  function getUploadEnhanceOpts(brightenId, watermarkId) {
    var brightenEl = document.getElementById(brightenId);
    var wmEl = document.getElementById(watermarkId);
    var storeName = (state.siteData.store && state.siteData.store.name) || '云祥家具城';
    return {
      brighten: Boolean(brightenEl && brightenEl.checked),
      watermarkText: (wmEl && wmEl.checked) ? (storeName + ' · 展厅实拍') : ''
    };
  }

  function openMediaLibModal() {
    var grid = document.getElementById('mediaLibGrid');
    var seen = {};
    var pool = [];
    (state.siteData.products || []).forEach(function (p) {
      (p.images || []).forEach(function (u) {
        if (u && !seen[u]) {
          seen[u] = true;
          pool.push({ url: u, label: p.name });
        }
      });
    });
    (state.gallery || []).forEach(function (g) {
      if (g.url && !seen[g.url]) {
        seen[g.url] = true;
        pool.push({ url: g.url, label: g.caption || g.name || '展厅实拍' });
      }
    });

    if (pool.length === 0) {
      grid.innerHTML = '<div class="field-hint">图片库暂无可用图片，请先上传一张图片。</div>';
    } else {
      grid.innerHTML = pool.map(function (item) {
        var info = resolveThumb(item.url);
        return '<button type="button" class="media-lib-item" data-pick-media="' + esc(item.url) + '">' +
          '<img src="' + esc(info.primary) + '" alt="' + esc(item.label) + '">' +
          '<span>' + esc(item.label) + '</span>' +
        '</button>';
      }).join('');
    }
    document.getElementById('mediaLibModal').classList.add('active');
  }

  function closeMediaLibModal() {
    document.getElementById('mediaLibModal').classList.remove('active');
  }

  function updateLivePreview() {
    var p = collectDrawerProduct();
    var box = document.getElementById('livePreviewBox');
    var info = resolveThumb(p.image);
    var meta = YX.getImageMeta(p, p.image);
    var avail = YX.getAvailabilityInfo(p);
    var fitStyle = meta.fit === 'contain' ? 'object-fit:contain;padding:10px;background:var(--bg-subtle)' : 'object-fit:cover';
    var imgTag = info.primary
      ? '<img src="' + esc(info.primary) + '" alt="预览" style="' + fitStyle + '">'
      : '<div style="aspect-ratio:4/3;background:var(--bg-subtle);display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px">待上传商品图片</div>';
    box.innerHTML = '<div class="preview-card">' +
      imgTag +
      '<div class="preview-card-body">' +
        '<div style="font-size:13px;color:var(--brand-accent);font-weight:600">' + esc(p.brand) + ' · ' + esc(avail.label) + '</div>' +
        '<div style="font-weight:700;margin-top:4px">' + esc(p.name) + '</div>' +
        '<div style="font-size:13px;color:var(--text-secondary);margin-top:4px">' + esc((p.specs && p.specs.size) || p.desc || '欢迎到店查看实物') + '</div>' +
        '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-subtle);font-weight:700">' + esc(YX.formatPrice(p)) + '</div>' +
      '</div>' +
    '</div>';
  }

  async function saveDrawerProduct() {
    var rawName = document.getElementById('fName').value.trim();
    if (!rawName) {
      YX.showToast('请输入商品名称', 'error');
      document.getElementById('fName').focus();
      return;
    }

    var product = collectDrawerProduct();

    // 发布前数据一致性校验
    if ((product.priceMode === 'fixed' || product.priceMode === 'from') && (!product.price || isNaN(Number(product.price)) || Number(product.price) <= 0)) {
      YX.showToast('明码一口价或起售价必须填写有效正数金额', 'error');
      document.getElementById('fPrice').focus();
      return;
    }
    var badVarImg = (product.variants || []).some(function (v) {
      return v.image && product.images.indexOf(v.image) === -1;
    });
    if (badVarImg) {
      YX.showToast('存在变体绑定了不属于本商品的图片，请重新选择对应图片', 'error');
      return;
    }

    var btn = document.getElementById('saveProductBtn');
    btn.disabled = true;
    btn.textContent = '正在保存...';

    try {
      if (state.editingProductId) {
        var idx = state.siteData.products.findIndex(function (item) { return item.id === state.editingProductId; });
        if (idx !== -1) {
          product.status = state.siteData.products[idx].status;
          state.siteData.products[idx] = product;
        }
      } else {
        state.siteData.products.unshift(product);
      }
      await persistSiteData((state.editingProductId ? '更新商品: ' : '上新商品: ') + product.name);
      closeProductDrawer();
      renderProductTable();
    } finally {
      btn.disabled = false;
      btn.textContent = '保存并发布';
    }
  }

  async function handleProductFilesUpload(files) {
    if (!files || !files.length) return;
    var statEl = document.getElementById('uploadStat');
    statEl.textContent = '正在压缩并上传 ' + files.length + ' 张图片...';

    var totalBefore = 0;
    var totalAfter = 0;
    try {
      var enhance = getUploadEnhanceOpts('optBrighten', 'optWatermark');
      for (var i = 0; i < files.length; i++) {
        var res = await YX.Storage.uploadImageAsset(files[i], 'product', enhance);
        state.draftImages.push(res.url);
        totalBefore += res.originalSize;
        totalAfter += res.compressedSize;
      }
      var kbBefore = Math.round(totalBefore / 1024);
      var kbAfter = Math.round(totalAfter / 1024);
      statEl.textContent = '已处理 ' + files.length + ' 张图片（' + kbBefore + 'KB → ' + kbAfter + 'KB）';
      renderDraftThumbs();
      updateLivePreview();
    } catch (e) {
      statEl.textContent = '上传出错：' + e.message;
      YX.showToast(e.message, 'error');
    }
  }

  // ── 按分类批量拍图建款 ──
  function syncBatchTargetSub(selectedSub) {
    var catId = document.getElementById('batchTargetCat').value;
    var cat = YX.CATEGORIES[catId];
    var subSel = document.getElementById('batchTargetSub');
    if (cat && cat.subs) {
      subSel.innerHTML = '<option value="">默认 / 不细分</option>' +
        cat.subs.map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
        }).join('');
      subSel.value = selectedSub || '';
    }
  }

  function openBatchPhotoModal() {
    var catSel = document.getElementById('batchTargetCat');
    catSel.innerHTML = Object.keys(YX.CATEGORIES).map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(YX.CATEGORIES[k].name) + '</option>';
    }).join('');
    catSel.value = state.filterCat !== 'all' ? state.filterCat : 'wardrobe';
    syncBatchTargetSub(state.filterCat !== 'all' && state.filterSub !== 'all' ? state.filterSub : '');
    state.batchItems = [];
    state.batchMode = 'single';
    document.querySelectorAll('#batchModeSeg button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.batchMode === 'single');
    });
    document.getElementById('batchUploadStat').textContent = '';
    renderBatchPhotoList();
    document.getElementById('batchPhotoModal').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeBatchPhotoModal() {
    document.getElementById('batchPhotoModal').classList.remove('active');
    document.body.style.overflow = '';
  }

  async function handleBatchPhotoUpload(files) {
    if (!files || !files.length) return;
    var statEl = document.getElementById('batchUploadStat');
    statEl.textContent = '正在压缩并上传 ' + files.length + ' 张图片...';
    var catName = YX.getCategoryName(document.getElementById('batchTargetCat').value);
    var totalBefore = 0;
    var totalAfter = 0;
    try {
      var enhance = getUploadEnhanceOpts('batchOptBrighten', 'batchOptWatermark');
      for (var i = 0; i < files.length; i++) {
        var res = await YX.Storage.uploadImageAsset(files[i], 'batch', enhance);
        totalBefore += res.originalSize;
        totalAfter += res.compressedSize;
        var num = state.batchItems.length + 1;
        state.batchItems.push({
          image: res.url,
          name: catName + '实拍 ' + num,
          price: '',
          size: ''
        });
      }
      statEl.textContent = '已就绪 ' + state.batchItems.length + ' 张图片（本次 ' + Math.round(totalBefore / 1024) + 'KB → ' + Math.round(totalAfter / 1024) + 'KB）';
      renderBatchPhotoList();
    } catch (e) {
      statEl.textContent = '上传失败：' + e.message;
      YX.showToast(e.message, 'error');
    }
  }

  function renderBatchPhotoList() {
    var listEl = document.getElementById('batchPhotoList');
    var submitBtn = document.getElementById('batchPhotoSubmitBtn');
    if (state.batchItems.length === 0) {
      listEl.innerHTML = '';
      submitBtn.textContent = state.batchMode === 'single' ? '一键批量上架' : '导入至单品详情编辑';
      return;
    }
    if (state.batchMode === 'multi') {
      submitBtn.textContent = '合并 ' + state.batchItems.length + ' 张图并填写商品详情';
      listEl.innerHTML = state.batchItems.map(function (it, idx) {
        return '<div class="batch-photo-row">' +
          imgHtml(it.image, '预览图' + (idx + 1), '') +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
            '<span style="font-size:13px;color:var(--text-secondary)">第 ' + (idx + 1) + ' 张实拍图' + (idx === 0 ? '（自动作为主图）' : '') + '</span>' +
            '<button type="button" class="btn btn-danger btn-sm" data-batch-del="' + idx + '">移除</button>' +
          '</div>' +
        '</div>';
      }).join('');
      return;
    }

    submitBtn.textContent = '一键批量上架 ' + state.batchItems.length + ' 款商品';
    listEl.innerHTML = state.batchItems.map(function (it, idx) {
      return '<div class="batch-photo-row">' +
        imgHtml(it.image, it.name, '') +
        '<div class="batch-photo-fields">' +
          '<input type="text" class="input" data-batch-field="name" data-batch-idx="' + idx + '" value="' + esc(it.name) + '" placeholder="商品名称">' +
          '<input type="number" class="input" data-batch-field="price" data-batch-idx="' + idx + '" value="' + esc(it.price) + '" placeholder="价格(可空)">' +
          '<input type="text" class="input" data-batch-field="size" data-batch-idx="' + idx + '" value="' + esc(it.size) + '" placeholder="尺寸规格(可选)">' +
          '<button type="button" class="btn btn-danger btn-sm" data-batch-del="' + idx + '">移除</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  async function submitBatchPhotos() {
    if (state.batchItems.length === 0) {
      YX.showToast('请先选择要上传的图片', 'error');
      return;
    }
    var catId = document.getElementById('batchTargetCat').value;
    var subId = document.getElementById('batchTargetSub').value;

    if (state.batchMode === 'multi') {
      var imgs = state.batchItems.map(function (it) { return it.image; });
      closeBatchPhotoModal();
      openProductDrawer(null, null, { category: catId, sub: subId, images: imgs });
      return;
    }

    var btn = document.getElementById('batchPhotoSubmitBtn');
    btn.disabled = true;
    btn.textContent = '正在批量发布...';
    try {
      var now = Date.now();
      var created = state.batchItems.map(function (it, idx) {
        var hasPrice = String(it.price || '').trim() !== '';
        return YX.normalizeProduct({
          id: 'p' + (now + idx),
          brand: '云祥严选',
          name: (it.name || '').trim() || (YX.getCategoryName(catId) + '新款'),
          category: catId,
          sub: subId,
          priceMode: hasPrice ? 'fixed' : 'consult',
          price: hasPrice ? String(it.price).trim() : '',
          inStock: true,
          status: 'on',
          specs: { size: (it.size || '').trim(), material: '', color: '', warranty: '' },
          images: [it.image],
          image: it.image,
          updatedAt: new Date().toISOString()
        }, 0);
      });
      for (var i = created.length - 1; i >= 0; i--) {
        state.siteData.products.unshift(created[i]);
      }
      state.filterCat = catId;
      state.filterSub = subId || 'all';
      await persistSiteData('批量上架 ' + created.length + ' 款' + YX.getCategoryName(catId));
      closeBatchPhotoModal();
      renderProductTable();
    } finally {
      btn.disabled = false;
      renderBatchPhotoList();
    }
  }

  // ── 后台自助修改密码 ──
  async function savePasswordChange() {
    var oldPwd = document.getElementById('pwdOld').value.trim();
    var newPwd = document.getElementById('pwdNew').value.trim();
    var confirmPwd = document.getElementById('pwdConfirm').value.trim();

    if (!oldPwd || !newPwd || !confirmPwd) {
      YX.showToast('请完整填写原密码、新密码与确认密码', 'error');
      return;
    }
    if (newPwd.length < 6) {
      YX.showToast('新密码长度至少需要 6 位', 'error');
      return;
    }
    if (newPwd !== confirmPwd) {
      YX.showToast('两次输入的新密码不一致', 'error');
      return;
    }
    var oldHash = await YX.Storage.sha256hex(oldPwd);
    var currentSha = YX.Storage.getEffectivePwdSha(state.siteData);
    if (oldHash !== currentSha) {
      YX.showToast('原管理密码校验失败', 'error');
      return;
    }
    var newHash = await YX.Storage.sha256hex(newPwd);
    state.siteData.store.adminPwdSha = newHash;
    await persistSiteData('更新后台登录密码');
    document.getElementById('pwdOld').value = '';
    document.getElementById('pwdNew').value = '';
    document.getElementById('pwdConfirm').value = '';
    YX.showToast('登录密码已更新，下次请使用新密码登录', 'success');
  }

  // ── 视图2：二维码与价签海报中心 ──
  function renderPosterSelectors() {
    var prodSel = document.getElementById('posterProductSelect');
    var catSel = document.getElementById('posterCatSelect');
    var urlInput = document.getElementById('posterPublicUrl');

    if (urlInput && !urlInput.value) {
      urlInput.value = YX.getPublicBaseUrl();
    }
    if (prodSel) {
      prodSel.innerHTML = state.siteData.products.map(function (p) {
        return '<option value="' + esc(p.id) + '">' + esc(p.brand + ' · ' + p.name) + '</option>';
      }).join('');
    }
    if (catSel) {
      catSel.innerHTML = Object.keys(YX.CATEGORIES).map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(YX.CATEGORIES[k].name) + '</option>';
      }).join('');
    }
    renderCollageProductPicks();
  }

  function renderCollageProductPicks() {
    var box = document.getElementById('posterCollageProducts');
    if (!box) return;
    var active = (state.siteData.products || []).filter(function (p) { return p.status !== 'off'; });
    if (state.collageIds.length === 0 && active.length > 0) {
      state.collageIds = active.slice(0, 4).map(function (p) { return p.id; });
    }
    box.innerHTML = active.map(function (p) {
      var chk = state.collageIds.indexOf(p.id) !== -1 ? ' checked' : '';
      return '<label class="collage-pick-item">' +
        '<input type="checkbox" data-collage-id="' + esc(p.id) + '"' + chk + '> ' +
        '<span>' + esc(p.brand + ' · ' + p.name) + '</span>' +
      '</label>';
    }).join('');
  }

  async function renderActivePoster() {
    var canvas = document.getElementById('posterPreviewCanvas');
    var baseUrl = (document.getElementById('posterPublicUrl').value.trim() || YX.getPublicBaseUrl()).replace(/\/?$/, '/');
    try { localStorage.setItem(YX.CONFIG.KEYS.PUBLIC_URL, baseUrl); } catch (e) {}

    var targetUrl = baseUrl + 'index.html';
    document.getElementById('posterProductWrap').style.display = state.posterType === 'product' ? 'block' : 'none';
    document.getElementById('posterCatWrap').style.display = state.posterType === 'category' ? 'block' : 'none';
    document.getElementById('posterCollageWrap').style.display = state.posterType === 'collage' ? 'block' : 'none';

    if (state.posterType === 'store') {
      await YX.QR.renderStorePoster(canvas, { store: state.siteData.store, url: targetUrl });
    } else if (state.posterType === 'product') {
      var pid = document.getElementById('posterProductSelect').value;
      var product = state.siteData.products.find(function (p) { return p.id === pid; }) || state.siteData.products[0];
      if (!product) return;
      targetUrl = baseUrl + 'index.html?product=' + encodeURIComponent(product.id);
      await YX.QR.renderProductTagPoster(canvas, { product: product, store: state.siteData.store, url: targetUrl });
    } else if (state.posterType === 'category') {
      var cid = document.getElementById('posterCatSelect').value || 'sofa';
      var cat = YX.CATEGORIES[cid];
      targetUrl = baseUrl + 'index.html?category=' + encodeURIComponent(cid);
      await YX.QR.renderCategoryPoster(canvas, {
        categoryName: cat ? cat.name : '精选家具',
        categoryDesc: cat ? cat.desc : '',
        store: state.siteData.store,
        url: targetUrl
      });
    } else if (state.posterType === 'collage') {
      var chosen = state.siteData.products.filter(function (p) {
        return state.collageIds.indexOf(p.id) !== -1;
      }).slice(0, 6);
      if (chosen.length === 0) chosen = state.siteData.products.slice(0, 4);
      var title = (document.getElementById('posterCollageTitle').value || '').trim() || '展厅热销款式精选';
      await YX.QR.renderCollagePoster(canvas, {
        products: chosen,
        store: state.siteData.store,
        title: title,
        url: targetUrl
      });
    }
    document.getElementById('posterTargetUrl').textContent = targetUrl;
  }

  // ── 视图3：展厅实拍管理 ──
  function renderGalleryAdmin() {
    var grid = document.getElementById('adminGalleryGrid');
    if (!state.gallery || state.gallery.length === 0) {
      grid.innerHTML = '<div style="padding:36px;text-align:center;color:var(--text-secondary)">暂无展厅实拍图，点击右上角支持多图批量上传。</div>';
      return;
    }
    grid.innerHTML = state.gallery.map(function (img, idx) {
      var hsCount = Array.isArray(img.hotspots) ? img.hotspots.length : 0;
      return '<div class="admin-gallery-card">' +
        imgHtml(img.url, img.caption || '展厅实拍', '') +
        '<div class="admin-gallery-body">' +
          '<input type="text" class="input" style="min-height:34px;font-size:13px" placeholder="实拍区域说明（如：二楼床垫区）" value="' + esc(img.caption || '') + '" data-gal-caption="' + idx + '">' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-outline btn-sm" data-gal-hotspot="' + idx + '">标商品' + (hsCount ? ' (' + hsCount + ')' : '') + '</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-gal-move="-1" data-gal-idx="' + idx + '">前移</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-gal-move="1" data-gal-idx="' + idx + '">后移</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-gal-del="' + idx + '">删除</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function openHotspotModal(galIdx) {
    var item = state.gallery[galIdx];
    if (!item) return;
    state.editingHotspotIdx = galIdx;
    state.draftHotspots = Array.isArray(item.hotspots) ? item.hotspots.map(function (h) { return Object.assign({}, h); }) : [];

    var sel = document.getElementById('hotspotProductSel');
    sel.innerHTML = (state.siteData.products || []).map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.brand + ' · ' + p.name) + '</option>';
    }).join('');

    var info = resolveThumb(item.url);
    var stageImg = document.getElementById('hotspotStageImg');
    stageImg.src = info.primary;
    renderHotspotStagePins();
    document.getElementById('hotspotModal').classList.add('active');
  }

  function renderHotspotStagePins() {
    var layer = document.getElementById('hotspotPinsLayer');
    var listEl = document.getElementById('hotspotList');
    layer.innerHTML = state.draftHotspots.map(function (h) {
      return '<span class="hotspot-stage-pin" style="left:' + h.x + '%;top:' + h.y + '%">' + esc(h.label || h.productId) + '</span>';
    }).join('');

    if (state.draftHotspots.length === 0) {
      listEl.innerHTML = '<div class="field-hint">点击上方实拍图中的家具位置，即可添加可点击锚点。</div>';
      return;
    }
    listEl.innerHTML = state.draftHotspots.map(function (h, idx) {
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--bg-page);border-radius:8px;font-size:13px">' +
        '<span>' + esc(h.label || h.productId) + '（' + h.x + '%, ' + h.y + '%）</span>' +
        '<button type="button" class="btn btn-danger btn-sm" data-hs-del="' + idx + '">删除</button>' +
      '</div>';
    }).join('');
  }

  async function persistGallery(msg) {
    try {
      var res = await YX.Storage.saveGalleryData(state.gallery, msg);
      state.gallery = res.data;
      renderStatusBar();
      renderKpis();
      renderGalleryAdmin();
      YX.showToast(res.mode === 'github' ? '展厅图片已同步线上' : '展厅图片已存入草稿', 'success');
    } catch (e) {
      YX.showToast(e.message, 'error');
    }
  }

  // ── 视图4：品牌馆与门店设置 ──
  function renderBrandsAdmin() {
    var wrap = document.getElementById('brandsAdminList');
    var list = state.siteData.brands || [];
    wrap.innerHTML = list.map(function (b, idx) {
      return '<div class="brand-admin-item">' +
        imgHtml(b.image, b.name, '') +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-weight:700">' + esc(b.name) + ' <span style="font-size:13px;color:var(--brand-accent)">(' + esc(b.badge) + ')</span></div>' +
          '<div style="font-size:13px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(b.desc) + '</div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-edit-brand="' + idx + '">编辑</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-del-brand="' + idx + '">删除</button>' +
      '</div>';
    }).join('');
  }

  function renderStoreSettingsForm() {
    var st = state.siteData.store;
    document.getElementById('sName').value = st.name || '';
    document.getElementById('sSlogan').value = st.slogan || '';
    document.getElementById('sNotice').value = st.notice || '';
    document.getElementById('sAddress').value = st.address || '';
    document.getElementById('sParking').value = st.parking || '';
    document.getElementById('sHours').value = st.hours || '';
    document.getElementById('sPhone').value = st.phone || '';
    document.getElementById('sBackupPhones').value = (st.backupPhones || []).join(', ');
    document.getElementById('sTokenInput').value = YX.Storage.getToken();

    var qrPrev = document.getElementById('sWechatQrPreview');
    qrPrev.innerHTML = st.wechatQr
      ? imgHtml(st.wechatQr, '微信客服码', '')
      : '<span style="font-size:13px;color:var(--text-secondary)">未上传微信二维码，客户端将引导复制手机号</span>';
  }

  // ── 事件绑定 ──
  function bindEvents() {
    document.getElementById('loginGithubBtn').addEventListener('click', function () { verifyAndEnter('github'); });
    document.getElementById('loginDraftBtn').addEventListener('click', function () { verifyAndEnter('draft'); });
    document.getElementById('loginPassword').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') verifyAndEnter(YX.Storage.getToken() ? 'github' : 'draft');
    });

    // 视图导航切换
    document.querySelectorAll('[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchView(btn.dataset.view); });
    });

    // 退出登录
    document.getElementById('logoutBtn').addEventListener('click', function () {
      sessionStorage.removeItem('yx_admin_authed');
      global.location.reload();
    });

    // 一键同步草稿到线上
    document.getElementById('syncDraftBtn').addEventListener('click', async function () {
      if (!YX.Storage.getToken()) {
        switchView('settings');
        YX.showToast('请先在设置中填写 GitHub 令牌后再一键同步', 'error');
        return;
      }
      var btn = this;
      btn.disabled = true;
      btn.textContent = '正在同步至 GitHub...';
      try {
        var res = await YX.Storage.publishDraftToGitHub(state.siteData, state.gallery);
        state.siteData = res.siteData;
        state.gallery = res.gallery;
        renderStatusBar();
        renderAllViews();
        YX.showToast('全部草稿与图片已同步到线上仓库', 'success');
      } catch (e) {
        YX.showToast(e.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '同步草稿到线上';
      }
    });

    // 顶部与分类快捷上新按钮
    document.querySelectorAll('[data-open-new-product]').forEach(function (btn) {
      btn.addEventListener('click', function () { openProductDrawer(null, null); });
    });
    document.getElementById('catAddSingleBtn').addEventListener('click', function () {
      openProductDrawer(null, null);
    });
    document.getElementById('catBatchPhotoBtn').addEventListener('click', openBatchPhotoModal);

    // 品类与子品类分区条点击
    document.getElementById('adminCatPills').addEventListener('click', function (e) {
      var pill = e.target.closest('[data-admin-cat]');
      if (!pill) return;
      state.filterCat = pill.dataset.adminCat;
      state.filterSub = 'all';
      renderAdminCategoryBar();
      renderProductTable();
    });
    document.getElementById('adminSubPills').addEventListener('click', function (e) {
      var pill = e.target.closest('[data-admin-sub]');
      if (!pill) return;
      state.filterSub = pill.dataset.adminSub;
      renderAdminCategoryBar();
      renderProductTable();
    });

    // 搜索与筛选
    document.getElementById('adminSearch').addEventListener('input', function () {
      state.search = this.value;
      renderProductTable();
    });
    document.getElementById('adminStatusFilter').addEventListener('change', function () {
      state.filterStatus = this.value;
      renderProductTable();
    });

    // 表格操作委托
    document.getElementById('productsTbody').addEventListener('click', async function (e) {
      if (e.target.closest('#emptyBatchBtn')) { openBatchPhotoModal(); return; }
      if (e.target.closest('#emptyAddBtn')) { openProductDrawer(null, null); return; }
      var chk = e.target.closest('[data-check-id]');
      if (chk) {
        state.selectedIds[chk.dataset.checkId] = chk.checked;
        updateBatchBar();
        return;
      }
      var editBtn = e.target.closest('[data-edit-id]');
      if (editBtn) { openProductDrawer(editBtn.dataset.editId, null); return; }

      var cloneBtn = e.target.closest('[data-clone-id]');
      if (cloneBtn) { openProductDrawer(null, cloneBtn.dataset.cloneId); return; }

      var posterBtn = e.target.closest('[data-poster-id]');
      if (posterBtn) {
        state.posterType = 'product';
        switchView('posters');
        document.querySelectorAll('#posterTypeSeg button').forEach(function (b) {
          b.classList.toggle('active', b.dataset.posterType === 'product');
        });
        document.getElementById('posterProductSelect').value = posterBtn.dataset.posterId;
        renderActivePoster();
        return;
      }

      var toggleBtn = e.target.closest('[data-toggle-id]');
      if (toggleBtn) {
        var target = state.siteData.products.find(function (p) { return p.id === toggleBtn.dataset.toggleId; });
        if (target) {
          target.status = target.status === 'off' ? 'on' : 'off';
          await persistSiteData((target.status === 'on' ? '上架: ' : '下架: ') + target.name);
          renderProductTable();
        }
        return;
      }

      var moveBtn = e.target.closest('[data-move-dir]');
      if (moveBtn) {
        var id = moveBtn.dataset.id;
        var idx = state.siteData.products.findIndex(function (p) { return p.id === id; });
        var delta = moveBtn.dataset.moveDir === 'up' ? -1 : 1;
        var nextIdx = idx + delta;
        if (idx !== -1 && nextIdx >= 0 && nextIdx < state.siteData.products.length) {
          var tmp = state.siteData.products[idx];
          state.siteData.products[idx] = state.siteData.products[nextIdx];
          state.siteData.products[nextIdx] = tmp;
          await persistSiteData('调整商品顺序');
          renderProductTable();
        }
        return;
      }

      var delBtn = e.target.closest('[data-del-id]');
      if (delBtn) {
        if (!confirm('确定删除这件商品吗？')) return;
        state.siteData.products = state.siteData.products.filter(function (p) { return p.id !== delBtn.dataset.delId; });
        delete state.selectedIds[delBtn.dataset.delId];
        await persistSiteData('删除商品');
        renderProductTable();
      }
    });

    // 全选与批量操作
    document.getElementById('selectAllCheck').addEventListener('change', function () {
      var checked = this.checked;
      getFilteredProducts().forEach(function (p) { state.selectedIds[p.id] = checked; });
      renderProductTable();
    });
    document.getElementById('batchOnBtn').addEventListener('click', async function () {
      state.siteData.products.forEach(function (p) { if (state.selectedIds[p.id]) p.status = 'on'; });
      await persistSiteData('批量上架商品');
      renderProductTable();
    });
    document.getElementById('batchOffBtn').addEventListener('click', async function () {
      state.siteData.products.forEach(function (p) { if (state.selectedIds[p.id]) p.status = 'off'; });
      await persistSiteData('批量下架商品');
      renderProductTable();
    });
    document.getElementById('batchDelBtn').addEventListener('click', async function () {
      if (!confirm('确定删除选中的商品吗？')) return;
      state.siteData.products = state.siteData.products.filter(function (p) { return !state.selectedIds[p.id]; });
      state.selectedIds = {};
      await persistSiteData('批量删除商品');
      renderProductTable();
    });

    // 编辑抽屉内部事件
    document.getElementById('closeDrawerBtn').addEventListener('click', closeProductDrawer);
    document.getElementById('cancelDrawerBtn').addEventListener('click', closeProductDrawer);
    document.getElementById('saveProductBtn').addEventListener('click', saveDrawerProduct);

    document.getElementById('fCategory').addEventListener('change', function () {
      syncFormSubAndSizePresets('');
      updateLivePreview();
    });

    document.getElementById('productDrawer').addEventListener('click', function (e) {
      var fillBtn = e.target.closest('[data-fill-target]');
      if (fillBtn) {
        var inp = document.getElementById(fillBtn.dataset.fillTarget);
        if (inp) {
          inp.value = fillBtn.dataset.fillVal;
          updateLivePreview();
        }
        return;
      }
      var modeBtn = e.target.closest('[data-price-mode]');
      if (modeBtn) {
        state.draftPriceMode = modeBtn.dataset.priceMode;
        syncPriceModeUI();
        updateLivePreview();
        return;
      }
      var coverBtn = e.target.closest('[data-thumb-cover]');
      if (coverBtn) {
        var idx = parseInt(coverBtn.dataset.thumbCover, 10);
        if (idx > 0 && idx < state.draftImages.length) {
          var item = state.draftImages.splice(idx, 1)[0];
          state.draftImages.unshift(item);
          renderDraftThumbs();
          updateLivePreview();
        }
        return;
      }
      var leftBtn = e.target.closest('[data-thumb-left]');
      if (leftBtn) {
        var li = parseInt(leftBtn.dataset.thumbLeft, 10);
        if (li > 0) {
          var tmp = state.draftImages[li];
          state.draftImages[li] = state.draftImages[li - 1];
          state.draftImages[li - 1] = tmp;
          renderDraftThumbs();
          updateLivePreview();
        }
        return;
      }
      var delBtn = e.target.closest('[data-thumb-del]');
      if (delBtn) {
        var di = parseInt(delBtn.dataset.thumbDel, 10);
        state.draftImages.splice(di, 1);
        renderDraftThumbs();
        updateLivePreview();
      }
    });

    ['fName', 'fBrand', 'fModel', 'fTag', 'fPrice', 'fPriceUnit', 'fSize', 'fDesc'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateLivePreview);
    });
    var availSel = document.getElementById('fAvailability');
    if (availSel) availSel.addEventListener('change', updateLivePreview);

    document.getElementById('draftThumbGrid').addEventListener('change', function (e) {
      var roleSel = e.target.closest('[data-thumb-role]');
      if (!roleSel) return;
      var idx = parseInt(roleSel.dataset.thumbRole, 10);
      var url = state.draftImages[idx];
      if (!url) return;
      var role = roleSel.value;
      state.draftImageMeta[url] = {
        role: role,
        fit: (role === 'poster' || role === 'detail') ? 'contain' : 'cover',
        alt: document.getElementById('fName').value.trim() || '',
        position: 'center'
      };
      updateLivePreview();
    });

    var uploadZone = document.getElementById('productUploadZone');
    var productFilesInput = document.getElementById('productFilesInput');
    uploadZone.addEventListener('click', function () { productFilesInput.click(); });
    productFilesInput.addEventListener('change', function () {
      handleProductFilesUpload(this.files);
      this.value = '';
    });

    // 多规格 SKU 编辑与图片库复用
    document.getElementById('addVariantRowBtn').addEventListener('click', function () {
      state.draftVariants.push({ label: '', size: '', priceMode: 'consult', price: '', swatchColor: '', image: '' });
      renderVariantsEditor();
    });
    document.getElementById('fillPresetVariantsBtn').addEventListener('click', function () {
      var catId = document.getElementById('fCategory').value;
      var presets = (YX.CATEGORIES[catId] && YX.CATEGORIES[catId].variantPresets) || [];
      if (presets.length === 0) return;
      state.draftVariants = presets.map(function (v) { return Object.assign({}, v); });
      renderVariantsEditor();
    });
    document.getElementById('variantsEditorList').addEventListener('input', function (e) {
      var inp = e.target.closest('[data-var-field]');
      if (!inp) return;
      var idx = parseInt(inp.dataset.varIdx, 10);
      if (state.draftVariants[idx]) {
        state.draftVariants[idx][inp.dataset.varField] = inp.value;
        if (inp.type === 'color') renderVariantsEditor();
      }
    });
    document.getElementById('variantsEditorList').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-var-field]');
      if (!sel) return;
      var idx = parseInt(sel.dataset.varIdx, 10);
      if (state.draftVariants[idx]) state.draftVariants[idx][sel.dataset.varField] = sel.value;
    });
    document.getElementById('variantsEditorList').addEventListener('click', function (e) {
      var clr = e.target.closest('[data-var-clearcolor]');
      if (clr) {
        var ci = parseInt(clr.dataset.varClearcolor, 10);
        if (state.draftVariants[ci]) state.draftVariants[ci].swatchColor = '';
        renderVariantsEditor();
        return;
      }
      var del = e.target.closest('[data-var-del]');
      if (!del) return;
      state.draftVariants.splice(parseInt(del.dataset.varDel, 10), 1);
      renderVariantsEditor();
    });

    var sleepGrid = document.getElementById('sleepTagsGrid');
    if (sleepGrid) {
      sleepGrid.addEventListener('change', function (e) {
        var chk = e.target.closest('[data-sleep-tag]');
        if (!chk) return;
        var tid = chk.dataset.sleepTag;
        if (chk.checked) {
          if (state.draftSleepTags.indexOf(tid) === -1) state.draftSleepTags.push(tid);
        } else {
          state.draftSleepTags = state.draftSleepTags.filter(function (x) { return x !== tid; });
        }
      });
    }

    document.getElementById('openMediaLibBtn').addEventListener('click', openMediaLibModal);
    document.getElementById('mediaLibCloseBtn').addEventListener('click', closeMediaLibModal);
    document.getElementById('mediaLibGrid').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-pick-media]');
      if (!btn) return;
      state.draftImages.push(btn.dataset.pickMedia);
      renderDraftThumbs();
      updateLivePreview();
      closeMediaLibModal();
      YX.showToast('已从图片库添加图片', 'success');
    });

    // 海报中心事件
    document.getElementById('posterTypeSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-poster-type]');
      if (!btn) return;
      state.posterType = btn.dataset.posterType;
      document.querySelectorAll('#posterTypeSeg button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderActivePoster();
    });
    ['posterProductSelect', 'posterCatSelect', 'posterPublicUrl', 'posterCollageTitle'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', renderActivePoster);
    });
    document.getElementById('posterCollageProducts').addEventListener('change', function (e) {
      var chk = e.target.closest('[data-collage-id]');
      if (!chk) return;
      var pid = chk.dataset.collageId;
      if (chk.checked) {
        if (state.collageIds.length >= 6) {
          chk.checked = false;
          YX.showToast('拼图海报最多选择 6 款商品', 'error');
          return;
        }
        if (state.collageIds.indexOf(pid) === -1) state.collageIds.push(pid);
      } else {
        state.collageIds = state.collageIds.filter(function (id) { return id !== pid; });
      }
      renderActivePoster();
    });
    document.getElementById('downloadPosterBtn').addEventListener('click', function () {
      YX.QR.downloadCanvasPng(document.getElementById('posterPreviewCanvas'), '云祥家具城-' + state.posterType + '-海报.png');
      YX.showToast('海报 PNG 已导出', 'success');
    });
    document.getElementById('copyPosterLinkBtn').addEventListener('click', function () {
      YX.copyText(document.getElementById('posterTargetUrl').textContent, '已复制扫码直达链接');
    });

    // 展厅实拍批量上传、热点标记与管理
    var galInput = document.getElementById('galleryBatchInput');
    document.getElementById('galleryBatchBtn').addEventListener('click', function () { galInput.click(); });
    galInput.addEventListener('change', async function () {
      if (!this.files.length) return;
      YX.showToast('正在压缩并上传 ' + this.files.length + ' 张实拍图...');
      try {
        for (var i = 0; i < this.files.length; i++) {
          var res = await YX.Storage.uploadImageAsset(this.files[i], 'gallery');
          state.gallery.unshift({
            name: res.name,
            url: res.url,
            caption: '',
            hotspots: [],
            sha: res.sha || '',
            time: new Date().toISOString()
          });
        }
        await persistGallery('批量上传展厅实拍');
      } catch (e) {
        YX.showToast(e.message, 'error');
      }
      this.value = '';
    });

    document.getElementById('adminGalleryGrid').addEventListener('click', async function (e) {
      var hs = e.target.closest('[data-gal-hotspot]');
      if (hs) {
        openHotspotModal(parseInt(hs.dataset.galHotspot, 10));
        return;
      }
      var mv = e.target.closest('[data-gal-move]');
      if (mv) {
        var idx = parseInt(mv.dataset.galIdx, 10);
        var next = idx + parseInt(mv.dataset.galMove, 10);
        if (next >= 0 && next < state.gallery.length) {
          var tmp = state.gallery[idx];
          state.gallery[idx] = state.gallery[next];
          state.gallery[next] = tmp;
          await persistGallery('调整展厅实拍顺序');
        }
        return;
      }
      var del = e.target.closest('[data-gal-del]');
      if (del) {
        if (!confirm('确定删除这张实拍图？')) return;
        var di = parseInt(del.dataset.galIdx || del.dataset.galDel, 10);
        var item = state.gallery[di];
        if (item && YX.Storage.getWorkMode() === 'github' && YX.Storage.getToken() && item.name) {
          try { await YX.Storage.deleteGitHubFile(YX.CONFIG.IMAGES_DIR + '/' + item.name, item.sha, '删除实拍图'); } catch (err) {}
        }
        state.gallery.splice(di, 1);
        await persistGallery('删除展厅实拍');
      }
    });

    document.getElementById('hotspotCloseBtn').addEventListener('click', function () {
      document.getElementById('hotspotModal').classList.remove('active');
    });
    document.getElementById('hotspotStage').addEventListener('click', function (e) {
      var img = document.getElementById('hotspotStageImg');
      var rect = img.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10));
      var y = Math.max(5, Math.min(95, Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10));
      var pid = document.getElementById('hotspotProductSel').value;
      var prod = state.siteData.products.find(function (p) { return p.id === pid; });
      if (!prod) return;
      state.draftHotspots.push({ x: x, y: y, productId: prod.id, label: prod.name });
      renderHotspotStagePins();
    });
    document.getElementById('hotspotList').addEventListener('click', function (e) {
      var del = e.target.closest('[data-hs-del]');
      if (!del) return;
      state.draftHotspots.splice(parseInt(del.dataset.hsDel, 10), 1);
      renderHotspotStagePins();
    });
    document.getElementById('hotspotSaveBtn').addEventListener('click', async function () {
      var item = state.gallery[state.editingHotspotIdx];
      if (!item) return;
      item.hotspots = state.draftHotspots.slice();
      await persistGallery('更新展厅实拍商品标记');
      document.getElementById('hotspotModal').classList.remove('active');
    });

    document.getElementById('adminGalleryGrid').addEventListener('change', async function (e) {
      var cap = e.target.closest('[data-gal-caption]');
      if (!cap) return;
      var idx = parseInt(cap.dataset.galCaption, 10);
      if (state.gallery[idx]) {
        state.gallery[idx].caption = cap.value.trim();
        await persistGallery('更新实拍图片说明');
      }
    });

    // 品牌管理
    document.getElementById('addBrandBtn').addEventListener('click', function () {
      state.editingBrandId = null;
      document.getElementById('bName').value = '';
      document.getElementById('bBadge').value = '合作品牌';
      document.getElementById('bDesc').value = '';
      document.getElementById('bImage').value = '';
      document.getElementById('brandEditBox').hidden = false;
    });
    document.getElementById('bImgFile').addEventListener('change', async function () {
      if (!this.files.length) return;
      try {
        var res = await YX.Storage.uploadImageAsset(this.files[0], 'brand');
        document.getElementById('bImage').value = res.url;
        YX.showToast('品牌图片已上传', 'success');
      } catch (e) {
        YX.showToast(e.message, 'error');
      }
      this.value = '';
    });
    document.getElementById('saveBrandBtn').addEventListener('click', async function () {
      var name = document.getElementById('bName').value.trim();
      if (!name) { YX.showToast('请填写品牌名称', 'error'); return; }
      var item = {
        id: state.editingBrandId || ('b' + Date.now()),
        name: name,
        badge: document.getElementById('bBadge').value.trim() || '合作品牌',
        badgeType: 'core',
        desc: document.getElementById('bDesc').value.trim(),
        feature: true,
        image: document.getElementById('bImage').value.trim()
      };
      if (state.editingBrandId) {
        var idx = state.siteData.brands.findIndex(function (b) { return b.id === state.editingBrandId; });
        if (idx !== -1) state.siteData.brands[idx] = item;
      } else {
        state.siteData.brands.push(item);
      }
      document.getElementById('brandEditBox').hidden = true;
      await persistSiteData('更新代理品牌: ' + name);
      renderBrandsAdmin();
    });
    document.getElementById('brandsAdminList').addEventListener('click', async function (e) {
      var ed = e.target.closest('[data-edit-brand]');
      if (ed) {
        var b = state.siteData.brands[parseInt(ed.dataset.editBrand, 10)];
        if (!b) return;
        state.editingBrandId = b.id;
        document.getElementById('bName').value = b.name;
        document.getElementById('bBadge').value = b.badge;
        document.getElementById('bDesc').value = b.desc;
        document.getElementById('bImage').value = b.image;
        document.getElementById('brandEditBox').hidden = false;
        return;
      }
      var del = e.target.closest('[data-del-brand]');
      if (del) {
        if (!confirm('确定删除该品牌展示？')) return;
        state.siteData.brands.splice(parseInt(del.dataset.delBrand, 10), 1);
        await persistSiteData('删除品牌');
        renderBrandsAdmin();
      }
    });

    // 门店设置与微信二维码
    document.getElementById('sWechatFile').addEventListener('change', async function () {
      if (!this.files.length) return;
      try {
        var res = await YX.Storage.uploadImageAsset(this.files[0], 'wechat_qr');
        state.siteData.store.wechatQr = res.url;
        await persistSiteData('更新门店微信二维码');
        renderStoreSettingsForm();
      } catch (e) {
        YX.showToast(e.message, 'error');
      }
      this.value = '';
    });

    document.getElementById('saveStoreBtn').addEventListener('click', async function () {
      var st = state.siteData.store;
      st.name = document.getElementById('sName').value.trim() || '云祥家具城';
      st.slogan = document.getElementById('sSlogan').value.trim();
      st.notice = document.getElementById('sNotice').value.trim();
      st.address = document.getElementById('sAddress').value.trim();
      st.parking = document.getElementById('sParking').value.trim();
      st.hours = document.getElementById('sHours').value.trim();
      st.phone = document.getElementById('sPhone').value.trim();
      st.backupPhones = document.getElementById('sBackupPhones').value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
      await persistSiteData('更新门店联系方式与公告');
    });

    document.getElementById('testTokenBtn').addEventListener('click', async function () {
      var tk = document.getElementById('sTokenInput').value.trim();
      var res = await YX.Storage.testGitHubConnection(tk);
      YX.showToast(res.message, res.ok ? 'success' : 'error');
      if (res.ok) {
        YX.Storage.setToken(tk);
        YX.Storage.setWorkMode('github');
        renderStatusBar();
      }
    });

    document.getElementById('savePwdBtn').addEventListener('click', savePasswordChange);

    // 批量拍图建款弹窗事件
    document.getElementById('batchPhotoCloseBtn').addEventListener('click', closeBatchPhotoModal);
    document.getElementById('batchPhotoCancelBtn').addEventListener('click', closeBatchPhotoModal);
    document.getElementById('batchTargetCat').addEventListener('change', function () { syncBatchTargetSub(''); });
    document.getElementById('batchModeSeg').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-batch-mode]');
      if (!btn) return;
      state.batchMode = btn.dataset.batchMode;
      document.querySelectorAll('#batchModeSeg button').forEach(function (b) { b.classList.toggle('active', b === btn); });
      renderBatchPhotoList();
    });
    var batchUploadZone = document.getElementById('batchPhotoUploadZone');
    var batchPhotoInput = document.getElementById('batchPhotoInput');
    batchUploadZone.addEventListener('click', function () { batchPhotoInput.click(); });
    batchPhotoInput.addEventListener('change', function () {
      handleBatchPhotoUpload(this.files);
      this.value = '';
    });
    document.getElementById('batchPhotoList').addEventListener('input', function (e) {
      var inp = e.target.closest('[data-batch-field]');
      if (!inp) return;
      var idx = parseInt(inp.dataset.batchIdx, 10);
      if (state.batchItems[idx]) state.batchItems[idx][inp.dataset.batchField] = inp.value;
    });
    document.getElementById('batchPhotoList').addEventListener('click', function (e) {
      var del = e.target.closest('[data-batch-del]');
      if (!del) return;
      state.batchItems.splice(parseInt(del.dataset.batchDel, 10), 1);
      renderBatchPhotoList();
    });
    document.getElementById('batchPhotoSubmitBtn').addEventListener('click', submitBatchPhotos);

    document.getElementById('exportBackupBtn').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(state.siteData, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'yunxiang-products-backup.json';
      a.click();
    });

    var clearTokenBtn = document.getElementById('clearTokenBtn');
    if (clearTokenBtn) {
      clearTokenBtn.addEventListener('click', function () {
        if (!confirm('确定清除保存在当前浏览器的 GitHub 令牌？下次线上同步需重新输入或扫码配对。')) return;
        YX.Storage.setToken('');
        YX.Storage.setWorkMode('draft');
        document.getElementById('sTokenInput').value = '';
        renderStatusBar();
        YX.showToast('已清除本机保存的 GitHub 令牌', 'success');
      });
    }

    // 换手机免手输令牌配对弹窗
    var pairModal = document.getElementById('devicePairModal');
    var pairBtn = document.getElementById('devicePairBtn');
    if (pairBtn && pairModal) {
      pairBtn.addEventListener('click', function () {
        if (!YX.Storage.getToken()) {
          YX.showToast('当前未连接 GitHub 令牌，请先填写并测试连接令牌', 'error');
          return;
        }
        document.getElementById('pairPwdInput').value = '';
        document.getElementById('pairResultBox').hidden = true;
        pairModal.classList.add('active');
      });
      document.getElementById('devicePairCloseBtn').addEventListener('click', function () {
        pairModal.classList.remove('active');
      });
      document.getElementById('generatePairBtn').addEventListener('click', async function () {
        var pwd = document.getElementById('pairPwdInput').value.trim();
        var hash = await YX.Storage.sha256hex(pwd);
        if (hash !== YX.Storage.getEffectivePwdSha(state.siteData)) {
          YX.showToast('管理密码不正确', 'error');
          return;
        }
        try {
          var code = await YX.Storage.encryptPairingCode(YX.Storage.getToken(), pwd);
          var url = global.location.origin + global.location.pathname + '?pair=' + encodeURIComponent(code);
          state.lastPairCode = code;
          state.lastPairUrl = url;
          YX.QR.drawQRCanvas(document.getElementById('pairQrCanvas'), url, 180);
          document.getElementById('pairUrlPreview').textContent = '配对密文：' + code;
          document.getElementById('pairResultBox').hidden = false;
          YX.showToast('已生成加密配对码，可直接让新手机扫码', 'success');
        } catch (err) {
          YX.showToast(err.message || '生成配对码失败', 'error');
        }
      });
      document.getElementById('copyPairUrlBtn').addEventListener('click', function () {
        if (state.lastPairUrl) YX.copyText(state.lastPairUrl, '已复制新手机免令牌直连链接');
      });
      document.getElementById('copyPairCodeBtn').addEventListener('click', function () {
        if (state.lastPairCode) YX.copyText(state.lastPairCode, '已复制配对密文');
      });
    }

    // 扫描清理仓库未引用图片
    var scanBtn = document.getElementById('scanUnusedBtn');
    var unusedBox = document.getElementById('unusedImgsBox');
    if (scanBtn && unusedBox) {
      scanBtn.addEventListener('click', async function () {
        if (!YX.Storage.getToken()) {
          YX.showToast('请先连接 GitHub 线上仓库后再扫描冗余图片', 'error');
          return;
        }
        scanBtn.disabled = true;
        scanBtn.textContent = '扫描中...';
        try {
          var unused = await YX.Storage.listUnusedRepoImages(state.siteData, state.gallery);
          state.unusedFiles = unused;
          unusedBox.hidden = false;
          if (unused.length === 0) {
            unusedBox.innerHTML = '<div class="field-hint">仓库非常干净，当前没有未被商品/展厅引用的多余图片。</div>';
          } else {
            var totalKb = Math.round(unused.reduce(function (sum, x) { return sum + (x.size || 0); }, 0) / 1024);
            unusedBox.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">' +
              '<strong style="font-size:13px">发现 ' + unused.length + ' 个未引用图片（约 ' + totalKb + ' KB）</strong>' +
              '<button type="button" class="btn btn-danger btn-sm" id="deleteUnusedBtn">一键清理全部</button>' +
            '</div>' +
            '<div class="unused-list">' +
            unused.map(function (f) {
              return '<div class="unused-row"><span>' + esc(f.name) + '</span><span>' + Math.round((f.size || 0) / 1024) + ' KB</span></div>';
            }).join('') +
            '</div>';
          }
        } catch (err) {
          YX.showToast(err.message || '扫描仓库图片失败', 'error');
        } finally {
          scanBtn.disabled = false;
          scanBtn.textContent = '扫描仓库冗余图片';
        }
      });

      unusedBox.addEventListener('click', async function (e) {
        var delBtn = e.target.closest('#deleteUnusedBtn');
        if (!delBtn || state.unusedFiles.length === 0) return;
        if (!confirm('确定从 GitHub 仓库永久删除这 ' + state.unusedFiles.length + ' 张未被引用的图片？')) return;
        delBtn.disabled = true;
        delBtn.textContent = '清理中...';
        try {
          var count = await YX.Storage.deleteRepoImages(state.unusedFiles);
          state.unusedFiles = [];
          unusedBox.innerHTML = '<div class="field-hint">已清理 ' + count + ' 张仓库冗余图片。</div>';
          YX.showToast('成功清理 ' + count + ' 张多余图片', 'success');
        } catch (err) {
          YX.showToast(err.message || '清理失败', 'error');
          delBtn.disabled = false;
          delBtn.textContent = '一键清理全部';
        }
      });
    }
  }

  function init() {
    var params = new URLSearchParams(global.location.search);
    var action = params.get('action');
    var cat = params.get('category');
    var sub = params.get('sub');
    var pair = params.get('pair');
    if (action || cat) {
      state.pendingIntent = { action: action, category: cat, sub: sub };
    }
    if (pair) {
      var pairInput = document.getElementById('loginPairCode');
      var pairDetails = document.getElementById('loginPairDetails');
      if (pairInput) pairInput.value = pair;
      if (pairDetails) pairDetails.open = true;
      document.getElementById('tokenFieldGroup').hidden = false;
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', global.location.pathname);
      }
    }

    bindEvents();
    if (YX.Storage.getToken()) {
      document.getElementById('tokenFieldGroup').hidden = true;
    }
    if (sessionStorage.getItem('yx_admin_authed') === '1') {
      enterWorkspace();
    }
  }

  init();
})(window);
