// 云祥家具城 存储与同步层（支持本地草稿模式与 GitHub Contents API 自动冲突重试）
(function (global) {
  'use strict';

  var YX = global.YX;
  var C = YX.CONFIG;

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var binary = '';
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    var clean = String(b64 || '').replace(/\s/g, '');
    var binary = atob(clean);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  function readAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('文件读取失败')); };
      reader.readAsDataURL(file);
    });
  }

  // 智能图片压缩：支持 EXIF 方向矫正、可选提亮增艳与防盗水印
  function compressImage(file, opts) {
    opts = opts || {};
    var maxW = opts.maxW || 1400;
    var quality = opts.quality || 0.82;
    var brighten = Boolean(opts.brighten);
    var watermarkText = opts.watermarkText ? String(opts.watermarkText).trim() : '';
    var originalSize = file.size || 0;

    return new Promise(function (resolve) {
      if (!brighten && !watermarkText && originalSize > 0 && originalSize < 220 * 1024 && file.type === 'image/jpeg') {
        readAsDataURL(file).then(function (dataUrl) {
          resolve({ file: file, dataUrl: dataUrl, originalSize: originalSize, compressedSize: originalSize });
        });
        return;
      }

      var drawToCanvas = function (imgSource, width, height, cleanup) {
        var w = width;
        var h = height;
        if (w > maxW) {
          h = Math.round(h * maxW / w);
          w = maxW;
        }
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (brighten && typeof ctx.filter === 'string') {
          ctx.filter = 'brightness(1.08) contrast(1.05) saturate(1.04)';
        }
        ctx.drawImage(imgSource, 0, 0, canvas.width, canvas.height);
        if (typeof ctx.filter === 'string') ctx.filter = 'none';
        if (cleanup) cleanup();

        if (watermarkText) {
          var fontSize = Math.max(16, Math.round(canvas.width * 0.026));
          ctx.save();
          ctx.font = '600 ' + fontSize + 'px "PingFang SC","Microsoft YaHei UI",sans-serif';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = 6;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
          ctx.fillText(watermarkText, canvas.width - Math.round(fontSize * 0.9), canvas.height - Math.round(fontSize * 0.75));
          ctx.restore();
        }
        var exportAs = function (mime, ext) {
          canvas.toBlob(function (blob) {
            if (!blob && mime === 'image/webp') {
              exportAs('image/jpeg', 'jpg');
              return;
            }
            if (!blob) {
              readAsDataURL(file).then(function (dataUrl) {
                resolve({ file: file, dataUrl: dataUrl, ext: 'jpg', originalSize: originalSize, compressedSize: originalSize });
              });
              return;
            }
            // 若某些浏览器不支持 webp 会回退输出 image/png
            if (mime === 'image/webp' && blob.type !== 'image/webp') {
              exportAs('image/jpeg', 'jpg');
              return;
            }
            var outFile = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.' + ext, {
              type: mime,
              lastModified: Date.now()
            });
            readAsDataURL(outFile).then(function (dataUrl) {
              resolve({
                file: outFile,
                dataUrl: dataUrl,
                ext: ext,
                originalSize: originalSize,
                compressedSize: outFile.size
              });
            });
          }, mime, quality);
        };
        exportAs(opts.preferWebp !== false ? 'image/webp' : 'image/jpeg', opts.preferWebp !== false ? 'webp' : 'jpg');
      };

      if (typeof createImageBitmap === 'function') {
        createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bitmap) {
          drawToCanvas(bitmap, bitmap.width, bitmap.height, function () {
            if (bitmap.close) bitmap.close();
          });
        }).catch(function () {
          fallbackImageLoad();
        });
      } else {
        fallbackImageLoad();
      }

      function fallbackImageLoad() {
        var img = new Image();
        var url = URL.createObjectURL(file);
        img.onload = function () {
          drawToCanvas(img, img.naturalWidth || img.width, img.naturalHeight || img.height, function () {
            URL.revokeObjectURL(url);
          });
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          readAsDataURL(file).then(function (dataUrl) {
            resolve({ file: file, dataUrl: dataUrl, originalSize: originalSize, compressedSize: originalSize });
          });
        };
        img.src = url;
      }
    });
  }

  async function sha256hex(str) {
    var buf = new TextEncoder().encode(str);
    var hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash)).map(function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  function getToken() {
    try { return localStorage.getItem(C.KEYS.TOKEN) || ''; } catch (e) { return ''; }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(C.KEYS.TOKEN, token.trim());
      else localStorage.removeItem(C.KEYS.TOKEN);
    } catch (e) {}
  }

  function getWorkMode() {
    var token = getToken();
    try {
      var mode = localStorage.getItem(C.KEYS.MODE);
      if (mode === 'draft') return 'draft';
      if (token) return 'github';
      return mode || 'draft';
    } catch (e) {
      return token ? 'github' : 'draft';
    }
  }

  function setWorkMode(mode) {
    try { localStorage.setItem(C.KEYS.MODE, mode); } catch (e) {}
  }

  async function fetchRetry(url, opts, maxRetries) {
    maxRetries = maxRetries || 3;
    var lastErr = null;
    for (var i = 0; i < maxRetries; i++) {
      try {
        var r = await fetch(url, opts);
        if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429)) {
          return r;
        }
        if (i < maxRetries - 1) {
          await new Promise(function (res) { setTimeout(res, 700 * (i + 1)); });
          continue;
        }
        return r;
      } catch (e) {
        lastErr = e;
        if (i < maxRetries - 1) {
          await new Promise(function (res) { setTimeout(res, 700 * (i + 1)); });
        }
      }
    }
    throw lastErr || new Error('网络请求失败');
  }

  async function testGitHubConnection(token) {
    var tk = (token || getToken()).trim();
    if (!tk) return { ok: false, message: '未填写 GitHub 令牌' };
    try {
      var r = await fetch('https://api.github.com/repos/' + C.GH_OWNER + '/' + C.GH_REPO, {
        headers: { Authorization: 'token ' + tk }
      });
      if (!r.ok) {
        return { ok: false, message: '连接失败（HTTP ' + r.status + '），请检查令牌权限' };
      }
      var repo = await r.json();
      var canPush = !repo.permissions || repo.permissions.push !== false;
      return {
        ok: canPush,
        message: canPush ? ('已连接仓库 ' + repo.full_name) : '当前令牌仅有只读权限，无法提交修改'
      };
    } catch (e) {
      return { ok: false, message: '网络异常：' + e.message };
    }
  }

  async function getGitHubFile(path, token) {
    var headers = {};
    if (token) headers.Authorization = 'token ' + token;
    var r = await fetchRetry(YX.apiURL(path) + '?ref=' + C.GH_BRANCH + '&t=' + Date.now(), { headers: headers });
    if (!r.ok) return null;
    var data = await r.json();
    return {
      sha: data.sha,
      text: base64ToUtf8(data.content)
    };
  }

  // 带 409 SHA 冲突自动重取重试的 GitHub 文件写入
  async function putGitHubJson(path, obj, commitMessage, token) {
    var tk = token || getToken();
    if (!tk) throw new Error('未配置 GitHub 令牌');
    var headers = {
      Authorization: 'token ' + tk,
      'Content-Type': 'application/json'
    };
    var contentB64 = utf8ToBase64(JSON.stringify(obj, null, 2));

    for (var attempt = 0; attempt < 3; attempt++) {
      var curSha = null;
      var check = await fetch(YX.apiURL(path) + '?ref=' + C.GH_BRANCH + '&t=' + Date.now(), { headers: headers });
      if (check.ok) {
        var meta = await check.json();
        curSha = meta.sha;
      }
      var body = {
        message: commitMessage || ('更新 ' + path),
        content: contentB64,
        branch: C.GH_BRANCH
      };
      if (curSha) body.sha = curSha;

      var res = await fetchRetry(YX.apiURL(path), {
        method: 'PUT',
        headers: headers,
        body: JSON.stringify(body)
      });

      if (res.ok) return await res.json();
      if (res.status === 409 && attempt < 2) {
        await new Promise(function (r) { setTimeout(r, 400); });
        continue;
      }
      var errText = '';
      try { errText = (await res.json()).message || ''; } catch (e) {}
      throw new Error('保存失败（HTTP ' + res.status + (errText ? ': ' + errText : '') + '）');
    }
  }

  async function uploadGitHubBinary(path, base64Body, commitMessage, token) {
    var tk = token || getToken();
    if (!tk) throw new Error('未配置 GitHub 令牌');
    var headers = {
      Authorization: 'token ' + tk,
      'Content-Type': 'application/json'
    };
    var curSha = null;
    try {
      var check = await fetch(YX.apiURL(path) + '?ref=' + C.GH_BRANCH + '&t=' + Date.now(), { headers: headers });
      if (check.ok) curSha = (await check.json()).sha;
    } catch (e) {}

    var body = {
      message: commitMessage || ('上传资源 ' + path),
      content: base64Body,
      branch: C.GH_BRANCH
    };
    if (curSha) body.sha = curSha;

    var res = await fetchRetry(YX.apiURL(path), {
      method: 'PUT',
      headers: headers,
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('图片上传失败（HTTP ' + res.status + '）');
    return await res.json();
  }

  async function deleteGitHubFile(path, sha, commitMessage, token) {
    var tk = token || getToken();
    if (!tk) return;
    var headers = {
      Authorization: 'token ' + tk,
      'Content-Type': 'application/json'
    };
    var fileSha = sha;
    if (!fileSha) {
      var check = await fetch(YX.apiURL(path) + '?ref=' + C.GH_BRANCH, { headers: headers });
      if (check.ok) fileSha = (await check.json()).sha;
    }
    if (!fileSha) return;
    await fetchRetry(YX.apiURL(path), {
      method: 'DELETE',
      headers: headers,
      body: JSON.stringify({
        message: commitMessage || ('删除文件 ' + path),
        sha: fileSha,
        branch: C.GH_BRANCH
      })
    });
  }

  // 加载商城数据（客户浏览优先同源 JSON；管理端可按工作模式读取）
  async function loadSiteData(options) {
    options = options || {};
    var preferDraft = options.preferDraft;

    if (preferDraft) {
      try {
        var draftRaw = localStorage.getItem(C.KEYS.DRAFT_SITE);
        if (draftRaw) return YX.normalizeSiteData(JSON.parse(draftRaw));
      } catch (e) {}
    }

    var token = options.useApi ? getToken() : '';
    if (options.useApi && token) {
      try {
        var file = await getGitHubFile(C.PRODUCTS_JSON_PATH, token);
        if (file && file.text) {
          var normalizedApi = YX.normalizeSiteData(JSON.parse(file.text));
          saveLocalCache(C.KEYS.CACHE_SITE, normalizedApi);
          return normalizedApi;
        }
      } catch (e) {}
    }

    try {
      var r = await fetch(C.PRODUCTS_JSON_PATH + '?t=' + Date.now());
      if (r.ok) {
        var json = await r.json();
        var normalized = YX.normalizeSiteData(json);
        saveLocalCache(C.KEYS.CACHE_SITE, normalized);
        return normalized;
      }
    } catch (e) {}

    try {
      var rRaw = await fetch(YX.rawURL(C.PRODUCTS_JSON_PATH) + '?t=' + Date.now());
      if (rRaw.ok) {
        var jsonRaw = await rRaw.json();
        var normalizedRaw = YX.normalizeSiteData(jsonRaw);
        saveLocalCache(C.KEYS.CACHE_SITE, normalizedRaw);
        return normalizedRaw;
      }
    } catch (e) {}

    try {
      var cached = localStorage.getItem(C.KEYS.CACHE_SITE);
      if (cached) return YX.normalizeSiteData(JSON.parse(cached));
    } catch (e) {}

    return YX.normalizeSiteData({});
  }

  async function loadGalleryData(options) {
    options = options || {};
    if (options.preferDraft) {
      try {
        var draftRaw = localStorage.getItem(C.KEYS.DRAFT_GALLERY);
        if (draftRaw) return YX.normalizeGallery(JSON.parse(draftRaw));
      } catch (e) {}
    }

    var token = options.useApi ? getToken() : '';
    if (options.useApi && token) {
      try {
        var file = await getGitHubFile(C.IMAGES_JSON_PATH, token);
        if (file && file.text) {
          var listApi = YX.normalizeGallery(JSON.parse(file.text));
          saveLocalCache(C.KEYS.CACHE_GALLERY, listApi);
          return listApi;
        }
      } catch (e) {}
    }

    try {
      var r = await fetch(C.IMAGES_JSON_PATH + '?t=' + Date.now());
      if (r.ok) {
        var list = YX.normalizeGallery(await r.json());
        saveLocalCache(C.KEYS.CACHE_GALLERY, list);
        return list;
      }
    } catch (e) {}

    try {
      var cached = localStorage.getItem(C.KEYS.CACHE_GALLERY);
      if (cached) return YX.normalizeGallery(JSON.parse(cached));
    } catch (e) {}

    return [];
  }

  function saveLocalCache(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function saveSiteData(siteData, commitMessage) {
    var normalized = YX.normalizeSiteData(siteData);
    var mode = getWorkMode();
    var token = getToken();

    if (mode === 'github' && token) {
      await putGitHubJson(C.PRODUCTS_JSON_PATH, normalized, commitMessage || '更新商品与门店数据', token);
      saveLocalCache(C.KEYS.CACHE_SITE, normalized);
      try { localStorage.removeItem(C.KEYS.DRAFT_SITE); } catch (e) {}
      return { mode: 'github', data: normalized };
    }

    var saved = saveLocalCache(C.KEYS.DRAFT_SITE, normalized);
    if (!saved) throw new Error('浏览器本地存储空间不足，请减少图片数量或绑定 GitHub 同步');
    saveLocalCache(C.KEYS.CACHE_SITE, normalized);
    return { mode: 'draft', data: normalized };
  }

  async function saveGalleryData(galleryList, commitMessage) {
    var normalized = YX.normalizeGallery(galleryList);
    var mode = getWorkMode();
    var token = getToken();

    if (mode === 'github' && token) {
      await putGitHubJson(C.IMAGES_JSON_PATH, normalized, commitMessage || '更新展厅实拍列表', token);
      saveLocalCache(C.KEYS.CACHE_GALLERY, normalized);
      try { localStorage.removeItem(C.KEYS.DRAFT_GALLERY); } catch (e) {}
      return { mode: 'github', data: normalized };
    }

    var saved = saveLocalCache(C.KEYS.DRAFT_GALLERY, normalized);
    if (!saved) throw new Error('浏览器本地存储空间不足，请配置 GitHub 同步');
    saveLocalCache(C.KEYS.CACHE_GALLERY, normalized);
    return { mode: 'draft', data: normalized };
  }

  // 上传图片：GitHub 模式直接上传文件返回仓库路径，草稿模式返回压缩后的 DataURL
  async function uploadImageAsset(file, prefix, opts) {
    opts = opts || {};
    var compressed = await compressImage(file, {
      maxW: 1400,
      quality: 0.82,
      preferWebp: opts.preferWebp !== false,
      brighten: Boolean(opts.brighten),
      watermarkText: opts.watermarkText || ''
    });
    var ext = compressed.ext || 'jpg';
    var mode = getWorkMode();
    var token = getToken();

    if (mode === 'github' && token) {
      var fname = (prefix || 'img') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.' + ext;
      var relPath = C.IMAGES_DIR + '/' + fname;
      var base64 = compressed.dataUrl.split(',')[1];
      var res = await uploadGitHubBinary(relPath, base64, '上传图片: ' + fname, token);
      return {
        name: fname,
        url: relPath,
        sha: res && res.content ? res.content.sha : '',
        originalSize: compressed.originalSize,
        compressedSize: compressed.compressedSize,
        mode: 'github'
      };
    }

    return {
      name: (prefix || 'draft') + '_' + Date.now() + '.' + ext,
      url: compressed.dataUrl,
      sha: '',
      originalSize: compressed.originalSize,
      compressedSize: compressed.compressedSize,
      mode: 'draft'
    };
  }

  // 一键将本地草稿（含内嵌 DataURL 图片）推送到 GitHub
  async function publishDraftToGitHub(siteData, galleryList) {
    var token = getToken();
    if (!token) throw new Error('请先填写有效的 GitHub 令牌');

    var nextSite = YX.normalizeSiteData(siteData);
    var nextGallery = YX.normalizeGallery(galleryList);

    async function uploadDataUrlIfNeeded(url, prefix) {
      if (!url || url.indexOf('data:image/') !== 0) return url;
      var ext = url.indexOf('data:image/webp') === 0 ? '.webp' : '.jpg';
      var fname = prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + ext;
      var relPath = C.IMAGES_DIR + '/' + fname;
      var base64 = url.split(',')[1];
      await uploadGitHubBinary(relPath, base64, '同步图片: ' + fname, token);
      return relPath;
    }

    for (var i = 0; i < nextSite.products.length; i++) {
      var p = nextSite.products[i];
      var uploadedImgs = [];
      for (var j = 0; j < p.images.length; j++) {
        uploadedImgs.push(await uploadDataUrlIfNeeded(p.images[j], 'product_' + (i + 1)));
      }
      p.images = uploadedImgs;
      p.image = uploadedImgs[0] || '';
    }

    for (var b = 0; b < nextSite.brands.length; b++) {
      nextSite.brands[b].image = await uploadDataUrlIfNeeded(nextSite.brands[b].image, 'brand_' + (b + 1));
    }

    if (nextSite.store.wechatQr) {
      nextSite.store.wechatQr = await uploadDataUrlIfNeeded(nextSite.store.wechatQr, 'wechat_qr');
    }

    for (var g = 0; g < nextGallery.length; g++) {
      if (nextGallery[g].url && nextGallery[g].url.indexOf('data:image/') === 0) {
        var rel = await uploadDataUrlIfNeeded(nextGallery[g].url, 'gallery');
        nextGallery[g].url = rel;
        nextGallery[g].name = rel.split('/').pop();
      }
    }

    await putGitHubJson(C.PRODUCTS_JSON_PATH, nextSite, '同步草稿数据到线上', token);
    await putGitHubJson(C.IMAGES_JSON_PATH, nextGallery, '同步展厅实拍列表', token);

    setWorkMode('github');
    try {
      localStorage.removeItem(C.KEYS.DRAFT_SITE);
      localStorage.removeItem(C.KEYS.DRAFT_GALLERY);
    } catch (e) {}
    saveLocalCache(C.KEYS.CACHE_SITE, nextSite);
    saveLocalCache(C.KEYS.CACHE_GALLERY, nextGallery);

    return { siteData: nextSite, gallery: nextGallery };
  }

  function hasPendingDraft() {
    try {
      return Boolean(localStorage.getItem(C.KEYS.DRAFT_SITE) || localStorage.getItem(C.KEYS.DRAFT_GALLERY));
    } catch (e) {
      return false;
    }
  }

  function getEffectivePwdSha(siteData) {
    var custom = siteData && siteData.store && siteData.store.adminPwdSha;
    if (typeof custom === 'string' && /^[0-9a-f]{64}$/i.test(custom.trim())) {
      return custom.trim().toLowerCase();
    }
    return C.ADMIN_PWD_SHA;
  }

  function bytesToBase64Url(bytes) {
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    var b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var binary = atob(b64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function deriveAesKey(password, salt, usage) {
    var raw = new TextEncoder().encode(String(password || ''));
    var baseKey = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage]
    );
  }

  // 使用管理密码 AES-GCM 加密 GitHub Token 生成跨设备配对口令
  async function encryptPairingCode(token, password) {
    var tk = String(token || '').trim();
    if (!tk) throw new Error('当前未配置 GitHub 令牌');
    if (!password) throw new Error('请输入管理密码以加密配对信息');
    var salt = crypto.getRandomValues(new Uint8Array(12));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveAesKey(password, salt, 'encrypt');
    var plain = new TextEncoder().encode(JSON.stringify({ t: tk, v: 1 }));
    var cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain);
    var cipher = new Uint8Array(cipherBuf);
    var combined = new Uint8Array(salt.length + iv.length + cipher.length);
    combined.set(salt, 0);
    combined.set(iv, salt.length);
    combined.set(cipher, salt.length + iv.length);
    return 'YXP1.' + bytesToBase64Url(combined);
  }

  async function decryptPairingCode(code, password) {
    var raw = String(code || '').trim();
    if (raw.indexOf('YXP1.') !== 0) throw new Error('设备授权码格式无效');
    if (!password) throw new Error('请输入管理密码以解密授权码');
    var data = base64UrlToBytes(raw.slice(5));
    if (data.length < 30) throw new Error('设备授权码已损坏');
    var salt = data.slice(0, 12);
    var iv = data.slice(12, 24);
    var cipher = data.slice(24);
    var key = await deriveAesKey(password, salt, 'decrypt');
    try {
      var plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, cipher);
      var parsed = JSON.parse(new TextDecoder('utf-8').decode(plainBuf));
      if (!parsed || !parsed.t) throw new Error('授权内容为空');
      return String(parsed.t);
    } catch (e) {
      throw new Error('管理密码不正确或授权码已失效');
    }
  }

  // 扫描 GitHub images/ 目录中未被任何数据引用的孤儿图片
  async function listUnusedRepoImages(siteData, gallery) {
    var tk = getToken();
    if (!tk) throw new Error('请先配置 GitHub 令牌');
    var r = await fetchRetry(YX.apiURL(C.IMAGES_DIR) + '?ref=' + C.GH_BRANCH + '&t=' + Date.now(), {
      headers: { Authorization: 'token ' + tk }
    });
    if (!r.ok) throw new Error('读取仓库图片目录失败（HTTP ' + r.status + '）');
    var items = await r.json();
    if (!Array.isArray(items)) return [];

    var used = {};
    function markUsed(u) {
      if (!u) return;
      var clean = YX.resolveImageUrl(u).split('?')[0];
      var base = clean.split('/').pop();
      if (!base) return;
      used[base] = true;
      used[base.replace(/\.(jpe?g|webp)$/i, '.jpg')] = true;
      used[base.replace(/\.(jpe?g|webp)$/i, '.webp')] = true;
    }

    [
      'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
      'share-cover.jpg', 'share-cover.webp', 'grain.webp',
      'hero-ambience.jpg', 'hero-ambience.webp', 'hero-ambience-sm.webp'
    ].forEach(function (f) {
      used[f] = true;
    });
    var norm = YX.normalizeSiteData(siteData);
    markUsed(norm.store.wechatQr);
    norm.brands.forEach(function (b) { markUsed(b.image); });
    norm.products.forEach(function (p) {
      markUsed(p.image);
      (p.images || []).forEach(markUsed);
      (p.variants || []).forEach(function (v) { markUsed(v.image); });
    });
    (gallery || []).forEach(function (g) { markUsed(g.url); });

    return items.filter(function (it) {
      if (it.type !== 'file') return false;
      if (/\.json$/i.test(it.name)) return false;
      return !used[it.name];
    }).map(function (it) {
      return { name: it.name, path: it.path, sha: it.sha, size: it.size || 0 };
    });
  }

  async function deleteRepoImages(items) {
    var list = Array.isArray(items) ? items : [];
    for (var i = 0; i < list.length; i++) {
      await deleteGitHubFile(list[i].path, list[i].sha, '清理冗余图片: ' + list[i].name);
    }
    return list.length;
  }

  YX.Storage = {
    sha256hex: sha256hex,
    getEffectivePwdSha: getEffectivePwdSha,
    encryptPairingCode: encryptPairingCode,
    decryptPairingCode: decryptPairingCode,
    listUnusedRepoImages: listUnusedRepoImages,
    deleteRepoImages: deleteRepoImages,
    compressImage: compressImage,
    getToken: getToken,
    setToken: setToken,
    getWorkMode: getWorkMode,
    setWorkMode: setWorkMode,
    testGitHubConnection: testGitHubConnection,
    loadSiteData: loadSiteData,
    loadGalleryData: loadGalleryData,
    saveSiteData: saveSiteData,
    saveGalleryData: saveGalleryData,
    uploadImageAsset: uploadImageAsset,
    deleteGitHubFile: deleteGitHubFile,
    publishDraftToGitHub: publishDraftToGitHub,
    hasPendingDraft: hasPendingDraft
  };
})(window);
