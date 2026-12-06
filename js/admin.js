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
    filterStatus: 'all',
    selectedIds: {},
    editingProductId: null,
    draftImages: [],
    draftPriceMode: 'consult',
    editingBrandId: null,
    posterType: 'store'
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

  // ── 登录与鉴权 ──
  async function verifyAndEnter(mode) {
    var pwd = document.getElementById('loginPassword').value.trim();
    var tokenInput = document.getElementById('loginToken').value.trim();
    var errEl = document.getElementById('loginError');
    errEl.style.display = 'none';

    if (!pwd) {
      showLoginErr('请输入管理密码');
      return;
    }
    var hash = await YX.Storage.sha256hex(pwd);
    if (hash !== YX.CONFIG.ADMIN_PWD_SHA) {
      showLoginErr('管理密码错误，请重新输入');
      return;
    }

    if (mode === 'github') {
      var token = tokenInput || YX.Storage.getToken();
      if (!token) {
        document.getElementById('tokenFieldGroup').hidden = false;
        showLoginErr('首次连接 GitHub 线上同步请填入令牌，或点击下方「进入本地草稿模式」体验');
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
    renderCategoryFilter();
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

  function renderCategoryFilter() {
    var sel = document.getElementById('adminCatFilter');
    var cur = sel.value || 'all';
    sel.innerHTML = '<option value="all">全部品类</option>' +
      Object.keys(YX.CATEGORIES).map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(YX.CATEGORIES[k].name) + '</option>';
      }).join('');
    sel.value = cur;
  }

  function getFilteredProducts() {
    var q = state.search.trim().toLowerCase();
    return state.siteData.products.filter(function (p) {
      if (state.filterCat !== 'all' && p.category !== state.filterCat) return false;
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
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--text-secondary)">暂无匹配商品，点击右上角「极速上新」添加。</td></tr>';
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
      renderPosterSelectors();
      YX.showToast(res.mode === 'github' ? '已保存并同步至线上' : '已保存到本地草稿', 'success');
    } catch (e) {
      YX.showToast(e.message, 'error');
    }
  }

  // ── 极速发布 / 编辑商品抽屉 ──
  function openProductDrawer(productId, cloneFromId) {
    var base = null;
    var lookupId = productId || cloneFromId;
    if (lookupId) {
      base = state.siteData.products.find(function (p) { return p.id === lookupId; });
    }

    state.editingProductId = productId || null;
    document.getElementById('drawerTitle').textContent = productId ? '编辑商品' : (cloneFromId ? '复制并发布相似新款' : '30秒极速上新');

    var p = base ? YX.normalizeProduct(base, 0) : YX.normalizeProduct({
      id: '',
      brand: '喜临门',
      name: '',
      category: 'mattress',
      sub: 'spring',
      priceMode: 'consult',
      inStock: true,
      status: 'on'
    }, 0);

    if (cloneFromId && !productId) {
      p.id = '';
      p.name = p.name + '（新款）';
    }

    state.draftImages = (p.images && p.images.length) ? p.images.slice() : (p.image ? [p.image] : []);
    state.draftPriceMode = p.priceMode || 'consult';

    document.getElementById('fName').value = p.name;
    document.getElementById('fBrand').value = p.brand;
    document.getElementById('fModel').value = p.model || '';
    document.getElementById('fTag').value = p.tag || '';
    document.getElementById('fInStock').checked = p.inStock !== false;
    document.getElementById('fPrice').value = p.price || '';
    document.getElementById('fPriceUnit').value = p.priceUnit || '';
    document.getElementById('fSize').value = (p.specs && p.specs.size) || '';
    document.getElementById('fMaterial').value = (p.specs && p.specs.material) || '';
    document.getElementById('fColor').value = (p.specs && p.specs.color) || '';
    document.getElementById('fWarranty').value = (p.specs && p.specs.warranty) || '';
    document.getElementById('fDesc').value = p.desc || '';
    document.getElementById('uploadStat').textContent = '';

    // 填充品类下拉
    var catSel = document.getElementById('fCategory');
    catSel.innerHTML = Object.keys(YX.CATEGORIES).map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(YX.CATEGORIES[k].name) + '</option>';
    }).join('');
    catSel.value = p.category;
    syncFormSubAndSizePresets(p.sub);
    syncFormBrandPicks();
    syncPriceModeUI();
    renderDraftThumbs();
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
      return;
    }
    wrap.innerHTML = state.draftImages.map(function (url, idx) {
      return '<div class="thumb-item">' +
        imgHtml(url, '商品图' + (idx + 1), '') +
        '<div class="thumb-controls">' +
          '<button type="button" class="cover-btn" data-thumb-cover="' + idx + '">' + (idx === 0 ? '封面' : '设封面') + '</button>' +
          '<div>' +
            '<button type="button" data-thumb-left="' + idx + '">←</button> ' +
            '<button type="button" data-thumb-del="' + idx + '">删</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function collectDrawerProduct() {
    var name = document.getElementById('fName').value.trim();
    var brand = document.getElementById('fBrand').value.trim() || '云祥严选';
    var model = document.getElementById('fModel').value.trim();
    var category = document.getElementById('fCategory').value;
    var sub = document.getElementById('fSub').value;
    var tag = document.getElementById('fTag').value.trim();
    var inStock = document.getElementById('fInStock').checked;
    var price = document.getElementById('fPrice').value.trim();
    var priceUnit = document.getElementById('fPriceUnit').value.trim();
    var size = document.getElementById('fSize').value.trim();
    var material = document.getElementById('fMaterial').value.trim();
    var color = document.getElementById('fColor').value.trim();
    var warranty = document.getElementById('fWarranty').value.trim();
    var desc = document.getElementById('fDesc').value.trim();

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
      inStock: inStock,
      status: 'on',
      specs: { size: size, material: material, color: color, warranty: warranty },
      images: state.draftImages.slice(),
      image: state.draftImages[0] || '',
      updatedAt: new Date().toISOString()
    }, 0);
  }

  function updateLivePreview() {
    var p = collectDrawerProduct();
    var box = document.getElementById('livePreviewBox');
    var info = resolveThumb(p.image);
    var imgTag = info.primary
      ? '<img src="' + esc(info.primary) + '" alt="预览">'
      : '<div style="aspect-ratio:4/3;background:var(--bg-subtle);display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px">待上传实拍图</div>';
    box.innerHTML = '<div class="preview-card">' +
      imgTag +
      '<div class="preview-card-body">' +
        '<div style="font-size:13px;color:var(--brand-accent);font-weight:600">' + esc(p.brand) + (p.tag ? ' · ' + esc(p.tag) : '') + '</div>' +
        '<div style="font-weight:700;margin-top:4px">' + esc(p.name) + '</div>' +
        '<div style="font-size:13px;color:var(--text-secondary);margin-top:4px">' + esc((p.specs && p.specs.size) || p.desc || '门店实拍现货') + '</div>' +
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
      for (var i = 0; i < files.length; i++) {
        var res = await YX.Storage.uploadImageAsset(files[i], 'product');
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
  }

  async function renderActivePoster() {
    var canvas = document.getElementById('posterPreviewCanvas');
    var baseUrl = (document.getElementById('posterPublicUrl').value.trim() || YX.getPublicBaseUrl()).replace(/\/?$/, '/');
    try { localStorage.setItem(YX.CONFIG.KEYS.PUBLIC_URL, baseUrl); } catch (e) {}

    var targetUrl = baseUrl + 'index.html';
    document.getElementById('posterProductWrap').style.display = state.posterType === 'product' ? 'block' : 'none';
    document.getElementById('posterCatWrap').style.display = state.posterType === 'category' ? 'block' : 'none';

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
      return '<div class="admin-gallery-card">' +
        imgHtml(img.url, img.caption || '展厅实拍', '') +
        '<div class="admin-gallery-body">' +
          '<input type="text" class="input" style="min-height:34px;font-size:13px" placeholder="实拍区域说明（如：二楼床垫区）" value="' + esc(img.caption || '') + '" data-gal-caption="' + idx + '">' +
          '<div style="display:flex;gap:6px">' +
            '<button type="button" class="btn btn-outline btn-sm" data-gal-move="-1" data-gal-idx="' + idx + '">前移</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-gal-move="1" data-gal-idx="' + idx + '">后移</button>' +
            '<button type="button" class="btn btn-danger btn-sm" data-gal-del="' + idx + '">删除</button>' +
          '</div>' +
        '</div>' +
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

    // 顶部上新按钮
    document.querySelectorAll('[data-open-new-product]').forEach(function (btn) {
      btn.addEventListener('click', function () { openProductDrawer(null, null); });
    });

    // 搜索与筛选
    document.getElementById('adminSearch').addEventListener('input', function () {
      state.search = this.value;
      renderProductTable();
    });
    document.getElementById('adminCatFilter').addEventListener('change', function () {
      state.filterCat = this.value;
      renderProductTable();
    });
    document.getElementById('adminStatusFilter').addEventListener('change', function () {
      state.filterStatus = this.value;
      renderProductTable();
    });

    // 表格操作委托
    document.getElementById('productsTbody').addEventListener('click', async function (e) {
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

    var uploadZone = document.getElementById('productUploadZone');
    var productFilesInput = document.getElementById('productFilesInput');
    uploadZone.addEventListener('click', function () { productFilesInput.click(); });
    productFilesInput.addEventListener('change', function () {
      handleProductFilesUpload(this.files);
      this.value = '';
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
    ['posterProductSelect', 'posterCatSelect', 'posterPublicUrl'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', renderActivePoster);
    });
    document.getElementById('downloadPosterBtn').addEventListener('click', function () {
      YX.QR.downloadCanvasPng(document.getElementById('posterPreviewCanvas'), '云祥家具城-' + state.posterType + '-海报.png');
      YX.showToast('海报 PNG 已导出', 'success');
    });
    document.getElementById('copyPosterLinkBtn').addEventListener('click', function () {
      YX.copyText(document.getElementById('posterTargetUrl').textContent, '已复制扫码直达链接');
    });

    // 展厅实拍批量上传与管理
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

    document.getElementById('exportBackupBtn').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(state.siteData, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'yunxiang-products-backup.json';
      a.click();
    });
  }

  function init() {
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
