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
    activeProduct: null,
    activeVariantIdx: 0,
    activeImgIdx: 0,
    lightboxList: [],
    lightboxIdx: 0
  };

  function loadWishlist() {
    try {
      var raw = localStorage.getItem(YX.CONFIG.KEYS.WISHLIST);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveWishlist() {
    try {
      localStorage.setItem(YX.CONFIG.KEYS.WISHLIST, JSON.stringify(state.wishlist));
    } catch (e) {}
    updateWishlistBadges();
  }

  function isWished(id) {
    return state.wishlist.indexOf(id) !== -1;
  }

  function toggleWish(id) {
    var idx = state.wishlist.indexOf(id);
    if (idx === -1) {
      state.wishlist.push(id);
      YX.showToast('已加入意向清单', 'success');
    } else {
      state.wishlist.splice(idx, 1);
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

  function imgTagHtml(src, alt) {
    var primary = YX.resolveImageUrl(src);
    var fallback = YX.getFallbackRawUrl(primary);
    var onErr = fallback
      ? 'this.onerror=null;this.src=\'' + esc(fallback) + '\''
      : 'this.style.display=\'none\'';
    return '<img src="' + esc(primary) + '" alt="' + esc(alt) + '" loading="lazy" onerror="' + onErr + '">';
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

    grid.innerHTML = items.map(function (p) {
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
          (p.image ? imgTagHtml(p.image, p.name) : '<div class="product-placeholder">暂无图片</div>') +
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
      var hotspotsHtml = (item.hotspots || []).filter(function (h) {
        return Boolean(activeProducts[h.productId]);
      }).map(function (h) {
        var prod = activeProducts[h.productId];
        var label = h.label || prod.name;
        return '<button type="button" class="hotspot-pin" style="left:' + h.x + '%;top:' + h.y + '%" data-hotspot-pid="' + esc(h.productId) + '">' +
          '<span class="hotspot-dot" aria-hidden="true"></span>' +
          '<span class="hotspot-label">' + esc(label) + '</span>' +
        '</button>';
      }).join('');

      return '<div class="gallery-card" data-gallery-idx="' + idx + '">' +
        imgTagHtml(item.url, item.caption || '云祥家具城展厅实拍') +
        hotspotsHtml +
        (item.caption ? '<div class="gallery-caption">' + esc(item.caption) + '</div>' : '') +
      '</div>';
    }).join('');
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
        return '<button type="button" class="variant-btn' + active + '" data-variant-idx="' + idx + '">' + esc(v.label || v.size) + '</button>';
      }).join('');
    } else {
      variantsWrap.hidden = true;
      variantsEl.innerHTML = '';
    }

    var activeVar = getActiveVariant();
    var priceText = activeVar ? YX.formatVariantPrice(activeVar, product) : YX.formatPrice(product);
    setText('detailPrice', priceText);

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

    var src = YX.resolveImageUrl(imgs[state.activeImgIdx]);
    var fb = YX.getFallbackRawUrl(src);
    imgEl.style.display = 'block';
    imgEl.onerror = fb ? function () { imgEl.onerror = null; imgEl.src = fb; } : null;
    imgEl.src = src;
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
  function renderWishlistModal() {
    var listEl = document.getElementById('wishList');
    var actionsEl = document.getElementById('wishActions');
    var productsById = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') productsById[p.id] = p;
    });
    var items = state.wishlist.map(function (id) { return productsById[id]; }).filter(Boolean);

    if (items.length === 0) {
      listEl.innerHTML = '<div class="empty-box"><h3>意向清单还是空的</h3><p>浏览商品时点击右上角爱心，可在这里集中对比并一键发送给客服报价。</p></div>';
      actionsEl.style.display = 'none';
      return;
    }

    actionsEl.style.display = 'flex';
    listEl.innerHTML = items.map(function (p) {
      return '<div class="wish-item">' +
        (p.image ? imgTagHtml(p.image, p.name) : '<img alt="">') +
        '<div class="wish-info">' +
          '<h4>' + esc(p.brand) + ' · ' + esc(p.name) + '</h4>' +
          '<p>' + esc(YX.formatPrice(p)) + (p.specs && p.specs.size ? ' · ' + esc(p.specs.size) : '') + '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" data-open-wish-detail="' + esc(p.id) + '">查看</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-remove-wish="' + esc(p.id) + '">移除</button>' +
      '</div>';
    }).join('');
  }

  function copyWishlistAndOpenWechat() {
    var productsById = {};
    state.siteData.products.forEach(function (p) {
      if (p.status !== 'off') productsById[p.id] = p;
    });
    var items = state.wishlist.map(function (id) { return productsById[id]; }).filter(Boolean);
    if (items.length === 0) return;
    var lines = ['您好，我在云祥家具城选了几款意向家具，想咨询报价与展厅现货：'];
    items.forEach(function (p, i) {
      var model = p.model ? '（' + p.model + '）' : '';
      var size = p.specs && p.specs.size ? '，尺寸：' + p.specs.size : '';
      lines.push((i + 1) + '. ' + p.brand + ' ' + p.name + model + size);
    });
    YX.copyText(lines.join('\n'), '已复制意向清单，可直接粘贴到微信发送');
    closeModal('wishlistModal');
    openWechatModal();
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

  // 灯箱
  function openLightbox(list, startIdx) {
    state.lightboxList = list || [];
    state.lightboxIdx = startIdx || 0;
    if (state.lightboxList.length === 0) return;
    renderLightbox();
    document.getElementById('lightbox').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function renderLightbox() {
    var item = state.lightboxList[state.lightboxIdx];
    if (!item) return;
    var url = typeof item === 'string' ? item : item.url;
    var cap = typeof item === 'string' ? '' : (item.caption || '');
    var img = document.getElementById('lightboxImg');
    var resolved = YX.resolveImageUrl(url);
    var fb = YX.getFallbackRawUrl(resolved);
    img.onerror = fb ? function () { img.onerror = null; img.src = fb; } : null;
    img.src = resolved;
    var capEl = document.getElementById('lightboxCap');
    capEl.textContent = cap || ((state.lightboxIdx + 1) + ' / ' + state.lightboxList.length);
    var multi = state.lightboxList.length > 1;
    document.getElementById('lightboxPrev').style.display = multi ? 'block' : 'none';
    document.getElementById('lightboxNext').style.display = multi ? 'block' : 'none';
  }

  function closeLightbox() {
    document.getElementById('lightbox').classList.remove('active');
    document.getElementById('lightboxImg').src = '';
    document.body.style.overflow = '';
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
      renderCategoryTabs();
      renderProducts();
    });

    document.getElementById('subTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sub]');
      if (!btn) return;
      state.sub = btn.dataset.sub;
      syncUrlParams();
      renderSubTabs();
      renderProducts();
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

    // 展厅实拍点击（优先热点锚点，其次灯箱放大）
    document.getElementById('galleryGrid').addEventListener('click', function (e) {
      var pin = e.target.closest('[data-hotspot-pid]');
      if (pin) {
        e.stopPropagation();
        openProductDetail(pin.dataset.hotspotPid);
        return;
      }
      var card = e.target.closest('[data-gallery-idx]');
      if (!card) return;
      openLightbox(state.gallery, parseInt(card.dataset.galleryIdx, 10) || 0);
    });

    // 详情弹窗多规格切换与交互
    document.getElementById('detailVariants').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-variant-idx]');
      if (!btn) return;
      state.activeVariantIdx = parseInt(btn.dataset.variantIdx, 10) || 0;
      renderDetailVariantsAndSpecs();
    });
    document.getElementById('detailImgPrev').addEventListener('click', function () {
      state.activeImgIdx--;
      renderDetailGallery();
    });
    document.getElementById('detailImgNext').addEventListener('click', function () {
      state.activeImgIdx++;
      renderDetailGallery();
    });
    document.getElementById('detailDots').addEventListener('click', function (e) {
      var dot = e.target.closest('[data-dot-idx]');
      if (!dot) return;
      state.activeImgIdx = parseInt(dot.dataset.dotIdx, 10) || 0;
      renderDetailGallery();
    });
    document.getElementById('detailMainImg').addEventListener('click', function () {
      if (!state.activeProduct) return;
      var imgs = state.activeProduct.images || [];
      if (imgs.length) openLightbox(imgs, state.activeImgIdx);
    });
    document.getElementById('detailWishBtn').addEventListener('click', function () {
      if (state.activeProduct) toggleWish(state.activeProduct.id);
    });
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
      saveWishlist();
      renderProducts();
      renderWishlistModal();
    });
    document.getElementById('wishSendWechatBtn').addEventListener('click', copyWishlistAndOpenWechat);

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

    // 灯箱控制
    document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
    document.getElementById('lightboxPrev').addEventListener('click', function () {
      state.lightboxIdx = (state.lightboxIdx - 1 + state.lightboxList.length) % state.lightboxList.length;
      renderLightbox();
    });
    document.getElementById('lightboxNext').addEventListener('click', function () {
      state.lightboxIdx = (state.lightboxIdx + 1) % state.lightboxList.length;
      renderLightbox();
    });
    document.getElementById('lightbox').addEventListener('click', function (e) {
      if (e.target === this) closeLightbox();
    });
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
