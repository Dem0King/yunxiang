// 云祥家具城 全局配置与数据规范化工具
(function (global) {
  'use strict';

  var CONFIG = {
    GH_OWNER: 'Dem0King',
    GH_REPO: 'yunxiang',
    GH_BRANCH: 'main',
    PRODUCTS_JSON_PATH: 'images/products.json',
    IMAGES_JSON_PATH: 'images/images.json',
    IMAGES_DIR: 'images',
    ADMIN_PWD_SHA: '34a7690d72f268775649e8c37c7da56f75f8e97b4301c563ac9b1ae17f379d69',
    KEYS: {
      TOKEN: 'yxf_gh_token',
      MODE: 'yxf_work_mode', // 'github' | 'draft'
      WISHLIST: 'yxf_wishlist',
      DRAFT_SITE: 'yxf_draft_site',
      DRAFT_GALLERY: 'yxf_draft_gallery',
      CACHE_SITE: 'yxf_local_site',
      CACHE_GALLERY: 'yxf_local_images',
      PUBLIC_URL: 'yxf_public_url'
    },
    DEFAULT_PUBLIC_URL: 'https://dem0king.github.io/yunxiang/'
  };

  var CATEGORIES = {
    sofa: {
      id: 'sofa',
      name: '沙发',
      desc: '实木 · 软皮 · 布艺 · 多功能',
      subs: [
        { id: 'wood', name: '实木沙发' },
        { id: 'leather', name: '软皮沙发' },
        { id: 'fabric', name: '布艺沙发' },
        { id: 'recliner', name: '多功能沙发' }
      ],
      sizePresets: ['2.8m 三人位', '3.2m 四人位', '3.6m 转角贵妃位', '单人功能位'],
      variantPresets: [
        { label: '三人位 2.8m', size: '2.8 × 0.98 m', priceMode: 'consult', price: '' },
        { label: '四人位+贵妃位 3.4m', size: '3.4 × 1.65 m', priceMode: 'consult', price: '' }
      ]
    },
    mattress: {
      id: 'mattress',
      name: '床垫',
      desc: '独立弹簧 · 乳胶 · 护脊睡眠',
      subs: [
        { id: 'spring', name: '独立弹簧' },
        { id: 'latex', name: '天然乳胶' },
        { id: 'spine', name: '护脊偏硬' },
        { id: 'kids', name: '青少年款' }
      ],
      sizePresets: ['1.8 × 2.0 m', '1.5 × 2.0 m', '1.2 × 2.0 m', '1.8 × 2.0 m / 1.5 × 2.0 m'],
      variantPresets: [
        { label: '1.5 × 2.0 m 标准双人', size: '1.5 × 2.0 m', priceMode: 'consult', price: '' },
        { label: '1.8 × 2.0 m 豪华大床', size: '1.8 × 2.0 m', priceMode: 'consult', price: '' }
      ]
    },
    bed: {
      id: 'bed',
      name: '床',
      desc: '实木床 · 软包床 · 储物床',
      subs: [
        { id: 'solid', name: '实木床' },
        { id: 'soft', name: '软包床' },
        { id: 'storage', name: '高箱储物床' }
      ],
      sizePresets: ['1.8 × 2.0 m', '1.5 × 2.0 m', '1.2 × 2.0 m'],
      variantPresets: [
        { label: '1.5 × 2.0 m', size: '1.5 × 2.0 m', priceMode: 'consult', price: '' },
        { label: '1.8 × 2.0 m', size: '1.8 × 2.0 m', priceMode: 'consult', price: '' }
      ]
    },
    dining: {
      id: 'dining',
      name: '餐桌',
      desc: '岩板餐桌 · 实木餐桌 · 伸缩圆桌',
      subs: [
        { id: 'slate', name: '岩板餐桌' },
        { id: 'wood', name: '实木餐桌' },
        { id: 'round', name: '圆桌/伸缩桌' }
      ],
      sizePresets: ['1.4 × 0.8 m 一桌四椅', '1.6 × 0.9 m 一桌六椅', '1.35 m 可变圆桌'],
      variantPresets: [
        { label: '1.4m 一桌四椅', size: '1.4 × 0.8 m', priceMode: 'consult', price: '' },
        { label: '1.6m 一桌六椅', size: '1.6 × 0.9 m', priceMode: 'consult', price: '' }
      ]
    },
    wardrobe: {
      id: 'wardrobe',
      name: '衣柜',
      desc: '推拉门 · 平开门 · 定制组合',
      subs: [
        { id: 'sliding', name: '推拉门衣柜' },
        { id: 'hinged', name: '平开门衣柜' },
        { id: 'custom', name: '组合衣柜' }
      ],
      sizePresets: ['1.6 m 四门', '2.0 m 五门', '2.4 m 组合款'],
      variantPresets: [
        { label: '1.6m 四门标准款', size: '1.6 × 0.6 × 2.2 m', priceMode: 'consult', price: '' },
        { label: '2.0m 五门大容量', size: '2.0 × 0.6 × 2.2 m', priceMode: 'consult', price: '' }
      ]
    },
    other: {
      id: 'other',
      name: '配套家具',
      desc: '茶几 · 电视柜 · 床头柜 · 书桌',
      subs: [
        { id: 'table', name: '茶几/边几' },
        { id: 'tv', name: '电视柜' },
        { id: 'desk', name: '书桌/梳妆台' }
      ],
      sizePresets: ['1.3 × 0.7 m', '2.0 m 电视柜', '1.2 m 书桌'],
      variantPresets: [
        { label: '标准单品', size: '标准尺寸', priceMode: 'consult', price: '' },
        { label: '客厅组合套餐', size: '茶几 + 电视柜', priceMode: 'consult', price: '' }
      ]
    }
  };

  var PRESET_BRANDS = ['喜临门', '琪辉功能沙发', '云祥严选'];
  var PRESET_TAGS = ['主推', '新品', '热销', '特价', '展厅现货'];
  var SLEEP_TAG_OPTIONS = [
    { id: 'anti-disturb', label: '伴侣静音抗干扰' },
    { id: 'soft', label: '偏软云端包裹' },
    { id: 'medium', label: '软硬适中贴合' },
    { id: 'firm', label: '偏硬护脊撑腰' },
    { id: 'side', label: '适合侧睡贴合' },
    { id: 'breathable', label: '透气亲肤可拆洗' },
    { id: 'kids', label: '青少年 / 长辈护脊' }
  ];

  var AVAILABILITY_OPTIONS = [
    { id: 'in_stock', label: '展厅现货', tone: 'success' },
    { id: 'orderable', label: '门店可订货', tone: 'neutral' },
    { id: 'out_of_stock', label: '暂时缺货', tone: 'danger' },
    { id: 'pending', label: '库存待确认', tone: 'warning' }
  ];

  var IMAGE_ROLE_OPTIONS = [
    { id: 'cover', label: '实拍主图（满幅裁切）', defaultFit: 'cover' },
    { id: 'poster', label: '品牌宣传图（完整留白展示）', defaultFit: 'contain' },
    { id: 'detail', label: '细节图（完整展示）', defaultFit: 'contain' },
    { id: 'scene', label: '空间场景图（满幅裁切）', defaultFit: 'cover' }
  ];

  var DEFAULT_STORE = {
    name: '云祥家具城',
    slogan: '恭城燕新路实体展厅，主营喜临门床垫与琪辉功能沙发，欢迎到店试坐试躺',
    notice: '恭城县城及周边送货与安装服务详情请到店或微信确认',
    address: '恭城燕新路 · 云祥家具城',
    parking: '燕新路路边可停车，公交站步行3分钟',
    hours: '每天 10:00 - 18:00',
    timezone: 'Asia/Shanghai',
    phone: '18177310007',
    backupPhones: ['13457337032', '18978398756'],
    wechatSameAsPhone: true,
    wechatQr: '',
    adminPwdSha: '',
    amap: { lng: 110.8295, lat: 24.8336, name: '云祥家具城' }
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function rawURL(path) {
    var clean = String(path || '').replace(/^\/+/, '');
    return 'https://raw.githubusercontent.com/' + CONFIG.GH_OWNER + '/' + CONFIG.GH_REPO + '/' + CONFIG.GH_BRANCH + '/' + clean;
  }

  function apiURL(path) {
    var clean = String(path || '').replace(/^\/+/, '');
    return 'https://api.github.com/repos/' + CONFIG.GH_OWNER + '/' + CONFIG.GH_REPO + '/contents/' + clean;
  }

  // 解析图片地址：dataURL 或本地相对路径直接用，历史 raw URL 自动提取相对路径以提高加载稳定性
  function resolveImageUrl(url) {
    if (!url) return '';
    var s = String(url).trim();
    if (s.indexOf('data:') === 0 || s.indexOf('blob:') === 0) return s;
    var marker = '/' + CONFIG.GH_OWNER + '/' + CONFIG.GH_REPO + '/' + CONFIG.GH_BRANCH + '/';
    var idx = s.indexOf(marker);
    if (idx !== -1) {
      return s.slice(idx + marker.length).split('?')[0];
    }
    return s;
  }

  // 当相对路径在本地或未同步 CDN 时，给出 raw.githubusercontent.com 回退地址
  function getFallbackRawUrl(url) {
    if (!url) return '';
    var s = String(url).trim();
    if (s.indexOf('data:') === 0 || s.indexOf('http') === 0) return '';
    return rawURL(s.split('?')[0]);
  }

  // 返回本地 JPG 对应的 WebP 加速地址
  function getWebpCandidateUrl(url) {
    if (!url) return '';
    var s = String(url).trim();
    if (s.indexOf('data:') === 0 || s.indexOf('blob:') === 0 || s.indexOf('http') === 0) return '';
    if (!/\.(jpe?g)(\?.*)?$/i.test(s)) return '';
    return s.replace(/\.(jpe?g)(\?.*)?$/i, '.webp$2');
  }

  function haptic(ms) {
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function getStoreBusinessStatus(hoursStr, timeZone) {
    var m = String(hoursStr || '10:00 - 18:00').match(/(\d{1,2}):(\d{2})\s*[-~至—]\s*(\d{1,2}):(\d{2})/);
    var startMin = m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : 600;
    var endMin = m ? (parseInt(m[3], 10) * 60 + parseInt(m[4], 10)) : 1080;
    var startTxt = m ? ((m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2]) : '10:00';
    var endTxt = m ? ((m[3].length < 2 ? '0' : '') + m[3] + ':' + m[4]) : '18:00';
    var tz = timeZone || 'Asia/Shanghai';
    var curMin = 0;
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(new Date());
      var hh = 0;
      var mm = 0;
      parts.forEach(function (pt) {
        if (pt.type === 'hour') hh = parseInt(pt.value, 10) % 24;
        if (pt.type === 'minute') mm = parseInt(pt.value, 10);
      });
      curMin = hh * 60 + mm;
    } catch (e) {
      var nowUtc = new Date();
      var utcMin = nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes();
      curMin = (utcMin + 480) % 1440;
    }
    var isOpen = curMin >= startMin && curMin < endMin;
    return {
      isOpen: isOpen,
      timezone: tz,
      badgeText: isOpen ? ('营业中 · ' + endTxt + ' 打烊') : ('已打烊 · ' + startTxt + ' 开门'),
      detailText: isOpen ? '欢迎到店试坐试躺（北京时间）' : '支持复制意向单微信留言（北京时间）'
    };
  }

  function parseDimensionsMeters(sizeStr, category) {
    var defaults = {
      sofa: { widthM: 2.8, depthM: 0.98 },
      mattress: { widthM: 1.8, depthM: 2.0 },
      bed: { widthM: 1.9, depthM: 2.15 },
      dining: { widthM: 1.6, depthM: 0.9 },
      wardrobe: { widthM: 2.0, depthM: 0.6 },
      other: { widthM: 1.4, depthM: 0.7 }
    };
    var fallback = defaults[category] || defaults.other;
    if (!sizeStr) return fallback;
    var s = String(sizeStr);
    var isCm = /cm|厘米/i.test(s) && !/m(?![a-z])|米/i.test(s);
    var nums = s.match(/\d+(?:\.\d+)?/g);
    if (!nums || nums.length === 0) return fallback;
    var n1 = parseFloat(nums[0]);
    var n2 = nums.length > 1 ? parseFloat(nums[1]) : fallback.depthM;
    if (isCm || n1 > 12) n1 = n1 / 100;
    if (isCm || n2 > 12) n2 = n2 / 100;
    if (!(n1 > 0.3 && n1 < 8)) n1 = fallback.widthM;
    if (!(n2 > 0.3 && n2 < 8)) n2 = fallback.depthM;
    return {
      widthM: Math.round(n1 * 100) / 100,
      depthM: Math.round(n2 * 100) / 100
    };
  }

  function getCategoryName(catId) {
    return (CATEGORIES[catId] && CATEGORIES[catId].name) || '其他';
  }

  function getSubName(catId, subId) {
    var cat = CATEGORIES[catId];
    if (!cat || !subId) return '';
    for (var i = 0; i < cat.subs.length; i++) {
      if (cat.subs[i].id === subId) return cat.subs[i].name;
    }
    return '';
  }

  function formatPrice(product) {
    if (!product) return '价格到店/微信咨询';
    var mode = product.priceMode || 'consult';
    var val = product.price !== undefined && product.price !== null ? String(product.price).trim() : '';
    var unit = product.priceUnit ? String(product.priceUnit).trim() : '';
    if (mode === 'fixed' && val && !isNaN(Number(val))) {
      return '¥' + val + (unit ? ' ' + unit : '');
    }
    if (mode === 'from' && val && !isNaN(Number(val))) {
      return '¥' + val + ' 起';
    }
    return '价格到店/微信咨询';
  }

  function formatVariantPrice(variant, product) {
    if (!variant) return formatPrice(product);
    var mode = variant.priceMode || (variant.price ? 'fixed' : 'consult');
    var val = variant.price !== undefined && variant.price !== null ? String(variant.price).trim() : '';
    var unit = (product && product.priceUnit) ? String(product.priceUnit).trim() : '';
    if (mode === 'fixed' && val && !isNaN(Number(val))) return '¥' + val + (unit ? ' ' + unit : '');
    if (mode === 'from' && val && !isNaN(Number(val))) return '¥' + val + ' 起';
    if (mode === 'consult') return '价格到店/微信咨询';
    return formatPrice(product);
  }

  function getAvailabilityInfo(product) {
    var code = (product && product.availability) || '';
    if (!code && product) {
      code = product.inStock === false ? 'orderable' : 'pending';
    }
    for (var i = 0; i < AVAILABILITY_OPTIONS.length; i++) {
      if (AVAILABILITY_OPTIONS[i].id === code) return AVAILABILITY_OPTIONS[i];
    }
    return AVAILABILITY_OPTIONS[3];
  }

  function getImageMeta(product, url) {
    var resolved = resolveImageUrl(url || '');
    var rawMeta = (product && product.imageMeta && typeof product.imageMeta === 'object') ? product.imageMeta[resolved] : null;
    var role = (rawMeta && rawMeta.role) || 'cover';
    var fit = (rawMeta && (rawMeta.fit === 'contain' || rawMeta.fit === 'cover'))
      ? rawMeta.fit
      : (role === 'poster' || role === 'detail' ? 'contain' : 'cover');
    var alt = (rawMeta && rawMeta.alt) || (product ? (product.brand + ' ' + product.name) : '商品图片');
    var position = (rawMeta && rawMeta.position) || 'center';
    return { role: role, fit: fit, alt: alt, position: position };
  }

  function normalizeProduct(p, idx) {
    var item = p && typeof p === 'object' ? Object.assign({}, p) : {};
    item.id = item.id || ('p' + (idx + 1));
    item.brand = item.brand || '云祥严选';
    item.name = item.name || '未命名商品';
    item.model = item.model || '';
    item.desc = item.desc || '';
    item.tag = item.tag || '';
    item.tagType = item.tagType || (item.tag === '新品' ? 'new' : (item.tag ? 'hot' : ''));
    item.category = CATEGORIES[item.category] ? item.category : 'other';
    item.sub = item.sub || '';
    item.priceMode = item.priceMode || (item.price ? 'fixed' : 'consult');
    item.price = item.price !== undefined && item.price !== null ? String(item.price) : '';
    item.priceUnit = item.priceUnit || '';
    var validAvail = ['in_stock', 'orderable', 'out_of_stock', 'pending'];
    if (validAvail.indexOf(item.availability) === -1) {
      item.availability = item.inStock === false ? 'orderable' : 'pending';
    }
    item.inStock = item.availability === 'in_stock';
    item.status = item.status === 'off' ? 'off' : 'on';
    item.specs = Object.assign({ size: '', material: '', color: '', warranty: '' }, item.specs || {});
    item.sleepTags = Array.isArray(item.sleepTags) ? item.sleepTags.filter(Boolean).map(String) : [];
    item.arUsdz = typeof item.arUsdz === 'string' ? item.arUsdz.trim() : '';
    item.arGlb = typeof item.arGlb === 'string' ? item.arGlb.trim() : '';
    item.variants = Array.isArray(item.variants) ? item.variants.filter(function (v) {
      return v && typeof v === 'object' && (v.label || v.size);
    }).map(function (v) {
      return {
        label: String(v.label || v.size || '').trim(),
        size: String(v.size || v.label || '').trim(),
        priceMode: v.priceMode || (v.price ? 'fixed' : 'consult'),
        price: v.price !== undefined && v.price !== null ? String(v.price).trim() : '',
        image: resolveImageUrl(v.image || ''),
        swatchColor: typeof v.swatchColor === 'string' ? v.swatchColor.trim() : ''
      };
    }) : [];
    var imgs = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
    if (imgs.length === 0 && item.image) imgs = [item.image];
    item.images = imgs.map(resolveImageUrl);
    item.image = item.images[0] || resolveImageUrl(item.image || '');
    var cleanMeta = {};
    if (item.imageMeta && typeof item.imageMeta === 'object') {
      Object.keys(item.imageMeta).forEach(function (k) {
        var rk = resolveImageUrl(k);
        var m = item.imageMeta[k];
        if (rk && m && typeof m === 'object') {
          cleanMeta[rk] = {
            role: ['cover', 'poster', 'detail', 'scene'].indexOf(m.role) !== -1 ? m.role : 'cover',
            fit: m.fit === 'contain' ? 'contain' : 'cover',
            alt: String(m.alt || '').trim(),
            position: String(m.position || 'center').trim() || 'center'
          };
        }
      });
    }
    item.imageMeta = cleanMeta;
    item.lastVerifiedAt = item.lastVerifiedAt || '';
    item.updatedAt = item.updatedAt || '';
    return item;
  }

  function normalizeBrand(b, idx) {
    var item = b && typeof b === 'object' ? Object.assign({}, b) : {};
    item.id = item.id || ('b' + (idx + 1));
    item.name = item.name || '合作品牌';
    item.badge = item.badge || '合作品牌';
    item.badgeType = item.badgeType || 'new';
    item.desc = item.desc || '';
    item.feature = Boolean(item.feature);
    item.image = resolveImageUrl(item.image || '');
    return item;
  }

  function normalizeSiteData(raw) {
    var data = raw && typeof raw === 'object' ? raw : {};
    var store = Object.assign({}, DEFAULT_STORE, data.store || {});
    store.backupPhones = Array.isArray(store.backupPhones) ? store.backupPhones.filter(Boolean) : DEFAULT_STORE.backupPhones.slice();
    store.amap = Object.assign({}, DEFAULT_STORE.amap, store.amap || {});
    store.wechatQr = resolveImageUrl(store.wechatQr || '');
    store.adminPwdSha = typeof store.adminPwdSha === 'string' ? store.adminPwdSha.trim().toLowerCase() : '';

    var products = Array.isArray(data.products) ? data.products.map(normalizeProduct) : [];
    var brands = Array.isArray(data.brands) ? data.brands.map(normalizeBrand) : [];
    return {
      schemaVersion: 2,
      store: store,
      products: products,
      brands: brands
    };
  }

  function normalizeGallery(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map(function (item) {
      var obj = item && typeof item === 'object' ? Object.assign({}, item) : {};
      obj.name = obj.name || ('img_' + Date.now() + '.jpg');
      obj.url = resolveImageUrl(obj.url || (obj.name ? CONFIG.IMAGES_DIR + '/' + obj.name : ''));
      obj.caption = obj.caption || '';
      obj.time = obj.time || '';
      obj.hotspots = Array.isArray(obj.hotspots) ? obj.hotspots.filter(function (h) {
        return h && typeof h === 'object' && h.productId;
      }).map(function (h) {
        var x = Math.max(5, Math.min(95, Number(h.x) || 50));
        var y = Math.max(5, Math.min(95, Number(h.y) || 50));
        return {
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          productId: String(h.productId),
          label: String(h.label || '').trim()
        };
      }) : [];
      return obj;
    });
  }

  function formatPhoneDisplay(num) {
    var digits = String(num || '').replace(/\D/g, '');
    if (digits.length === 11) {
      return digits.slice(0, 3) + ' ' + digits.slice(3, 7) + ' ' + digits.slice(7);
    }
    return String(num || '');
  }

  function getPublicBaseUrl() {
    try {
      var saved = localStorage.getItem(CONFIG.KEYS.PUBLIC_URL);
      if (saved) return saved.replace(/\/?$/, '/');
    } catch (e) {}
    if (global.location && global.location.hostname && global.location.hostname !== 'localhost' && global.location.hostname !== '127.0.0.1') {
      var path = global.location.pathname.replace(/[^/]*$/, '');
      return global.location.origin + path;
    }
    return CONFIG.DEFAULT_PUBLIC_URL;
  }

  function showToast(msg, type) {
    var el = document.getElementById('yxToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'yxToast';
      el.className = 'yx-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg || '';
    el.className = 'yx-toast ' + (type || '') + ' show';
    clearTimeout(el._timer);
    el._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function copyText(text, successMsg) {
    var str = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(str).then(function () {
        showToast(successMsg || ('已复制：' + str), 'success');
        return true;
      }).catch(function () {
        return fallbackCopy(str, successMsg);
      });
    }
    return Promise.resolve(fallbackCopy(str, successMsg));
  }

  function fallbackCopy(str, successMsg) {
    var ta = document.createElement('textarea');
    ta.value = str;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
      if (ok) showToast(successMsg || ('已复制：' + str), 'success');
    } catch (e) {}
    document.body.removeChild(ta);
    if (!ok) showToast('请长按或手动复制', 'error');
    return ok;
  }

  global.YX = {
    CONFIG: CONFIG,
    CATEGORIES: CATEGORIES,
    PRESET_BRANDS: PRESET_BRANDS,
    PRESET_TAGS: PRESET_TAGS,
    SLEEP_TAG_OPTIONS: SLEEP_TAG_OPTIONS,
    AVAILABILITY_OPTIONS: AVAILABILITY_OPTIONS,
    IMAGE_ROLE_OPTIONS: IMAGE_ROLE_OPTIONS,
    DEFAULT_STORE: DEFAULT_STORE,
    escapeHtml: escapeHtml,
    rawURL: rawURL,
    apiURL: apiURL,
    resolveImageUrl: resolveImageUrl,
    getFallbackRawUrl: getFallbackRawUrl,
    getWebpCandidateUrl: getWebpCandidateUrl,
    haptic: haptic,
    getStoreBusinessStatus: getStoreBusinessStatus,
    parseDimensionsMeters: parseDimensionsMeters,
    getCategoryName: getCategoryName,
    getSubName: getSubName,
    formatPrice: formatPrice,
    formatVariantPrice: formatVariantPrice,
    getAvailabilityInfo: getAvailabilityInfo,
    getImageMeta: getImageMeta,
    normalizeProduct: normalizeProduct,
    normalizeSiteData: normalizeSiteData,
    normalizeGallery: normalizeGallery,
    formatPhoneDisplay: formatPhoneDisplay,
    getPublicBaseUrl: getPublicBaseUrl,
    showToast: showToast,
    copyText: copyText
  };
})(window);
