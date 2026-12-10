// 云祥家具城 客户端选品画册、心愿单、多图详情与扫码分享交互
(function (global) {
  'use strict';

  var YX = global.YX;
  var esc = YX.escapeHtml;

  var state = {
    siteData: YX.normalizeSiteData({}),
    gallery: [],
    category: 'all',
    sub: 'all',
    brand: 'all',
    sort: 'featured',
    query: '',
    wishlist: loadWishlist(),
    wishlistVariants: loadWishlistVariants(),
    recentIds: loadRecentIds(),
    activeProduct: null,
    activeVariantIdx: 0,
    activeImgIdx: 0,
    variantOverrideImg: '',
    lightboxList: [],
    lightboxIdx: 0,
    lightboxProduct: null,
    lbScale: 1,
    lbTx: 0,
    lbTy: 0,
    lbTheme: 'warm',
    quizStep: 0,
    quizAnswers: {},
    compareOpen: false,
    hotspotPid: ''
  };

  function loadJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function loadWishlist() {
    var arr = loadJsonStorage(YX.CONFIG.KEYS.WISHLIST, []);
    return Array.isArray(arr) ? arr : [];
  }

  function loadWishlistVariants() {
    var obj = loadJsonStorage('yxf_wishlist_variants', {});
    return obj && typeof obj === 'object' ? obj : {};
  }

  function loadRecentIds() {
    var arr = loadJsonStorage('yxf_recent', []);
    return Array.isArray(arr) ? arr : [];
  }

  function saveWishlist() {
    try {
      localStorage.setItem(YX.CONFIG.KEYS.WISHLIST, JSON.stringify(state.wishlist));
      localStorage.setItem('yxf_wishlist_variants', JSON.stringify(state.wishlistVariants));
    } catch (e) {}
    updateWishlistBadges();
  }

  function recordRecentProduct(id) {
    if (!id) return;
    state.recentIds = [id].concat(state.recentIds.filter(function (x) { return x !== id; })).slice(0, 8);
    try {
      localStorage.setItem('yxf_recent', JSON.stringify(state.recentIds));
    } catch (e) {}
    renderRecentStrip();
  }

  function isWished(id) {
    return state.wishlist.indexOf(id) !== -1;
  }

  function toggleWish(id, variantIdx) {
    var idx = state.wishlist.indexOf(id);
    YX.haptic(12);
    if (idx === -1) {
      state.wishlist.push(id);
      if (typeof variantIdx === 'number') state.wishlistVariants[id] = variantIdx;
      YX.showToast('已加入意向清单', 'success');
    } else {
      state.wishlist.splice(idx, 1);
      delete state.wishlistVariants[id];
      YX.showToast('已移出意向清单');
    }
    saveWishlist();
    renderProducts();
    if (state.activeProduct && state.activeProduct.id === id) {
      updateDetailWishBtn();
    }
  }

  function updateWishlistBadges() {
    var activeIds = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') activeIds[p.id] = true;
    });
    var validCount = state.wishlist.filter(function (id) { return activeIds[id]; }).length;
    document.querySelectorAll('[data-wish-badge]').forEach(function (el) {
      el.textContent = validCount > 0 ? String(validCount) : '';
      el.setAttribute('data-zero', validCount === 0 ? 'true' : 'false');
    });
  }

  global.__yxHandleImgErr = function (img, primary, fallback) {
    if (!img) return;
    var step = img.getAttribute('data-fb-step') || '0';
    var pic = img.parentNode && img.parentNode.tagName === 'PICTURE' ? img.parentNode : null;
    if (step === '0' && pic) {
      var srcNode = pic.querySelector('source');
      if (srcNode) srcNode.remove();
      img.setAttribute('data-fb-step', '1');
      if (primary && img.currentSrc !== primary) {
        img.src = primary;
        return;
      }
    }
    if (step !== '2' && fallback && fallback !== primary) {
      img.setAttribute('data-fb-step', '2');
      img.src = fallback;
      return;
    }
    img.onerror = null;
    img.style.display = 'none';
  };

  function withViewTransition(fn) {
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && typeof document.startViewTransition === 'function') {
      try {
        return document.startViewTransition(fn);
      } catch (e) {}
    }
    return fn();
  }

  function imgTagHtml(src, alt, opts) {
    var eager = opts && opts.eager;
    var primary = YX.resolveImageUrl(src);
    var fallback = YX.getFallbackRawUrl(primary) || '';
    var webp = YX.getWebpCandidateUrl(primary);
    var prioAttr = eager ? ' fetchpriority="high"' : ' loading="lazy"';
    var onErr = 'window.__yxHandleImgErr(this,\'' + esc(primary) + '\',\'' + esc(fallback) + '\')';
    var imgTag = '<img src="' + esc(primary) + '" alt="' + esc(alt) + '"' + prioAttr + ' decoding="async" onerror="' + onErr + '">';
    if (webp) {
      return '<picture><source srcset="' + esc(webp) + '" type="image/webp">' + imgTag + '</picture>';
    }
    return imgTag;
  }

  function getUrlParams() {
    var params = new URLSearchParams(global.location.search);
    return {
      category: params.get('category') || 'all',
      sub: params.get('sub') || 'all',
      brand: params.get('brand') || 'all',
      product: params.get('product') || ''
    };
  }

  function syncUrlParams() {
    if (!global.history || !global.history.replaceState) return;
    var url = new URL(global.location.href);
    if (state.category && state.category !== 'all') url.searchParams.set('category', state.category);
    else url.searchParams.delete('category');
    if (state.sub && state.sub !== 'all') url.searchParams.set('sub', state.sub);
    else url.searchParams.delete('sub');
    if (state.brand && state.brand !== 'all') url.searchParams.set('brand', state.brand);
    else url.searchParams.delete('brand');
    url.searchParams.delete('product');
    global.history.replaceState(null, '', url.toString());
  }

  function renderStoreHeader() {
    var st = state.siteData.store;
    setText('brandWordmark', st.name);
    setText('introTitle', st.name);
    setText('introSlogan', st.slogan);
    setText('introNotice', st.notice || '');
    setText('storeAddressVal', st.address);
    setText('storeParkingVal', st.parking);
    setText('storeHoursVal', st.hours);
    setText('footerStoreCopy', '© 2026 ' + st.name + ' · ' + st.address);

    var phoneDisplay = YX.formatPhoneDisplay(st.phone);
    var phoneLink = document.getElementById('storePrimaryPhone');
    if (phoneLink) {
      phoneLink.textContent = phoneDisplay;
      phoneLink.href = 'tel:' + st.phone;
    }

    var backupEl = document.getElementById('storeBackupPhones');
    if (backupEl) {
      backupEl.innerHTML = (st.backupPhones || []).map(function (num) {
        return '<a href="tel:' + esc(num) + '">' + esc(YX.formatPhoneDisplay(num)) + '</a>';
      }).join(' · ') || '暂无';
    }

    document.querySelectorAll('[data-primary-tel]').forEach(function (a) {
      a.href = 'tel:' + st.phone;
    });

    var amapLink = document.getElementById('amapNavLink');
    if (amapLink && st.amap) {
      amapLink.href = 'https://uri.amap.com/marker?position=' +
        encodeURIComponent(st.amap.lng + ',' + st.amap.lat) +
        '&name=' + encodeURIComponent(st.amap.name || st.name) + '&src=web';
    }

    var biz = YX.getStoreBusinessStatus(st.hours);
    ['bizStatusHero', 'bizStatusStore'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('open', biz.isOpen);
      var spans = el.querySelectorAll('span');
      if (spans.length >= 2) {
        spans[1].textContent = biz.badgeText + ' · ' + biz.detailText;
      } else {
        el.innerHTML = '<span class="biz-dot"></span><span>' + esc(biz.badgeText + ' · ' + biz.detailText) + '</span>';
      }
    });
  }

  function renderBrandFilterOptions() {
    var sel = document.getElementById('brandFilter');
    if (!sel) return;
    var brandsMap = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off' && p.brand) brandsMap[p.brand] = true;
    });
    var list = Object.keys(brandsMap);
    var opts = '<option value="all">全部品牌</option>' +
      list.map(function (b) {
        return '<option value="' + esc(b) + '">' + esc(b) + '</option>';
      }).join('');
    sel.innerHTML = opts;
    sel.value = brandsMap[state.brand] ? state.brand : 'all';
  }

  function renderCategoryTabs() {
    var container = document.getElementById('categoryTabs');
    if (!container) return;
    var keys = ['all'].concat(Object.keys(YX.CATEGORIES));
    container.innerHTML = keys.map(function (k) {
      var label = k === 'all' ? '全部商品' : YX.CATEGORIES[k].name;
      var active = state.category === k ? ' active' : '';
      return '<button type="button" class="cat-tab' + active + '" data-cat="' + esc(k) + '">' + esc(label) + '</button>';
    }).join('');
    renderSubTabs();
  }

  function renderSubTabs() {
    var subWrap = document.getElementById('subTabs');
    if (!subWrap) return;
    var cat = YX.CATEGORIES[state.category];
    if (!cat || !cat.subs || cat.subs.length === 0) {
      subWrap.hidden = true;
      subWrap.innerHTML = '';
      return;
    }
    subWrap.hidden = false;
    var items = [{ id: 'all', name: '全部' + cat.name }].concat(cat.subs);
    subWrap.innerHTML = items.map(function (s) {
      var active = state.sub === s.id ? ' active' : '';
      return '<button type="button" class="sub-tab' + active + '" data-sub="' + esc(s.id) + '">' + esc(s.name) + '</button>';
    }).join('');
  }

  function getFilteredProducts() {
    var q = state.query.trim().toLowerCase();
    var list = state.siteData.products.filter(function (p) {
      if (p.status === 'off') return false;
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (state.category !== 'all' && state.sub !== 'all' && p.sub !== state.sub) return false;
      if (state.brand !== 'all' && p.brand !== state.brand) return false;
      if (q) {
        var hay = [
          p.name, p.brand, p.model, p.desc, p.tag,
          YX.getCategoryName(p.category), YX.getSubName(p.category, p.sub),
          p.specs && p.specs.size, p.specs && p.specs.material, p.specs && p.specs.color
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (state.sort === 'newest') {
      list = list.slice().sort(function (a, b) {
        return String(b.updatedAt || b.id).localeCompare(String(a.updatedAt || a.id));
      });
    } else if (state.sort === 'priceAsc') {
      list = list.slice().sort(function (a, b) {
        var pa = parseFloat(a.price) || 9999999;
        var pb = parseFloat(b.price) || 9999999;
        return pa - pb;
      });
    }
    return list;
  }

  function isMerchantSession() {
    try {
      return Boolean(YX.Storage.getToken() || sessionStorage.getItem('yx_admin_authed') === '1');
    } catch (e) {
      return false;
    }
  }

  function buildAdminActionUrl(action) {
    var params = new URLSearchParams();
    params.set('action', action || 'add');
    if (state.category && state.category !== 'all') params.set('category', state.category);
    if (state.category && state.category !== 'all' && state.sub && state.sub !== 'all') params.set('sub', state.sub);
    return 'admin.html?' + params.toString();
  }

  function renderProducts() {
    var grid = document.getElementById('productGrid');
    var countEl = document.getElementById('resultCount');
    if (!grid) return;

    var items = getFilteredProducts();
    var catName = state.category === 'all' ? '全店商品' : YX.getCategoryName(state.category);
    var merchantMode = isMerchantSession();

    if (countEl) {
      var quickLink = merchantMode
        ? ' <a href="' + esc(buildAdminActionUrl('add')) + '" style="margin-left:8px;color:var(--brand-accent);font-weight:600;text-decoration:underline">+ 为「' + esc(catName) + '」加图</a>'
        : '';
      countEl.innerHTML = esc(catName + ' · 共 ' + items.length + ' 款在售') + quickLink;
    }

    if (items.length === 0) {
      var merchantBtns = merchantMode
        ? '<div style="margin-top:14px;display:inline-flex;gap:10px;flex-wrap:wrap;justify-content:center">' +
            '<a href="' + esc(buildAdminActionUrl('batch')) + '" class="btn btn-primary btn-sm">批量拍图直传「' + esc(catName) + '」</a>' +
            '<a href="' + esc(buildAdminActionUrl('add')) + '" class="btn btn-outline btn-sm">+ 添加单款商品</a>' +
          '</div>'
        : '';
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1">' +
        '<h3>未找到匹配商品</h3>' +
        '<p>可以尝试清空搜索词或切换其他品类，也可以直接拨打电话咨询门店现货。</p>' +
        merchantBtns +
        '</div>';
      return;
    }

    grid.innerHTML = items.map(function (p, idx) {
      var wished = isWished(p.id);
      var subLabel = YX.getSubName(p.category, p.sub) || YX.getCategoryName(p.category);
      var specParts = [];
      if (p.specs && p.specs.size) specParts.push(p.specs.size);
      if (p.specs && p.specs.material) specParts.push(p.specs.material);
      var summary = specParts.join(' · ') || p.desc || '门店实拍现货，欢迎到店试体验';
      var priceText = YX.formatPrice(p);
      var stockText = p.inStock !== false ? '展厅现货' : subLabel;

      return '<article class="product-card" data-product-id="' + esc(p.id) + '">' +
        '<div class="product-media" data-open-detail="' + esc(p.id) + '">' +
          (p.image ? imgTagHtml(p.image, p.name, { eager: idx < 4 }) : '<div class="product-placeholder">暂无图片</div>') +
          '<button type="button" class="wish-toggle' + (wished ? ' saved' : '') + '" data-wish-id="' + esc(p.id) + '" aria-label="收藏到意向单">' +
            '<svg viewBox="0 0 24 24" fill="' + (wished ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="product-body">' +
          '<div class="product-meta"><span>' + esc(p.brand) + (p.tag ? ' · ' + esc(p.tag) : '') + '</span><span>' + esc(stockText) + '</span></div>' +
          '<h3 class="product-title" data-open-detail="' + esc(p.id) + '">' + esc(p.name) + '</h3>' +
          '<p class="product-spec-line">' + esc(summary) + '</p>' +
          '<div class="product-footer">' +
            '<span class="product-price">' + esc(priceText) + '</span>' +
            '<button type="button" class="product-detail-link" data-open-detail="' + esc(p.id) + '">查看详情</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderBrands() {
    var wrap = document.getElementById('brandsGrid');
    if (!wrap) return;
    var brands = state.siteData.brands || [];
    if (brands.length === 0) {
      wrap.innerHTML = '<div class="empty-box">暂无品牌信息</div>';
      return;
    }
    wrap.innerHTML = brands.map(function (b) {
      return '<article class="brand-card" data-filter-brand="' + esc(b.name) + '">' +
        '<div class="brand-media">' +
          (b.image ? imgTagHtml(b.image, b.name) : '<div class="product-placeholder">' + esc(b.name) + '</div>') +
        '</div>' +
        '<div class="brand-body">' +
          '<span class="brand-role">' + esc(b.badge || '官方合作') + '</span>' +
          '<h3 class="brand-name">' + esc(b.name) + '</h3>' +
          '<p class="brand-desc">' + esc(b.desc) + '</p>' +
          '<span class="brand-link">点击查看该品牌在售款式 →</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderGallery() {
    var grid = document.getElementById('galleryGrid');
    if (!grid) return;
    if (!state.gallery || state.gallery.length === 0) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1"><h3>展厅实拍整理中</h3><p>欢迎直接到恭城燕新路展厅现场体验。</p></div>';
      return;
    }
    var activeProducts = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') activeProducts[p.id] = p;
    });

    grid.innerHTML = state.gallery.map(function (item, idx) {
      var validHotspots = (item.hotspots || []).filter(function (h) {
        return Boolean(activeProducts[h.productId]);
      });
      var hotspotsHtml = validHotspots.map(function (h) {
        var prod = activeProducts[h.productId];
        var label = h.label || prod.name;
        return '<button type="button" class="hotspot-pin" style="left:' + h.x + '%;top:' + h.y + '%" data-hotspot-pid="' + esc(h.productId) + '">' +
          '<span class="hotspot-dot" aria-hidden="true"></span>' +
          '<span class="hotspot-label">' + esc(label) + '</span>' +
        '</button>';
      }).join('');

      var suiteBar = validHotspots.length > 0
        ? '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 2px">' +
            '<span style="font-size:12px;color:var(--text-secondary)">点击圆点查看单品，共 ' + validHotspots.length + ' 件搭配</span>' +
            '<button type="button" class="btn btn-outline btn-sm" data-collect-room="' + idx + '">整套加意向单</button>' +
          '</div>'
        : '';

      return '<div class="gallery-card-wrap">' +
        '<div class="gallery-card" data-gallery-idx="' + idx + '">' +
          imgTagHtml(item.url, item.caption || '云祥家具城展厅实拍') +
          hotspotsHtml +
          (item.caption ? '<div class="gallery-caption">' + esc(item.caption) + '</div>' : '') +
        '</div>' +
        suiteBar +
      '</div>';
    }).join('');
  }

  function renderRecentStrip() {
    var strip = document.getElementById('recentStrip');
    if (!strip) return;
    var productsById = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') productsById[p.id] = p;
    });
    var recents = state.recentIds.map(function (id) { return productsById[id]; }).filter(Boolean);
    if (recents.length === 0) {
      strip.hidden = true;
      strip.innerHTML = '';
      return;
    }
    strip.hidden = false;
    strip.innerHTML = '<span style="font-size:12px;color:var(--text-muted);flex-shrink:0">最近看过：</span>' +
      recents.map(function (p) {
        var thumb = p.image ? YX.resolveImageUrl(p.image) : '';
        return '<button type="button" class="recent-chip" data-recent-id="' + esc(p.id) + '">' +
          (thumb ? '<img src="' + esc(YX.getWebpCandidateUrl(thumb) || thumb) + '" alt="">' : '') +
          '<span>' + esc(p.name) + '</span>' +
        '</button>';
      }).join('');
  }

  function showHotspotPopover(productId, anchorEl) {
    var pop = document.getElementById('hotspotPopover');
    if (!pop) return;
    var product = state.siteData.products.find(function (p) { return p.id === productId; });
    if (!product) return;
    state.hotspotPid = productId;
    var thumb = product.image ? YX.resolveImageUrl(product.image) : '';
    var wished = isWished(product.id);
    pop.innerHTML = '<div class="hotspot-pop-top">' +
      (thumb ? '<img src="' + esc(YX.getWebpCandidateUrl(thumb) || thumb) + '" alt="' + esc(product.name) + '">' : '') +
      '<div style="min-width:0;flex:1">' +
        '<div style="font-size:12px;color:var(--text-muted)">' + esc(product.brand) + '</div>' +
        '<div style="font-size:14px;font-weight:700;color:var(--brand-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(product.name) + '</div>' +
        '<div style="font-size:13px;font-weight:600;color:var(--brand-accent);margin-top:2px">' + esc(YX.formatPrice(product)) + '</div>' +
      '</div>' +
      '<button type="button" data-close-hotspot aria-label="关闭" style="font-size:18px;padding:4px 8px;color:var(--text-muted)">&times;</button>' +
    '</div>' +
    '<div class="hotspot-pop-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-hotspot-detail="' + esc(product.id) + '">看多图详情</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-hotspot-wish="' + esc(product.id) + '">' + (wished ? '已在意向单' : '+ 意向单') + '</button>' +
    '</div>';

    pop.classList.add('active');
    if (anchorEl) {
      var rect = anchorEl.getBoundingClientRect();
      var pw = Math.min(300, global.innerWidth - 24);
      var left = Math.max(12, Math.min(global.innerWidth - pw - 12, rect.left + rect.width / 2 - pw / 2));
      var top = rect.bottom + 10;
      if (top + 140 > global.innerHeight) {
        top = Math.max(12, rect.top - 146);
      }
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(top) + 'px';
    }
  }

  function hideHotspotPopover() {
    var pop = document.getElementById('hotspotPopover');
    if (pop) pop.classList.remove('active');
    state.hotspotPid = '';
  }

  function getActiveVariant() {
    var p = state.activeProduct;
    if (!p || !Array.isArray(p.variants) || p.variants.length === 0) return null;
    return p.variants[state.activeVariantIdx] || p.variants[0];
  }

  function renderDetailVariantsAndSpecs() {
    var product = state.activeProduct;
    if (!product) return;

    var variantsWrap = document.getElementById('detailVariantsWrap');
    var variantsEl = document.getElementById('detailVariants');
    var variants = Array.isArray(product.variants) ? product.variants : [];

    if (variants.length > 0) {
      variantsWrap.hidden = false;
      if (state.activeVariantIdx >= variants.length) state.activeVariantIdx = 0;
      variantsEl.innerHTML = variants.map(function (v, idx) {
        var active = idx === state.activeVariantIdx ? ' active' : '';
        var dot = v.swatchColor ? '<span class="swatch-dot" style="background:' + esc(v.swatchColor) + '" aria-hidden="true"></span>' : '';
        return '<button type="button" class="variant-btn' + active + '" data-variant-idx="' + idx + '">' + dot + esc(v.label || v.size) + '</button>';
      }).join('');
    } else {
      variantsWrap.hidden = true;
      variantsEl.innerHTML = '';
    }

    var activeVar = getActiveVariant();
    var priceText = activeVar ? YX.formatVariantPrice(activeVar, product) : YX.formatPrice(product);
    setText('detailPrice', priceText);

    var arBtn = document.getElementById('detailArBtn');
    if (arBtn) {
      var isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      var isAndroid = /Android/i.test(navigator.userAgent || '');
      if (isIOS && product.arUsdz) {
        arBtn.href = YX.resolveImageUrl(product.arUsdz);
        arBtn.hidden = false;
      } else if (isAndroid && product.arGlb) {
        arBtn.href = 'https://arvr.google.com/scene-viewer/1.0?file=' + encodeURIComponent(YX.resolveImageUrl(product.arGlb)) + '&mode=ar_preferred';
        arBtn.hidden = false;
      } else {
        arBtn.hidden = true;
      }
    }

    var specs = product.specs || {};
    var sizeText = (activeVar && activeVar.size) ? activeVar.size : (specs.size || '多尺寸可选 / 详情到店咨询');
    var specRows = [
      ['所属品类', YX.getCategoryName(product.category) + (product.sub ? ' / ' + YX.getSubName(product.category, product.sub) : '')],
      ['参考尺寸', sizeText],
      ['主要材质', specs.material || '环保实木/亲肤面料（到店可看实物小样）'],
      ['可选颜色', specs.color || '展厅实拍色 / 支持定制'],
      ['质保服务', specs.warranty || '门店官方售后保障']
    ];
    document.getElementById('detailSpecs').innerHTML = specRows.map(function (row) {
      return '<div class="spec-row"><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');
  }

  // 商品详情抽屉
  function openProductDetail(productId) {
    var product = null;
    for (var i = 0; i < state.siteData.products.length; i++) {
      if (state.siteData.products[i].id === productId) {
        product = state.siteData.products[i];
        break;
      }
    }
    if (!product) return;

    state.activeProduct = product;
    state.activeVariantIdx = 0;
    state.activeImgIdx = 0;
    state.variantOverrideImg = '';
    recordRecentProduct(product.id);

    setText('detailBrand', product.brand + (product.model ? ' · 型号 ' + product.model : ''));
    setText('detailTitle', product.name);

    var stockEl = document.getElementById('detailStock');
    if (stockEl) {
      var inStock = product.inStock !== false;
      stockEl.textContent = inStock ? '展厅现货 · 欢迎试坐试躺' : '门店可预订';
      stockEl.className = 'detail-stock' + (inStock ? '' : ' order');
    }

    renderDetailVariantsAndSpecs();
    setText('detailDesc', product.desc || '恭城燕新路实体展厅精选款式，支持全城送货上门与免费安装。');
    renderDetailGallery();
    updateDetailWishBtn();

    openModal('detailModal');
  }

  function renderDetailGallery() {
    var p = state.activeProduct;
    if (!p) return;
    var imgs = (p.images && p.images.length) ? p.images : (p.image ? [p.image] : []);
    var imgEl = document.getElementById('detailMainImg');
    var prevBtn = document.getElementById('detailImgPrev');
    var nextBtn = document.getElementById('detailImgNext');
    var dotsEl = document.getElementById('detailDots');

    if (imgs.length === 0) {
      imgEl.style.display = 'none';
      prevBtn.style.display = 'none';
      nextBtn.style.display = 'none';
      dotsEl.innerHTML = '';
      return;
    }

    if (state.activeImgIdx >= imgs.length) state.activeImgIdx = 0;
    if (state.activeImgIdx < 0) state.activeImgIdx = imgs.length - 1;

    var activeRaw = state.variantOverrideImg || imgs[state.activeImgIdx];
    var src = YX.resolveImageUrl(activeRaw);
    var webp = YX.getWebpCandidateUrl(src);
    var fb = YX.getFallbackRawUrl(src);
    imgEl.style.display = 'block';
    imgEl.onerror = function () {
      if (webp && imgEl.src === webp) {
        imgEl.src = src;
        return;
      }
      if (fb && imgEl.src !== fb) {
        imgEl.onerror = null;
        imgEl.src = fb;
        return;
      }
      imgEl.onerror = null;
    };
    imgEl.src = webp || src;
    imgEl.alt = p.name;

    var multi = imgs.length > 1;
    prevBtn.style.display = multi ? 'flex' : 'none';
    nextBtn.style.display = multi ? 'flex' : 'none';
    dotsEl.innerHTML = multi ? imgs.map(function (_, i) {
      return '<button type="button" class="gallery-dot' + (i === state.activeImgIdx ? ' active' : '') + '" data-dot-idx="' + i + '" aria-label="第' + (i + 1) + '张"></button>';
    }).join('') : '';
  }

  function updateDetailWishBtn() {
    var btn = document.getElementById('detailWishBtn');
    if (!btn || !state.activeProduct) return;
    var saved = isWished(state.activeProduct.id);
    btn.textContent = saved ? '已在意向单' : '加入意向单';
    btn.className = 'btn ' + (saved ? 'btn-accent' : 'btn-outline');
  }

  // 意向单弹窗
  function getWishedItemsDetailed() {
    var productsById = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') productsById[p.id] = p;
    });
    return state.wishlist.map(function (id) {
      var p = productsById[id];
      if (!p) return null;
      var vIdx = state.wishlistVariants[id];
      var v = (typeof vIdx === 'number' && Array.isArray(p.variants)) ? p.variants[vIdx] : null;
      return { product: p, variant: v };
    }).filter(Boolean);
  }

  function renderWishlistModal() {
    var listEl = document.getElementById('wishList');
    var actionsEl = document.getElementById('wishActions');
    var noteField = document.getElementById('wishNoteField');
    var compareWrap = document.getElementById('wishCompareWrap');
    var compareBtn = document.getElementById('wishCompareBtn');
    var entries = getWishedItemsDetailed();

    if (entries.length === 0) {
      listEl.innerHTML = '<div class="empty-box"><h3>意向清单还是空的</h3><p>浏览商品时点击右上角爱心，可在这里集中对比并一键生成微信询价长图。</p></div>';
      actionsEl.style.display = 'none';
      if (noteField) noteField.style.display = 'none';
      if (compareWrap) compareWrap.hidden = true;
      return;
    }

    actionsEl.style.display = 'flex';
    if (noteField) noteField.style.display = 'block';
    if (compareBtn) compareBtn.style.display = entries.length >= 2 ? 'inline-flex' : 'none';

    listEl.innerHTML = entries.map(function (entry) {
      var p = entry.product;
      var v = entry.variant;
      var priceTxt = v ? YX.formatVariantPrice(v, p) : YX.formatPrice(p);
      var sizeTxt = (v && v.size) || (p.specs && p.specs.size) || '';
      var specBadge = v && v.label ? (' · 已选 ' + v.label) : '';
      return '<div class="wish-item">' +
        (p.image ? imgTagHtml(p.image, p.name) : '<img alt="">') +
        '<div class="wish-info">' +
          '<h4>' + esc(p.brand) + ' · ' + esc(p.name) + '</h4>' +
          '<p>' + esc(priceTxt + specBadge + (sizeTxt ? ' · ' + sizeTxt : '')) + '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-open-wish-detail="' + esc(p.id) + '">查看</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-remove-wish="' + esc(p.id) + '">移除</button>' +
      '</div>';
    }).join('');

    if (compareWrap) {
      if (state.compareOpen && entries.length >= 2) {
        var cols = entries.slice(0, 3);
        var rows = [
          ['名称', function (e) { return '<strong>' + esc(e.product.name) + '</strong>'; }],
          ['品牌/型号', function (e) { return esc(e.product.brand + (e.product.model ? ' ' + e.product.model : '')); }],
          ['参考报价', function (e) { return esc(e.variant ? YX.formatVariantPrice(e.variant, e.product) : YX.formatPrice(e.product)); }],
          ['规格尺寸', function (e) { return esc((e.variant && e.variant.size) || (e.product.specs && e.product.specs.size) || '到店咨询'); }],
          ['核心材质', function (e) { return esc((e.product.specs && e.product.specs.material) || '门店实拍'); }],
          ['质保售后', function (e) { return esc((e.product.specs && e.product.specs.warranty) || '门店质保'); }],
          ['展厅状态', function (e) { return e.product.inStock !== false ? '展厅现货可试' : '门店可预订'; }]
        ];
        compareWrap.hidden = false;
        compareWrap.innerHTML = '<table class="compare-table"><tbody>' +
          rows.map(function (r) {
            return '<tr><th>' + esc(r[0]) + '</th>' + cols.map(function (c) {
              return '<td>' + r[1](c) + '</td>';
            }).join('') + '</tr>';
          }).join('') +
        '</tbody></table>';
      } else {
        compareWrap.hidden = true;
      }
    }
  }

  function copyWishlistAndOpenWechat() {
    var entries = getWishedItemsDetailed();
    if (entries.length === 0) return;
    YX.haptic(12);
    var noteEl = document.getElementById('wishCustomerNote');
    var note = noteEl ? noteEl.value.trim() : '';
    var lines = ['您好，我在云祥家具城选了几款意向家具，想咨询报价与展厅现货：'];
    entries.forEach(function (entry, i) {
      var p = entry.product;
      var v = entry.variant;
      var model = p.model ? '（' + p.model + '）' : '';
      var spec = v ? ('，已选规格：' + (v.label || v.size)) : (p.specs && p.specs.size ? '，尺寸：' + p.specs.size : '');
      lines.push((i + 1) + '. ' + p.brand + ' ' + p.name + model + spec);
    });
    if (note) lines.push('户型/尺寸备注：' + note);
    YX.copyText(lines.join('\n'), '已复制意向清单，可直接粘贴到微信发送');
    closeModal('wishlistModal');
    openWechatModal();
  }

  async function openWishlistPosterModal() {
    var entries = getWishedItemsDetailed();
    if (entries.length === 0) return;
    YX.haptic(12);
    var noteEl = document.getElementById('wishCustomerNote');
    var note = noteEl ? noteEl.value.trim() : '';
    var canvas = document.getElementById('wishlistPosterCanvas');
    var shareUrl = global.location.origin + global.location.pathname;
    openModal('wishlistPosterModal');
    await YX.QR.renderWishlistPoster(canvas, {
      items: entries,
      store: state.siteData.store,
      customerNote: note,
      url: shareUrl
    });
  }

  // 喜临门 30 秒智能选床垫
  var QUIZ_STEPS = [
    {
      key: 'posture',
      title: '1/3 · 您平时最习惯哪种睡姿？',
      options: [
        { val: 'side', title: '经常侧睡', sub: '需要肩髋处柔软贴合，减少手臂压迫发麻' },
        { val: 'back', title: '平躺仰睡为主', sub: '需要腰臀支撑稳定，防止晨起腰部悬空酸痛' },
        { val: 'mixed', title: '翻身比较多 / 都睡', sub: '需要回弹灵敏且各个姿势都均衡贴合' }
      ]
    },
    {
      key: 'feel',
      title: '2/3 · 更偏爱怎样的睡感软硬度？',
      options: [
        { val: 'firm', title: '偏硬护脊', sub: '喜欢扎实支撑感，长辈、成长青少年或腰椎敏感人群优选' },
        { val: 'medium', title: '软硬适中', sub: '表面微柔软贴肤，底层有强韧支撑，大众接受度最高' },
        { val: 'soft', title: '云感偏软包裹', sub: '喜欢躺下被温柔承托的感觉，助眠放松感强' }
      ]
    },
    {
      key: 'companion',
      title: '3/3 · 同睡习惯或怕热情况？',
      options: [
        { val: 'quiet', title: '双人同睡 · 怕翻身吵醒', sub: '优先推荐独立袋装弹簧，互不干扰静谧深睡' },
        { val: 'breathable', title: '容易闷热出汗', sub: '优先推荐高透气乳胶或立体针织透气面层' },
        { val: 'single', title: '单人睡或对翻身不敏感', sub: '重在性价比与睡感本身合适' }
      ]
    }
  ];

  function scoreMattressProduct(p, ans) {
    var tags = Array.isArray(p.sleepTags) ? p.sleepTags.slice() : [];
    var text = [p.name, p.desc, p.specs && p.specs.material].join(' ');
    if (tags.length === 0) {
      if (text.indexOf('独立') !== -1) tags.push('quiet', 'side', 'medium');
      if (text.indexOf('椰棕') !== -1 || text.indexOf('护脊') !== -1 || text.indexOf('偏硬') !== -1) tags.push('firm', 'back');
      if (text.indexOf('乳胶') !== -1) tags.push('soft', 'breathable', 'side');
    }
    var score = (p.brand && p.brand.indexOf('喜临门') !== -1) ? 4 : 1;
    var reasons = [];
    if (ans.posture && tags.indexOf(ans.posture) !== -1) { score += 3; reasons.push('贴合您的睡姿'); }
    if (ans.feel && tags.indexOf(ans.feel) !== -1) { score += 4; reasons.push('匹配偏爱软硬度'); }
    if (ans.companion && tags.indexOf(ans.companion) !== -1) { score += 3; reasons.push('满足静音/透气诉求'); }
    if (p.inStock !== false) score += 1;
    return { product: p, score: score, reasons: reasons };
  }

  function renderMattressQuiz() {
    var body = document.getElementById('quizBody');
    if (!body) return;
    if (state.quizStep < QUIZ_STEPS.length) {
      var st = QUIZ_STEPS[state.quizStep];
      body.innerHTML = '<h3 style="font-size:17px;color:var(--brand-primary)">' + esc(st.title) + '</h3>' +
        '<div class="quiz-options">' +
        st.options.map(function (o) {
          var sel = state.quizAnswers[st.key] === o.val ? ' selected' : '';
          return '<button type="button" class="quiz-opt-btn' + sel + '" data-quiz-key="' + esc(st.key) + '" data-quiz-val="' + esc(o.val) + '">' +
            '<strong>' + esc(o.title) + '</strong><span>' + esc(o.sub) + '</span>' +
          '</button>';
        }).join('') +
        '</div>' +
        (state.quizStep > 0 ? '<div style="margin-top:14px"><button type="button" class="btn btn-outline btn-sm" id="quizPrevBtn">返回上一步</button></div>' : '');
      return;
    }

    var mattresses = state.siteData.products.filter(function (p) {
      return p.status !== 'off' && p.category === 'mattress';
    });
    var ranked = mattresses.map(function (p) {
      return scoreMattressProduct(p, state.quizAnswers);
    }).sort(function (a, b) {
      return b.score - a.score;
    }).slice(0, 2);

    if (ranked.length === 0) {
      body.innerHTML = '<div class="empty-box"><h3>暂无在售床垫数据</h3><p>可直接微信联系门店顾问推荐喜临门现货款。</p></div>';
      return;
    }

    var tagMap = {};
    (YX.SLEEP_TAG_OPTIONS || []).forEach(function (t) { tagMap[t.id] = t.label; });
    var feelLabel = tagMap[state.quizAnswers.feel] || '适中';
    var postLabel = tagMap[state.quizAnswers.posture] || '日常';

    body.innerHTML = '<div class="room-fit-status ok" style="margin-top:0;margin-bottom:12px">已为您匹配适合「' + esc(postLabel + ' · ' + feelLabel) + '」的喜临门展厅推荐款，建议到店各试躺 5 分钟对比：</div>' +
      ranked.map(function (r, idx) {
        var p = r.product;
        var thumb = p.image ? YX.resolveImageUrl(p.image) : '';
        var reasonTxt = r.reasons.length ? r.reasons.join(' · ') : '展厅热销主推款';
        return '<div class="wish-item" style="margin-bottom:10px">' +
          (thumb ? '<img src="' + esc(YX.getWebpCandidateUrl(thumb) || thumb) + '" alt="' + esc(p.name) + '">' : '') +
          '<div class="wish-info">' +
            '<h4>' + esc((idx === 0 ? '首选 · ' : '备选 · ') + p.name) + '</h4>' +
            '<p>' + esc(YX.formatPrice(p) + ' · ' + reasonTxt) + '</p>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-sm" data-quiz-detail="' + esc(p.id) + '">看详情</button>' +
        '</div>';
      }).join('') +
      '<div class="store-cta-actions" style="margin-top:14px">' +
        '<button type="button" class="btn btn-accent" id="quizSendWechatBtn">复制试躺标签发微信预约</button>' +
        '<button type="button" class="btn btn-outline" id="quizRestartBtn">重新测试</button>' +
      '</div>';

    var restartBtn = document.getElementById('quizRestartBtn');
    if (restartBtn) {
      restartBtn.onclick = function () {
        state.quizStep = 0;
        state.quizAnswers = {};
        renderMattressQuiz();
      };
    }
    var sendBtn = document.getElementById('quizSendWechatBtn');
    if (sendBtn) {
      sendBtn.onclick = function () {
        var names = ranked.map(function (r) { return r.product.name; }).join(' / ');
        var txt = '【喜临门选床垫试躺标签】睡姿偏好：' + postLabel + '，软硬需求：' + feelLabel + '，系统推荐试躺款式：' + names + '。想预约到店试躺与咨询活动价！';
        YX.haptic(12);
        YX.copyText(txt, '已复制试躺推荐标签，请粘贴给门店微信');
        closeModal('mattressQuizModal');
        openWechatModal();
      };
    }
  }

  // 放进我家算尺寸（Canvas 房型与门宽测算）
  function drawRoomFitPreview() {
    var p = state.activeProduct;
    var canvas = document.getElementById('roomFitCanvas');
    var statusEl = document.getElementById('roomFitStatus');
    var subEl = document.getElementById('roomFitSubtitle');
    if (!p || !canvas || !statusEl) return;

    var v = getActiveVariant();
    var sizeStr = (v && v.size) ? v.size : (p.specs && p.specs.size ? p.specs.size : '');
    var dims = YX.parseDimensionsMeters(sizeStr, p.category);
    var fw = dims.widthM;
    var fd = dims.depthM;

    var rw = Math.max(1.5, Math.min(15, parseFloat(document.getElementById('roomWidthInput').value) || 3.8));
    var rd = Math.max(1.5, Math.min(15, parseFloat(document.getElementById('roomDepthInput').value) || 4.2));
    var doorCm = Math.max(50, Math.min(200, parseFloat(document.getElementById('doorWidthInput').value) || 85));

    if (subEl) {
      subEl.textContent = p.name + ' 估算占地约 ' + fw.toFixed(2) + 'm × ' + fd.toFixed(2) + 'm（' + (sizeStr || '按品类常规尺寸') + '）';
    }

    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F7F3EC';
    ctx.fillRect(0, 0, W, H);

    var pad = 38;
    var scale = Math.min((W - pad * 2) / rw, (H - pad * 2) / rd);
    var roomPxW = rw * scale;
    var roomPxD = rd * scale;
    var rx = (W - roomPxW) / 2;
    var ry = (H - roomPxD) / 2;

    // 房间外框
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(rx, ry, roomPxW, roomPxD);
    ctx.strokeStyle = '#2C211B';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(rx, ry, roomPxW, roomPxD);

    // 家具占地（靠上墙居中）
    var furnPxW = Math.min(roomPxW * 1.1, fw * scale);
    var furnPxD = Math.min(roomPxD * 1.1, fd * scale);
    var fx = rx + (roomPxW - furnPxW) / 2;
    var fy = ry + 6;
    var fitRoom = fw <= rw && fd <= rd;

    ctx.fillStyle = fitRoom ? 'rgba(138, 90, 59, 0.22)' : 'rgba(181, 61, 61, 0.24)';
    ctx.fillRect(fx, fy, furnPxW, furnPxD);
    ctx.strokeStyle = fitRoom ? '#6E3F24' : '#B53D3D';
    ctx.lineWidth = 2;
    ctx.strokeRect(fx, fy, furnPxW, furnPxD);

    ctx.fillStyle = '#1A1715';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.name.slice(0, 12), fx + furnPxW / 2, fy + furnPxD / 2 - 4);
    ctx.font = '12px sans-serif';
    ctx.fillText(fw.toFixed(2) + 'm × ' + fd.toFixed(2) + 'm', fx + furnPxW / 2, fy + furnPxD / 2 + 14);

    // 尺寸与余量标注
    var sideClearCm = Math.round(((rw - fw) / 2) * 100);
    var frontClearCm = Math.round((rd - fd) * 100);
    ctx.fillStyle = '#5B534B';
    ctx.font = '12px sans-serif';
    ctx.fillText('房间宽 ' + rw.toFixed(1) + 'm', rx + roomPxW / 2, ry - 12);
    ctx.fillText('前方过道约 ' + frontClearCm + 'cm · 两侧余量各约 ' + sideClearCm + 'cm', W / 2, ry + roomPxD + 22);

    // 门宽估算（大多数大件最小包装厚度约 35cm~95cm）
    var minPassCm = p.category === 'mattress' ? 28 : Math.min(fw, fd) * 100;
    if (p.category === 'sofa') minPassCm = Math.min(82, fd * 100);
    if (!fitRoom) {
      statusEl.className = 'room-fit-status bad';
      statusEl.textContent = '尺寸偏大：当前选定规格超出房间净空，建议改选小一档规格或联系门店定制。';
    } else if (frontClearCm < 65 || sideClearCm < 35 || doorCm < minPassCm) {
      statusEl.className = 'room-fit-status warn';
      statusEl.textContent = '可以摆下但略紧凑：前方过道约 ' + frontClearCm + 'cm，门宽通过建议实测楼梯拐角或使用门店可拆装方案。';
    } else {
      statusEl.className = 'room-fit-status ok';
      statusEl.textContent = '空间宽裕、搬运无忧：前方预留过道 ' + frontClearCm + 'cm，门/电梯宽度 ' + doorCm + 'cm 可顺利通过。';
    }
  }

  // 微信客服弹窗
  function openWechatModal() {
    var st = state.siteData.store;
    var box = document.getElementById('wechatQrContainer');
    var phoneHint = document.getElementById('wechatPhoneHint');
    if (phoneHint) phoneHint.textContent = '微信号与手机号同号：' + YX.formatPhoneDisplay(st.phone);

    if (st.wechatQr) {
      var qrSrc = YX.resolveImageUrl(st.wechatQr);
      box.innerHTML = '<img src="' + esc(qrSrc) + '" alt="微信客服二维码" style="width:210px;height:210px;object-fit:contain;border-radius:10px;border:1px solid var(--border-subtle)">';
    } else {
      var canvas = document.createElement('canvas');
      box.innerHTML = '';
      box.appendChild(canvas);
      YX.QR.drawQRCanvas(canvas, 'tel:' + st.phone, 200);
      var note = document.createElement('p');
      note.style.cssText = 'font-size:13px;color:var(--text-secondary);margin-top:8px';
      note.textContent = '暂未上传微信个人码，可复制上方手机号直接添加微信好友';
      box.appendChild(note);
    }
    openModal('wechatModal');
  }

  // 门店扫码分享 & 安装 App 引导弹窗
  function openShareInstallModal() {
    var canvas = document.getElementById('storeShareCanvas');
    var shareUrl = global.location.href.split('#')[0];
    YX.QR.drawQRCanvas(canvas, shareUrl, 220);

    var env = YX.PWA.detectEnv();
    var nativeBtn = document.getElementById('nativeInstallBtn');
    var guideEl = document.getElementById('installGuideBox');

    nativeBtn.style.display = (!env.isStandalone && YX.PWA.hasNativePrompt()) ? 'inline-flex' : 'none';

    if (env.isStandalone) {
      guideEl.innerHTML = '当前已通过桌面应用模式打开云祥家具城。可将上方二维码分享给家人或装修师傅一起选款。';
    } else if (env.isWechat) {
      guideEl.innerHTML = '<strong>微信内添加到手机桌面：</strong><br>1. 点击屏幕右上角 <strong>···</strong> 菜单<br>2. 选择「在默认浏览器中打开」<br>3. 在浏览器菜单点击「添加到主屏幕」或「安装应用」';
    } else if (env.isIOS) {
      guideEl.innerHTML = '<strong>iPhone / iPad 安装步骤：</strong><br>1. 点击 Safari 底部中间的分享图标<br>2. 向下滑动选择「添加到主屏幕」<br>3. 点击右上角「添加」，即可像 App 一样离线看款';
    } else {
      guideEl.innerHTML = '<strong>安装到手机 / 电脑桌面：</strong><br>点击浏览器地址栏右侧或菜单中的「安装云祥家具城」/「添加到主屏幕」，即可离线快速查看全部产品。';
    }
    openModal('shareModal');
  }

  // 单品分享价签生成（客户端也可一键生成发家人）
  async function openProductPosterShare() {
    if (!state.activeProduct) return;
    var p = state.activeProduct;
    var v = getActiveVariant();
    var canvas = document.getElementById('productPosterCanvas');
    var baseUrl = global.location.origin + global.location.pathname;
    var productUrl = baseUrl + '?product=' + encodeURIComponent(p.id);
    openModal('productPosterModal');
    await YX.QR.renderProductTagPoster(canvas, {
      product: p,
      store: state.siteData.store,
      url: productUrl,
      variantLabel: v ? v.label : '',
      sizeText: v && v.size ? v.size : '',
      priceText: v ? YX.formatVariantPrice(v, p) : ''
    });
  }

  // 灯箱（支持手势切图、双指/双击缩放、下拉关闭与日光/暖灯背景切换）
  function applyLightboxTransform() {
    var img = document.getElementById('lightboxImg');
    if (!img) return;
    img.style.transform = 'translate3d(' + state.lbTx + 'px,' + state.lbTy + 'px,0) scale(' + state.lbScale + ')';
  }

  function resetLightboxTransform() {
    state.lbScale = 1;
    state.lbTx = 0;
    state.lbTy = 0;
    applyLightboxTransform();
  }

  function openLightbox(list, startIdx, productCtx) {
    state.lightboxList = list || [];
    state.lightboxIdx = startIdx || 0;
    state.lightboxProduct = productCtx || null;
    if (state.lightboxList.length === 0) return;
    resetLightboxTransform();
    renderLightbox();
    document.getElementById('lightbox').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function renderLightbox() {
    var item = state.lightboxList[state.lightboxIdx];
    if (!item) return;
    resetLightboxTransform();
    var url = typeof item === 'string' ? item : item.url;
    var cap = typeof item === 'string' ? '' : (item.caption || '');
    var img = document.getElementById('lightboxImg');
    var resolved = YX.resolveImageUrl(url);
    var webp = YX.getWebpCandidateUrl(resolved);
    var fb = YX.getFallbackRawUrl(resolved);
    img.onerror = function () {
      if (webp && img.src === webp) { img.src = resolved; return; }
      if (fb && img.src !== fb) { img.onerror = null; img.src = fb; return; }
      img.onerror = null;
    };
    img.src = webp || resolved;

    setText('lbCounter', (state.lightboxIdx + 1) + ' / ' + state.lightboxList.length);
    setText('lightboxCap', cap || (state.lightboxProduct ? state.lightboxProduct.brand + ' · ' + state.lightboxProduct.name : '双击图片或双指张开可放大看细节'));
    var multi = state.lightboxList.length > 1;
    document.getElementById('lightboxPrev').style.display = multi ? 'block' : 'none';
    document.getElementById('lightboxNext').style.display = multi ? 'block' : 'none';

    var inquireBtn = document.getElementById('lbInquireBtn');
    if (inquireBtn) {
      inquireBtn.hidden = !state.lightboxProduct;
    }
  }

  function closeLightbox() {
    resetLightboxTransform();
    document.getElementById('lightbox').classList.remove('active');
    document.getElementById('lightboxImg').src = '';
    if (!document.querySelector('.modal-backdrop.active')) {
      document.body.style.overflow = '';
    }
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('active');
    if (!document.querySelector('.modal-backdrop.active') && !document.getElementById('lightbox').classList.contains('active')) {
      document.body.style.overflow = '';
    }
  }

  function setText(id, val) {
    var el = document.getElementById(id);
    if (el) el.textContent = val || '';
  }

  function bindEvents() {
    // 滚动头部样式
    var header = document.getElementById('siteHeader');
    global.addEventListener('scroll', function () {
      if (header) header.classList.toggle('scrolled', global.scrollY > 12);
    }, { passive: true });

    // 搜索框
    var searchInput = document.getElementById('searchInput');
    var searchClear = document.getElementById('searchClear');
    searchInput.addEventListener('input', function () {
      state.query = this.value;
      searchClear.hidden = !this.value;
      renderProducts();
    });
    searchClear.addEventListener('click', function () {
      searchInput.value = '';
      state.query = '';
      searchClear.hidden = true;
      renderProducts();
      searchInput.focus();
    });

    // 品牌与排序下拉
    document.getElementById('brandFilter').addEventListener('change', function () {
      state.brand = this.value;
      syncUrlParams();
      renderProducts();
    });
    document.getElementById('sortSelect').addEventListener('change', function () {
      state.sort = this.value;
      renderProducts();
    });

    // 品类与子品类委托点击
    document.getElementById('categoryTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.dataset.cat;
      state.sub = 'all';
      syncUrlParams();
      withViewTransition(function () {
        renderCategoryTabs();
        renderProducts();
      });
    });

    document.getElementById('subTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sub]');
      if (!btn) return;
      state.sub = btn.dataset.sub;
      syncUrlParams();
      withViewTransition(function () {
        renderSubTabs();
        renderProducts();
      });
    });

    // 商品网格事件委托（收藏 / 打开详情）
    document.getElementById('productGrid').addEventListener('click', function (e) {
      var wishBtn = e.target.closest('[data-wish-id]');
      if (wishBtn) {
        e.stopPropagation();
        toggleWish(wishBtn.dataset.wishId);
        return;
      }
      var trigger = e.target.closest('[data-open-detail]');
      if (trigger) {
        openProductDetail(trigger.dataset.openDetail);
      }
    });

    // 最近浏览点击
    var recentStrip = document.getElementById('recentStrip');
    if (recentStrip) {
      recentStrip.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-recent-id]');
        if (chip) openProductDetail(chip.dataset.recentId);
      });
    }

    // 喜临门 30 秒智能选床垫向导
    var openQuizBtn = document.getElementById('openMattressQuizBtn');
    if (openQuizBtn) {
      openQuizBtn.addEventListener('click', function () {
        state.quizStep = 0;
        state.quizAnswers = {};
        renderMattressQuiz();
        openModal('mattressQuizModal');
      });
    }
    var quizBody = document.getElementById('quizBody');
    if (quizBody) {
      quizBody.addEventListener('click', function (e) {
        var opt = e.target.closest('[data-quiz-val]');
        if (opt) {
          YX.haptic(8);
          state.quizAnswers[opt.dataset.quizKey] = opt.dataset.quizVal;
          state.quizStep++;
          renderMattressQuiz();
          return;
        }
        if (e.target.id === 'quizPrevBtn') {
          state.quizStep = Math.max(0, state.quizStep - 1);
          renderMattressQuiz();
          return;
        }
        var detBtn = e.target.closest('[data-quiz-detail]');
        if (detBtn) {
          closeModal('mattressQuizModal');
          openProductDetail(detBtn.dataset.quizDetail);
        }
      });
    }

    // 品牌馆点击筛选
    document.getElementById('brandsGrid').addEventListener('click', function (e) {
      var card = e.target.closest('[data-filter-brand]');
      if (!card) return;
      var bName = card.dataset.filterBrand;
      var matched = null;
      var sel = document.getElementById('brandFilter');
      for (var i = 0; i < sel.options.length; i++) {
        var opt = sel.options[i].value;
        if (opt !== 'all' && (bName === opt || bName.indexOf(opt) !== -1 || opt.indexOf(bName) !== -1)) {
          matched = opt;
          break;
        }
      }
      if (matched) {
        state.brand = matched;
        state.category = 'all';
        state.sub = 'all';
        sel.value = matched;
        renderCategoryTabs();
        renderProducts();
      }
      var sec = document.getElementById('catalog');
      if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    });

    // 展厅实拍点击（优先热点浮卡 / 整套加入，其次灯箱放大）
    document.getElementById('galleryGrid').addEventListener('click', function (e) {
      var collectBtn = e.target.closest('[data-collect-room]');
      if (collectBtn) {
        e.stopPropagation();
        var gIdx = parseInt(collectBtn.dataset.collectRoom, 10);
        var gItem = state.gallery[gIdx];
        if (!gItem || !Array.isArray(gItem.hotspots)) return;
        var added = 0;
        gItem.hotspots.forEach(function (h) {
          var exists = state.siteData.products.some(function (p) { return p.id === h.productId && p.status !== 'off'; });
          if (exists && state.wishlist.indexOf(h.productId) === -1) {
            state.wishlist.push(h.productId);
            added++;
          }
        });
        saveWishlist();
        renderProducts();
        YX.haptic(14);
        YX.showToast(added > 0 ? ('已将本场景 ' + added + ' 件家具加入意向清单') : '该场景单品已全部在您的意向清单中', 'success');
        return;
      }
      var pin = e.target.closest('[data-hotspot-pid]');
      if (pin) {
        e.stopPropagation();
        showHotspotPopover(pin.dataset.hotspotPid, pin);
        return;
      }
      hideHotspotPopover();
      var card = e.target.closest('[data-gallery-idx]');
      if (!card) return;
      openLightbox(state.gallery, parseInt(card.dataset.galleryIdx, 10) || 0, null);
    });

    var popEl = document.getElementById('hotspotPopover');
    if (popEl) {
      popEl.addEventListener('click', function (e) {
        if (e.target.closest('[data-close-hotspot]')) {
          hideHotspotPopover();
          return;
        }
        var dBtn = e.target.closest('[data-hotspot-detail]');
        if (dBtn) {
          var pid = dBtn.dataset.hotspotDetail;
          hideHotspotPopover();
          openProductDetail(pid);
          return;
        }
        var wBtn = e.target.closest('[data-hotspot-wish]');
        if (wBtn) {
          var wid = wBtn.dataset.hotspotWish;
          toggleWish(wid);
          wBtn.textContent = isWished(wid) ? '已在意向单' : '+ 意向单';
        }
      });
    }
    document.addEventListener('click', function (e) {
      if (state.hotspotPid && !e.target.closest('#hotspotPopover') && !e.target.closest('[data-hotspot-pid]')) {
        hideHotspotPopover();
      }
    });

    // 详情弹窗多规格切换与交互
    document.getElementById('detailVariants').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-variant-idx]');
      if (!btn) return;
      state.activeVariantIdx = parseInt(btn.dataset.variantIdx, 10) || 0;
      if (state.activeProduct && isWished(state.activeProduct.id)) {
        state.wishlistVariants[state.activeProduct.id] = state.activeVariantIdx;
        saveWishlist();
      }
      var v = getActiveVariant();
      if (v && v.image) {
        var imgs = (state.activeProduct && state.activeProduct.images) || [];
        var found = imgs.indexOf(v.image);
        if (found !== -1) {
          state.variantOverrideImg = '';
          state.activeImgIdx = found;
        } else {
          state.variantOverrideImg = v.image;
        }
        renderDetailGallery();
      } else {
        state.variantOverrideImg = '';
      }
      renderDetailVariantsAndSpecs();
    });
    document.getElementById('detailImgPrev').addEventListener('click', function () {
      state.variantOverrideImg = '';
      state.activeImgIdx--;
      renderDetailGallery();
    });
    document.getElementById('detailImgNext').addEventListener('click', function () {
      state.variantOverrideImg = '';
      state.activeImgIdx++;
      renderDetailGallery();
    });
    document.getElementById('detailDots').addEventListener('click', function (e) {
      var dot = e.target.closest('[data-dot-idx]');
      if (!dot) return;
      state.variantOverrideImg = '';
      state.activeImgIdx = parseInt(dot.dataset.dotIdx, 10) || 0;
      renderDetailGallery();
    });
    document.getElementById('detailMainImg').addEventListener('click', function () {
      if (!state.activeProduct) return;
      var imgs = state.activeProduct.images || [];
      if (imgs.length) openLightbox(imgs, state.activeImgIdx, state.activeProduct);
    });
    document.getElementById('detailWishBtn').addEventListener('click', function () {
      if (state.activeProduct) toggleWish(state.activeProduct.id, state.activeVariantIdx);
    });
    var roomFitBtn = document.getElementById('detailRoomFitBtn');
    if (roomFitBtn) {
      roomFitBtn.addEventListener('click', function () {
        if (!state.activeProduct) return;
        drawRoomFitPreview();
        openModal('roomFitModal');
      });
    }
    ['roomWidthInput', 'roomDepthInput', 'doorWidthInput'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', drawRoomFitPreview);
    });
    var roomCopyBtn = document.getElementById('roomFitCopyBtn');
    if (roomCopyBtn) {
      roomCopyBtn.addEventListener('click', function () {
        if (!state.activeProduct) return;
        var msg = '您好，我想看【' + state.activeProduct.brand + ' ' + state.activeProduct.name + '】，我家房间宽 ' +
          document.getElementById('roomWidthInput').value + 'm × 深 ' +
          document.getElementById('roomDepthInput').value + 'm（门宽 ' +
          document.getElementById('doorWidthInput').value + 'cm），麻烦帮确认尺寸与是否好搬入！';
        YX.haptic(12);
        YX.copyText(msg, '已复制户型尺寸与咨询语，请粘贴发送给客服');
        closeModal('roomFitModal');
        openWechatModal();
      });
    }
    document.getElementById('detailPosterBtn').addEventListener('click', openProductPosterShare);
    document.getElementById('detailWechatBtn').addEventListener('click', function () {
      if (!state.activeProduct) return;
      var p = state.activeProduct;
      var v = getActiveVariant();
      var specTxt = v ? ('，规格：' + (v.label || v.size)) : '';
      var msg = '您好，我想咨询【' + p.brand + ' ' + p.name + (p.model ? '（' + p.model + '）' : '') + specTxt + '】的价格和展厅现货情况。';
      YX.copyText(msg, '已复制商品咨询语，请扫码添加微信粘贴发送');
      closeModal('detailModal');
      openWechatModal();
    });

    // 预约到店 / 免费量尺
    document.querySelectorAll('[data-open-visit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dateEl = document.getElementById('visitDate');
        if (dateEl && !dateEl.value) {
          var d = new Date();
          dateEl.value = d.toISOString().slice(0, 10);
        }
        document.getElementById('visitResultBox').hidden = true;
        openModal('visitModal');
      });
    });
    document.getElementById('visitForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('visitName').value.trim();
      var phone = document.getElementById('visitPhone').value.trim();
      if (!name || !phone) {
        YX.showToast('请填写称呼与联系电话', 'error');
        return;
      }
      var summary = [
        '【云祥家具城预约单】',
        '服务类型：' + document.getElementById('visitType').value,
        '预约时间：' + (document.getElementById('visitDate').value || '近期') + ' ' + document.getElementById('visitSlot').value,
        '客户姓名：' + name,
        '联系电话：' + phone
      ];
      var note = document.getElementById('visitNote').value.trim();
      if (note) summary.push('需求备注：' + note);
      var text = summary.join('\n');
      document.getElementById('visitSummaryText').textContent = text;
      document.getElementById('visitResultBox').hidden = false;
      YX.copyText(text, '预约单已生成并复制到剪贴板');
    });
    document.getElementById('visitOpenWechatBtn').addEventListener('click', function () {
      closeModal('visitModal');
      openWechatModal();
    });

    // 意向单弹窗交互
    document.querySelectorAll('[data-open-wishlist]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        renderWishlistModal();
        openModal('wishlistModal');
      });
    });
    document.getElementById('wishList').addEventListener('click', function (e) {
      var rm = e.target.closest('[data-remove-wish]');
      if (rm) {
        toggleWish(rm.dataset.removeWish);
        renderWishlistModal();
        return;
      }
      var view = e.target.closest('[data-open-wish-detail]');
      if (view) {
        closeModal('wishlistModal');
        openProductDetail(view.dataset.openWishDetail);
      }
    });
    document.getElementById('wishClearBtn').addEventListener('click', function () {
      state.wishlist = [];
      state.wishlistVariants = {};
      state.compareOpen = false;
      saveWishlist();
      renderProducts();
      renderWishlistModal();
    });
    document.getElementById('wishSendWechatBtn').addEventListener('click', copyWishlistAndOpenWechat);
    var wishPosterBtn = document.getElementById('wishPosterBtn');
    if (wishPosterBtn) wishPosterBtn.addEventListener('click', openWishlistPosterModal);
    var wishCompareBtn = document.getElementById('wishCompareBtn');
    if (wishCompareBtn) {
      wishCompareBtn.addEventListener('click', function () {
        state.compareOpen = !state.compareOpen;
        renderWishlistModal();
      });
    }
    var dlWishPosterBtn = document.getElementById('downloadWishlistPosterBtn');
    if (dlWishPosterBtn) {
      dlWishPosterBtn.addEventListener('click', function () {
        YX.QR.downloadCanvasPng(document.getElementById('wishlistPosterCanvas'), '云祥家具城-我的询价清单.png');
        YX.showToast('询价长图已开始保存', 'success');
      });
    }
    var wpWechatBtn = document.getElementById('wishlistPosterWechatBtn');
    if (wpWechatBtn) {
      wpWechatBtn.addEventListener('click', function () {
        closeModal('wishlistPosterModal');
        openWechatModal();
      });
    }

    // 微信 & 分享安装 & 单品海报下载
    document.querySelectorAll('[data-open-wechat]').forEach(function (btn) {
      btn.addEventListener('click', openWechatModal);
    });
    document.getElementById('copyWechatPhoneBtn').addEventListener('click', function () {
      YX.copyText(state.siteData.store.phone, '已复制电话/微信号：' + state.siteData.store.phone);
    });
    document.querySelectorAll('[data-open-share]').forEach(function (btn) {
      btn.addEventListener('click', openShareInstallModal);
    });
    document.getElementById('copyShareUrlBtn').addEventListener('click', function () {
      YX.copyText(global.location.href.split('#')[0], '已复制展厅链接');
    });
    document.getElementById('nativeInstallBtn').addEventListener('click', async function () {
      var ok = await YX.PWA.triggerNativeInstall();
      if (ok) closeModal('shareModal');
    });
    document.getElementById('downloadProductPosterBtn').addEventListener('click', function () {
      if (!state.activeProduct) return;
      YX.QR.downloadCanvasPng(document.getElementById('productPosterCanvas'), (state.activeProduct.name || '家具价签') + '.png');
      YX.showToast('已生成图片下载', 'success');
    });

    // 关闭弹窗
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.dataset.closeModal);
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach(function (bd) {
      bd.addEventListener('click', function (e) {
        if (e.target === bd) closeModal(bd.id);
      });
    });

    // 灯箱控制与手势缩放
    document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
    document.getElementById('lightboxPrev').addEventListener('click', function () {
      state.lightboxIdx = (state.lightboxIdx - 1 + state.lightboxList.length) % state.lightboxList.length;
      renderLightbox();
    });
    document.getElementById('lightboxNext').addEventListener('click', function () {
      state.lightboxIdx = (state.lightboxIdx + 1) % state.lightboxList.length;
      renderLightbox();
    });
    var lbThemeToggle = document.getElementById('lbThemeToggle');
    if (lbThemeToggle) {
      lbThemeToggle.addEventListener('click', function () {
        state.lbTheme = state.lbTheme === 'warm' ? 'daylight' : 'warm';
        document.getElementById('lightbox').setAttribute('data-theme', state.lbTheme);
        lbThemeToggle.textContent = state.lbTheme === 'warm' ? '日光底色' : '暖灯底色';
      });
    }
    var lbInquireBtn = document.getElementById('lbInquireBtn');
    if (lbInquireBtn) {
      lbInquireBtn.addEventListener('click', function () {
        var p = state.lightboxProduct;
        if (!p) return;
        var msg = '您好，我想咨询【' + p.brand + ' ' + p.name + '】的价格和展厅现货情况。';
        YX.haptic(12);
        YX.copyText(msg, '已复制商品咨询语，请粘贴给门店微信');
        closeLightbox();
        closeModal('detailModal');
        openWechatModal();
      });
    }
    var lbStage = document.getElementById('lbStage');
    if (lbStage) {
      var touchStartX = 0;
      var touchStartY = 0;
      var pinchStartDist = 0;
      var pinchStartScale = 1;
      var lastTapTime = 0;
      var panStartTx = 0;
      var panStartTy = 0;

      function touchDist(t) {
        var dx = t[0].clientX - t[1].clientX;
        var dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
      }

      lbStage.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          pinchStartDist = touchDist(e.touches);
          pinchStartScale = state.lbScale;
        } else if (e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
          panStartTx = state.lbTx;
          panStartTy = state.lbTy;
        }
      }, { passive: true });

      lbStage.addEventListener('touchmove', function (e) {
        if (e.touches.length === 2 && pinchStartDist > 0) {
          var s = pinchStartScale * (touchDist(e.touches) / pinchStartDist);
          state.lbScale = Math.max(1, Math.min(3.5, s));
          if (state.lbScale === 1) { state.lbTx = 0; state.lbTy = 0; }
          applyLightboxTransform();
        } else if (e.touches.length === 1 && state.lbScale > 1.05) {
          state.lbTx = panStartTx + (e.touches[0].clientX - touchStartX);
          state.lbTy = panStartTy + (e.touches[0].clientY - touchStartY);
          applyLightboxTransform();
        }
      }, { passive: true });

      lbStage.addEventListener('touchend', function (e) {
        if (e.touches.length > 0) return;
        pinchStartDist = 0;
        var changed = e.changedTouches && e.changedTouches[0];
        if (!changed) return;
        var dx = changed.clientX - touchStartX;
        var dy = changed.clientY - touchStartY;
        var now = Date.now();
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
          if (now - lastTapTime < 280) {
            if (state.lbScale > 1.1) { resetLightboxTransform(); }
            else { state.lbScale = 2.2; applyLightboxTransform(); }
            lastTapTime = 0;
          } else {
            lastTapTime = now;
          }
          return;
        }
        if (state.lbScale <= 1.05) {
          if (dy > 95 && Math.abs(dy) > Math.abs(dx)) {
            closeLightbox();
          } else if (Math.abs(dx) > 48 && state.lightboxList.length > 1) {
            state.lightboxIdx = (state.lightboxIdx + (dx < 0 ? 1 : state.lightboxList.length - 1)) % state.lightboxList.length;
            renderLightbox();
          }
        }
      }, { passive: true });

      lbStage.addEventListener('dblclick', function (e) {
        if (e.target.closest('button')) return;
        if (state.lbScale > 1.1) { resetLightboxTransform(); }
        else { state.lbScale = 2.2; applyLightboxTransform(); }
      });

      lbStage.addEventListener('click', function (e) {
        if (e.target === lbStage) closeLightbox();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (document.getElementById('lightbox').classList.contains('active')) closeLightbox();
        document.querySelectorAll('.modal-backdrop.active').forEach(function (m) { closeModal(m.id); });
      } else if (document.getElementById('lightbox').classList.contains('active')) {
        if (e.key === 'ArrowLeft') document.getElementById('lightboxPrev').click();
        if (e.key === 'ArrowRight') document.getElementById('lightboxNext').click();
      }
    });

    // 移动端底栏锚点滚动高亮
    document.querySelectorAll('.tabbar-btn[data-scroll-to]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tabbar-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var target = document.getElementById(btn.dataset.scrollTo);
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // 桌面端点击 tel: 复制号码
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="tel:"]');
      if (!a) return;
      var isTouch = 'ontouchstart' in global || navigator.maxTouchPoints > 0;
      if (!isTouch) {
        e.preventDefault();
        var num = a.getAttribute('href').replace('tel:', '');
        YX.copyText(num, '已复制联系电话：' + num);
      }
    });
  }

  async function init() {
    YX.PWA.registerSW();
    YX.PWA.setupOfflineBanner(document.getElementById('offlineBanner'));
    YX.PWA.setupInstallListeners(function (available) {
      var headerBtn = document.getElementById('headerInstallBtn');
      var labelSpan = headerBtn ? headerBtn.querySelector('span') : null;
      if (labelSpan && available) labelSpan.textContent = '安装 App';
    });

    var params = getUrlParams();
    if (params.category && (params.category === 'all' || YX.CATEGORIES[params.category])) {
      state.category = params.category;
    }
    state.sub = params.sub || 'all';
    state.brand = params.brand || 'all';

    bindEvents();

    // 若本地存在管理员未同步草稿且处于草稿模式，客户浏览同源测试时可立即预览
    var isDraftPreview = YX.Storage.getWorkMode() === 'draft' && YX.Storage.hasPendingDraft();
    var results = await Promise.all([
      YX.Storage.loadSiteData({ preferDraft: isDraftPreview }),
      YX.Storage.loadGalleryData({ preferDraft: isDraftPreview })
    ]);

    state.siteData = results[0];
    state.gallery = results[1];

    renderStoreHeader();
    renderBrandFilterOptions();
    renderCategoryTabs();
    renderRecentStrip();
    renderProducts();
    renderBrands();
    renderGallery();
    updateWishlistBadges();

    if (params.product) {
      openProductDetail(params.product);
    }
  }

  init();
})(window);
