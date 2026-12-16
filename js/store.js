// 云祥家具城 v4.0-R1 客户端建筑画册展厅、双栏策展抽屉、内嵌选垫向导与意向清单交互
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
    customerNote: loadCustomerNote(),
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
    hotspotPid: '',
    lastFocusedEl: null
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

  function loadCustomerNote() {
    try {
      return localStorage.getItem('yxf_customer_note') || '';
    } catch (e) {
      return '';
    }
  }

  function saveCustomerNote(val) {
    state.customerNote = String(val || '');
    try {
      localStorage.setItem('yxf_customer_note', state.customerNote);
    } catch (e) {}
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
      YX.showToast('已加入本地意向清单', 'success');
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

  function getActiveProductMap() {
    var map = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') map[p.id] = p;
    });
    return map;
  }

  function updateWishlistBadges() {
    var activeMap = getActiveProductMap();
    var validIds = state.wishlist.filter(function (id) { return Boolean(activeMap[id]); });
    var validCount = validIds.length;

    document.querySelectorAll('[data-wish-badge]').forEach(function (el) {
      el.textContent = validCount > 0 ? String(validCount) : '';
      el.setAttribute('data-zero', validCount === 0 ? 'true' : 'false');
    });

    var dock = document.getElementById('floatingWishDock');
    var thumbs = document.getElementById('dockThumbs');
    var label = document.getElementById('dockLabel');
    if (dock && thumbs && label) {
      if (validCount === 0) {
        dock.hidden = true;
      } else {
        dock.hidden = false;
        label.textContent = '已选 ' + validCount + ' 件';
        thumbs.innerHTML = validIds.slice(0, 3).map(function (id) {
          var p = activeMap[id];
          var src = p && p.image ? YX.resolveImageUrl(p.image) : '';
          var webp = YX.getWebpCandidateUrl(src);
          return src ? '<img src="' + esc(webp || src) + '" data-primary="' + esc(src) + '" data-fallback="' + esc(YX.getFallbackRawUrl(src) || '') + '" alt="">' : '';
        }).join('');
      }
    }
  }

  // 统一无内联属性的图片降级（WebP -> 原相对路径 -> GitHub Raw）
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    var primary = img.getAttribute('data-primary') || '';
    var fallback = img.getAttribute('data-fallback') || '';
    if (!primary && !fallback) return;
    var step = img.getAttribute('data-fb-step') || '0';
    var pic = img.parentNode && img.parentNode.tagName === 'PICTURE' ? img.parentNode : null;
    if (step === '0' && pic) {
      var srcNodes = pic.querySelectorAll('source');
      srcNodes.forEach(function (n) { n.remove(); });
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
    img.setAttribute('data-fb-step', 'done');
  }, true);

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
    var pos = (opts && opts.position) ? (' style="object-position:' + esc(opts.position) + '"') : '';
    var primary = YX.resolveImageUrl(src);
    var fallback = YX.getFallbackRawUrl(primary) || '';
    var webp = YX.getWebpCandidateUrl(primary);
    var prioAttr = eager ? ' fetchpriority="high"' : ' loading="lazy"';
    var imgTag = '<img src="' + esc(primary) + '" data-primary="' + esc(primary) + '" data-fallback="' + esc(fallback) + '" alt="' + esc(alt) + '"' + prioAttr + ' decoding="async"' + pos + '>';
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

  function syncThemeUI() {
    var cur = document.documentElement.getAttribute('data-theme') || 'day';
    var txt = document.getElementById('themeToggleText');
    var btn = document.getElementById('themeToggleBtn');
    if (txt) txt.textContent = cur === 'evening' ? '日间' : '夜间';
    if (btn) btn.setAttribute('aria-pressed', cur === 'evening' ? 'true' : 'false');
  }

  function renderStoreHeader() {
    var st = state.siteData.store;
    setText('brandWordmark', st.name);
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

    var biz = YX.getStoreBusinessStatus(st.hours, st.timezone || 'Asia/Shanghai');
    ['bizStatusHero', 'bizStatusStore'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('open', biz.isOpen);
      var spans = el.querySelectorAll('span');
      if (spans.length >= 2) {
        spans[1].textContent = biz.badgeText + ' · ' + biz.detailText;
      }
    });
  }

  function renderBrandFilterOptions() {
    var sel = document.getElementById('brandFilter');
    if (!sel) return;
    var brandsMap = {};
    var pricedCount = 0;
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') {
        if (p.brand) brandsMap[p.brand] = true;
        if ((p.priceMode === 'fixed' || p.priceMode === 'from') && p.price && !isNaN(Number(p.price))) {
          pricedCount++;
        }
      }
    });
    var list = Object.keys(brandsMap);
    sel.innerHTML = '<option value="all">全部品牌</option>' +
      list.map(function (b) {
        return '<option value="' + esc(b) + '">' + esc(b) + '</option>';
      }).join('');
    sel.value = brandsMap[state.brand] ? state.brand : 'all';

    // 仅存在可比较公开价格时启用价格排序
    var priceOpt = document.getElementById('sortPriceOpt');
    if (priceOpt) {
      priceOpt.hidden = pricedCount < 2;
      priceOpt.disabled = pricedCount < 2;
      if (pricedCount < 2 && state.sort === 'priceAsc') {
        state.sort = 'featured';
        document.getElementById('sortSelect').value = 'featured';
      }
    }
  }

  function renderCategoryTabs() {
    var container = document.getElementById('categoryTabs');
    if (!container) return;
    var counts = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') counts[p.category] = (counts[p.category] || 0) + 1;
    });
    var keys = ['all'].concat(Object.keys(YX.CATEGORIES).filter(function (k) {
      return counts[k] > 0 || state.category === k;
    }));
    container.innerHTML = keys.map(function (k) {
      var label = k === 'all' ? '全部在售' : (YX.CATEGORIES[k].name + ' (' + (counts[k] || 0) + ')');
      var active = state.category === k ? ' active' : '';
      return '<button type="button" class="cat-tab' + active + '" role="tab" aria-selected="' + (state.category === k ? 'true' : 'false') + '" data-cat="' + esc(k) + '">' + esc(label) + '</button>';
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
    var subCounts = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off' && p.category === state.category && p.sub) {
        subCounts[p.sub] = (subCounts[p.sub] || 0) + 1;
      }
    });
    var visibleSubs = cat.subs.filter(function (s) { return subCounts[s.id] > 0 || state.sub === s.id; });
    if (visibleSubs.length <= 1) {
      subWrap.hidden = true;
      subWrap.innerHTML = '';
      return;
    }
    subWrap.hidden = false;
    var items = [{ id: 'all', name: '全部' + cat.name }].concat(visibleSubs);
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

  function renderProducts() {
    var grid = document.getElementById('productGrid');
    var countEl = document.getElementById('resultCount');
    var clearBtn = document.getElementById('clearFiltersBtn');
    if (!grid) return;

    var items = getFilteredProducts();
    var hasFilter = Boolean(state.query.trim() || state.category !== 'all' || state.brand !== 'all');
    if (clearBtn) clearBtn.hidden = !hasFilter;

    var catName = state.category === 'all' ? '全部在售' : YX.getCategoryName(state.category);
    if (countEl) {
      countEl.textContent = catName + ' · 共 ' + items.length + ' 款';
    }

    if (items.length === 0) {
      grid.innerHTML = '<div class="empty-box" style="grid-column:1/-1">' +
        '<h3>未找到符合条件的款式</h3>' +
        '<p>可以清空筛选词查看全部在售款式，或直接联系门店微信询问是否有同类订货款。</p>' +
        '</div>';
      return;
    }

    grid.innerHTML = items.map(function (p) {
      var wished = isWished(p.id);
      var avail = YX.getAvailabilityInfo(p);
      var meta = YX.getImageMeta(p, p.image);
      var fitCls = meta.fit === 'contain' ? ' fit-contain' : ' fit-cover';
      var specParts = [];
      if (p.specs && p.specs.size) specParts.push(p.specs.size);
      if (p.specs && p.specs.material) specParts.push(p.specs.material);
      var summary = specParts.join(' · ') || p.desc || '欢迎到店查看实物细节';
      var priceText = YX.formatPrice(p);

      return '<article class="product-card" data-product-id="' + esc(p.id) + '">' +
        '<div class="product-media' + fitCls + '" data-open-detail="' + esc(p.id) + '">' +
          (p.image ? imgTagHtml(p.image, meta.alt, { position: meta.position }) : '<div class="product-placeholder">暂无图片</div>') +
          '<button type="button" class="wish-toggle' + (wished ? ' saved' : '') + '" data-wish-id="' + esc(p.id) + '" aria-label="' + (wished ? '移出意向清单' : '加入意向清单') + '">' +
            '<svg viewBox="0 0 24 24" fill="' + (wished ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="product-body">' +
          '<div class="product-meta">' +
            '<span class="product-brand-txt">' + esc(p.brand) + (p.model ? ' · ' + esc(p.model) : '') + '</span>' +
            '<span class="avail-tag ' + esc(avail.tone) + '"><span class="avail-dot" aria-hidden="true"></span>' + esc(avail.label) + '</span>' +
          '</div>' +
          '<h3 class="product-title" data-open-detail="' + esc(p.id) + '">' + esc(p.name) + '</h3>' +
          '<p class="product-spec-line">' + esc(summary) + '</p>' +
          '<div class="product-footer">' +
            '<span class="product-price">' + esc(priceText) + '</span>' +
            '<button type="button" class="product-detail-link" data-open-detail="' + esc(p.id) + '">查看详情 →</button>' +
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
          (b.image ? imgTagHtml(b.image, b.name + ' 品牌展示') : '<div class="product-placeholder">' + esc(b.name) + '</div>') +
        '</div>' +
        '<div class="brand-body">' +
          '<span class="brand-role">' + esc(b.badge || '经销品牌') + '</span>' +
          '<h3 class="brand-name">' + esc(b.name) + '</h3>' +
          '<p class="brand-desc">' + esc(b.desc) + '</p>' +
          '<span class="brand-link">筛选该品牌在售款式 →</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderGallery() {
    var grid = document.getElementById('galleryGrid');
    if (!grid) return;
    if (!state.gallery || state.gallery.length === 0) {
      grid.className = 'gallery-grid';
      grid.innerHTML = '<div class="empty-box"><h3>展厅实拍整理中</h3><p>欢迎直接到恭城燕新路实体展厅现场体验。</p></div>';
      return;
    }

    grid.className = 'gallery-grid ' + (state.gallery.length === 1 ? 'single-showcase' : 'multi-grid');
    var activeProducts = getActiveProductMap();

    grid.innerHTML = state.gallery.map(function (item, idx) {
      var validHotspots = (item.hotspots || []).filter(function (h) {
        return Boolean(activeProducts[h.productId]);
      });
      var hotspotsHtml = validHotspots.map(function (h) {
        var prod = activeProducts[h.productId];
        var label = h.label || prod.name;
        return '<button type="button" class="hotspot-pin" style="left:' + h.x + '%;top:' + h.y + '%" data-hotspot-pid="' + esc(h.productId) + '">' +
          '<span class="hotspot-dot" aria-hidden="true"></span>' +
          '<span>' + esc(label) + '</span>' +
        '</button>';
      }).join('');

      var suiteBar = validHotspots.length > 0
        ? '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 2px">' +
            '<span style="font-size:13px;color:var(--text-secondary)">点击图中圆点查看对应商品</span>' +
            '<button type="button" class="btn btn-outline btn-sm" data-collect-room="' + idx + '">加入意向单</button>' +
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
    var activeMap = getActiveProductMap();
    var recents = state.recentIds.map(function (id) { return activeMap[id]; }).filter(Boolean);
    if (recents.length === 0) {
      strip.hidden = true;
      strip.innerHTML = '';
      return;
    }
    strip.hidden = false;
    strip.innerHTML = '<span style="font-size:13px;color:var(--text-muted);flex-shrink:0">最近看过：</span>' +
      recents.map(function (p) {
        var thumb = p.image ? YX.resolveImageUrl(p.image) : '';
        var webp = YX.getWebpCandidateUrl(thumb);
        return '<button type="button" class="recent-chip" data-recent-id="' + esc(p.id) + '">' +
          (thumb ? '<img src="' + esc(webp || thumb) + '" data-primary="' + esc(thumb) + '" data-fallback="' + esc(YX.getFallbackRawUrl(thumb) || '') + '" alt="">' : '') +
          '<span>' + esc(p.name) + '</span>' +
        '</button>';
      }).join('');
  }

  function showHotspotPopover(productId, anchorEl) {
    var pop = document.getElementById('hotspotPopover');
    if (!pop) return;
    var product = state.siteData.products.find(function (p) { return p.id === productId && p.status !== 'off'; });
    if (!product) return;
    state.hotspotPid = productId;
    var thumb = product.image ? YX.resolveImageUrl(product.image) : '';
    var webp = YX.getWebpCandidateUrl(thumb);
    var wished = isWished(product.id);
    pop.innerHTML = '<div class="hotspot-pop-top">' +
      (thumb ? '<img src="' + esc(webp || thumb) + '" data-primary="' + esc(thumb) + '" data-fallback="' + esc(YX.getFallbackRawUrl(thumb) || '') + '" alt="' + esc(product.name) + '">' : '') +
      '<div style="min-width:0;flex:1">' +
        '<div style="font-size:12px;color:var(--text-muted)">' + esc(product.brand) + '</div>' +
        '<div style="font-size:14px;font-weight:700;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(product.name) + '</div>' +
        '<div style="font-size:13px;font-weight:600;color:var(--brand-accent);margin-top:2px">' + esc(YX.formatPrice(product)) + '</div>' +
      '</div>' +
      '<button type="button" data-close-hotspot aria-label="关闭" style="font-size:18px;padding:4px 8px;color:var(--text-muted)">&times;</button>' +
    '</div>' +
    '<div class="hotspot-pop-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-hotspot-detail="' + esc(product.id) + '">看详情</button>' +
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
    var photoNoteEl = document.getElementById('detailVariantPhotoNote');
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
    if (photoNoteEl) {
      if (activeVar && !activeVar.image) {
        photoNoteEl.hidden = false;
        photoNoteEl.textContent = '该规格暂无单独实拍图，当前展示该系列主图，具体外观欢迎到店确认。';
      } else {
        photoNoteEl.hidden = true;
      }
    }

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
    var sizeText = (activeVar && activeVar.size) ? activeVar.size : (specs.size || '多尺寸可选，详情到店确认');
    var specRows = [
      ['所属品类', YX.getCategoryName(product.category) + (product.sub ? ' / ' + YX.getSubName(product.category, product.sub) : '')],
      ['参考尺寸', sizeText],
      ['主要材质', specs.material || '以门店实物与产品资料为准'],
      ['颜色面料', specs.color || '展厅可看色卡与实物小样'],
      ['售后质保', specs.warranty || '以门店及品牌凭证为准']
    ];
    document.getElementById('detailSpecs').innerHTML = specRows.map(function (row) {
      return '<div class="spec-row"><span>' + esc(row[0]) + '</span><span>' + esc(row[1]) + '</span></div>';
    }).join('');

    var roomDetails = document.getElementById('roomFitDetails');
    if (roomDetails && roomDetails.open) {
      drawRoomFitPreview();
    }
  }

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
      var avail = YX.getAvailabilityInfo(product);
      stockEl.textContent = avail.label;
      stockEl.className = 'detail-stock ' + avail.tone;
    }

    var roomDetails = document.getElementById('roomFitDetails');
    if (roomDetails) roomDetails.open = false;

    renderDetailVariantsAndSpecs();
    setText('detailDesc', product.desc || '恭城燕新路实体展厅精选款式，欢迎到店试坐试躺。');
    renderDetailGallery();
    updateDetailWishBtn();

    openModal('detailModal');
  }

  function renderDetailGallery() {
    var p = state.activeProduct;
    if (!p) return;
    var imgs = (p.images && p.images.length) ? p.images : (p.image ? [p.image] : []);
    var boxEl = document.getElementById('detailGalleryBox');
    var imgEl = document.getElementById('detailMainImg');
    var roleTextEl = document.getElementById('detailImgRoleText');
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
    var meta = YX.getImageMeta(p, src);

    if (boxEl) {
      boxEl.classList.toggle('fit-cover', meta.fit === 'cover');
    }
    imgEl.style.display = 'block';
    imgEl.setAttribute('data-primary', src);
    imgEl.setAttribute('data-fallback', fb || '');
    imgEl.setAttribute('data-fb-step', '0');
    imgEl.src = webp || src;
    imgEl.alt = meta.alt || p.name;

    if (roleTextEl) {
      var roleLabel = meta.role === 'poster' ? '品牌宣传图（完整展示）' : (meta.role === 'detail' ? '细节图' : '展厅实拍图');
      roleTextEl.textContent = roleLabel + ' · ' + (state.activeImgIdx + 1) + ' / ' + imgs.length;
    }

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
    btn.className = 'btn btn-sm ' + (saved ? 'btn-accent' : 'btn-outline');
  }

  // 意向清单弹窗
  function getWishedItemsDetailed() {
    var activeMap = getActiveProductMap();
    return state.wishlist.map(function (id) {
      var p = activeMap[id];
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
    var noteInput = document.getElementById('wishCustomerNote');
    var compareWrap = document.getElementById('wishCompareWrap');
    var compareBtn = document.getElementById('wishCompareBtn');
    var entries = getWishedItemsDetailed();

    if (noteInput && noteInput.value !== state.customerNote) {
      noteInput.value = state.customerNote;
    }

    if (entries.length === 0) {
      listEl.innerHTML = '<div class="empty-box"><h3>意向清单还是空的</h3><p>浏览款式时点击右上角爱心，可在这里集中对比并生成询价长图。</p></div>';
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
          ['价格口径', function (e) { return esc(e.variant ? YX.formatVariantPrice(e.variant, e.product) : YX.formatPrice(e.product)); }],
          ['参考尺寸', function (e) { return esc((e.variant && e.variant.size) || (e.product.specs && e.product.specs.size) || '到店确认'); }],
          ['主要材质', function (e) { return esc((e.product.specs && e.product.specs.material) || '以实物为准'); }],
          ['售后说明', function (e) { return esc((e.product.specs && e.product.specs.warranty) || '以门店凭证为准'); }],
          ['库存状态', function (e) { return esc(YX.getAvailabilityInfo(e.product).label); }]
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
    var note = state.customerNote.trim();
    var lines = ['您好，我在云祥家具城线上展厅选了几款意向家具，想咨询最新报价与库存情况：'];
    entries.forEach(function (entry, i) {
      var p = entry.product;
      var v = entry.variant;
      var model = p.model ? '（' + p.model + '）' : '';
      var spec = v ? ('，已选规格：' + (v.label || v.size)) : (p.specs && p.specs.size ? '，参考尺寸：' + p.specs.size : '');
      lines.push((i + 1) + '. ' + p.brand + ' ' + p.name + model + spec);
    });
    if (note) lines.push('房间尺寸/备注：' + note);
    YX.copyText(lines.join('\n'), '已复制意向清单文本，请在微信中粘贴发给门店');
    closeModal('wishlistModal');
    openWechatModal();
  }

  async function openWishlistPosterModal() {
    var entries = getWishedItemsDetailed();
    if (entries.length === 0) return;
    YX.haptic(12);
    var canvas = document.getElementById('wishlistPosterCanvas');
    var shareUrl = global.location.origin + global.location.pathname;
    openModal('wishlistPosterModal');
    await YX.QR.renderWishlistPoster(canvas, {
      items: entries,
      store: state.siteData.store,
      customerNote: state.customerNote.trim(),
      url: shareUrl
    });
  }

  // 内嵌喜临门选床垫三步参考向导
  var QUIZ_STEPS = [
    {
      key: 'posture',
      title: '步骤 1 / 3 · 您平时最习惯哪种睡姿？',
      options: [
        { val: 'side', title: '经常侧睡', sub: '偏好肩髋部位贴合缓冲，减少侧卧压迫感' },
        { val: 'back', title: '平躺仰睡为主', sub: '偏好腰臀承托稳定，保持自然平直睡姿' },
        { val: 'mixed', title: '经常翻身 / 多种睡姿', sub: '偏好回弹均衡、不同姿势过渡自然' }
      ]
    },
    {
      key: 'feel',
      title: '步骤 2 / 3 · 您偏爱怎样的软硬睡感？',
      options: [
        { val: 'firm', title: '偏硬护脊', sub: '偏好扎实支撑感，适合偏爱硬床的人群参考' },
        { val: 'medium', title: '软硬适中', sub: '表层柔和且底层有支撑，常规大众接受度高' },
        { val: 'soft', title: '偏软包裹', sub: '偏好表面柔软轻盈的包裹睡感' }
      ]
    },
    {
      key: 'companion',
      title: '步骤 3 / 3 · 同睡习惯或透气偏好？',
      options: [
        { val: 'anti-disturb', title: '双人同睡 · 介意翻身震动', sub: '优先筛选带静音抗干扰标签的独立袋装弹簧款式' },
        { val: 'breathable', title: '容易闷热 · 注重透气打理', sub: '优先筛选带透气亲肤标签的款式' },
        { val: 'kids', title: '青少年或长辈使用', sub: '优先筛选均衡承托与护脊导向的在售款式' }
      ]
    }
  ];

  function scoreMattressProduct(p, ans) {
    var tags = Array.isArray(p.sleepTags) ? p.sleepTags.slice() : [];
    var tagMap = {};
    (YX.SLEEP_TAG_OPTIONS || []).forEach(function (t) { tagMap[t.id] = t.label; });
    var score = 0;
    var reasons = [];
    ['posture', 'feel', 'companion'].forEach(function (k) {
      var val = ans[k];
      if (val && tags.indexOf(val) !== -1) {
        score += 3;
        if (tagMap[val]) reasons.push(tagMap[val]);
      }
    });
    if (p.brand && p.brand.indexOf('喜临门') !== -1) score += 1;
    return { product: p, score: score, reasons: reasons };
  }

  function renderMattressQuiz() {
    var body = document.getElementById('quizBody');
    var bars = document.querySelectorAll('#quizProgressBars .quiz-progress-bar');
    if (!body) return;

    bars.forEach(function (b, idx) {
      b.classList.toggle('done', idx <= state.quizStep);
    });

    if (state.quizStep < QUIZ_STEPS.length) {
      var st = QUIZ_STEPS[state.quizStep];
      body.innerHTML = '<h3 style="font-size:17px;color:var(--text-primary)">' + esc(st.title) + '</h3>' +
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
      body.innerHTML = '<div class="empty-box"><h3>暂无在售床垫数据</h3><p>可直接微信联系门店询问床垫在售款式。</p></div>';
      return;
    }

    body.innerHTML = '<div class="room-fit-status ok" style="margin-top:0;margin-bottom:14px">根据您刚才的选择，为您筛选以下可到店进一步试躺体验的在售款式：</div>' +
      ranked.map(function (r, idx) {
        var p = r.product;
        var thumb = p.image ? YX.resolveImageUrl(p.image) : '';
        var webp = YX.getWebpCandidateUrl(thumb);
        var reasonTxt = r.reasons.length ? ('匹配标签：' + r.reasons.join(' / ')) : '建议到店综合试躺对比';
        return '<div class="wish-item" style="margin-bottom:10px">' +
          (thumb ? '<img src="' + esc(webp || thumb) + '" data-primary="' + esc(thumb) + '" data-fallback="' + esc(YX.getFallbackRawUrl(thumb) || '') + '" alt="' + esc(p.name) + '">' : '') +
          '<div class="wish-info">' +
            '<h4>' + esc((idx === 0 ? '优先试躺 · ' : '对比参考 · ') + p.name) + '</h4>' +
            '<p>' + esc(YX.formatPrice(p) + ' · ' + reasonTxt) + '</p>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-sm" data-quiz-detail="' + esc(p.id) + '">看详情</button>' +
        '</div>';
      }).join('') +
      '<div class="store-cta-actions" style="margin-top:14px">' +
        '<button type="button" class="btn btn-accent" id="quizSendWechatBtn">复制试躺参考发微信</button>' +
        '<button type="button" class="btn btn-outline" id="quizRestartBtn">重新选择</button>' +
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
        var names = ranked.map(function (r) { return r.product.brand + ' ' + r.product.name; }).join('、');
        var txt = '【云祥家具城选垫试躺参考】根据线上选垫向导筛选，我想重点了解并到店试躺：' + names + '。请发一下在售规格与当前报价。';
        YX.haptic(12);
        YX.copyText(txt, '已复制试躺参考内容，请在微信中粘贴发给门店');
        openWechatModal();
      };
    }
  }

  // 空间摆放初步估算（支持旋转 90° 与诚实四态提示，不夸大搬运保证）
  function drawRoomFitPreview() {
    var p = state.activeProduct;
    var canvas = document.getElementById('roomFitCanvas');
    var statusEl = document.getElementById('roomFitStatus');
    var subEl = document.getElementById('roomFitSubtitle');
    if (!p || !canvas || !statusEl) return;

    var v = getActiveVariant();
    var sizeStr = (v && v.size) ? v.size : (p.specs && p.specs.size ? p.specs.size : '');
    var dims = YX.parseDimensionsMeters(sizeStr, p.category);
    var rotated = Boolean(document.getElementById('roomFitRotate') && document.getElementById('roomFitRotate').checked);
    var fw = rotated ? dims.depthM : dims.widthM;
    var fd = rotated ? dims.widthM : dims.depthM;

    var rw = Math.max(1.5, Math.min(15, parseFloat(document.getElementById('roomWidthInput').value) || 3.8));
    var rd = Math.max(1.5, Math.min(15, parseFloat(document.getElementById('roomDepthInput').value) || 4.2));
    var doorCm = Math.max(50, Math.min(200, parseFloat(document.getElementById('doorWidthInput').value) || 85));

    if (subEl) {
      subEl.textContent = p.name + ' 估算外廓约 ' + fw.toFixed(2) + 'm × ' + fd.toFixed(2) + 'm' + (rotated ? '（已旋转90°）' : '');
    }

    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F4F3EF';
    ctx.fillRect(0, 0, W, H);

    var pad = 34;
    var scale = Math.min((W - pad * 2) / rw, (H - pad * 2) / rd);
    var roomPxW = rw * scale;
    var roomPxD = rd * scale;
    var rx = (W - roomPxW) / 2;
    var ry = (H - roomPxD) / 2;

    ctx.fillStyle = '#FCFBF9';
    ctx.fillRect(rx, ry, roomPxW, roomPxD);
    ctx.strokeStyle = '#1E1A17';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, roomPxW, roomPxD);

    var furnPxW = Math.min(roomPxW * 1.08, fw * scale);
    var furnPxD = Math.min(roomPxD * 1.08, fd * scale);
    var fx = rx + (roomPxW - furnPxW) / 2;
    var fy = ry + 6;
    var fitRoom = fw <= rw && fd <= rd;

    ctx.fillStyle = fitRoom ? 'rgba(46, 74, 63, 0.20)' : 'rgba(169, 51, 40, 0.22)';
    ctx.fillRect(fx, fy, furnPxW, furnPxD);
    ctx.strokeStyle = fitRoom ? '#2E4A3F' : '#A93328';
    ctx.lineWidth = 2;
    ctx.strokeRect(fx, fy, furnPxW, furnPxD);

    ctx.fillStyle = '#161513';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.name.slice(0, 12), fx + furnPxW / 2, fy + furnPxD / 2 - 4);
    ctx.font = '11px sans-serif';
    ctx.fillText(fw.toFixed(2) + 'm × ' + fd.toFixed(2) + 'm', fx + furnPxW / 2, fy + furnPxD / 2 + 12);

    var sideClearCm = Math.round(((rw - fw) / 2) * 100);
    var frontClearCm = Math.round((rd - fd) * 100);
    ctx.fillStyle = '#57534C';
    ctx.font = '11px sans-serif';
    ctx.fillText('房间净宽 ' + rw.toFixed(1) + 'm', rx + roomPxW / 2, ry - 10);
    ctx.fillText('前方估算过道约 ' + frontClearCm + 'cm · 两侧各约 ' + sideClearCm + 'cm', W / 2, ry + roomPxD + 20);

    var estPassCm = p.category === 'mattress' ? 35 : Math.min(fw, fd) * 100;
    if (p.category === 'sofa') estPassCm = Math.min(90, Math.min(fw, fd) * 100);

    if (!fitRoom) {
      statusEl.className = 'room-fit-status bad';
      statusEl.textContent = '尺寸不匹配：当前估算外廓超出房间净空，可勾选“旋转 90°”再测或咨询门店其他规格。';
    } else if (doorCm < estPassCm) {
      statusEl.className = 'room-fit-status warn';
      statusEl.textContent = '搬运条件需人工核实：房间净空可摆入，但门宽（' + doorCm + 'cm）偏紧凑，需门店结合外包装、拆装及转角实测确认。';
    } else if (frontClearCm < 65 || sideClearCm < 35) {
      statusEl.className = 'room-fit-status warn';
      statusEl.textContent = '空间偏紧：估算可摆入，但预留通行通道较紧凑（前方约 ' + frontClearCm + 'cm），建议核对实际外廓尺寸。';
    } else {
      statusEl.className = 'room-fit-status ok';
      statusEl.textContent = '初步适配：房间净空与通道余量（前方约 ' + frontClearCm + 'cm）初步合适；搬运与门洞通过性仍需门店人工核实。';
    }
  }

  // 微信联系弹窗（未上传真实微信二维码时绝不伪装成二维码）
  function openWechatModal() {
    var st = state.siteData.store;
    var box = document.getElementById('wechatQrContainer');
    var phoneHint = document.getElementById('wechatPhoneHint');
    var leadText = document.getElementById('wechatLeadText');
    var formattedPhone = YX.formatPhoneDisplay(st.phone);

    if (st.wechatQr) {
      if (leadText) leadText.textContent = '微信长按识别或扫一扫下方门店客服二维码，发送意向清单核价。';
      if (phoneHint) phoneHint.textContent = '电话与微信号同号：' + formattedPhone;
      var qrSrc = YX.resolveImageUrl(st.wechatQr);
      box.innerHTML = '<img src="' + esc(qrSrc) + '" alt="门店微信客服二维码" style="width:210px;height:210px;object-fit:contain;border-radius:10px;border:1px solid var(--hairline)">';
    } else {
      if (leadText) leadText.textContent = '门店暂未上传微信个人二维码，请复制下方手机号，打开微信「添加朋友」搜索即可添加客服。';
      if (phoneHint) phoneHint.textContent = '';
      box.innerHTML = '<div style="width:100%;padding:18px;border-radius:12px;background:var(--bg-page);border:1px solid var(--hairline)">' +
        '<div style="font-size:13px;color:var(--text-secondary)">门店微信号 / 手机号（同号）</div>' +
        '<div style="font-size:24px;font-weight:700;letter-spacing:0.04em;margin-top:6px;font-variant-numeric:tabular-nums">' + esc(formattedPhone) + '</div>' +
        '<div style="font-size:13px;color:var(--text-muted);margin-top:8px">点击下方“复制微信号”后，在微信搜索粘贴即可</div>' +
      '</div>';
    }
    openModal('wechatModal');
  }

  function openShareInstallModal() {
    var canvas = document.getElementById('storeShareCanvas');
    var shareUrl = global.location.href.split('#')[0];
    YX.QR.drawQRCanvas(canvas, shareUrl, 220);

    var env = YX.PWA.detectEnv();
    var nativeBtn = document.getElementById('nativeInstallBtn');
    var guideEl = document.getElementById('installGuideBox');

    nativeBtn.style.display = (!env.isStandalone && YX.PWA.hasNativePrompt()) ? 'inline-flex' : 'none';

    if (env.isStandalone) {
      guideEl.innerHTML = '当前已通过桌面应用模式打开云祥家具城，可将上方二维码发给家人一起选款。';
    } else if (env.isWechat) {
      guideEl.innerHTML = '<strong>微信内添加到手机桌面：</strong><br>1. 点击屏幕右上角 <strong>···</strong> 菜单<br>2. 选择「在默认浏览器中打开」<br>3. 在浏览器菜单点击「添加到主屏幕」';
    } else if (env.isIOS) {
      guideEl.innerHTML = '<strong>iPhone / iPad 添加到桌面：</strong><br>1. 点击 Safari 底部中间的分享图标<br>2. 向下滑动选择「添加到主屏幕」<br>3. 点击右上角「添加」即可快速翻看';
    } else {
      guideEl.innerHTML = '<strong>添加到桌面：</strong><br>点击浏览器地址栏或菜单中的「安装应用」或「添加到主屏幕」，即可快速查看展厅款式。';
    }
    openModal('shareModal');
  }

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

  // 全屏手势灯箱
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
    state.lastFocusedEl = document.activeElement;
    resetLightboxTransform();
    renderLightbox();
    var lb = document.getElementById('lightbox');
    lb.classList.add('active');
    document.body.style.overflow = 'hidden';
    var closeBtn = document.getElementById('lightboxClose');
    if (closeBtn) closeBtn.focus();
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
    img.setAttribute('data-primary', resolved);
    img.setAttribute('data-fallback', fb || '');
    img.setAttribute('data-fb-step', '0');
    img.src = webp || resolved;
    img.alt = cap || (state.lightboxProduct ? state.lightboxProduct.name : '展厅实拍大图');

    setText('lbCounter', (state.lightboxIdx + 1) + ' / ' + state.lightboxList.length);
    setText('lightboxCap', cap || (state.lightboxProduct ? state.lightboxProduct.brand + ' · ' + state.lightboxProduct.name : '双击或双指张开可放大细节'));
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
    restoreFocus();
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    if (!document.querySelector('.modal-backdrop.active')) {
      state.lastFocusedEl = document.activeElement;
    }
    el.classList.add('active');
    document.body.style.overflow = 'hidden';
    var closeBtn = el.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('active');
    if (!document.querySelector('.modal-backdrop.active') && !document.getElementById('lightbox').classList.contains('active')) {
      document.body.style.overflow = '';
      restoreFocus();
    }
  }

  function restoreFocus() {
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      try { state.lastFocusedEl.focus(); } catch (e) {}
    }
    state.lastFocusedEl = null;
  }

  function setText(id, val) {
    var el = document.getElementById(id);
    if (el) el.textContent = val || '';
  }

  function openVisitModalWithNote(prefillNote) {
    var dateEl = document.getElementById('visitDate');
    if (dateEl && !dateEl.value) {
      dateEl.value = new Date().toISOString().slice(0, 10);
    }
    var noteEl = document.getElementById('visitNote');
    if (noteEl && prefillNote) {
      noteEl.value = prefillNote;
    }
    document.getElementById('visitResultBox').hidden = true;
    openModal('visitModal');
  }

  function bindEvents() {
    // 滚动顶栏透明 -> 宣纸白切换
    var header = document.getElementById('siteHeader');
    function syncHeaderScroll() {
      if (header) header.classList.toggle('scrolled', global.scrollY > 40);
    }
    global.addEventListener('scroll', syncHeaderScroll, { passive: true });
    syncHeaderScroll();

    // 日间 / 夜间暖灯主题切换
    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var cur = document.documentElement.getAttribute('data-theme') || 'day';
        var next = cur === 'evening' ? 'day' : 'evening';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('yxf_theme', next); } catch (e) {}
        syncThemeUI();
        YX.showToast(next === 'evening' ? '已切换至夜间暖灯氛围（商品照片保持原色）' : '已切换至日间建筑石灰主题');
      });
    }

    // 搜索与筛选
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

    document.getElementById('clearFiltersBtn').addEventListener('click', function () {
      state.query = '';
      state.category = 'all';
      state.sub = 'all';
      state.brand = 'all';
      searchInput.value = '';
      searchClear.hidden = true;
      document.getElementById('brandFilter').value = 'all';
      syncUrlParams();
      renderCategoryTabs();
      renderProducts();
    });

    document.getElementById('brandFilter').addEventListener('change', function () {
      state.brand = this.value;
      syncUrlParams();
      renderProducts();
    });
    document.getElementById('sortSelect').addEventListener('change', function () {
      state.sort = this.value;
      renderProducts();
    });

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

    // 商品网格与最近浏览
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

    var recentStrip = document.getElementById('recentStrip');
    if (recentStrip) {
      recentStrip.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-recent-id]');
        if (chip) openProductDetail(chip.dataset.recentId);
      });
    }

    // 内嵌喜临门选床垫向导交互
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
          openProductDetail(detBtn.dataset.quizDetail);
        }
      });
    }

    // 品牌筛选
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
        syncUrlParams();
        renderCategoryTabs();
        renderProducts();
      }
      var sec = document.getElementById('catalog');
      if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    });

    // 门店实拍（热点或灯箱）
    document.getElementById('galleryGrid').addEventListener('click', function (e) {
      var collectBtn = e.target.closest('[data-collect-room]');
      if (collectBtn) {
        e.stopPropagation();
        var gIdx = parseInt(collectBtn.dataset.collectRoom, 10);
        var gItem = state.gallery[gIdx];
        if (!gItem || !Array.isArray(gItem.hotspots)) return;
        var added = 0;
        var activeMap = getActiveProductMap();
        gItem.hotspots.forEach(function (h) {
          if (activeMap[h.productId] && state.wishlist.indexOf(h.productId) === -1) {
            state.wishlist.push(h.productId);
            added++;
          }
        });
        saveWishlist();
        renderProducts();
        YX.haptic(14);
        YX.showToast(added > 0 ? ('已将 ' + added + ' 件在售商品加入意向单') : '相关商品已在意向清单中', 'success');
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

    // 详情抽屉交互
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
        renderDetailGallery();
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

    function openActiveDetailLightbox() {
      if (!state.activeProduct) return;
      var imgs = state.activeProduct.images || [];
      if (imgs.length) openLightbox(imgs, state.activeImgIdx, state.activeProduct);
    }
    document.getElementById('detailMainImg').addEventListener('click', openActiveDetailLightbox);
    var zoomBtn = document.getElementById('detailZoomBtn');
    if (zoomBtn) zoomBtn.addEventListener('click', openActiveDetailLightbox);

    document.getElementById('detailWishBtn').addEventListener('click', function () {
      if (state.activeProduct) toggleWish(state.activeProduct.id, state.activeVariantIdx);
    });
    document.getElementById('detailPosterBtn').addEventListener('click', openProductPosterShare);
    document.getElementById('detailVisitBtn').addEventListener('click', function () {
      var note = state.activeProduct ? ('想咨询与体验：' + state.activeProduct.brand + ' ' + state.activeProduct.name) : '';
      closeModal('detailModal');
      openVisitModalWithNote(note);
    });
    document.getElementById('detailWechatBtn').addEventListener('click', function () {
      if (!state.activeProduct) return;
      var p = state.activeProduct;
      var v = getActiveVariant();
      var specTxt = v ? ('，规格：' + (v.label || v.size)) : '';
      var msg = '您好，我想咨询【' + p.brand + ' ' + p.name + (p.model ? '（' + p.model + '）' : '') + specTxt + '】的报价与展厅库存情况。';
      YX.haptic(12);
      YX.copyText(msg, '已复制咨询内容，请打开微信粘贴发送给门店');
      closeModal('detailModal');
      openWechatModal();
    });

    // 内嵌空间摆放初步估算
    var roomFitDetails = document.getElementById('roomFitDetails');
    if (roomFitDetails) {
      roomFitDetails.addEventListener('toggle', function () {
        if (this.open) drawRoomFitPreview();
      });
    }
    ['roomWidthInput', 'roomDepthInput', 'doorWidthInput'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', drawRoomFitPreview);
    });
    var rotateChk = document.getElementById('roomFitRotate');
    if (rotateChk) rotateChk.addEventListener('change', drawRoomFitPreview);

    document.getElementById('roomFitCopyBtn').addEventListener('click', function () {
      if (!state.activeProduct) return;
      var msg = '您好，我看中【' + state.activeProduct.brand + ' ' + state.activeProduct.name + '】，我家房间净宽 ' +
        document.getElementById('roomWidthInput').value + 'm × 深 ' +
        document.getElementById('roomDepthInput').value + 'm（门/电梯宽约 ' +
        document.getElementById('doorWidthInput').value + 'cm），麻烦帮核实具体外廓尺寸与搬运条件。';
      YX.haptic(12);
      YX.copyText(msg, '已复制房间尺寸咨询语，请发给门店微信核实');
      closeModal('detailModal');
      openWechatModal();
    });

    // 生成到店预约信息
    document.querySelectorAll('[data-open-visit]').forEach(function (btn) {
      btn.addEventListener('click', function () { openVisitModalWithNote(''); });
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
        '【云祥家具城到店预约意向】',
        '咨询事项：' + document.getElementById('visitType').value,
        '期望时间：' + (document.getElementById('visitDate').value || '近期') + ' ' + document.getElementById('visitSlot').value,
        '客户称呼：' + name,
        '联系电话：' + phone
      ];
      var note = document.getElementById('visitNote').value.trim();
      if (note) summary.push('备注说明：' + note);
      var text = summary.join('\n');
      document.getElementById('visitSummaryText').textContent = text;
      document.getElementById('visitResultBox').hidden = false;
      YX.copyText(text, '预约信息已生成并复制，请发给门店微信确认');
    });
    document.getElementById('visitOpenWechatBtn').addEventListener('click', function () {
      closeModal('visitModal');
      openWechatModal();
    });

    // 意向单弹窗
    document.querySelectorAll('[data-open-wishlist]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        renderWishlistModal();
        openModal('wishlistModal');
      });
    });
    document.getElementById('wishCustomerNote').addEventListener('input', function () {
      saveCustomerNote(this.value);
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
    document.getElementById('wishPosterBtn').addEventListener('click', openWishlistPosterModal);
    document.getElementById('wishCompareBtn').addEventListener('click', function () {
      state.compareOpen = !state.compareOpen;
      renderWishlistModal();
    });
    document.getElementById('downloadWishlistPosterBtn').addEventListener('click', function () {
      YX.QR.downloadCanvasPng(document.getElementById('wishlistPosterCanvas'), '云祥家具城-我的询价清单.png');
      YX.showToast('询价长图已开始保存', 'success');
    });
    document.getElementById('wishlistPosterWechatBtn').addEventListener('click', function () {
      closeModal('wishlistPosterModal');
      openWechatModal();
    });

    // 微信 & 分享 & 单品价签
    document.querySelectorAll('[data-open-wechat]').forEach(function (btn) {
      btn.addEventListener('click', openWechatModal);
    });
    document.getElementById('copyWechatPhoneBtn').addEventListener('click', function () {
      YX.haptic(10);
      YX.copyText(state.siteData.store.phone, '已复制微信号/手机号：' + state.siteData.store.phone);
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

    // 手势灯箱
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
        lbThemeToggle.textContent = state.lbTheme === 'warm' ? '浅灰底色' : '深黑底色';
      });
    }
    var lbInquireBtn = document.getElementById('lbInquireBtn');
    if (lbInquireBtn) {
      lbInquireBtn.addEventListener('click', function () {
        var p = state.lightboxProduct;
        if (!p) return;
        var msg = '您好，我想咨询【' + p.brand + ' ' + p.name + '】的报价与展厅库存情况。';
        YX.haptic(12);
        YX.copyText(msg, '已复制咨询语，请在微信粘贴发送');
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
            if (state.lbScale > 1.1) resetLightboxTransform();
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
        if (state.lbScale > 1.1) resetLightboxTransform();
        else { state.lbScale = 2.2; applyLightboxTransform(); }
      });

      lbStage.addEventListener('click', function (e) {
        if (e.target === lbStage) closeLightbox();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (document.getElementById('lightbox').classList.contains('active')) {
          closeLightbox();
          return;
        }
        var openModals = document.querySelectorAll('.modal-backdrop.active');
        if (openModals.length > 0) {
          closeModal(openModals[openModals.length - 1].id);
        }
      } else if (document.getElementById('lightbox').classList.contains('active')) {
        if (e.key === 'ArrowLeft') document.getElementById('lightboxPrev').click();
        if (e.key === 'ArrowRight') document.getElementById('lightboxNext').click();
      }
    });

    // 移动端底栏导航
    document.querySelectorAll('.tabbar-btn[data-scroll-to]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tabbar-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var target = document.getElementById(btn.dataset.scrollTo);
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // PWA 安全刷新按钮
    var swReloadBtn = document.getElementById('swReloadBtn');
    if (swReloadBtn) {
      swReloadBtn.addEventListener('click', function () {
        global.location.reload();
      });
    }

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
    syncThemeUI();
    YX.PWA.registerSW(function () {
      var bar = document.getElementById('swUpdateBar');
      if (bar) bar.hidden = false;
    });
    YX.PWA.setupOfflineBanner(document.getElementById('offlineBanner'));
    YX.PWA.setupInstallListeners(function (available) {
      var headerBtn = document.getElementById('headerInstallBtn');
      var labelSpan = headerBtn ? headerBtn.querySelector('span') : null;
      if (labelSpan && available) labelSpan.textContent = '装桌面';
    });

    var params = getUrlParams();
    if (params.category && (params.category === 'all' || YX.CATEGORIES[params.category])) {
      state.category = params.category;
    }
    state.sub = params.sub || 'all';
    state.brand = params.brand || 'all';

    bindEvents();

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
    renderMattressQuiz();
    renderBrands();
    renderGallery();
    updateWishlistBadges();

    if (params.product) {
      openProductDetail(params.product);
    }
  }

  init();
})(window);
