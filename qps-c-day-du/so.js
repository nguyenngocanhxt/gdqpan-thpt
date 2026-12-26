/* ===== SỔ QUẢN LÝ =====
   Giáo viên đăng nhập bằng mật khẩu → được chỉnh sửa.
   Lớp trưởng đăng nhập bằng mã xem của lớp (giáo viên cấp) → chỉ xem sổ lớp mình.
   Sổ nộp bài và 8 bài xếp hạng tự cập nhật từ Form nộp sản phẩm và Form báo cáo tuần; web chỉ để xem, thầy cập nhật trong Google Sheets (từ 11/12/2026).
   Dùng chung các hàm của trang chính: $, esc, store, groups, khoiOf, D, view. */
(function () {
  const SO_TUAN = 35, MAX_BC = 8, TUAN_DAU = 11; // sổ chỉ tính từ tuần 11
  const soWeeks = () => Array.from({ length: SO_TUAN - TUAN_DAU + 1 }, (_, i) => wk(i + TUAN_DAU));
  const TT = { X: "Nộp Form đúng hạn", G: "Nộp giấy đúng hạn", M: "Nộp muộn", K: "Không nộp" };
  const CYCLE = ["", "X", "G", "M", "K"];
  const S = {
    tok: store.get("gdqp_so_tok"), role: null, lop: null, data: null, duyet: null,
    tab: store.get("gdqp_so_tab") || "ds", q: "", to: 0, err: "", msg: "", loading: false, lgRole: "gv", imp: false, started: false, file: null, saving: false, hk: null, tw: null, bcEdit: false, form: null, formOpen: false,
  };

  /* Từ 11/12/2026: Sổ đọc thẳng từ Google Sheets qua Apps Script (WebSo.gs), không dùng Netlify Functions/Database nữa. Sổ trên web chỉ để xem; thầy sửa trong Google Sheets. */
  const SO_API = "https://script.google.com/macros/s/AKfycbxozARAfnnjezG6-AiTufNNBhOTMYOk4EhxTJra9SlOLcy41UfwbXQpfkDxzZ6btE2sgg/exec";
  const SO_SHEET = "https://docs.google.com/spreadsheets/d/1Hw_hMaAWzLfxAuIg68HeZ2HbDwQ_X3H2zBemVHqEY_Y/edit";
  async function api(path, opt = {}) {
    const m = opt.method || "GET";
    const r = m === "GET"
      ? await fetch(SO_API + "?p=" + encodeURIComponent(path) + "&t=" + encodeURIComponent(S.tok || ""))
      : await fetch(SO_API, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ p: path, m: m, t: S.tok || "", b: opt.body || {} }) });
    const j = await r.json().catch(() => ({ error: "Không kết nối được Google Sheets (" + r.status + ")", status: r.status || 500 }));
    const st = j && !Array.isArray(j) && j.status ? j.status : r.ok ? 200 : r.status;
    if (st === 401 && S.tok && !path.endsWith("/login")) { logout(); throw new Error("Phiên đăng nhập đã hết hạn, đăng nhập lại."); }
    if (st >= 400) throw new Error((j && j.error) || "Lỗi máy chủ (" + st + ")");
    return j;
  }
  const isGv = () => S.role === "gv";
  const root = () => $("so");
  const flash = (m, bad) => { S.msg = m; S.err = bad ? m : ""; draw(); if (!bad) setTimeout(() => { if (S.msg === m) { S.msg = ""; draw(); } }, 2500); };

  function logout() { S.tok = null; S.role = null; S.data = null; S.duyet = null; store.set("gdqp_so_tok", ""); draw(); }

  async function enter() {
    if (S.started) { draw(); return; }
    S.started = true;
    if (!S.tok) { draw(); return; }
    S.loading = true; draw();
    try {
      const me = await api("/api/so/me");
      S.role = me.role;
      S.lop = me.role === "lt" ? me.lop : (store.get("gdqp_so_lop") || (/^1[0-2]A\d{1,2}$/.test(cls) ? cls : "11A1"));
      await loadLop();
    } catch (e) { S.err = e.message; }
    S.loading = false; draw();
  }

  async function loadLop() {
    S.data = await api("/api/so/lop/" + encodeURIComponent(S.lop));
  }
  async function reload() { try { await loadLop(); S.err = ""; } catch (e) { S.err = e.message; } draw(); }

  /* ---------- lịch 35 tuần (lấy từ Google Sheets: dòng "nv" và "lich") ---------- */
  function wk(w) {
    const k = khoiOf(S.lop), n = D && D.nv ? D.nv.find((x) => x.tuan === w && x.khoi === k) : null;
    const d = D && D.lich && D.lich[w] ? new Date(D.lich[w] + "T00:00:00+07:00") : null;
    return { w, bai: n ? String(n.bai || "") : "", sp: !!(n && n.cosp), ngay: d && !isNaN(d) ? d.getDate() + "/" + (d.getMonth() + 1) : "" };
  }
  const curW = () => (D && D.tuan) || 1;
  const spWeeks = () => soWeeks().filter((x) => x.sp);
  const shortBai = (b) => b.replace(/^Bài\s*\d+\s*[:.–-]\s*/i, "");
  function defTw() {
    const sp = spWeeks(), past = sp.filter((x) => x.w <= curW());
    return (past.length ? past[past.length - 1] : sp[0] || { w: curW() }).w;
  }

  /* ---------- vẽ ---------- */
  function draw() {
    const el = root(); if (!el) return;
    $("soTitle").textContent = S.role && S.lop ? "Sổ quản lý · Lớp " + S.lop : "Sổ quản lý";
    if (!S.tok || !S.role) { el.innerHTML = S.loading ? card('<div class="skeleton"></div><div class="skeleton"></div>') : loginView(); return; }
    if (!S.data) { el.innerHTML = card(S.err ? `<p class="so-err">${esc(S.err)}</p><p><button class="so-b" data-so="retry">Thử lại</button></p>` : '<div class="skeleton"></div><div class="skeleton"></div>'); return; }
    const tabs = [["ds", "👥 Danh sách học sinh"], ["org", "🪖 Tổ chức lớp"], ["nb", "📒 Sổ nộp bài"], ["td", "🏅 Báo cáo & tuyên dương"]];
    const body = { ds: dsView, org: orgView, nb: nbView, td: tdView }[S.tab] || dsView;
    el.innerHTML = card(`
      <div class="so-bar">
        <div class="so-tabs" role="group" aria-label="Mục trong sổ">${tabs.map(([k, t]) => `<button type="button" data-so-tab="${k}" aria-pressed="${S.tab === k}">${t}</button>`).join("")}</div>
        <div class="so-tools" style="margin:0">
          ${isGv() ? `<label class="sr" for="soLop">Chọn lớp</label><select class="sel" id="soLop">${KHOI.map((k) => `<optgroup label="Khối ${k}">${groups()["k" + k].map((c) => `<option ${c === S.lop ? "selected" : ""}>${c}</option>`).join("")}</optgroup>`).join("")}</select>` : ""}
          <span class="so-who ${isGv() ? "gv" : ""}">${isGv() ? "👨‍🏫 Giáo viên · chỉ xem" : "🎖️ Lớp trưởng " + esc(S.lop) + " · chỉ xem"}</span>${isGv() ? `<a class="so-b sm" href="${SO_SHEET}" target="_blank" rel="noopener">📊 Sửa trong Google Sheets</a>` : ""}
          <button type="button" class="so-b sm" data-so="logout">Đăng xuất</button>
        </div>
      </div>
      ${S.msg ? `<p class="${S.err ? "so-err" : "so-ok"}" style="margin:-4px 0 12px">${esc(S.msg)}</p>` : ""}
      ${body()}`);
    soStripFocus();
  }
  const card = (h) => `<section class="card">${h}</section>`;
  function soStripFocus() { const b = document.querySelector(".so-strip [aria-pressed=\"true\"]"); if (b && b.parentElement) { const p = b.parentElement; p.scrollLeft = b.offsetLeft - p.offsetLeft - (p.clientWidth - b.offsetWidth) / 2; } }

  function loginView() {
    const lt = S.lgRole === "lt";
    return card(`<div class="so-login">
      <h2><span class="ic">🔐</span>Đăng nhập Sổ quản lý</h2>
      <p class="note" style="margin:-4px 0 10px">Sổ có họ tên học sinh nên chỉ giáo viên và lớp trưởng được xem. Số liệu tự cập nhật từ Form nộp sản phẩm và Form báo cáo tuần. Web chỉ để xem: giáo viên xem mọi lớp (thầy cập nhật, duyệt trong Google Sheets), lớp trưởng xem sổ của lớp mình.</p>
      <div class="seg" role="group" aria-label="Vai trò"><button type="button" data-so-role="gv" aria-pressed="${!lt}">👨‍🏫 Giáo viên</button><button type="button" data-so-role="lt" aria-pressed="${lt}">🎖️ Lớp trưởng</button></div>
      <form class="so-f" id="soLoginF">
        ${lt ? `<label>Lớp<select class="so-in" name="lop" required>${KHOI.map((k) => `<optgroup label="Khối ${k}">${groups()["k" + k].map((c) => `<option ${c === cls ? "selected" : ""}>${c}</option>`).join("")}</optgroup>`).join("")}</select></label>
               <label>Mã xem của lớp (thầy cấp)<input class="so-in" name="code" autocomplete="off" autocapitalize="characters" maxlength="12" required placeholder="VD: K7M2QX"></label>`
             : `<label>Mật khẩu giáo viên<input class="so-in" type="password" name="password" autocomplete="current-password" required></label>`}
        ${S.err ? `<p class="so-err">${esc(S.err)}</p>` : ""}
        <button class="btn" type="submit">Đăng nhập</button>
      </form></div>`);
  }

  const isBL = (h) => /^\s*bảo lưu/i.test(h.ghiChu || "");
  const hsAll = () => S.data.hs;
  const hsOf = () => S.data.hs.filter((h) => !isBL(h));
  const nopMap = () => { const m = {}; for (const n of S.data.nop) m[n.id + "|" + n.tuan] = n.tt; return m; };
  const nopRows = () => { const m = {}; for (const n of S.data.nop) m[n.id + "|" + n.tuan] = n; return m; };
  const NGUON = { gv: "thầy ghi", form: "tự động từ Form nộp sản phẩm", bc: "tự động từ báo cáo của lớp trưởng", auto: "tự động: đã qua giờ vào tiết GDQP&amp;AN mà chưa có bài" };
  const fmtT = (d) => { if (!d) return ""; const x = new Date(d); return isNaN(x) ? "" : x.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }); };
  const roleTag = (h) => h.chucVu === "lt" ? '<span class="so-role lt">Lớp trưởng</span>' : h.chucVu === "tt" ? `<span class="so-role tt">Tổ trưởng T${h.to}</span>` : "";
  const filterHs = (src) => { const q = S.q.trim().toLowerCase(); return (src || hsOf()).filter((h) => (!S.to || h.to === S.to) && (!q || h.hoTen.toLowerCase().includes(q) || String(h.stt) === q)); };
  const toSeg = () => `<div class="seg" role="group" aria-label="Lọc theo tổ">${[0, 1, 2, 3, 4].map((t) => `<button type="button" data-so-to="${t}" aria-pressed="${S.to === t}">${t ? "Tổ " + t : "Cả lớp"}</button>`).join("")}</div>`;

  /* ---------- Danh sách học sinh ---------- */
  function dsView() {
    const hs = hsOf(), list = filterHs(hsAll()), nBL = hsAll().length - hs.length;
    const nam = hs.filter((h) => h.gioiTinh === "Nam").length, nu = hs.filter((h) => h.gioiTinh === "Nữ").length;
    const siso = D && D.siso ? D.siso[S.lop] : null;
    const key = isGv() ? `<div class="so-key">🔑 Mã xem cho lớp trưởng ${esc(S.lop)}: ${S.data.ma ? `<code>${esc(S.data.ma)}</code>` : "<i>chưa cấp</i>"}
        <button type="button" class="so-b sm" data-so="ma">${S.data.ma ? "Đổi mã mới" : "Cấp mã"}</button>
        <small class="note" style="margin:0">Gửi riêng mã này cho lớp trưởng. Đổi mã thì mã cũ hết hiệu lực.</small></div>` : "";
    const imp = isGv() && S.imp ? `<div class="so-panel"><h3>📥 Dán danh sách từ Google Sheets</h3>
        <p class="note" style="margin:0 0 8px">Trong Google Sheets, bôi đen các cột theo thứ tự <b>STT · Họ và tên · Giới tính · Ngày sinh · Tổ</b> (không cần dòng tiêu đề), bấm Ctrl+C rồi dán vào ô dưới. Thiếu cột Tổ thì web tự chia đều 4 tổ theo STT.</p>
        <form id="soImpF" class="so-f"><textarea class="so-in" name="t" placeholder="1&#9;Nguyễn Văn An&#9;Nam&#9;12/03/2010&#9;1"></textarea>
        <label style="flex-direction:row;display:flex;gap:8px;align-items:center;font-weight:600;color:var(--ink)"><input type="checkbox" name="replace"> Thay toàn bộ danh sách hiện có (xoá học sinh không có trong bảng dán)</label>
        <div style="display:flex;gap:8px"><button class="so-b pri" type="submit">Lưu danh sách</button><button class="so-b" type="button" data-so="imp">Đóng</button></div></form></div>` : "";
    return `${key}
      
      <div class="so-kpi"><div><b>${hs.length}${siso ? `<small style="font-size:13px;color:var(--muted)"> / ${siso}</small>` : ""}</b><span>Học sinh trong sổ${siso ? " / sĩ số" : ""}${nBL ? " · " + nBL + " bảo lưu (không tính)" : ""}</span></div>
        <div><b>${nam} · ${nu}</b><span>Nam · Nữ</span></div>
        ${[1, 2, 3, 4].map((t) => `<div><b>${hs.filter((h) => h.to === t).length}</b><span>Tổ ${t}</span></div>`).join("")}</div>
      ${imp}
      <div class="so-tools"><input class="so-in" id="soQ" type="search" placeholder="🔎 Tìm theo tên hoặc STT" value="${esc(S.q)}" aria-label="Tìm học sinh">${toSeg()}
        ${isGv() ? `<a class="so-b gold" href="${SO_SHEET}" target="_blank" rel="noopener">📊 Sửa danh sách trong Google Sheets</a>` : ""}${false ? `<button type="button" class="so-b pri" data-so="add">＋ Thêm học sinh</button><button type="button" class="so-b gold" data-so="file">📂 Tải tệp Excel từ máy tính</button><button type="button" class="so-b" data-so="imp">📥 Dán từ Google Sheets</button><input type="file" id="soFile" accept=".xls,.xlsx,.csv" hidden>` : ""}</div>
      ${hs.length ? `<div class="tbox"><table class="tb"><thead><tr><th class="n">STT</th><th>Họ và tên</th><th>Giới tính</th><th>Ngày sinh</th><th>Tổ</th><th>Chức vụ</th><th>Ghi chú</th></tr></thead><tbody>
        ${list.map((h) => `<tr${isBL(h) ? ' style="opacity:.5" title="Bảo lưu – không tính sĩ số, nộp bài, thi đua"' : ""}><td class="n">${h.stt}</td><td class="nm">${esc(h.hoTen)}${isBL(h) ? ' <span class="so-role">Bảo lưu</span>' : ""}</td><td>${esc(h.gioiTinh)}</td><td>${esc(h.ngaySinh)}</td><td>Tổ ${h.to}</td><td>${roleTag(h)}</td><td>${esc(h.ghiChu)}</td>
          ${false ? `<td class="act"><button type="button" class="so-b sm" data-so-edit="${h.id}" aria-label="Sửa ${esc(h.hoTen)}">✏️ Sửa</button></td>` : ""}</tr>`).join("") || `<tr><td colspan="8" class="empty">Không có học sinh phù hợp.</td></tr>`}
        </tbody></table></div>`
        : `<p class="empty">Lớp ${esc(S.lop)} chưa có danh sách học sinh.${isGv() ? " Thầy bấm <b>Tải tệp Excel từ máy tính</b> (nhập được nhiều lớp một lần) hoặc <b>Dán từ Google Sheets</b>." : " Thầy sẽ cập nhật sớm."}</p>`}`;
  }

  /* ---------- Tổ chức lớp ---------- */
  function orgView() {
    const hs = hsOf();
    if (!hs.length) return `<p class="empty">Cần có danh sách học sinh trước khi phân công lớp trưởng, tổ trưởng.</p>`;
    const lt = hs.find((h) => h.chucVu === "lt");
    const opt = (arr, cur) => `<option value="">— Chưa chọn —</option>` + arr.map((h) => `<option value="${h.id}" ${cur && cur.id === h.id ? "selected" : ""}>${h.stt}. ${esc(h.hoTen)}</option>`).join("");
    return `<div class="so-org">
      <div class="so-lt"><div class="av" aria-hidden="true">🎖️</div><div style="flex:1">
        <small>Lớp trưởng · Lớp ${esc(S.lop)}</small><b>${lt ? esc(lt.hoTen) : "Chưa phân công"}</b>
        ${false ? `<div><label class="sr" for="soLt">Chọn lớp trưởng</label><select class="so-in" id="soLt" data-so-role-pick="lt" data-old="${lt ? lt.id : ""}">${opt(hs, lt)}</select></div>` : ""}
      </div></div>
      <div class="so-tos">${[1, 2, 3, 4].map((t) => {
        const mem = hs.filter((h) => h.to === t), tt = mem.find((h) => h.chucVu === "tt");
        return `<div class="so-to"><h3>Tổ ${t}<span>${mem.length} bạn</span></h3>
          <div class="so-tt"><small>Tổ trưởng</small>${tt ? `<b>${esc(tt.hoTen)}</b>` : "<i>Chưa phân công</i>"}
            ${false ? `<div><label class="sr" for="soTt${t}">Chọn tổ trưởng tổ ${t}</label><select class="so-in" id="soTt${t}" data-so-role-pick="tt" data-old="${tt ? tt.id : ""}">${opt(mem, tt)}</select></div>` : ""}</div>
          <ol>${mem.map((h) => `<li><i>${h.stt}</i><span>${esc(h.hoTen)}${h.chucVu === "lt" ? " 🎖️" : ""}</span></li>`).join("") || '<li class="note">Chưa có thành viên</li>'}</ol></div>`;
      }).join("")}</div>
      <p class="note" style="margin:0">${isGv() ? `Phân công lớp trưởng, tổ trưởng, đổi tổ: thầy sửa trong Google Sheets (tab Tổ chức lớp). <a href="${SO_SHEET}" target="_blank" rel="noopener">Mở Google Sheets</a>` : "Lớp trưởng thu báo cáo của 4 tổ trưởng và gửi qua Form báo cáo tuần; số liệu tự lên sổ."}</p></div>`;
  }

  /* ---------- Sổ nộp bài theo lịch 35 tuần ---------- */
  function nbView() {
    if (!hsOf().length) return `<p class="empty">Chưa có danh sách học sinh của lớp ${esc(S.lop)}.</p>`;
    if (S.hk === null) S.hk = curW() <= 18 ? 1 : 2;
    const hs = filterHs(), nm = nopMap(), nr = nopRows(), all = soWeeks();
    const ws = all.filter((x) => !S.hk || (S.hk === 1 ? x.w <= 18 : x.w >= 19));
    const due = all.filter((x) => x.sp && x.w <= curW()).length;
    const cnt = (w) => { let ok = 0, n = 0; for (const h of hs) { const v = nm[h.id + "|" + w]; if (v) n++; if (v === "X" || v === "G") ok++; } return n ? ok + "/" + n : ""; };
    return `<div class="so-tools" style="justify-content:space-between">${toSeg()}
        <div class="seg" role="group" aria-label="Chọn học kì">${[[1, "HK I · T11–18"], [2, "HK II · T19–35"], [0, "Cả năm"]].map(([k, t]) => `<button type="button" data-so-hk="${k}" aria-pressed="${S.hk === k}">${t}</button>`).join("")}</div>
        <input class="so-in" id="soQ" type="search" placeholder="🔎 Tìm theo tên hoặc STT" value="${esc(S.q)}" aria-label="Tìm học sinh" style="max-width:230px"></div>
      
      ${isGv() ? '<p class="note" style="margin:-4px 0 10px">Sổ tự cập nhật: Form nộp sản phẩm → <b>X</b> (đúng hạn) / <b>M</b> (sau 21h00 hôm trước tiết học); báo cáo tuần của lớp trưởng → <b>G</b>, <b>M</b> cho các STT được báo; đã qua giờ vào tiết GDQP&amp;AN của lớp mà bạn chưa có X/G/M → <b>K</b> (trước giờ vào tiết ô để trống). Sổ trên web chỉ để xem: thầy điều chỉnh ô trong Google Sheets (tab <b>Ghi tay</b>), web tự hiện sau tối đa 10 phút. <a href="'+SO_SHEET+'" target="_blank" rel="noopener">Mở Google Sheets</a> Tuần có gạch chéo là tuần không có sản phẩm.</p>' : '<p class="note" style="margin:-4px 0 10px">Sổ tự cập nhật từ Form nộp sản phẩm và Form báo cáo tuần; chỉ thầy được điều chỉnh. Cần sửa, em nhắn thầy. Tuần có gạch chéo là tuần không có sản phẩm cần nộp theo lịch.</p>'}
      ${cpPanel()}
      <div class="tbox" id="soNbBox"><table class="so-nb"><thead><tr><th class="l">Học sinh</th>
        ${ws.map((x) => `<th class="${x.w === curW() ? "cur" : ""} ${x.sp ? "" : "nosp"}" title="Tuần ${x.w}${x.ngay ? " (từ " + x.ngay + ")" : ""}${x.bai ? " · " + esc(x.bai) : ""}${x.sp ? "" : " · không có sản phẩm"}"><b>T${x.w}</b><small>${x.ngay}</small></th>`).join("")}<th>Đúng hạn</th></tr></thead>
      <tbody>${hs.map((h) => {
        let ok = 0; for (const x of all) { const v = nm[h.id + "|" + x.w]; if (v === "X" || v === "G") ok++; }
        const cells = ws.map((x) => {
          const o = nr[h.id + "|" + x.w], v = o ? o.tt : "";
          const lbl = `${esc(h.hoTen)} – Tuần ${x.w}: ${v ? TT[v] + " (" + (NGUON[o.ng] || "") + (o.luc ? ", nộp lúc " + fmtT(o.luc) : "") + ")" : x.sp ? "chưa ghi" : "không có sản phẩm"}`;
          const cl = `so-cell ${v ? "k" + v : ""} ${x.sp ? "" : "nosp"} ${o && o.ng === "gv" && isGv() ? "gvset" : ""}`;
          return `<td class="${x.w === curW() ? "cur" : ""}">${false ? `<button type="button" class="${cl}" data-so-cell="${h.id}|${x.w}" title="${lbl}" aria-label="${lbl}">${v}</button>` : `<span class="${cl}" title="${lbl}">${v}</span>`}</td>`;
        }).join("");
        return `<tr><td class="l"><i>${h.stt}</i> ${esc(h.hoTen)} ${h.chucVu ? (h.chucVu === "lt" ? "🎖️" : "🔹") : ""}</td>${cells}<td class="sum">${ok}/${due}</td></tr>`;
      }).join("") || `<tr><td class="l empty" colspan="${ws.length + 2}">Không có học sinh phù hợp.</td></tr>`}</tbody>
      <tfoot><tr><td class="l">Đúng hạn / đã ghi</td>${ws.map((x) => `<td class="${x.w === curW() ? "cur" : ""}">${cnt(x.w) || (x.sp ? "—" : "")}</td>`).join("")}<td></td></tr></tfoot></table></div>
      <div class="so-legend">${Object.entries(TT).map(([k, t]) => `<span><i class="k k${k}">${k}</i>${t}</span>`).join("")}<span>Cột “Đúng hạn”: số tuần nộp đúng hạn / số tuần có sản phẩm đến tuần ${curW()}</span></div>`;
  }

  /* ---------- Danh sách nhắc nộp bài để lớp trưởng dán vào nhóm Zalo (văn bản thuần) ---------- */
  function cpText(w) {
    const x = wk(w), nr = nopRows(), hs = hsOf().filter((h) => !S.to || h.to === S.to);
    const g = { ok: [], m: [], k: [], none: [] };
    for (const h of hs) {
      const o = nr[h.id + "|" + w], v = o ? o.tt : "", nm = h.stt + ". " + h.hoTen;
      if (v === "X" || v === "G") g.ok.push(nm + (v === "G" ? " (giấy)" : "")); else if (v === "M") g.m.push(nm); else if (v === "K") g.k.push(nm); else g.none.push(nm);
    }
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((o) => [o.type, o.value])), now = p.hour + "h" + p.minute + " ngày " + p.day + "/" + p.month;
    const L = ["📒 GDQP&AN – LỚP " + S.lop + (S.to ? " – TỔ " + S.to : "") + " – TUẦN " + w + (x.ngay ? " (từ " + x.ngay + ")" : "")];
    if (x.bai) L.push("Bài: " + x.bai);
    L.push("Tình hình nộp sản phẩm (cập nhật " + now + "):", "");
    if (!x.sp) { L.push("Tuần này không có sản phẩm cần nộp."); return L.join("\n"); }
    const sec = (t, a, inline) => { if (!a.length) return; L.push(t + " (" + a.length + "/" + hs.length + "):"); if (inline) L.push(a.join(", ")); else for (const n of a) L.push(n); L.push(""); };
    sec("✅ Đúng hạn", g.ok, true);
    sec("⏰ Nộp muộn", g.m);
    sec("❌ Không nộp", g.k);
    sec("⏳ Chưa nộp", g.none);
    if (g.none.length) L.push("👉 Bạn nào chưa nộp: nộp qua Form trước 21h00 hôm trước tiết học. Nộp sau tiết học không được tính.");
    else if (!g.m.length && !g.k.length) L.push("🎉 Cả " + (S.to ? "tổ" : "lớp") + " đã nộp đúng hạn. Cảm ơn các bạn!");
    return L.join("\n").trim();
  }
  function cpPanel() {
    const sp = spWeeks(); if (!sp.length) return "";
    const w = S.cpw || defTw();
    return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px;padding:8px 12px;border-radius:12px;background:#f6f1e3">
        <b>📋 Danh sách nhắc nộp bài (dán Zalo)</b>
        <label class="sr" for="soCpW">Chọn tuần</label><select class="sel" id="soCpW">${sp.map((x) => `<option value="${x.w}" ${x.w === w ? "selected" : ""}>Tuần ${x.w}${x.ngay ? " (" + x.ngay + ")" : ""}</option>`).join("")}</select>
        <span>${S.to ? "Tổ " + S.to : "Cả lớp"}</span>
        <button type="button" class="so-b sm" data-so="cpnb">📋 Sao chép danh sách</button>
        <button type="button" class="so-b sm" data-so="cpview">${S.cpOpen ? "Ẩn" : "Xem trước"}</button></div>
      ${S.cpOpen ? `<textarea id="soCpTxt" class="so-in" readonly rows="12" style="width:100%;font-family:inherit;margin:-4px 0 10px;white-space:pre-wrap">${esc(cpText(w))}</textarea>` : ""}`;
  }

  /* ---------- Báo cáo tuần của lớp trưởng: mỗi tổ 1 bài hay nhất + 1 bài cần củng cố nhiều nhất
     → 8 bài xếp hạng 1–8 (1 là tốt nhất) → giáo viên chọn 1 bài tuyên dương (trong 4 bài hay) + 1 bài củng cố (trong 4 bài kém) ---------- */
  const LOAI = { hay: "⭐ Hay nhất tổ", kem: "🔧 Cần củng cố" };
  const KQ = { td: "🏅 Tuyên dương", cc: "🔧 Củng cố" };
  function weekState(w) {
    const r = w >= TUAN_DAU ? S.data.bc.filter((x) => x.tuan === w) : [];
    return { n: r.length, td: r.find((x) => x.kq === "td"), cc: r.find((x) => x.kq === "cc"), rows: r.sort((a, b) => a.thuTu - b.thuTu) };
  }
  function tdView() {
    if (!hsOf().length) return `<p class="empty">Chưa có danh sách học sinh của lớp ${esc(S.lop)}.</p>`;
    if (S.tw === null && D) S.tw = defTw();
    const sp = spWeeks(), w = S.tw ?? curW(), info = wk(w), st = weekState(w), byId = {};
    for (const h of hsOf()) byId[h.id] = h;
    const graded = !!(st.td || st.cc), canEdit = false;
    const fr = (S.data.bct || []).find((x) => x.tuan === w);
    const strip = sp.map((x) => { const s2 = weekState(x.w), ic = s2.td && s2.cc ? "✅" : s2.n ? "⏳" : "·";
      return `<button type="button" data-so-tw="${x.w}" aria-pressed="${x.w === w}" title="Tuần ${x.w}: ${s2.td && s2.cc ? "đã có kết quả tuyên dương, củng cố" : s2.n ? s2.n + " bài, chờ kết quả" : "chưa báo cáo"}">T${x.w} ${ic}</button>`; }).join("");
    const frH = fr ? `<div class="so-panel"><h3>📝 Form báo cáo tuần ${w}${fr.nguoi ? " · " + esc(fr.nguoi) : ""}${fr.luc ? ` <small style="font-weight:500;color:var(--muted)">gửi lúc ${fmtT(fr.luc)}</small>` : ""}</h3>
        <p class="note" style="margin:0">${w <= 12 ? `Nộp giấy đúng hạn (G): <b>${esc(fr.giay || "không")}</b> · Nộp giấy muộn (M): <b>${esc(fr.muon || "không")}</b> · ` : ""}${fr.xh ? `Xếp hạng 8 bài (STT): <b>${esc(fr.xh)}</b>` : ""}</p>
        ${fr.gc ? `<p class="note" style="margin:6px 0 0">💬 Ghi chú: ${esc(fr.gc)}</p>` : ""}
        ${fr.link ? `<p style="margin:8px 0 0"><a class="so-b sm" href="${esc(fr.link)}" target="_blank" rel="noopener">📁 Thư mục 8 bài chấm</a></p>` : ""}
        ${fr.cb ? `<p class="so-err" style="margin:8px 0 0">⚠️ ${esc(fr.cb)}</p>` : ""}</div>` : "";
    const ownLink = (hid) => { const n = nopRows()[hid + "|" + w], m = n && String(n.link || "").match(/https?:\/\/[^\s"'<>]+/); return m ? m[0] : ""; };
    const cardH = (r) => { const h = byId[r.hs] || { hoTen: "?", stt: "" };
      return `<div class="hp ${r.kq ? "kq-" + r.kq : ""}"><div class="hp-top"><span class="so-no">${r.thuTu}</span><div><b>${esc(h.hoTen)}</b><small>Tổ ${r.to} · STT ${h.stt} · <span class="so-lo ${r.loai}">${LOAI[r.loai] || ""}</span>${r.kq ? " · " + KQ[r.kq] : ""}</small></div></div>
        ${r.gc ? `<p class="note" style="margin:0">📝 Lớp trưởng: ${esc(r.gc)}</p>` : ""}
        ${(ownLink(r.hs) || r.link) ? `<a class="hp-view" href="${esc(ownLink(r.hs) || r.link)}" target="_blank" rel="noopener">Xem bài</a>` : ""}
        ${r.nx ? `<p class="hp-nx">${esc(r.nx)}</p>` : ""}
        ${false ? `<div class="hp-act">${r.loai === "kem" ? `<button type="button" class="so-b sm ${r.kq === "cc" ? "pri" : ""}" data-so-kq="${r.id}|cc" aria-pressed="${r.kq === "cc"}">🔧 Chọn bài củng cố</button>` : `<button type="button" class="so-b sm ${r.kq === "td" ? "gold" : ""}" data-so-kq="${r.id}|td" aria-pressed="${r.kq === "td"}">🏅 Chọn tuyên dương</button>`}</div>
          ${r.kq ? `<label class="sr" for="soNx${r.id}">Nhận xét</label><textarea class="so-in" id="soNx${r.id}" style="min-height:60px;font-family:inherit;font-size:13.5px" maxlength="400" placeholder="${r.kq === "cc" ? "Nhận xét của thầy (cần củng cố điều gì)" : "✔ Em làm tốt… 🛠 Cách em làm… 💡 Cả lớp học được…"}">${esc(r.nx)}</textarea><button type="button" class="so-b sm" data-so-nx="${r.id}">💾 Lưu nhận xét</button>` : ""}` : ""}</div>`; };
    const form = () => {
      const find = (t, l) => st.rows.find((r) => r.to === t && r.loai === l) || {};
      const rowH = (t, l, defHang) => { const r = find(t, l), mem = hsOf().filter((h) => h.to === t), k = t + l;
        return `<div class="so-bc-row"><span class="so-lo ${l}">${l === "hay" ? "⭐ Hay nhất" : "🔧 Cần củng cố"}</span>
          <select class="so-in" name="hs_${k}" aria-label="Tổ ${t} – ${l === "hay" ? "bài hay nhất" : "bài cần củng cố"}"><option value="">— Chọn học sinh tổ ${t} —</option>${mem.map((h) => `<option value="${h.id}" ${r.hs === h.id ? "selected" : ""}>${h.stt}. ${esc(h.hoTen)}</option>`).join("")}</select>
          <label class="so-hang">Hạng<select class="so-in" name="hang_${k}">${Array.from({ length: MAX_BC }, (_, i) => `<option ${(r.thuTu || defHang) === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label>
          <input class="so-in" name="link_${k}" type="url" placeholder="Link bài (https://…)" value="${esc(r.link || "")}" aria-label="Link bài">
          <input class="so-in" name="gc_${k}" maxlength="300" placeholder="${l === "hay" ? "Điểm tốt của bài" : "Bài còn thiếu/sai gì"}" value="${esc(r.gc || "")}" aria-label="Ghi chú"></div>`; };
      return `<div class="so-panel"><h3>✏️ Thầy điều chỉnh xếp hạng tuần ${w} · 4 tổ × (1 bài hay nhất + 1 bài cần củng cố)</h3>
        <p class="note" style="margin:0 0 8px">Mỗi tổ trưởng báo cáo <b>1 bài hay nhất</b> và <b>1 bài cần củng cố nhiều nhất</b> của tổ. Xếp hạng cả 8 bài từ <b>1 (tốt nhất)</b> đến <b>8 (cần củng cố nhiều nhất)</b> – hạng không được trùng. Số liệu lớp trưởng gửi qua Form được điền sẵn; lưu ở đây sẽ thay thế.</p>
        <form id="soBcF" class="so-f">${[1, 2, 3, 4].map((t) => `<fieldset class="so-bc-to"><legend>Tổ ${t}${(() => { const tt = hsOf().find((h) => h.to === t && h.chucVu === "tt"); return tt ? " · Tổ trưởng " + esc(tt.hoTen) : ""; })()}</legend>${rowH(t, "hay", t)}${rowH(t, "kem", 4 + t)}</fieldset>`).join("")}
          <div style="display:flex;gap:8px"><button class="so-b pri" type="submit">💾 Lưu xếp hạng tuần ${w}</button><button class="so-b" type="button" data-so="bcedit">Đóng</button></div></form></div>`; };
    const pend = null; // 12/12/2026: không duyệt trên web nữa (duyệt trong Google Sheets)
    const hist = sp.map((x) => ({ x, s2: weekState(x.w) })).filter((o) => o.s2.td || o.s2.cc);
    return `${pend ? `<div class="so-key" style="align-items:flex-start"><b style="white-space:nowrap">⏳ Chờ duyệt (${pend.length}):</b><div class="seg">${pend.length ? pend.map((x) => `<button type="button" data-so-go="${x.lop}|${x.tuan}" aria-pressed="${x.lop === S.lop && x.tuan === w}">${x.lop} · T${x.tuan} <small>(${x.n} bài${x.td ? ", thiếu củng cố" : x.cc ? ", thiếu tuyên dương" : ""})</small></button>`).join("") : '<span class="note" style="margin:0">Các lớp đã được duyệt hết.</span>'}</div></div>` : ""}
      <div class="seg so-strip" role="group" aria-label="Các tuần có sản phẩm">${strip}</div>
      <p class="note" style="margin:6px 0 12px">✅ đã có kết quả tuyên dương, củng cố · ⏳ đã báo cáo, chờ kết quả · · chưa báo cáo · Cuộn ngang để xem tuần khác.</p>
      ${frH}
      ${S.bcEdit && canEdit ? form() : ""}
      <div class="so-sec"><h3>Tuần ${w}${info.bai ? " · " + esc(info.bai) : ""}</h3>
        <p class="note" style="margin:0 0 10px">${st.n ? `Lớp trưởng báo cáo <b>${st.n}</b> bài. ` : ""}${st.td ? `🏅 Tuyên dương: <b>${esc(byId[st.td.hs]?.hoTen || "")}</b>. ` : ""}${st.cc ? `🔧 Củng cố: <b>${esc(byId[st.cc.hs]?.hoTen || "")}</b>.` : ""}${st.n && !graded ? "Chờ thầy công bố bài tuyên dương và bài củng cố." : ""}</p>
        ${st.n ? `<p class="note" style="margin:-4px 0 8px">Xếp theo hạng lớp trưởng báo cáo: 1 là bài tốt nhất, 8 là bài cần củng cố nhiều nhất.</p><div class="so-td">${st.rows.map(cardH).join("")}</div>` : `<p class="empty">Chưa nhận được Form báo cáo tuần ${w} của lớp trưởng.${!isGv() && typeof bcLink === "function" ? ` <a href="${bcLink(S.lop, w)}" target="_blank" rel="noopener">Mở Form báo cáo tuần</a>` : ""}</p>`}</div>
      ${hist.length ? `<div class="so-sec"><h3>Kết quả các tuần</h3><div class="tbox"><table class="tb"><thead><tr><th class="n">Tuần</th><th>🏅 Tuyên dương</th><th>🔧 Củng cố</th></tr></thead><tbody>
        ${hist.map(({ x, s2 }) => `<tr class="go" data-so-tw="${x.w}"><td class="n">${x.w}</td><td>${s2.td ? esc(byId[s2.td.hs]?.hoTen || "") : "—"}</td><td>${s2.cc ? esc(byId[s2.cc.hs]?.hoTen || "") : "—"}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
      <p class="note">Bài tuyên dương hiện họ tên, lớp và nhận xét ở mục <i>Tuyên dương</i> trên trang công khai. Bài củng cố chỉ hiện trong sổ để lớp trưởng nhắc bạn sửa bài.</p>`;
  }

  /* ---------- Nối Google Form (giáo viên): Apps Script gửi câu trả lời về sổ ---------- */
  function script(f) {
    return `// Sổ quản lý GDQP – tự gửi câu trả lời Form về web
// Dán vào Google Sheets chứa CÂU TRẢ LỜI của Form (Tiện ích mở rộng → Apps Script),
// bấm Lưu, chọn hàm caiDat rồi bấm Chạy (cho phép quyền). Chỉ cần làm 1 lần cho mỗi bảng câu trả lời.
const WEB = "${f.url}";
const KEY = "${f.key}";

function caiDat() {
  const ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === "khiGuiForm") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("khiGuiForm").forSpreadsheet(ss).onFormSubmit().create();
  guiTatCa();
}

// Mỗi lần học sinh / lớp trưởng gửi (hoặc sửa) câu trả lời
function khiGuiForm(e) {
  const sh = e.range.getSheet(), n = sh.getLastColumn();
  const h = sh.getRange(1, 1, 1, n).getDisplayValues()[0];
  gui_([{ sheet: sh.getName(), h: h, v: sh.getRange(e.range.getRow(), 1, 1, n).getValues()[0] }]);
}

// Gửi lại toàn bộ câu trả lời đã có (chạy khi cần đồng bộ lại)
function guiTatCa() {
  SpreadsheetApp.getActive().getSheets().forEach(sh => {
    if (!sh.getFormUrl()) return;
    const n = sh.getLastColumn(), m = sh.getLastRow();
    if (m < 2) return;
    const h = sh.getRange(1, 1, 1, n).getDisplayValues()[0], all = sh.getRange(2, 1, m - 1, n).getValues();
    for (let i = 0; i < all.length; i += 100) gui_(all.slice(i, i + 100).map(v => ({ sheet: sh.getName(), h: h, v: v })));
  });
}

function gui_(rows) {
  const r = UrlFetchApp.fetch(WEB, { method: "post", contentType: "application/json", payload: JSON.stringify({ key: KEY, rows: rows }), muteHttpExceptions: true });
  console.log(r.getResponseCode() + " " + r.getContentText());
}`;
  }
  function formPanel() {
    const f = S.form;
    const head = `<button type="button" class="so-b sm ${S.formOpen ? "" : "gold"}" data-so="form">🔗 ${S.formOpen ? "Thu gọn" : "Nối Google Form"}</button>`;
    const stat = f ? `<span class="note" style="margin:0">Form nộp sản phẩm: <b>${f.nForm}</b> ô${f.lastForm ? " · mới nhất " + fmtT(f.lastForm) : ""} · Báo cáo tuần: <b>${f.nBc}</b> ô${f.lastBc ? " · mới nhất " + fmtT(f.lastBc) : ""}</span>` : "";
    if (!S.formOpen) return `<div class="so-key">${head} ${stat || '<span class="note" style="margin:0">Số liệu nộp bài tự cập nhật từ 2 Google Form.</span>'}</div>`;
    if (!f) return `<div class="so-panel">${head}<div class="skeleton"></div></div>`;
    return `<div class="so-panel"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px">${head}${stat}</div>
      <h3>Tự cập nhật sổ từ Form nộp sản phẩm và Form báo cáo tuần</h3>
      <ol class="note" style="margin:0 0 8px;padding-left:20px">
        <li>Mở Google Sheets chứa <b>câu trả lời</b> của Form (trong Form: thẻ Câu trả lời → Xem trong Trang tính).</li>
        <li>Bấm <b>Tiện ích mở rộng → Apps Script</b>, xoá nội dung cũ, dán đoạn mã dưới đây, bấm 💾 Lưu.</li>
        <li>Chọn hàm <b>caiDat</b> → bấm <b>Chạy</b> → cho phép quyền. Câu trả lời cũ được gửi lên sổ ngay; từ đó mỗi câu trả lời mới tự lên sổ.</li>
        <li>Nếu 2 Form ghi vào 2 bảng tính khác nhau, làm lại bước 1–3 cho bảng còn lại.</li>
      </ol>
      <textarea class="so-in" id="soScript" readonly style="min-height:160px;font-family:ui-monospace,monospace;font-size:12px">${esc(script(f))}</textarea>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" class="so-b pri" data-so="copyscript">📋 Chép đoạn mã</button></div>
      <p class="note" style="margin:8px 0 0">Mã kết nối gắn với mật khẩu giáo viên – không chia sẻ đoạn mã này cho học sinh. Đổi mật khẩu giáo viên thì cần dán lại đoạn mã mới. Học sinh ghi sai STT/lớp sẽ không lên sổ; thầy bấm ô để ghi tay.</p></div>`;
  }
  async function loadForm() { try { S.form = await api("/api/so/form"); } catch (e) { S.form = null; flash(e.message, true); } draw(); }

  /* ---------- hộp thoại sửa / thêm học sinh ---------- */
  function editDialog(h) {
    const d = document.createElement("dialog"); d.className = "so-dlg";
    const v = h || { stt: "", hoTen: "", gioiTinh: "", ngaySinh: "", to: 1, chucVu: "", ghiChu: "" };
    d.innerHTML = `<form method="dialog" id="soEdF"><h2 style="margin:0">${h ? "✏️ Sửa thông tin học sinh" : "＋ Thêm học sinh"} · ${esc(S.lop)}</h2>
      <div class="so-f"><div class="so-grid2"><label>STT<input class="so-in" name="stt" type="number" min="1" max="99" value="${v.stt}" ${h ? "required" : 'placeholder="Tự động"'}></label>
        <label>Giới tính<select class="so-in" name="gioiTinh">${["", "Nam", "Nữ"].map((g) => `<option value="${g}" ${v.gioiTinh === g ? "selected" : ""}>${g || "—"}</option>`).join("")}</select></label></div>
      <label>Họ và tên<input class="so-in" name="hoTen" required maxlength="80" value="${esc(v.hoTen)}"></label>
      <div class="so-grid2"><label>Ngày sinh<input class="so-in" name="ngaySinh" maxlength="20" placeholder="dd/mm/yyyy" value="${esc(v.ngaySinh)}"></label>
        <label>Tổ<select class="so-in" name="to">${[1, 2, 3, 4].map((t) => `<option ${v.to === t ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
      <label>Chức vụ<select class="so-in" name="chucVu"><option value="">Thành viên</option><option value="lt" ${v.chucVu === "lt" ? "selected" : ""}>Lớp trưởng</option><option value="tt" ${v.chucVu === "tt" ? "selected" : ""}>Tổ trưởng</option></select></label>
      <label>Ghi chú<input class="so-in" name="ghiChu" maxlength="300" value="${esc(v.ghiChu)}"></label>
      <p class="so-err" id="soEdErr" hidden></p></div>
      <div class="so-dlg-act">${h ? '<button type="button" class="so-b red" value="del" style="margin-right:auto">🗑 Xoá học sinh</button>' : ""}<button type="button" class="so-b" value="cancel">Huỷ</button><button class="so-b pri" type="submit">Lưu</button></div></form>`;
    document.body.appendChild(d); d.showModal();
    d.addEventListener("close", () => d.remove());
    const f = d.querySelector("form"), er = d.querySelector("#soEdErr");
    d.querySelector('[value="cancel"]').onclick = () => d.close();
    const del = d.querySelector('[value="del"]');
    if (del) del.onclick = async () => {
      if (!confirm(`Xoá ${h.hoTen} khỏi sổ? Kết quả nộp bài và tuyên dương của bạn này cũng bị xoá.`)) return;
      try { await api("/api/so/hs/" + h.id, { method: "DELETE" }); d.close(); flash("Đã xoá học sinh."); reload(); } catch (e) { er.hidden = false; er.textContent = e.message; }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(f)); if (!b.stt) delete b.stt;
      try {
        if (h) await api("/api/so/hs/" + h.id, { method: "PATCH", body: b });
        else await api("/api/so/lop/" + S.lop + "/hs", { method: "POST", body: b });
        d.close(); flash(h ? "Đã lưu thay đổi." : "Đã thêm học sinh."); reload();
      } catch (e2) { er.hidden = false; er.textContent = e2.message; }
    };
  }

  /* ---------- tải tệp Excel (.xls/.xlsx/.csv) từ máy tính ----------
     Tệp được đọc ngay trên trình duyệt; chỉ STT, họ tên, ngày sinh (và giới tính, tổ nếu có) được gửi lên sổ – không gửi điểm. */
  let xlsxP = null;
  const loadXlsx = () => xlsxP || (xlsxP = new Promise((ok, no) => {
    if (window.XLSX) return ok(window.XLSX);
    const sc = document.createElement("script"); sc.src = "/vendor/xlsx.full.min.js";
    sc.onload = () => ok(window.XLSX); sc.onerror = () => { xlsxP = null; no(new Error("Không tải được bộ đọc Excel, kiểm tra mạng.")); };
    document.head.appendChild(sc);
  }));
  const norm = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  function parseSheet(name, rows) {
    let lop = null;
    for (const r of rows.slice(0, 12)) { const m = r.map(norm).join(" ").match(/L[ớo]p\s*:?\s*(1[0-2])\s*A\s*(\d{1,2})\b/i); if (m) { lop = m[1] + "A" + +m[2]; break; } }
    if (!lop) { const m = name.match(/(1[0-2])\s*a\s*(\d{1,2})/i); if (m) lop = m[1] + "A" + +m[2]; }
    const hi = rows.findIndex((r) => r.some((c) => /^stt$/i.test(norm(c))) && r.some((c) => /h[ọo].*t[êe]n|^h[ọo] v[àa] t[êe]n/i.test(norm(c))));
    if (hi < 0) return { name, lop, hs: [] };
    const H = rows[hi].map((c) => norm(c).toLowerCase());
    const iS = H.findIndex((c) => c === "stt"), iN = H.findIndex((c) => /h[ọo].*t[êe]n/.test(c));
    const iD = H.findIndex((c) => /ng[àa]y\s*sinh/.test(c)), iG = H.findIndex((c) => /gi[ớo]i/.test(c)), iT = H.findIndex((c) => /^t[ổo]$/.test(c));
    const iN2 = H[iN + 1] === "" ? iN + 1 : -1; // "Họ và tên" gộp 2 cột: họ đệm | tên
    const hs = [];
    for (const r of rows.slice(hi + 1)) {
      const stt = norm(r[iS]); if (!/^\d{1,3}$/.test(stt)) continue;
      const ten = norm([r[iN], iN2 >= 0 ? r[iN2] : ""].join(" ")); if (!ten) continue;
      const o = { stt: +stt, hoTen: ten, ngaySinh: iD >= 0 ? norm(r[iD]) : "" };
      if (iG >= 0) { const g = norm(r[iG]).toLowerCase(); o.gioiTinh = /^n(ữ|u)$/.test(g) ? "Nữ" : /^nam$/.test(g) ? "Nam" : ""; }
      if (iT >= 0 && +r[iT] >= 1 && +r[iT] <= 4) o.to = +r[iT];
      hs.push(o);
    }
    const per = Math.ceil(hs.length / 4) || 1;
    for (const o of hs) if (!o.to) o.to = Math.min(4, Math.ceil(o.stt / per));
    return { name, lop, hs };
  }
  async function readFile(f) {
    S.file = { name: f.name, loading: true, list: [] }; draw();
    try {
      const X = await loadXlsx();
      const wb = X.read(await f.arrayBuffer(), { type: "array", cellDates: false });
      const list = wb.SheetNames.map((n) => parseSheet(n, X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: false })))
        .filter((x) => x.hs.length);
      if (list.length === 1 && !list[0].lop) list[0].lop = S.lop;
      for (const x of list) x.on = !!x.lop;
      S.file = { name: f.name, list };
      if (!list.length) S.file.err = "Không tìm thấy bảng có cột STT và Họ và tên trong tệp.";
    } catch (e) { S.file = { name: f.name, list: [], err: e.message || "Không đọc được tệp." }; }
    draw();
  }
  function filePanel() {
    const F = S.file; if (!F || !isGv()) return "";
    if (F.loading) return `<div class="so-panel"><h3>📂 Đang đọc ${esc(F.name)}…</h3><div class="skeleton"></div></div>`;
    const on = F.list.filter((x) => x.on && x.lop), n = on.reduce((a, x) => a + x.hs.length, 0);
    return `<div class="so-panel"><h3>📂 ${esc(F.name)}</h3>
      ${F.err ? `<p class="so-err">${esc(F.err)}</p>` : `<p class="note" style="margin:0 0 8px">Tìm thấy <b>${F.list.length}</b> lớp. Chỉ STT, họ tên, ngày sinh${F.list.some((x) => x.hs.some((h) => h.gioiTinh !== undefined)) ? ", giới tính" : ""} được lưu vào sổ – điểm số trong tệp không được gửi lên. Bỏ chọn lớp không muốn nhập.</p>
      <div class="tbox"><table class="tb"><thead><tr><th></th><th>Trang tính</th><th>Lớp</th><th class="n">Số HS</th><th>Ví dụ</th></tr></thead><tbody>
      ${F.list.map((x, i) => `<tr><td><input type="checkbox" data-so-fon="${i}" ${x.on ? "checked" : ""} ${x.lop ? "" : "disabled"} aria-label="Nhập lớp ${esc(x.lop || x.name)}"></td><td>${esc(x.name)}</td><td><b>${esc(x.lop || "Không rõ lớp")}</b></td><td class="n">${x.hs.length}</td><td class="note" style="margin:0">${esc(x.hs.slice(0, 2).map((h) => h.stt + ". " + h.hoTen + (h.ngaySinh ? " (" + h.ngaySinh + ")" : "")).join(" · "))}</td></tr>`).join("")}
      </tbody></table></div>
      <label style="display:flex;gap:8px;align-items:center;font-weight:600;margin-top:10px;font-size:14px"><input type="checkbox" id="soFRep"> Thay toàn bộ danh sách của các lớp đã chọn (xoá học sinh không có trong tệp)</label>
      <p class="note" style="margin:4px 0 0">Học sinh đã có trong sổ (trùng STT) được cập nhật họ tên, ngày sinh; tổ và chức vụ đã phân công được giữ nguyên.</p>`}
      <div style="display:flex;gap:8px;margin-top:10px">${F.err ? "" : `<button type="button" class="so-b pri" data-so="fsave" ${!n || S.saving ? "disabled" : ""}>${S.saving ? "Đang lưu… " + esc(S.saving) : `💾 Lưu ${on.length} lớp · ${n} học sinh`}</button>`}
        <button type="button" class="so-b" data-so="fclose" ${S.saving ? "disabled" : ""}>Đóng</button></div></div>`;
  }
  async function saveFile() {
    const on = S.file.list.filter((x) => x.on && x.lop), rep = !!($("soFRep") && $("soFRep").checked);
    if (rep && !confirm(`Thay toàn bộ danh sách của ${on.length} lớp bằng dữ liệu trong tệp?`)) return;
    const done = [], fail = [];
    for (const x of on) {
      S.saving = x.lop; draw();
      try { await api("/api/so/lop/" + x.lop + "/hs", { method: "PUT", body: { rows: x.hs, replace: rep, keepTo: true } }); done.push(x.lop); }
      catch (e) { fail.push(x.lop + " (" + e.message + ")"); }
    }
    S.saving = false; S.file = null;
    flash(fail.length ? `Đã lưu ${done.length} lớp. Lỗi: ${fail.join(", ")}` : `Đã lưu danh sách ${done.length} lớp: ${done.join(", ")}.`, !!fail.length);
    reload();
  }

  function parsePaste(t) {
    const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const rows = [];
    for (const l of lines) {
      const c = (l.includes("\t") ? l.split("\t") : l.split(/\s*[;|]\s*/)).map((x) => x.trim());
      let r;
      if (/^\d{1,2}$/.test(c[0])) r = { stt: +c[0], hoTen: c[1], g: c[2], ns: c[3], to: c[4] };
      else if (rows.length === 0 && /stt|họ|tên/i.test(l)) continue; // dòng tiêu đề
      else r = { stt: rows.length + 1, hoTen: c[0], g: c[1], ns: c[2], to: c[3] };
      if (!r.hoTen) continue;
      const g = String(r.g || "").toLowerCase();
      rows.push({ stt: r.stt, hoTen: r.hoTen.replace(/\s+/g, " "), gioiTinh: /^n(ữ|u)\b|^nữ/.test(g) ? "Nữ" : /^nam/.test(g) ? "Nam" : "", ngaySinh: r.ns || "", to: parseInt(r.to) || 0 });
    }
    const per = Math.ceil(rows.length / 4) || 1;
    for (const r of rows) if (!(r.to >= 1 && r.to <= 4)) r.to = Math.min(4, Math.ceil(r.stt / per));
    return rows;
  }

  /* ---------- sự kiện ---------- */
  document.addEventListener("click", async (e) => {
    const t = e.target;
    if (!t.closest || !t.closest("#so")) return;
    const rb = t.closest("[data-so-role]"); if (rb) { S.lgRole = rb.dataset.soRole; S.err = ""; draw(); return; }
    const tb = t.closest("[data-so-tab]"); if (tb) { S.tab = tb.dataset.soTab; store.set("gdqp_so_tab", S.tab); S.msg = ""; draw(); return; }
    const fb = t.closest("[data-so-to]"); if (fb) { S.to = +fb.dataset.soTo; draw(); return; }
    const ed = t.closest("[data-so-edit]"); if (ed) { editDialog(hsAll().find((h) => h.id === +ed.dataset.soEdit)); return; }
    const a = t.closest("[data-so]")?.dataset.so;
    if (a === "logout") return logout();
    if (a === "retry") { S.started = false; return enter(); }
    if (a === "add") return editDialog(null);
    if (a === "imp") { S.imp = !S.imp; draw(); return; }
    if (a === "file") { loadXlsx().catch(() => {}); $("soFile").click(); return; }
    if (a === "fclose") { S.file = null; draw(); return; }
    if (a === "fsave") return saveFile();
    if (a === "ma") {
      if (S.data.ma && !confirm("Cấp mã mới? Lớp trưởng đang dùng mã cũ sẽ phải đăng nhập lại bằng mã mới.")) return;
      try { const r = await api("/api/so/ma/" + S.lop, { method: "POST" }); S.data.ma = r.ma; flash("Đã cấp mã " + r.ma + " cho lớp " + S.lop + "."); } catch (er) { flash(er.message, true); }
      return;
    }
    const cell = t.closest("[data-so-cell]");
    if (cell && isGv()) {
      const [id, tuan] = cell.dataset.soCell.split("|").map(Number);
      const o0 = nopRows()[id + "|" + tuan], cur = o0 && o0.ng !== "auto" ? o0.tt : "", nx = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
      const box = $("soNbBox"), sl = box ? box.scrollLeft : 0;
      S.data.nop = S.data.nop.filter((n) => !(n.id === id && n.tuan === tuan)); if (nx) S.data.nop.push({ id, tuan, tt: nx, ng: "gv" });
      draw(); if ($("soNbBox")) $("soNbBox").scrollLeft = sl; document.querySelector(`[data-so-cell="${id}|${tuan}"]`)?.focus({ preventScroll: true });
      try { await api("/api/so/nop", { method: "PUT", body: { id, tuan, tt: nx } }); } catch (er) { flash(er.message, true); reload(); }
      return;
    }
    const hk = t.closest("[data-so-hk]"); if (hk) { S.hk = +hk.dataset.soHk; draw(); return; }
    const tw = t.closest("[data-so-tw]"); if (tw) { S.tw = +tw.dataset.soTw; S.bcEdit = false; draw(); return; }
    if (a === "bcedit") { S.bcEdit = !S.bcEdit; draw(); return; }
    if (a === "form") { S.formOpen = !S.formOpen; draw(); if (S.formOpen) loadForm(); return; }
    if (a === "cpview") { const sw = $("soCpW"); if (sw) S.cpw = +sw.value; S.cpOpen = !S.cpOpen; draw(); return; }
    if (a === "cpnb") {
      const sw = $("soCpW"); if (sw) S.cpw = +sw.value;
      const txt = cpText(S.cpw || defTw());
      let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch (_) {}
      S.cpOpen = true; draw();
      if (!ok) { const ta = $("soCpTxt"); if (ta) { ta.focus(); ta.select(); try { ok = document.execCommand("copy"); } catch (_) {} } }
      flash(ok ? "Đã sao chép danh sách. Mở nhóm Zalo, giữ tay vào ô chat → Dán." : "Máy chưa cho sao chép tự động: chọn hết đoạn chữ bên dưới rồi sao chép.", !ok);
      return;
    }
    if (a === "copyscript") { const ta = $("soScript"); if (!ta) return; try { await navigator.clipboard.writeText(ta.value); flash("Đã chép đoạn mã. Dán vào Apps Script."); } catch (_) { ta.select(); document.execCommand("copy"); flash("Đã chép đoạn mã."); } return; }
    const go = t.closest("[data-so-go]");
    if (go) { const [l, w2] = go.dataset.soGo.split("|"); S.tw = +w2; S.bcEdit = false; if (l !== S.lop) { S.lop = l; store.set("gdqp_so_lop", l); S.data = null; draw(); } reload(); return; }
    const kq = t.closest("[data-so-kq]");
    if (kq) { const [id, k] = kq.dataset.soKq.split("|"), r = S.data.bc.find((x) => x.id === +id);
      try { await api("/api/so/baocao/" + id, { method: "PATCH", body: { kq: r && r.kq === k ? "" : k } }); S.duyet = await api("/api/so/duyet"); await reload(); loadPublic(); } catch (er) { flash(er.message, true); } return; }
    const nx = t.closest("[data-so-nx]");
    if (nx) { const id = nx.dataset.soNx, v = $("soNx" + id).value;
      try { await api("/api/so/baocao/" + id, { method: "PATCH", body: { nx: v } }); const r = S.data.bc.find((x) => x.id === +id); if (r) r.nx = v; flash("Đã lưu nhận xét."); loadPublic(); } catch (er) { flash(er.message, true); } }
  });

  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.id === "soFile") { const f = t.files && t.files[0]; if (f) readFile(f); return; }
    if (t.dataset && t.dataset.soFon !== undefined) { S.file.list[+t.dataset.soFon].on = t.checked; const r = $("soFRep") && $("soFRep").checked; draw(); if (r) $("soFRep").checked = true; return; }
    if (t.id === "soCpW") { S.cpw = +t.value; draw(); return; }
    if (t.id === "soTw") { S.tw = +t.value; S.bcEdit = false; draw(); return; }
    if (t.id === "soLop") { S.lop = t.value; store.set("gdqp_so_lop", S.lop); S.data = null; S.q = ""; S.to = 0; S.imp = false; draw(); reload(); return; }
    if (t.dataset && t.dataset.soRolePick) {
      const role = t.dataset.soRolePick, old = +t.dataset.old || 0, id = +t.value || 0;
      try {
        if (id) await api("/api/so/hs/" + id, { method: "PATCH", body: { chucVu: role } });
        else if (old) await api("/api/so/hs/" + old, { method: "PATCH", body: { chucVu: "" } });
        flash(role === "lt" ? "Đã cập nhật lớp trưởng." : "Đã cập nhật tổ trưởng."); reload();
      } catch (er) { flash(er.message, true); }
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "soQ") return;
    S.q = e.target.value; const pos = e.target.selectionStart; draw();
    const q = $("soQ"); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  });

  document.addEventListener("submit", async (e) => {
    const f = e.target;
    if (f.id === "soLoginF") {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(f)); b.role = S.lgRole;
      const btn = f.querySelector("button[type=submit]"); btn.disabled = true; btn.textContent = "Đang kiểm tra…";
      try {
        const r = await api("/api/so/login", { method: "POST", body: b });
        S.tok = r.token; store.set("gdqp_so_tok", r.token); S.err = ""; S.started = false; enter();
      } catch (er) { S.err = er.message; draw(); }
    }
    if (f.id === "soImpF") {
      e.preventDefault();
      const rows = parsePaste(f.t.value);
      if (!rows.length) { flash("Chưa đọc được dòng nào. Kiểm tra lại dữ liệu dán.", true); return; }
      if (f.replace.checked && !confirm(`Thay toàn bộ danh sách lớp ${S.lop} bằng ${rows.length} học sinh vừa dán?`)) return;
      try { const r = await api("/api/so/lop/" + S.lop + "/hs", { method: "PUT", body: { rows, replace: f.replace.checked } }); S.imp = false; flash(`Đã lưu ${r.n} học sinh.`); reload(); }
      catch (er) { flash(er.message, true); }
    }
    if (f.id === "soBcF") {
      e.preventDefault();
      const fd = new FormData(f), items = [];
      for (const t of [1, 2, 3, 4]) for (const l of ["hay", "kem"]) { const k = t + l, hs = fd.get("hs_" + k);
        if (hs) items.push({ hs: +hs, to: t, loai: l, hang: +fd.get("hang_" + k), link: fd.get("link_" + k), gc: fd.get("gc_" + k) }); }
      if (!items.length) { flash("Chưa chọn bài nào.", true); return; }
      if (new Set(items.map((x) => x.hs)).size !== items.length) { flash("Một bạn không thể vừa là bài hay nhất vừa là bài cần củng cố.", true); return; }
      if (new Set(items.map((x) => x.hang)).size !== items.length) { flash("Thứ hạng 1–8 không được trùng nhau.", true); return; }
      const miss = [1, 2, 3, 4].filter((t) => items.filter((x) => x.to === t).length < 2);
      if (miss.length && !confirm(`Tổ ${miss.join(", ")} chưa đủ 2 bài (hay nhất + cần củng cố). Vẫn gửi báo cáo?`)) return;
      try { const r = await api("/api/so/baocao/" + S.lop + "/" + S.tw, { method: "PUT", body: { items } }); S.bcEdit = false; flash(`Đã lưu xếp hạng tuần ${S.tw}: ${r.n} bài.`); if (isGv()) S.duyet = await api("/api/so/duyet"); reload(); }
      catch (er) { flash(er.message, true); }
    }
  });

  /* ---------- Tuyên dương công khai (đã duyệt) ---------- */
  async function loadPublic() { // Bảng vàng lấy từ Google Sheets (dòng "bangvang" + "anhtd" của tab Web công khai), không gọi Netlify nữa
    if (typeof D !== "undefined" && D && typeof renderHonor === "function") renderHonor();
  }

  window.soEnter = enter;
  window.soOnData = () => { if (view === "so" && S.data) draw(); };
  document.addEventListener("click", (e) => { const nb = e.target.closest && e.target.closest('#nav [data-v="so"]'); if (nb) enter(); });
  if (view === "so") enter();
  loadPublic();
})();
