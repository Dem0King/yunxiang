// 纯前端零依赖 QR Code 生成器（ISO/IEC 18004 Byte Mode, ECC Level M, Version 1-10）
// 与高分辨率门店/单品价签海报 Canvas 渲染器
(function (global) {
  'use strict';

  var YX = global.YX || {};

  // GF(256) 对数/反对数表 (本原多项式 x^8 + x^4 + x^3 + x^2 + 1 = 0x11D)
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    var g = [1];
    for (var i = 0; i < ecLen; i++) {
      var next = new Array(g.length + 1).fill(0);
      var factor = EXP[i];
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= gfMul(g[j], factor);
      }
      g = next;
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var res = new Uint8Array(data.length + ecLen);
    res.set(data, 0);
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return Array.prototype.slice.call(res, data.length);
  }

  // Version 1-10, ECC Level M 参数表
  var VERSION_M = [
    null,
    { size: 21, total: 26, data: 16, ec: 10, groups: [[1, 16]], align: [] },
    { size: 25, total: 44, data: 28, ec: 16, groups: [[1, 28]], align: [6, 18] },
    { size: 29, total: 70, data: 44, ec: 26, groups: [[1, 44]], align: [6, 22] },
    { size: 33, total: 100, data: 64, ec: 18, groups: [[2, 32]], align: [6, 26] },
    { size: 37, total: 134, data: 86, ec: 24, groups: [[2, 43]], align: [6, 30] },
    { size: 41, total: 172, data: 108, ec: 16, groups: [[4, 27]], align: [6, 34] },
    { size: 45, total: 196, data: 124, ec: 18, groups: [[4, 31]], align: [6, 22, 38] },
    { size: 49, total: 242, data: 154, ec: 22, groups: [[2, 38], [2, 39]], align: [6, 24, 42] },
    { size: 53, total: 292, data: 182, ec: 22, groups: [[3, 36], [2, 37]], align: [6, 26, 46] },
    { size: 57, total: 346, data: 216, ec: 26, groups: [[4, 43], [1, 44]], align: [6, 28, 50] }
  ];

  function selectVersion(byteLen) {
    for (var v = 1; v <= 10; v++) {
      var ccBits = v <= 9 ? 8 : 16;
      var totalBits = 4 + ccBits + byteLen * 8;
      if (totalBits <= VERSION_M[v].data * 8) return v;
    }
    throw new Error('二维码内容过长（超过 213 字节）');
  }

  function encodeDataBits(bytes, version) {
    var spec = VERSION_M[version];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    pushBits(4, 4); // Byte mode indicator
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    var capBits = spec.data * 8;
    var termLen = Math.min(4, capBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    var padBytes = [0xec, 0x11];
    var padIdx = 0;
    while (bits.length < capBits) {
      pushBits(padBytes[padIdx % 2], 8);
      padIdx++;
    }

    var codewords = new Array(spec.data);
    for (var k = 0; k < spec.data; k++) {
      var val = 0;
      for (var b = 0; b < 8; b++) val = (val << 1) | bits[k * 8 + b];
      codewords[k] = val;
    }
    return codewords;
  }

  function interleaveBlocks(codewords, spec) {
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (var g = 0; g < spec.groups.length; g++) {
      var count = spec.groups[g][0];
      var len = spec.groups[g][1];
      for (var c = 0; c < count; c++) {
        var blk = codewords.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(blk);
        ecBlocks.push(rsEncode(blk, spec.ec));
      }
    }

    var result = [];
    var maxDataLen = 0;
    for (var i = 0; i < dataBlocks.length; i++) {
      if (dataBlocks[i].length > maxDataLen) maxDataLen = dataBlocks[i].length;
    }
    for (var col = 0; col < maxDataLen; col++) {
      for (var row = 0; row < dataBlocks.length; row++) {
        if (col < dataBlocks[row].length) result.push(dataBlocks[row][col]);
      }
    }
    for (var ecol = 0; ecol < spec.ec; ecol++) {
      for (var erow = 0; erow < ecBlocks.length; erow++) {
        result.push(ecBlocks[erow][ecol]);
      }
    }
    return result;
  }

  function buildFunctionMatrix(version) {
    var spec = VERSION_M[version];
    var n = spec.size;
    var modules = Array.from({ length: n }, function () { return new Int8Array(n); });
    var isFunc = Array.from({ length: n }, function () { return new Uint8Array(n); });

    function setFunc(r, c, dark) {
      if (r < 0 || r >= n || c < 0 || c >= n) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    }

    function drawFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var r = top + dr;
          var c = left + dc;
          if (r < 0 || r >= n || c < 0 || c >= n) continue;
          var dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(r, c, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    // Alignment patterns
    var pos = spec.align;
    for (var i = 0; i < pos.length; i++) {
      for (var j = 0; j < pos.length; j++) {
        var ar = pos[i];
        var ac = pos[j];
        if ((ar <= 8 && ac <= 8) || (ar <= 8 && ac >= n - 9) || (ar >= n - 9 && ac <= 8)) continue;
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            var dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(ar + dr, ac + dc, dark);
          }
        }
      }
    }

    // Timing patterns
    for (var t = 8; t < n - 8; t++) {
      if (!isFunc[6][t]) setFunc(6, t, t % 2 === 0);
      if (!isFunc[t][6]) setFunc(t, 6, t % 2 === 0);
    }

    // Dark module
    setFunc(n - 8, 8, true);

    // Reserve format info areas
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        isFunc[8][f] = 1;
        isFunc[f][8] = 1;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      isFunc[8][n - 1 - f2] = 1;
      if (f2 < 7) isFunc[n - 1 - f2][8] = 1;
    }

    // Reserve & write version info for version >= 7
    if (version >= 7) {
      var vBits = version << 12;
      var rem = vBits;
      for (var b = 17; b >= 12; b--) {
        if ((rem >>> b) & 1) rem ^= 0x1f25 << (b - 12);
      }
      var verData = (version << 12) | rem;
      for (var k = 0; k < 18; k++) {
        var bit = ((verData >>> k) & 1) === 1;
        var vr = Math.floor(k / 3);
        var vc = (n - 11) + (k % 3);
        setFunc(vr, vc, bit);
        setFunc(vc, vr, bit);
      }
    }

    return { modules: modules, isFunc: isFunc, size: n };
  }

  function placeCodewords(modules, isFunc, n, allCodewords) {
    var bitIdx = 0;
    var totalBits = allCodewords.length * 8;
    var up = true;
    for (var col = n - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (var step = 0; step < n; step++) {
        var r = up ? (n - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (isFunc[r][c]) continue;
          var dark = false;
          if (bitIdx < totalBits) {
            var byteVal = allCodewords[bitIdx >>> 3];
            dark = ((byteVal >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          modules[r][c] = dark ? 1 : 0;
        }
      }
      up = !up;
    }
  }

  function applyFormatAndMask(modules, isFunc, n, maskId) {
    var out = modules.map(function (row) { return new Int8Array(row); });
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (isFunc[r][c]) continue;
        var invert = false;
        switch (maskId) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        }
        if (invert) out[r][c] ^= 1;
      }
    }

    // Format info: ECC M = 00, data = (0 << 3) | maskId
    var data = maskId;
    var rem = data << 10;
    for (var b = 14; b >= 10; b--) {
      if ((rem >>> b) & 1) rem ^= 0x537 << (b - 10);
    }
    var fmt = ((data << 10) | rem) ^ 0x5412;

    for (var i = 0; i < 15; i++) {
      var bit = ((fmt >>> (14 - i)) & 1);
      // Copy 1: top-left (MSB->LSB: horizontal 0..5,7,8 then vertical 7,5..0)
      if (i < 6) out[8][i] = bit;
      else if (i < 8) out[8][i + 1] = bit;
      else if (i === 8) out[7][8] = bit;
      else out[14 - i][8] = bit;

      // Copy 2: bottom-left vertical (MSB: 0..6 -> n-1..n-7) and top-right horizontal (LSB: 7..14 -> n-8..n-1)
      if (i < 7) out[n - 1 - i][8] = bit;
      else out[8][n - 15 + i] = bit;
    }
    out[n - 8][8] = 1;
    return out;
  }

  function penaltyScore(mat, n) {
    var score = 0;
    // Rule 1: adjacent same-color runs >= 5
    for (var r = 0; r < n; r++) {
      var runColor = mat[r][0], runLen = 1;
      for (var c = 1; c < n; c++) {
        if (mat[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = mat[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }
    for (var c2 = 0; c2 < n; c2++) {
      var rc = mat[0][c2], rl = 1;
      for (var r2 = 1; r2 < n; r2++) {
        if (mat[r2][c2] === rc) {
          rl++;
        } else {
          if (rl >= 5) score += 3 + (rl - 5);
          rc = mat[r2][c2];
          rl = 1;
        }
      }
      if (rl >= 5) score += 3 + (rl - 5);
    }
    // Rule 2: 2x2 blocks
    for (var r3 = 0; r3 < n - 1; r3++) {
      for (var c3 = 0; c3 < n - 1; c3++) {
        var v = mat[r3][c3];
        if (v === mat[r3][c3 + 1] && v === mat[r3 + 1][c3] && v === mat[r3 + 1][c3 + 1]) score += 3;
      }
    }
    // Rule 3: 1:1:3:1:1 finder-like patterns
    var p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (var r4 = 0; r4 < n; r4++) {
      for (var c4 = 0; c4 <= n - 11; c4++) {
        var m1 = true, m2 = true, m3 = true, m4 = true;
        for (var k = 0; k < 11; k++) {
          if (mat[r4][c4 + k] !== p1[k]) m1 = false;
          if (mat[r4][c4 + k] !== p2[k]) m2 = false;
          if (mat[c4 + k][r4] !== p1[k]) m3 = false;
          if (mat[c4 + k][r4] !== p2[k]) m4 = false;
        }
        if (m1 || m2) score += 40;
        if (m3 || m4) score += 40;
      }
    }
    // Rule 4: dark ratio
    var darkCount = 0;
    for (var r5 = 0; r5 < n; r5++) {
      for (var c5 = 0; c5 < n; c5++) {
        if (mat[r5][c5]) darkCount++;
      }
    }
    var pct = (darkCount * 100) / (n * n);
    var k5 = Math.floor(Math.abs(pct - 50) / 5);
    score += k5 * 10;
    return score;
  }

  function encodeQR(text) {
    var bytes = new TextEncoder().encode(String(text || ''));
    var version = selectVersion(bytes.length);
    var spec = VERSION_M[version];
    var dataCodewords = encodeDataBits(bytes, version);
    var finalCodewords = interleaveBlocks(dataCodewords, spec);
    var base = buildFunctionMatrix(version);
    placeCodewords(base.modules, base.isFunc, base.size, finalCodewords);

    var bestMat = null;
    var bestScore = Infinity;
    for (var m = 0; m < 8; m++) {
      var candidate = applyFormatAndMask(base.modules, base.isFunc, base.size, m);
      var sc = penaltyScore(candidate, base.size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMat = candidate;
      }
    }
    return { size: base.size, modules: bestMat, version: version };
  }

  function drawQRToCtx(ctx, text, x, y, boxSize, opts) {
    opts = opts || {};
    var qr = encodeQR(text);
    var quiet = opts.quiet !== undefined ? opts.quiet : 2;
    var totalMods = qr.size + quiet * 2;
    var cell = boxSize / totalMods;

    ctx.save();
    ctx.fillStyle = opts.bg || '#FFFFFF';
    ctx.fillRect(x, y, boxSize, boxSize);
    ctx.fillStyle = opts.fg || '#1A1715';
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          var rx = Math.floor(x + (c + quiet) * cell);
          var ry = Math.floor(y + (r + quiet) * cell);
          var rw = Math.ceil(x + (c + quiet + 1) * cell) - rx;
          var rh = Math.ceil(y + (r + quiet + 1) * cell) - ry;
          ctx.fillRect(rx, ry, rw, rh);
        }
      }
    }
    ctx.restore();
    return qr;
  }

  function drawQRCanvas(canvas, text, size) {
    size = size || 260;
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    return drawQRToCtx(ctx, text, 0, 0, size, { quiet: 2 });
  }

  // 加载图片用于海报合成（兼容相对路径与跨域）
  function loadPosterImage(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var resolved = YX.resolveImageUrl ? YX.resolveImageUrl(src) : src;
      var img = new Image();
      if (resolved.indexOf('http') === 0) img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        var fallback = YX.getFallbackRawUrl ? YX.getFallbackRawUrl(resolved) : '';
        if (fallback && fallback !== resolved) {
          var img2 = new Image();
          img2.crossOrigin = 'anonymous';
          img2.onload = function () { resolve(img2); };
          img2.onerror = function () { resolve(null); };
          img2.src = fallback;
        } else {
          resolve(null);
        }
      };
      img.src = resolved;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = chars[i];
        if (maxLines && lines.length >= maxLines) break;
      } else {
        line = test;
      }
    }
    if (line && (!maxLines || lines.length < maxLines)) lines.push(line);
    return lines;
  }

  // 门店总览扫码海报 (900 x 1280)
  async function renderStorePoster(canvas, opts) {
    var store = opts.store || {};
    var url = opts.url || '';
    var W = 900, H = 1280;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F7F6F3';
    ctx.fillRect(0, 0, W, H);

    // 顶部深胡桃木视觉块
    ctx.fillStyle = '#2C211B';
    ctx.fillRect(0, 0, W, 380);

    ctx.fillStyle = '#E8D5C0';
    ctx.font = '600 26px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(store.address || '恭城燕新路', W / 2, 118);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 72px "Noto Serif SC","Songti SC",serif';
    ctx.fillText(store.name || '云祥家具城', W / 2, 214);

    ctx.fillStyle = '#D9C8B6';
    ctx.font = '400 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    var sloganLines = wrapLines(ctx, store.slogan || '喜临门与琪辉官方授权实体展厅', 740, 2);
    sloganLines.forEach(function (ln, idx) {
      ctx.fillText(ln, W / 2, 282 + idx * 40);
    });

    // 白色中心卡片
    ctx.save();
    ctx.shadowColor = 'rgba(26,23,21,0.12)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 90, 340, 720, 740, 28);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 34px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('微信扫码浏览全店商品画册', W / 2, 426);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('查规格 · 看实拍 · 一键保存至手机桌面', W / 2, 472);

    // 二维码区域
    ctx.strokeStyle = '#E4DFD6';
    ctx.lineWidth = 2;
    roundRect(ctx, 220, 520, 460, 460, 20);
    ctx.stroke();
    drawQRToCtx(ctx, url, 240, 540, 420, { quiet: 2 });

    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('到店前先选款 · 门店现货试坐试躺', W / 2, 1032);

    // 底部电话与营业时间
    ctx.fillStyle = '#1A1715';
    ctx.font = '700 36px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('咨询电话：' + (YX.formatPhoneDisplay ? YX.formatPhoneDisplay(store.phone) : (store.phone || '')), W / 2, 1164);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('营业时间：' + (store.hours || '每天 10:00 - 18:00') + '  |  ' + (store.parking || '路边可停车'), W / 2, 1216);
  }

  // 单品价签海报 (900 x 1280)
  async function renderProductTagPoster(canvas, opts) {
    var product = opts.product || {};
    var store = opts.store || {};
    var url = opts.url || '';
    var W = 900, H = 1280;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F7F6F3';
    ctx.fillRect(0, 0, W, H);

    // 主卡片
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 48, 48, W - 96, H - 96, 28);
    ctx.fill();
    ctx.strokeStyle = '#E4DFD6';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 顶部品牌抬头
    ctx.fillStyle = '#2C211B';
    roundRect(ctx, 48, 48, W - 96, 116, 28);
    ctx.fill();
    ctx.fillRect(48, 120, W - 96, 44);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 34px "Noto Serif SC","Songti SC",serif';
    ctx.textAlign = 'left';
    ctx.fillText(store.name || '云祥家具城', 92, 118);

    ctx.fillStyle = '#E8D5C0';
    ctx.font = '500 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(product.inStock !== false ? '展厅现货 · 可试体验' : '门店可订货', W - 92, 116);

    // 商品实拍图 (804 x 460)
    var imgX = 92, imgY = 200, imgW = W - 184, imgH = 440;
    ctx.save();
    roundRect(ctx, imgX, imgY, imgW, imgH, 18);
    ctx.clip();
    ctx.fillStyle = '#EFECE6';
    ctx.fillRect(imgX, imgY, imgW, imgH);
    var img = await loadPosterImage(product.image);
    if (img) {
      var scale = Math.max(imgW / img.width, imgH / img.height);
      var dw = img.width * scale;
      var dh = img.height * scale;
      ctx.drawImage(img, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#766E65';
      ctx.textAlign = 'center';
      ctx.font = '500 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText('商品实拍图', imgX + imgW / 2, imgY + imgH / 2);
    }
    ctx.restore();

    // 商品品牌与名称
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 26px "PingFang SC","Microsoft YaHei UI",sans-serif';
    var brandLine = product.brand + (product.model ? ' · 型号 ' + product.model : '');
    ctx.fillText(brandLine, 92, 694);

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 44px "Noto Serif SC","Songti SC",serif';
    var nameLines = wrapLines(ctx, product.name || '家具商品', W - 184, 2);
    nameLines.forEach(function (ln, idx) {
      ctx.fillText(ln, 92, 752 + idx * 54);
    });

    // 价格与规格区域
    var specY = 752 + nameLines.length * 54 + 20;
    ctx.fillStyle = '#FAF8F5';
    roundRect(ctx, 92, specY, W - 184, 156, 16);
    ctx.fill();

    ctx.fillStyle = '#2C211B';
    ctx.font = '700 36px "PingFang SC","Microsoft YaHei UI",sans-serif';
    var priceText = opts.priceText || (YX.formatPrice ? YX.formatPrice(product) : '到店咨询');
    if (opts.variantLabel) priceText += '（' + opts.variantLabel + '）';
    ctx.fillText(priceText, 120, specY + 54);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 23px "PingFang SC","Microsoft YaHei UI",sans-serif';
    var specs = product.specs || {};
    var sizeVal = opts.sizeText || specs.size;
    var specLine1 = [sizeVal ? '尺寸：' + sizeVal : '', specs.warranty ? '质保：' + specs.warranty : ''].filter(Boolean).join('   ');
    var specLine2 = [specs.material ? '材质：' + specs.material : '', specs.color ? '颜色：' + specs.color : ''].filter(Boolean).join('   ');
    ctx.fillText(specLine1 || (product.desc || '').slice(0, 28), 120, specY + 98);
    if (specLine2) ctx.fillText(specLine2, 120, specY + 134);

    // 底部二维码区
    var qrY = 990;
    drawQRToCtx(ctx, url, 92, qrY, 200, { quiet: 2 });

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('扫码查看高清多图与详情', 320, qrY + 58);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 23px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('可加入意向单对比，支持微信一键询价', 320, qrY + 102);

    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('门店专线：' + (YX.formatPhoneDisplay ? YX.formatPhoneDisplay(store.phone) : (store.phone || '')), 320, qrY + 150);
  }

  // 品类专区扫码牌 (900 x 1280)
  async function renderCategoryPoster(canvas, opts) {
    var categoryName = opts.categoryName || '家具系列';
    var categoryDesc = opts.categoryDesc || '展厅热销款式';
    var store = opts.store || {};
    var url = opts.url || '';
    var W = 900, H = 1280;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#2C211B';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 64, 64, W - 128, H - 128, 32);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText((store.name || '云祥家具城') + ' · 品类专区', W / 2, 180);

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 76px "Noto Serif SC","Songti SC",serif';
    ctx.fillText(categoryName, W / 2, 286);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText(categoryDesc, W / 2, 354);

    ctx.strokeStyle = '#E4DFD6';
    ctx.lineWidth = 2;
    roundRect(ctx, 210, 430, 480, 480, 24);
    ctx.stroke();
    drawQRToCtx(ctx, url, 230, 450, 440, { quiet: 2 });

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 32px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('扫码查看全部「' + categoryName + '」款式', W / 2, 998);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText(store.address || '恭城燕新路 · 云祥家具城', W / 2, 1080);
    ctx.fillText('电话/微信同号：' + (YX.formatPhoneDisplay ? YX.formatPhoneDisplay(store.phone) : (store.phone || '')), W / 2, 1124);
  }

  // 朋友圈多图拼图推荐海报 (900 x 1280)
  async function renderCollagePoster(canvas, opts) {
    var list = Array.isArray(opts.products) ? opts.products.slice(0, 6) : [];
    var store = opts.store || {};
    var title = opts.title || '展厅热销款式精选';
    var url = opts.url || '';
    var W = 900, H = 1280;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F7F6F3';
    ctx.fillRect(0, 0, W, H);

    // 顶部横幅
    ctx.fillStyle = '#2C211B';
    ctx.fillRect(0, 0, W, 190);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E8D5C0';
    ctx.font = '600 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText((store.name || '云祥家具城') + ' · ' + (store.address || '恭城燕新路'), 56, 70);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 44px "Noto Serif SC","Songti SC",serif';
    ctx.fillText(title.slice(0, 18), 56, 136);

    // 网格区域 (y=220..990)
    var cols = 2;
    var rows = list.length > 4 ? 3 : 2;
    var padX = 48, gap = 22, gridTop = 216, gridH = 780;
    var cellW = (W - padX * 2 - gap * (cols - 1)) / cols;
    var cellH = (gridH - gap * (rows - 1)) / rows;
    var imgRatioH = rows === 3 ? cellH - 64 : cellH - 82;

    var imgs = await Promise.all(list.map(function (p) { return loadPosterImage(p.image); }));

    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var col = i % cols;
      var row = Math.floor(i / cols);
      var x = padX + col * (cellW + gap);
      var y = gridTop + row * (cellH + gap);

      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, x, y, cellW, cellH, 16);
      ctx.fill();
      ctx.strokeStyle = '#E4DFD6';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      roundRect(ctx, x, y, cellW, imgRatioH, 16);
      ctx.clip();
      ctx.fillStyle = '#EFECE6';
      ctx.fillRect(x, y, cellW, imgRatioH);
      var img = imgs[i];
      if (img) {
        var sc = Math.max(cellW / img.width, imgRatioH / img.height);
        var dw = img.width * sc;
        var dh = img.height * sc;
        ctx.drawImage(img, x + (cellW - dw) / 2, y + (imgRatioH - dh) / 2, dw, dh);
      }
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1A1715';
      ctx.font = '700 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText((p.brand + ' · ' + p.name).slice(0, 15), x + 14, y + imgRatioH + 30);

      ctx.fillStyle = '#9E6B3E';
      ctx.font = '600 20px "PingFang SC","Microsoft YaHei UI",sans-serif';
      var pTxt = YX.formatPrice ? YX.formatPrice(p) : '到店咨询';
      ctx.fillText(pTxt, x + 14, y + imgRatioH + 58);
    }

    // 底部二维码栏
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 48, 1024, W - 96, 208, 20);
    ctx.fill();
    drawQRToCtx(ctx, url, 74, 1044, 168, { quiet: 2 });

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1A1715';
    ctx.font = '700 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('长按识别二维码，查看全部新款与规格', 270, 1094);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText(store.notice || '全城送货上门 · 免费安装调试', 270, 1140);

    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('微信/电话同号：' + (YX.formatPhoneDisplay ? YX.formatPhoneDisplay(store.phone) : (store.phone || '')), 270, 1188);
  }

  // 意向清单微信沟通长图（动态高度，900px 宽）
  async function renderWishlistPoster(canvas, opts) {
    var rawItems = Array.isArray(opts.items) ? opts.items.slice(0, 6) : [];
    var store = opts.store || {};
    var note = opts.customerNote ? String(opts.customerNote).trim() : '';
    var url = opts.url || '';

    var W = 900;
    var headerH = 210;
    var rowH = 156;
    var rowGap = 16;
    var noteH = note ? 104 : 0;
    var footerH = 246;
    var listH = rawItems.length > 0 ? (rawItems.length * rowH + (rawItems.length - 1) * rowGap) : 120;
    var H = headerH + 28 + listH + (noteH ? noteH + 20 : 0) + 28 + footerH;

    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F7F6F3';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#2C211B';
    ctx.fillRect(0, 0, W, headerH);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E8D5C0';
    ctx.font = '600 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText((store.name || '云祥家具城') + ' · 选品意向沟通单', 48, 66);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 42px "Noto Serif SC","Songti SC",serif';
    ctx.fillText('我的选品清单（共 ' + rawItems.length + ' 款）', 48, 128);

    ctx.fillStyle = '#D9C8B6';
    ctx.font = '400 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
    var dateStr = new Date().toLocaleDateString('zh-CN');
    ctx.fillText('生成日期：' + dateStr + '  |  长按发微信顾问查现货与组合优惠', 48, 174);

    var entries = rawItems.map(function (it) {
      return it && it.product ? it : { product: it, variant: null };
    });
    var imgs = await Promise.all(entries.map(function (en) {
      var src = (en.variant && en.variant.image) || (en.product && en.product.image) || '';
      return loadPosterImage(src);
    }));

    var y = headerH + 28;
    for (var i = 0; i < entries.length; i++) {
      var p = entries[i].product || {};
      var v = entries[i].variant || null;

      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, 48, y, W - 96, rowH, 16);
      ctx.fill();
      ctx.strokeStyle = '#E4DFD6';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      var thumbX = 68, thumbY = y + 20, thumbW = 148, thumbH = 116;
      ctx.save();
      roundRect(ctx, thumbX, thumbY, thumbW, thumbH, 10);
      ctx.clip();
      ctx.fillStyle = '#EFECE6';
      ctx.fillRect(thumbX, thumbY, thumbW, thumbH);
      if (imgs[i]) {
        var sc = Math.max(thumbW / imgs[i].width, thumbH / imgs[i].height);
        var dw = imgs[i].width * sc;
        var dh = imgs[i].height * sc;
        ctx.drawImage(imgs[i], thumbX + (thumbW - dw) / 2, thumbY + (thumbH - dh) / 2, dw, dh);
      }
      ctx.restore();

      var textX = 238;
      ctx.fillStyle = '#9E6B3E';
      ctx.font = '600 20px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText((i + 1) + '. ' + (p.brand || '') + (p.model ? ' · ' + p.model : ''), textX, y + 48);

      ctx.fillStyle = '#1A1715';
      ctx.font = '700 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText(String(p.name || '').slice(0, 18), textX, y + 88);

      var sizeTxt = (v && (v.label || v.size)) || (p.specs && p.specs.size) || '标准尺寸';
      var priceTxt = v && YX.formatVariantPrice ? YX.formatVariantPrice(v, p) : (YX.formatPrice ? YX.formatPrice(p) : '到店咨询');
      ctx.fillStyle = '#5E574F';
      ctx.font = '400 21px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText(('规格：' + sizeTxt).slice(0, 26), textX, y + 126);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#2C211B';
      ctx.font = '700 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText(priceTxt, W - 72, y + 88);
      ctx.textAlign = 'left';

      y += rowH + rowGap;
    }

    if (note) {
      y += 4;
      ctx.fillStyle = '#EFE5DA';
      roundRect(ctx, 48, y, W - 96, noteH, 14);
      ctx.fill();
      ctx.fillStyle = '#2C211B';
      ctx.font = '600 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
      ctx.fillText('客户户型 / 需求备注：', 72, y + 38);
      ctx.fillStyle = '#5E574F';
      ctx.font = '400 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
      var noteLines = wrapLines(ctx, note, W - 144, 2);
      noteLines.forEach(function (ln, li) {
        ctx.fillText(ln, 72, y + 72 + li * 26);
      });
      y += noteH + 20;
    } else {
      y += 12;
    }

    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 48, y, W - 96, footerH - 32, 20);
    ctx.fill();
    drawQRToCtx(ctx, url, 72, y + 22, 168, { quiet: 2 });

    ctx.fillStyle = '#1A1715';
    ctx.font = '700 28px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText(store.name || '云祥家具城', 268, y + 72);

    ctx.fillStyle = '#5E574F';
    ctx.font = '400 22px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText(store.address || '恭城燕新路 · 云祥家具城', 268, y + 116);

    ctx.fillStyle = '#9E6B3E';
    ctx.font = '600 24px "PingFang SC","Microsoft YaHei UI",sans-serif';
    ctx.fillText('微信/电话同号：' + (YX.formatPhoneDisplay ? YX.formatPhoneDisplay(store.phone) : (store.phone || '')), 268, y + 162);
  }

  function downloadCanvasPng(canvas, filename) {
    var link = document.createElement('a');
    link.download = filename || 'yunxiang-poster.png';
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  YX.QR = {
    encodeQR: encodeQR,
    drawQRCanvas: drawQRCanvas,
    drawQRToCtx: drawQRToCtx,
    renderStorePoster: renderStorePoster,
    renderProductTagPoster: renderProductTagPoster,
    renderCategoryPoster: renderCategoryPoster,
    renderCollagePoster: renderCollagePoster,
    renderWishlistPoster: renderWishlistPoster,
    downloadCanvasPng: downloadCanvasPng
  };
  global.YX = YX;
})(window);
