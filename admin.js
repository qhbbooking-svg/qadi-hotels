async function compressImg(file) {
  return new Promise((resolve) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(u);
      const max = 1280; let { width:w, height:h } = img;
      if (w > max || h > max) { const r = Math.min(max/w, max/h); w = Math.round(w*r); h = Math.round(h*r); }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      c.toBlob((b) => resolve(b || file), 'image/jpeg', 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(u); resolve(file); };
    img.src = u;
  });
}

async function uploadFile(file, folder) {
  const blob = await compressImg(file), path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await sb.storage.from('hotel-images').upload(path, blob, { contentType:'image/jpeg', upsert:true });
  if (error) throw error;
  return sb.storage.from('hotel-images').getPublicUrl(path).data.publicUrl;
}

async function uploadGallery(items, folder) {
  const urls = [];
  for (const it of items) { if (it.file) urls.push(await uploadFile(it.file, folder)); else if (it.url) urls.push(it.url); }
  return urls;
}

function renderGalleryGrid(items, act) {
  if (!items?.length) return '<div class="text-xs text-onSurfaceVariant py-2">لا توجد صور مختارة بعد.</div>';
  return `<div class="grid grid-cols-3 gap-2">${items.map((it, i) => `<div class="relative h-20 rounded-xl overflow-hidden border border-outlineVariant bg-surfaceLow"><img src="${esc(it.url)}" class="w-full h-full object-cover">${i===0?'<span class="absolute bottom-1 right-1 rounded-full bg-primary text-white px-1.5 py-0.5 text-[10px] font-bold">رئيسية</span>':''}<button type="button" data-action="${act}" data-idx="${i}" class="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/70 text-white text-xs flex items-center justify-center">✕</button></div>`).join('')}</div>`;
}

function mealInputs(prefix, v) {
  return `<div class="grid grid-cols-2 gap-1.5">${MEAL_PLANS.map((mp) => `<label class="text-[11px]">${mp.ar}<input id="${prefix}-${mp.id}" type="number" step="0.5" min="0" value="${v[mp.id]||0}" class="inp-w mt-0.5"></label>`).join('')}</div>`;
}

function readMealSet(prefix) {
  const o = {}; MEAL_PLANS.forEach((mp) => { o[mp.id] = Number(document.getElementById(`${prefix}-${mp.id}`)?.value) || 0; }); return o;
}

function buildDaysMap(mode, base, wknd, wed, fri, prefixCustom) {
  const days = {};
  DAYS_ORDER.forEach(({ dow }) => {
    if (mode === 'flat') days[dow] = { ...base };
    else if (mode === 'sat_wed') days[dow] = (dow===4||dow===5) ? { ...wknd } : { ...base };
    else if (mode === 'sat_tue_wed') days[dow] = (dow===4||dow===5) ? { ...wknd } : (dow===3 ? { ...wed } : { ...base });
    else if (mode === 'sat_thu') days[dow] = (dow===5) ? { ...fri } : { ...base };
    else days[dow] = prefixCustom ? readMealSet(`${prefixCustom}-${dow}`) : { ...base };
  });
  return days;
}

function renderRateModeFields(r) {
  const m = r._rateMode || 'flat', d = r.weekly_rates?.days || {};
  const gv = (dow) => ({ ro:d[dow]?.ro??d[dow]?.only??r.price_room_only??0, bb:d[dow]?.bb??d[dow]?.bf??r.price_with_breakfast??0, hb:d[dow]?.hb??r.price_half_board??0, fb:d[dow]?.fb??r.price_full_board??0 });
  if (m === 'flat') return '';
  if (m === 'sat_wed') return `<div class="border-t border-outlineVariant pt-2"><div class="text-[11px] font-bold text-tertiary mb-1">الخميس والجمعة:</div>${mealInputs('rf-wknd', gv('4'))}</div>`;
  if (m === 'sat_tue_wed') return `<div class="border-t border-outlineVariant pt-2"><div class="text-[11px] font-bold text-primary mb-1">الأربعاء:</div>${mealInputs('rf-wed', gv('3'))}</div><div class="pt-1"><div class="text-[11px] font-bold text-tertiary mb-1">الخميس والجمعة:</div>${mealInputs('rf-wknd', gv('4'))}</div>`;
  if (m === 'sat_thu') return `<div class="border-t border-outlineVariant pt-2"><div class="text-[11px] font-bold text-tertiary mb-1">الجمعة فقط:</div>${mealInputs('rf-fri', gv('5'))}</div>`;
  return `<div class="flex flex-col gap-2 border-t border-outlineVariant pt-2">${DAYS_ORDER.map((x) => `<div><div class="text-[11px] font-bold mb-1">${x.ar}</div>${mealInputs(`rf-day-${x.dow}`, gv(String(x.dow)))}</div>`).join('')}</div>`;
}

function renderSeasonsList(seasons) {
  if (!seasons?.length) return '<div class="text-[11px] text-onSurfaceVariant">لا توجد عقود شهرية أو مناسبات مضافة.</div>';
  return seasons.map((s, i) => {
    const m = s.mode || 'flat', d = s.days || {};
    const gv = (dow) => ({ ro:d[dow]?.ro??s.ro??0, bb:d[dow]?.bb??s.bb??0, hb:d[dow]?.hb??s.hb??0, fb:d[dow]?.fb??s.fb??0 });
    return `<div class="rounded-xl bg-surfaceLowest border border-outlineVariant p-2.5 flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2"><input id="rs-${i}-name" placeholder="اسم الفترة (مثلاً: شهر يناير / رأس السنة)" value="${esc(s.name)}" class="inp-w font-arabic flex-1"><button type="button" data-action="remove-season" data-idx="${i}" class="text-danger text-xs font-bold px-2">حذف</button></div>
      <div class="grid grid-cols-2 gap-1.5"><label class="text-[10px]">من<input id="rs-${i}-from" type="date" value="${esc(s.from)}" class="inp-w mt-0.5"></label><label class="text-[10px]">إلى<input id="rs-${i}-to" type="date" value="${esc(s.to)}" class="inp-w mt-0.5"></label></div>
      <select id="rs-${i}-mode" data-season-mode="${i}" class="inp-w font-arabic">${RATE_MODES.slice(0,4).map((rm) => `<option value="${rm.id}" ${m===rm.id?'selected':''}>${rm.label}</option>`).join('')}</select>
      <div class="text-[10px] font-bold text-primary">${m==='flat'?'أسعار الفترة:':'السعر الأساسي في الفترة:'}</div>
      <div class="grid grid-cols-4 gap-1">${MEAL_PLANS.map((mp) => `<label class="text-[10px]">${mp.ar}<input id="rs-${i}-${mp.id}" type="number" step="0.5" min="0" value="${s[mp.id]||0}" class="inp-w mt-0.5"></label>`).join('')}</div>
      ${m==='sat_tue_wed'?`<div class="text-[10px] font-bold text-primary">الأربعاء:</div><div class="grid grid-cols-4 gap-1">${MEAL_PLANS.map((mp) => `<label class="text-[10px]">${mp.ar}<input id="rs-${i}-wed_${mp.id}" type="number" step="0.5" min="0" value="${gv('3')[mp.id]}" class="inp-w mt-0.5"></label>`).join('')}</div>`:''}
      ${(m==='sat_wed'||m==='sat_tue_wed')?`<div class="text-[10px] font-bold text-tertiary">الخميس والجمعة:</div><div class="grid grid-cols-4 gap-1">${MEAL_PLANS.map((mp) => `<label class="text-[10px]">${mp.ar}<input id="rs-${i}-w_${mp.id}" type="number" step="0.5" min="0" value="${s['w_'+mp.id]??gv('4')[mp.id]}" class="inp-w mt-0.5"></label>`).join('')}</div>`:''}
      ${m==='sat_thu'?`<div class="text-[10px] font-bold text-tertiary">الجمعة فقط:</div><div class="grid grid-cols-4 gap-1">${MEAL_PLANS.map((mp) => `<label class="text-[10px]">${mp.ar}<input id="rs-${i}-fri_${mp.id}" type="number" step="0.5" min="0" value="${gv('5')[mp.id]}" class="inp-w mt-0.5"></label>`).join('')}</div>`:''}
    </div>`;
  }).join('');
}

function syncSeasonsFromDOM() {
  if (!state.editingRoom) return;
  state.editingRoom._seasons = (state.editingRoom._seasons || []).map((s, i) => {
    const mode = document.getElementById(`rs-${i}-mode`)?.value || s.mode || 'flat';
    const base = { ro:Number(document.getElementById(`rs-${i}-ro`)?.value??s.ro)||0, bb:Number(document.getElementById(`rs-${i}-bb`)?.value??s.bb)||0, hb:Number(document.getElementById(`rs-${i}-hb`)?.value??s.hb)||0, fb:Number(document.getElementById(`rs-${i}-fb`)?.value??s.fb)||0 };
    const wknd = { ro:Number(document.getElementById(`rs-${i}-w_ro`)?.value??s.w_ro)||0, bb:Number(document.getElementById(`rs-${i}-w_bb`)?.value??s.w_bb)||0, hb:Number(document.getElementById(`rs-${i}-w_hb`)?.value??s.w_hb)||0, fb:Number(document.getElementById(`rs-${i}-w_fb`)?.value??s.w_fb)||0 };
    const wed = { ro:Number(document.getElementById(`rs-${i}-wed_ro`)?.value??s.days?.['3']?.ro)||0, bb:Number(document.getElementById(`rs-${i}-wed_bb`)?.value??s.days?.['3']?.bb)||0, hb:Number(document.getElementById(`rs-${i}-wed_hb`)?.value??s.days?.['3']?.hb)||0, fb:Number(document.getElementById(`rs-${i}-wed_fb`)?.value??s.days?.['3']?.fb)||0 };
    const fri = { ro:Number(document.getElementById(`rs-${i}-fri_ro`)?.value??s.days?.['5']?.ro)||0, bb:Number(document.getElementById(`rs-${i}-fri_bb`)?.value??s.days?.['5']?.bb)||0, hb:Number(document.getElementById(`rs-${i}-fri_hb`)?.value??s.days?.['5']?.hb)||0, fb:Number(document.getElementById(`rs-${i}-fri_fb`)?.value??s.days?.['5']?.fb)||0 };
    return { id:s.id||('s-'+i), name:document.getElementById(`rs-${i}-name`)?.value.trim()??s.name, from:document.getElementById(`rs-${i}-from`)?.value??s.from, to:document.getElementById(`rs-${i}-to`)?.value??s.to, mode, ...base, w_ro:wknd.ro, w_bb:wknd.bb, w_hb:wknd.hb, w_fb:wknd.fb, days:buildDaysMap(mode, base, wknd, wed, fri, null) };
  });
}

function getRoleInfo() {
  const r = state.profile?.role || 'customer', ok = state.profile?.is_approved !== false;
  return { role:r, approved:ok, isSuper:ok&&r==='super_admin', isMerchant:ok&&r==='merchant', isPrice:ok&&r==='price_editor', isContent:ok&&r==='content_editor', canAdmin:ok&&['super_admin','merchant','price_editor','content_editor'].includes(r) };
}

window.renderAdminPortal = function () {
  if (!state.currentUser) {
    const isSignup = state.adminAuthMode === 'signup';
    return `<main class="px-4 pt-8"><div class="card p-5 flex flex-col gap-4 shadow-sm">
      <div class="text-center"><span class="material-symbols-outlined text-4xl text-primary">${isSignup?'person_add':'lock'}</span><h1 class="font-bold text-lg mt-1">${isSignup?'تسجيل مستخدم / تاجر جديد':'تسجيل الدخول'}</h1><p class="text-xs text-onSurfaceVariant mt-1">${isSignup?'أنشئ حساب تاجر لإضافة فندقك أو حساب مستخدم':'للإدارة والتجار والموظفين والزوار'}</p></div>
      ${isSignup?`
        <form id="merchant-signup-form" class="flex flex-col gap-3">
          <input id="ms-name" required placeholder="الاسم الكامل أو اسم الفندق *" class="inp">
          <input id="ms-email" type="email" required placeholder="البريد الإلكتروني *" class="inp">
          <input id="ms-pass" type="password" required minlength="6" placeholder="كلمة المرور (6 أحرف على الأقل) *" class="inp">
          <select id="ms-role" class="inp"><option value="merchant">حساب تاجر (فندق / منتجع)</option><option value="customer">حساب زائر / موظف</option></select>
          <button type="submit" class="rounded-full bg-primary text-white py-3 font-bold text-sm">إنشاء الحساب</button>
        </form>
        <div class="text-center pt-2 border-t border-outlineVariant"><button data-action="switch-auth-mode" data-val="login" class="text-xs font-bold text-primary">لديك حساب بالفعل؟ تسجيل الدخول</button></div>
      `:`
        <form id="admin-login-form" class="flex flex-col gap-3">
          <input id="adm-email" type="email" required placeholder="البريد الإلكتروني" class="inp">
          <input id="adm-pass" type="password" required placeholder="كلمة المرور" class="inp">
          <button type="submit" class="rounded-full bg-primary text-white py-3 font-bold text-sm">تسجيل الدخول</button>
        </form>
        <button data-action="google-signin" class="w-full rounded-full bg-surfaceLow border border-outlineVariant text-onSurface py-2.5 text-xs font-bold">الدخول عبر Gmail (Google)</button>
        <div class="text-center pt-2 border-t border-outlineVariant"><button data-action="switch-auth-mode" data-val="signup" class="text-xs font-bold text-primary">تسجيل مستخدم جديد</button></div>
      `}
    </div></main>`;
  }

  const ri = getRoleInfo();
  if (!ri.canAdmin) {
    return `<main class="px-4 pt-8"><div class="card p-5 text-center flex flex-col gap-3">
      <span class="material-symbols-outlined text-4xl text-accent">hourglass_top</span>
      <h1 class="font-bold text-base">${ri.role==='merchant'&&!ri.approved?'حساب التاجر بانتظار موافقة الإدارة':'هذا الحساب مسجل كزائر'}</h1>
      <p class="text-xs text-onSurfaceVariant">${esc(state.currentUser.email)}</p>
      <button data-action="admin-logout" class="rounded-full bg-surfaceLow border border-outlineVariant py-2.5 text-xs font-bold text-danger">تسجيل خروج</button>
    </div></main>`;
  }

  if (state.editingHotel) return renderHotelForm(ri);
  if (state.editingPromo) return renderPromoForm();
  if (state.managingRoomsHotelId) return renderRoomsAdmin(ri);

  const visibleHotels = ri.isMerchant ? state.hotels.filter((h) => h.owner_id === state.currentUser.id) : state.hotels;
  const visibleRequests = ri.isMerchant ? state.requests.filter((rq) => visibleHotels.some((h) => h.id === rq.hotel_id)) : state.requests;
  const roleLabel = ri.isSuper?'المدير العام':ri.isMerchant?'حساب تاجر':ri.isPrice?'موظف تسعير فقط':'موظف فنادق وصور';

  const tabs = [['hotels','الفنادق']];
  if (ri.isSuper || ri.isContent) tabs.push(['promos','العروض']);
  if (ri.isSuper || ri.isMerchant) tabs.push(['requests','الطلبات']);
  if (ri.isSuper) { tabs.push(['users','الصلاحيات']); tabs.push(['settings','الواتساب']); }
  if (!tabs.some((tb) => tb[0] === state.adminTab)) state.adminTab = 'hotels';

  return `<main class="px-4 pt-4 flex flex-col gap-4">
    <div class="flex items-center justify-between"><div><h1 class="text-lg font-bold">إدارة التطبيق <span class="text-xs text-primary">v8</span></h1><div class="text-[11px] text-success font-bold">${roleLabel} • ${esc(state.currentUser.email)}</div></div><button data-action="admin-logout" class="text-xs text-danger font-bold">خروج</button></div>
    <div class="flex gap-1 p-1 rounded-full bg-surfaceHigh border border-outlineVariant overflow-x-auto no-scrollbar">${tabs.map(([k,l])=>`<button data-action="admin-tab" data-val="${k}" class="flex-1 shrink-0 rounded-full py-1.5 px-2.5 text-xs font-bold ${state.adminTab===k?'bg-surfaceLowest text-primary shadow-sm':'text-onSurfaceVariant'}">${l}</button>`).join('')}</div>

    ${state.adminTab==='hotels'?`
      ${(ri.isSuper||ri.isContent||ri.isMerchant)?'<button data-action="admin-new-hotel" class="w-full rounded-full bg-primary text-white py-3 text-sm font-bold">+ إضافة فندق أو منتجع جديد</button>':''}
      <div class="flex flex-col gap-3">${visibleHotels.length?visibleHotels.map((h)=>`<div class="card flex flex-col gap-2.5"><div class="flex items-center gap-3"><img src="${esc(getGallery(h)[0]||'./logo.png')}" class="w-14 h-14 rounded-xl object-cover shrink-0 bg-surfaceLow"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(h.name_ar)} ${!h.is_active?'<span class="text-danger text-xs">(مخفي)</span>':''}</div><div class="text-xs text-onSurfaceVariant">${esc(h.area_ar)} • ${h.has_boat_transfer?'قارب حوار • ':''}${(h.rooms||[]).length} غرف</div></div></div><div class="flex gap-2"><button data-action="admin-edit-hotel" data-id="${esc(h.id)}" class="flex-1 rounded-full bg-surfaceLow border border-outlineVariant py-1.5 text-xs font-bold">${ri.isPrice?'الرسوم والقارب':'تعديل'}</button><button data-action="admin-manage-rooms" data-id="${esc(h.id)}" class="flex-1 rounded-full bg-secondaryContainer text-onSecondaryContainer py-1.5 text-xs font-bold">${ri.isPrice?'الأسعار والمواسم':ri.isContent?'الغرف والصور':'الغرف والأسعار'}</button>${(ri.isSuper||ri.isMerchant)?`<button data-action="admin-delete-hotel" data-id="${esc(h.id)}" class="rounded-full bg-surfaceLow border border-outlineVariant px-3 py-1.5 text-xs font-bold text-danger">حذف</button>`:''}</div></div>`).join(''):'<div class="card text-center text-xs text-onSurfaceVariant">لا توجد فنادق مضافة بعد.</div>'}</div>
    `:state.adminTab==='promos'?`
      <button data-action="admin-new-promo" class="w-full rounded-full bg-primary text-white py-3 text-sm font-bold">+ إضافة عرض أو فعالية جديدة</button>
      <div class="flex flex-col gap-3">${state.promotions.map((p)=>`<div class="card flex flex-col gap-2.5"><div class="flex items-center gap-3"><img src="${esc(p.image_url||'./logo.png')}" class="w-20 h-14 rounded-xl object-cover shrink-0"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(p.title_ar||p.badge_ar||'عرض')}</div><div class="text-xs text-onSurfaceVariant truncate">${esc(p.subtitle_ar||'')}</div></div></div><div class="flex gap-2"><button data-action="admin-edit-promo" data-id="${esc(p.id)}" class="flex-1 rounded-full bg-surfaceLow border border-outlineVariant py-1.5 text-xs font-bold">تعديل</button><button data-action="admin-delete-promo" data-id="${esc(p.id)}" class="rounded-full bg-surfaceLow border border-outlineVariant px-4 py-1.5 text-xs font-bold text-danger">حذف</button></div></div>`).join('')}</div>
    `:state.adminTab==='requests'?`
      <div class="flex flex-col gap-3">${visibleRequests.map((r)=>`<div class="card flex items-center justify-between gap-2"><div><div class="font-bold text-sm">${esc(r.hotel_name_ar)}</div><div class="text-xs text-onSurfaceVariant">${esc(r.room_title)} • ${esc(r.board_type)} • ${esc(r.date_range)}</div><div class="font-mono text-xs text-primary">${esc(r.reference_code)} ${r.total_price>0?`• ${fmt(r.total_price)} د.ب`:''}</div></div><div class="flex gap-1.5"><button data-action="admin-confirm-req" data-id="${esc(r.id)}" data-val="${r.is_confirmed?'0':'1'}" class="rounded-full px-3 py-1.5 text-xs font-bold ${r.is_confirmed?'bg-secondaryContainer text-success':'bg-primary text-white'}">${r.is_confirmed?'مؤكد ✓':'تأكيد'}</button>${ri.isSuper?`<button data-action="admin-delete-req" data-id="${esc(r.id)}" class="rounded-full bg-surfaceLow border border-outlineVariant px-2.5 py-1.5 text-xs font-bold text-danger">✕</button>`:''}</div></div>`).join('')}</div>
    `:state.adminTab==='users'?`
      <form id="assign-role-form" class="card flex flex-col gap-2.5">
        <div class="text-xs font-bold text-primary">تعيين صلاحية لموظف أو تاجر (بالبريد الإلكتروني مباشرة):</div>
        <input id="ar-email" type="email" required placeholder="بريد الموظف أو التاجر (مثل Gmail)" class="inp">
        <input id="ar-name" placeholder="الاسم (اختياري)" class="inp">
        <select id="ar-role" class="inp"><option value="price_editor">موظف تسعير فقط</option><option value="content_editor">موظف فنادق وصور فقط</option><option value="merchant">تاجر معتمد (يدير فنادقه)</option><option value="super_admin">مدير عام</option><option value="customer">زائر عادي</option></select>
        <button type="submit" class="rounded-full bg-primary text-white py-2.5 text-xs font-bold">حفظ وتعيين الصلاحية</button>
      </form>
      ${state.pendingRoles.length?`<div class="text-xs font-bold text-tertiary">بانتظار دخولهم لأول مرة:</div>${state.pendingRoles.map((pr)=>`<div class="card flex justify-between items-center text-xs"><div><b>${esc(pr.email)}</b> (${esc(pr.role)})</div><button data-action="del-pending-role" data-id="${esc(pr.email)}" class="text-danger font-bold">حذف</button></div>`).join('')}`:''}
      <div class="text-xs font-bold text-onSurfaceVariant">المستخدمون المسجلون (${state.allProfiles.length}):</div>
      <div class="flex flex-col gap-2.5">${state.allProfiles.map((u)=>`<div class="card flex flex-col gap-2"><div class="flex justify-between items-center"><div class="min-w-0"><div class="font-bold text-xs truncate">${esc(u.full_name||u.email)}</div><div class="text-[11px] text-onSurfaceVariant truncate">${esc(u.email)}</div></div><button data-action="toggle-user-approve" data-id="${esc(u.id)}" data-val="${u.is_approved?'0':'1'}" class="rounded-full px-2.5 py-1 text-[11px] font-bold ${u.is_approved?'bg-secondaryContainer text-success':'bg-red-50 text-danger'}">${u.is_approved?'مفعّل ✓':'بانتظار التفعيل'}</button></div><select data-user-role="${esc(u.id)}" class="inp-w font-arabic">${[['customer','زائر عادي'],['merchant','تاجر (يدير فنادقه)'],['price_editor','موظف تسعير فقط'],['content_editor','موظف فنادق وصور فقط'],['super_admin','مدير عام']].map(([rk,rl])=>`<option value="${rk}" ${u.role===rk?'selected':''}>${rl}</option>`).join('')}</select></div>`).join('')}</div>
    `:`<form id="admin-settings-form" class="card flex flex-col gap-3"><label class="text-xs font-bold">واتساب الحجوزات (بدون +)<input id="set-wa-book" type="tel" value="${esc(state.settings.whatsapp_bookings)}" class="inp mt-1 font-numeric"></label><label class="text-xs font-bold">واتساب الاستفسارات<input id="set-wa-inq" type="tel" value="${esc(state.settings.whatsapp_inquiries)}" class="inp mt-1 font-numeric"></label><button type="submit" class="rounded-full bg-primary text-white py-2.5 text-sm font-bold">حفظ</button></form>`}
  </main>`;
};

function renderPromoForm() {
  const p = state.editingPromo;
  return `<main class="px-4 pt-4"><div class="flex items-center justify-between mb-3"><h1 class="text-lg font-bold">${p._isNew?'إضافة عرض':'تعديل العرض'}</h1><button data-action="admin-cancel-promo" class="text-xs font-bold text-onSurfaceVariant">إلغاء</button></div><form id="promo-form" class="card flex flex-col gap-3"><div class="rounded-xl bg-surfaceLow border border-outlineVariant p-3 flex flex-col gap-2"><div class="flex items-center justify-between"><span class="text-xs font-bold">صورة العرض *</span><label class="rounded-full bg-primary text-white px-3 py-1.5 text-xs font-bold cursor-pointer">اختر صورة<input id="pf-file" type="file" accept="image/*" class="hidden"></label></div><div id="pf-preview">${p._previewUrl?`<img src="${esc(p._previewUrl)}" class="w-full h-36 rounded-xl object-cover">`:'<div class="text-xs text-onSurfaceVariant">اختر صورة بنر.</div>'}</div></div><input id="pf-badge" placeholder="الوسم (اختياري)" value="${esc(p.badge_ar)}" class="inp"><input id="pf-title-ar" placeholder="العنوان (اختياري)" value="${esc(p.title_ar)}" class="inp"><input id="pf-sub-ar" placeholder="وصف مختصر (اختياري)" value="${esc(p.subtitle_ar)}" class="inp"><select id="pf-hotel" class="inp"><option value="">يفتح واتساب عند الضغط</option>${state.hotels.map((h)=>`<option value="${esc(h.id)}" ${p.hotel_id===h.id?'selected':''}>يفتح فندق: ${esc(h.name_ar)}</option>`).join('')}</select><label class="flex items-center gap-2 text-xs font-bold"><input id="pf-active" type="checkbox" ${p.is_active?'checked':''} class="rounded text-primary"> ظاهر في الرئيسية</label><div id="pf-error" class="hidden rounded-xl bg-red-50 border border-danger text-danger p-3 text-xs font-bold"></div><button id="pf-submit" type="submit" class="rounded-full bg-primary text-white py-3 text-sm font-bold">حفظ العرض ونشره</button></form></main>`;
}

function renderHotelForm(ri) {
  const h = state.editingHotel, allAreas = getAllAreas(), incFee = h.includes_stay_fee !== false, hasBoat = Boolean(h.has_boat_transfer);
  const showContent = !ri.isPrice, showFees = !ri.isContent;
  return `<main class="px-4 pt-4"><div class="flex items-center justify-between mb-3"><h1 class="text-lg font-bold">${h._isNew?'إضافة فندق جديد':esc(h.name_ar)}</h1><button data-action="admin-cancel-hotel" class="text-xs font-bold text-onSurfaceVariant">إلغاء</button></div><form id="hotel-form" class="card flex flex-col gap-3">
    ${showContent?`
      <div class="rounded-xl bg-surfaceLow border border-outlineVariant p-3 flex flex-col gap-2"><div class="flex items-center justify-between"><span class="text-xs font-bold">صور الفندق (${h._gallery.length})</span><label class="rounded-full bg-primary text-white px-3 py-1.5 text-xs font-bold cursor-pointer">إضافة صور<input id="hf-files" type="file" accept="image/*" multiple class="hidden"></label></div><div id="hf-gallery-preview">${renderGalleryGrid(h._gallery,'remove-hotel-img')}</div></div>
      <input id="hf-name-ar" required placeholder="اسم الفندق بالعربية *" value="${esc(h.name_ar)}" class="inp"><input id="hf-name-en" placeholder="Hotel Name (English)" value="${esc(h.name_en)}" class="inp">
      <div class="grid grid-cols-2 gap-2"><select id="hf-type" class="inp"><option value="hotel" ${h.type==='hotel'?'selected':''}>فندق</option><option value="resort" ${h.type==='resort'?'selected':''}>منتجع</option></select><select id="hf-area" class="inp">${allAreas.map((a)=>`<option value="${esc(a.ar)}" ${h.area_ar===a.ar?'selected':''}>${esc(a.ar)}</option>`).join('')}<option value="__custom__">+ منطقة جديدة...</option></select></div>
      <div id="hf-custom-area-box" hidden class="grid grid-cols-2 gap-2"><input id="hf-custom-area-ar" placeholder="اسم المنطقة (عربي)" class="inp"><input id="hf-custom-area-en" placeholder="Area (English)" class="inp"></div>
      <input id="hf-badge" placeholder="الوسم (منتجع • جزيرة)" value="${esc(h.badge_ar)}" class="inp"><input id="hf-map-url" type="url" dir="ltr" placeholder="رابط الخريطة (اختياري)" value="${esc(h.map_url||'')}" class="inp"><textarea id="hf-desc" rows="2" placeholder="وصف الفندق" class="inp">${esc(h.description_ar)}</textarea>
      <label class="flex items-center gap-2 text-xs font-bold"><input id="hf-active" type="checkbox" ${h.is_active?'checked':''} class="rounded text-primary"> ظاهر للزبائن</label>
    `:''}
    ${showFees?`
      <div class="rounded-xl bg-surfaceLow border border-outlineVariant p-3 flex flex-col gap-2">
        <label class="flex items-start gap-2 text-xs font-bold cursor-pointer"><input id="hf-includes-stay-fee" type="checkbox" ${incFee?'checked':''} class="rounded text-primary mt-0.5"><div><div>الأسعار شاملة رسوم الإقامة الفندقية</div><div class="text-[11px] font-normal text-onSurfaceVariant">الضريبة مشمولة دائماً. إذا أزلت الصح يُضاف 3.3 د.ب/ليلة.</div></div></label>
        <div id="hf-stay-fee-box" ${incFee?'hidden':''}><label class="text-xs font-semibold text-tertiary">رسوم الإقامة لليلة (د.ب)<input id="hf-stay-fee" type="number" step="0.1" min="0" value="${h.stay_fee_per_night??3.3}" class="inp-w mt-1"></label></div>
      </div>
      <div class="rounded-xl bg-red-50/70 border border-outlineVariant p-3 flex flex-col gap-2">
        <label class="flex items-center gap-2 text-xs font-bold text-danger cursor-pointer"><input id="hf-has-boat" type="checkbox" ${hasBoat?'checked':''} class="rounded text-danger"> الفندق في جزيرة (مواصلات بالقارب غير شاملة — مثل حوار)</label>
        <div id="hf-boat-box" ${hasBoat?'':'hidden'} class="grid grid-cols-3 gap-1.5">
          <label class="text-[11px]">قارب البالغ (د.ب)<input id="hf-boat-ad" type="number" step="0.5" min="0" value="${h.boat_adult_price||0}" class="inp-w mt-0.5"></label>
          <label class="text-[11px]">قارب الطفل (د.ب)<input id="hf-boat-ch" type="number" step="0.5" min="0" value="${h.boat_child_price||0}" class="inp-w mt-0.5"></label>
          <label class="text-[11px]">مجاناً ≤ عمر<input id="hf-boat-age" type="number" min="0" max="17" value="${h.boat_free_max_age??5}" class="inp-w mt-0.5"></label>
        </div>
      </div>
    `:''}
    <div id="hf-error" class="hidden rounded-xl bg-red-50 border border-danger text-danger p-3 text-xs font-bold"></div>
    <button id="hf-submit" type="submit" class="rounded-full bg-primary text-white py-3 text-sm font-bold">${ri.isPrice?'حفظ الرسوم':'حفظ والانتقال للغرف'}</button>
  </form></main>`;
}

function renderRoomsAdmin(ri) {
  const h = state.hotels.find((x) => x.id === state.managingRoomsHotelId);
  if (!h) { state.managingRoomsHotelId = null; return window.renderAdminPortal(); }
  if (state.editingRoom) {
    const r = state.editingRoom, m = r._rateMode || 'flat', cm = r.child_meal_rates || {};
    const showContent = !ri.isPrice, showPrice = !ri.isContent;
    return `<main class="px-4 pt-4"><div class="flex items-center justify-between mb-3"><h1 class="text-lg font-bold">${r._isNew?'إضافة غرفة':esc(r.name_ar)}</h1><button data-action="admin-cancel-room" class="text-xs font-bold text-onSurfaceVariant">إلغاء</button></div><form id="room-form" class="card flex flex-col gap-3">
      ${showContent?`
        <div class="rounded-xl bg-surfaceLow border border-outlineVariant p-3 flex flex-col gap-2"><div class="flex items-center justify-between"><span class="text-xs font-bold">صور الغرفة (${r._gallery.length})</span><label class="rounded-full bg-primary text-white px-3 py-1.5 text-xs font-bold cursor-pointer">إضافة صور<input id="rf-files" type="file" accept="image/*" multiple class="hidden"></label></div><div id="rf-gallery-preview">${renderGalleryGrid(r._gallery,'remove-room-img')}</div></div>
        <input id="rf-name-ar" required placeholder="اسم الغرفة / الجناح *" value="${esc(r.name_ar)}" class="inp"><input id="rf-name-en" placeholder="Room Name (English)" value="${esc(r.name_en)}" class="inp">
        <div class="grid grid-cols-2 gap-2"><label class="text-xs">المساحة م²<input id="rf-size" type="number" value="${r.size_sqm}" class="inp mt-1"></label><label class="text-xs">الغرف المتاحة<input id="rf-units" type="number" value="${r.available_units}" class="inp mt-1"></label></div>
        <div class="grid grid-cols-3 gap-2"><label class="text-xs">البالغون<input id="rf-adults" type="number" value="${r.max_adults}" class="inp mt-1"></label><label class="text-xs">الأطفال<input id="rf-children" type="number" value="${r.max_children}" class="inp mt-1"></label><label class="text-xs">أقصى عمر طفل<input id="rf-age" type="number" value="${r.max_child_age}" class="inp mt-1"></label></div>
      `:''}
      ${showPrice?`
        <div class="rounded-xl bg-surfaceLow border border-outlineVariant p-3 flex flex-col gap-2">
          <label class="text-xs font-bold text-primary">طريقة تسعير الوجبات:<select id="rf-meal-mode" class="inp-w font-arabic mt-1"><option value="room" ${r.meal_pricing_mode!=='person'?'selected':''}>السعر الإجمالي للغرفة كاملة</option><option value="person" ${r.meal_pricing_mode==='person'?'selected':''}>بدون وجبات للغرفة + سعر الوجبة للشخص البالغ</option></select></label>
          <label class="text-xs font-bold text-primary">نظام أسعار أيام الأسبوع:<select id="rf-rate-mode" class="inp-w font-arabic mt-1">${RATE_MODES.map((rm)=>`<option value="${rm.id}" ${m===rm.id?'selected':''}>${rm.label}</option>`).join('')}</select></label>
          ${mealInputs('rf-base', { ro:r.price_room_only||0, bb:r.price_with_breakfast||0, hb:r.price_half_board||0, fb:r.price_full_board||0 })}
          <div id="rf-mode-fields">${renderRateModeFields(r)}</div>
          <label class="text-xs font-bold text-onSurface pt-1 border-t border-outlineVariant">رسوم السرير الإضافي لليلة (د.ب • 0 = لا يوجد)<input id="rf-extra-bed" type="number" step="0.5" min="0" value="${r.extra_bed_price||0}" class="inp-w mt-1"></label>
        </div>
        <div class="rounded-xl bg-secondaryContainer/35 border border-outlineVariant p-3 flex flex-col gap-2">
          <div class="flex items-center justify-between"><span class="text-xs font-bold text-primary">العقود الشهرية والمناسبات</span><button type="button" data-action="add-season" class="rounded-full bg-primary text-white px-2.5 py-1 text-[11px] font-bold">+ إضافة فترة</button></div>
          <div id="rf-seasons-box" class="flex flex-col gap-2">${renderSeasonsList(r._seasons)}</div>
        </div>
        <div class="rounded-xl bg-tertiaryContainer/40 border border-outlineVariant p-3 flex flex-col gap-2">
          <div class="text-xs font-bold text-tertiary">وجبات الأطفال حسب العمر (الأكبر من أقصى عمر للطفل يُحسب كبالغ)</div>
          <div class="grid grid-cols-2 gap-2"><label class="text-[11px]">مجاناً حتى عمر<input id="rf-free-age" type="number" min="0" max="17" value="${r.child_free_max_age??5}" class="inp-w mt-0.5"></label><label class="text-[11px]">سقف العمر المخفض<input id="rf-mid-age" type="number" min="1" max="17" value="${r.child_mid_max_age??11}" class="inp-w mt-0.5"></label></div>
          ${['bb','hb','fb'].map((bk)=>{const lbl=bk==='bb'?'الإفطار':bk==='hb'?'الوجبتين':'الـ 3 وجبات',mv=cm[bk]?.mid??(bk==='bb'?r.child_mid_breakfast_price:0)??0,ov=cm[bk]?.older??(bk==='bb'?r.child_older_breakfast_price:0)??0;return `<div class="grid grid-cols-3 gap-1.5 items-center text-[11px]"><span class="font-bold">${lbl}</span><input id="rf-cm-${bk}-mid" type="number" step="0.5" min="0" placeholder="مخفض" value="${mv}" class="inp-w"><input id="rf-cm-${bk}-old" type="number" step="0.5" min="0" placeholder="أكبر" value="${ov}" class="inp-w"></div>`;}).join('')}
        </div>
      `:''}
      <div id="rf-error" class="hidden rounded-xl bg-red-50 border border-danger text-danger p-3 text-xs font-bold"></div>
      <button id="rf-submit" type="submit" class="rounded-full bg-primary text-white py-3 text-sm font-bold">حفظ التعديلات</button>
    </form></main>`;
  }
  return `<main class="px-4 pt-4 flex flex-col gap-3">
    <div class="flex items-center justify-between"><button data-action="admin-back-hotels" class="text-xs font-bold text-primary">← الرجوع للفنادق</button><h1 class="font-bold text-sm truncate">${esc(h.name_ar)}</h1></div>
    ${!ri.isPrice?'<button data-action="admin-new-room" class="w-full rounded-full bg-primary text-white py-2.5 text-sm font-bold">+ إضافة غرفة أو جناح</button>':''}
    ${(h.rooms||[]).map((r)=>{const mm=getRoomMinMax(r,'bb').min?getRoomMinMax(r,'bb'):getRoomMinMax(r,'ro');return `<div class="card flex items-center justify-between gap-2"><div class="flex items-center gap-2.5 min-w-0"><img src="${esc(getGallery(r)[0]||'./logo.png')}" class="w-12 h-12 rounded-xl object-cover shrink-0"><div class="min-w-0"><div class="font-bold text-sm truncate">${esc(r.name_ar)}</div><div class="text-xs text-onSurfaceVariant">${fmt(mm.min)} د.ب • ${(r.seasonal_rates||[]).length} مواسم • ${getGallery(r).length} صور</div></div></div><div class="flex gap-1.5 shrink-0"><button data-action="admin-edit-room" data-id="${esc(r.id)}" class="rounded-full bg-surfaceLow border border-outlineVariant px-3 py-1 text-xs font-bold">${ri.isPrice?'الأسعار':'تعديل'}</button>${!ri.isPrice?`<button data-action="admin-delete-room" data-id="${esc(r.id)}" class="rounded-full bg-surfaceLow border border-outlineVariant px-3 py-1 text-xs font-bold text-danger">حذف</button>`:''}</div></div>`;}).join('')}
  </main>`;
}

window.bindAdminForms = function () {
  document.querySelectorAll('[data-season-mode]').forEach((s) => s.addEventListener('change', () => { syncSeasonsFromDOM(); const b=document.getElementById('rf-seasons-box'); if(b){b.innerHTML=renderSeasonsList(state.editingRoom._seasons); window.bindAdminForms();} }));
  document.querySelectorAll('[data-user-role]').forEach((s) => s.addEventListener('change', async (e) => {
    const uid = e.target.dataset.userRole, newRole = e.target.value;
    const { error } = await sb.from('profiles').update({ role:newRole, is_approved:true }).eq('id', uid);
    if (error) return showToast('خطأ في تغيير الصلاحية: ' + error.message);
    await loadCloudData(); showToast('تم تحديث الصلاحية ✅');
  }));
  document.getElementById('assign-role-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('ar-email').value.trim().toLowerCase();
    const full_name = document.getElementById('ar-name').value.trim();
    const role = document.getElementById('ar-role').value;
    const existing = state.allProfiles.find((p) => (p.email||'').toLowerCase() === email);
    if (existing) {
      const { error } = await sb.from('profiles').update({ role, is_approved:true, ...(full_name?{full_name}:{}) }).eq('id', existing.id);
      if (error) return showToast('خطأ: ' + error.message);
      showToast('تم تحديث صلاحية الحساب مباشرة ✅');
    } else {
      const { error } = await sb.from('pending_roles').upsert({ email, role, full_name });
      if (error) return showToast('خطأ: ' + error.message);
      showToast('تم حفظ الصلاحية — ستتفعّل تلقائياً عند دخوله ✅');
    }
    await loadCloudData();
  });
  document.getElementById('hf-area')?.addEventListener('change', (e) => { const b=document.getElementById('hf-custom-area-box'); if(b)b.hidden=e.target.value!=='__custom__'; });
  document.getElementById('hf-includes-stay-fee')?.addEventListener('change', (e) => { const b=document.getElementById('hf-stay-fee-box'); if(b)b.hidden=e.target.checked; });
  document.getElementById('hf-has-boat')?.addEventListener('change', (e) => { const b=document.getElementById('hf-boat-box'); if(b)b.hidden=!e.target.checked; });
  document.getElementById('rf-rate-mode')?.addEventListener('change', (e) => { state.editingRoom._rateMode=e.target.value; const base=readMealSet('rf-base'); state.editingRoom.price_room_only=base.ro; state.editingRoom.price_with_breakfast=base.bb; state.editingRoom.price_half_board=base.hb; state.editingRoom.price_full_board=base.fb; const box=document.getElementById('rf-mode-fields'); if(box)box.innerHTML=renderRateModeFields(state.editingRoom); });
  document.getElementById('pf-file')?.addEventListener('change', (e) => { const f=e.target.files?.[0]; if(!f)return; state.editingPromo._file=f; state.editingPromo._previewUrl=URL.createObjectURL(f); document.getElementById('pf-preview').innerHTML=`<img src="${esc(state.editingPromo._previewUrl)}" class="w-full h-36 rounded-xl object-cover">`; });
  document.getElementById('hf-files')?.addEventListener('change', (e) => { Array.from(e.target.files||[]).forEach((f)=>state.editingHotel._gallery.push({url:URL.createObjectURL(f),file:f})); document.getElementById('hf-gallery-preview').innerHTML=renderGalleryGrid(state.editingHotel._gallery,'remove-hotel-img'); e.target.value=''; });
  document.getElementById('rf-files')?.addEventListener('change', (e) => { Array.from(e.target.files||[]).forEach((f)=>state.editingRoom._gallery.push({url:URL.createObjectURL(f),file:f})); document.getElementById('rf-gallery-preview').innerHTML=renderGalleryGrid(state.editingRoom._gallery,'remove-room-img'); e.target.value=''; });

  document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email:document.getElementById('adm-email').value.trim(), password:document.getElementById('adm-pass').value });
    if (error) return showToast('خطأ: ' + error.message);
    await loadCloudData();
  });
  document.getElementById('merchant-signup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const roleChoice = document.getElementById('ms-role').value;
    const { error } = await sb.auth.signUp({ email:document.getElementById('ms-email').value.trim(), password:document.getElementById('ms-pass').value, options:{ data:{ requested_role:roleChoice, full_name:document.getElementById('ms-name').value.trim() } } });
    if (error) return showToast('خطأ: ' + error.message);
    await loadCloudData(); showToast('تم التسجيل بنجاح! ✅');
  });
  document.getElementById('admin-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const whatsapp_bookings=document.getElementById('set-wa-book').value.trim(), whatsapp_inquiries=document.getElementById('set-wa-inq').value.trim();
    const { error } = await sb.from('app_settings').upsert({ id:1, whatsapp_bookings, whatsapp_inquiries });
    if (error) return showToast('خطأ: ' + error.message);
    state.settings={ whatsapp_bookings, whatsapp_inquiries }; showToast('تم الحفظ ✅');
  });
  document.getElementById('promo-form')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const btn=document.getElementById('pf-submit'), err=document.getElementById('pf-error');
    err.classList.add('hidden'); btn.disabled=true; btn.textContent='جاري الحفظ...';
    try {
      let image_url=state.editingPromo.image_url||''; if(state.editingPromo._file)image_url=await uploadFile(state.editingPromo._file,'promos');
      if(!image_url)throw new Error('اختر صورة');
      const tAr=document.getElementById('pf-title-ar').value.trim(), sAr=document.getElementById('pf-sub-ar').value.trim(), bAr=document.getElementById('pf-badge').value.trim();
      const { error } = await sb.from('promotions').upsert({ id:state.editingPromo.id, title_ar:tAr, title_en:tAr, subtitle_ar:sAr, subtitle_en:sAr, badge_ar:bAr, badge_en:bAr, image_url, hotel_id:document.getElementById('pf-hotel').value, is_active:document.getElementById('pf-active').checked });
      if(error)throw error; state.editingPromo=null; await loadCloudData(); showToast('تم نشر العرض ✅');
    } catch(ex){ btn.disabled=false; btn.textContent='حفظ العرض ونشره'; err.textContent=ex.message; err.classList.remove('hidden'); }
  });
  document.getElementById('hotel-form')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const ri=getRoleInfo(), btn=document.getElementById('hf-submit'), err=document.getElementById('hf-error');
    err.classList.add('hidden'); btn.disabled=true; btn.textContent='جاري الحفظ...';
    try {
      const h = state.editingHotel;
      let payload = { id:h.id, name_ar:h.name_ar, name_en:h.name_en, area_ar:h.area_ar, area_en:h.area_en, badge_ar:h.badge_ar, badge_en:h.badge_en, type:h.type, rating:h.rating||4.8, review_count:h.review_count||1, map_url:h.map_url||'', image_url:h.image_url||'', gallery_urls:h.gallery_urls||[], description_ar:h.description_ar||'', description_en:h.description_en||'', is_active:h.is_active!==false, includes_stay_fee:h.includes_stay_fee!==false, stay_fee_per_night:h.stay_fee_per_night??3.3, has_boat_transfer:Boolean(h.has_boat_transfer), boat_adult_price:h.boat_adult_price||0, boat_child_price:h.boat_child_price||0, boat_free_max_age:h.boat_free_max_age??5, owner_id:h.owner_id||(ri.isMerchant?state.currentUser.id:null) };
      if (!ri.isPrice) {
        const gallery_urls = await uploadGallery(h._gallery, 'hotels'), selArea = document.getElementById('hf-area').value;
        let area_ar, area_en;
        if (selArea==='__custom__'){ area_ar=document.getElementById('hf-custom-area-ar').value.trim()||'البحرين'; area_en=document.getElementById('hf-custom-area-en').value.trim()||area_ar; }
        else { const a=getAllAreas().find((x)=>x.ar===selArea)||BAHRAIN_AREAS[0]; area_ar=a.ar; area_en=a.en; }
        payload.name_ar=document.getElementById('hf-name-ar').value.trim(); payload.name_en=document.getElementById('hf-name-en').value.trim()||payload.name_ar;
        payload.area_ar=area_ar; payload.area_en=area_en; payload.type=document.getElementById('hf-type').value;
        payload.badge_ar=document.getElementById('hf-badge').value.trim()||(payload.type==='resort'?'منتجع':'فندق'); payload.badge_en=payload.type==='resort'?'Resort':'Hotel';
        payload.map_url=document.getElementById('hf-map-url').value.trim(); payload.description_ar=document.getElementById('hf-desc').value.trim();
        payload.is_active=document.getElementById('hf-active').checked; payload.gallery_urls=gallery_urls; payload.image_url=gallery_urls[0]||'';
      }
      if (!ri.isContent) {
        payload.includes_stay_fee=document.getElementById('hf-includes-stay-fee').checked;
        payload.stay_fee_per_night=Number(document.getElementById('hf-stay-fee').value)||3.3;
        payload.has_boat_transfer=document.getElementById('hf-has-boat').checked;
        payload.boat_adult_price=Number(document.getElementById('hf-boat-ad').value)||0;
        payload.boat_child_price=Number(document.getElementById('hf-boat-ch').value)||0;
        payload.boat_free_max_age=Number(document.getElementById('hf-boat-age').value)||5;
      }
      const { error } = await sb.from('hotels').upsert(payload); if(error)throw error;
      state.editingHotel=null; if(!ri.isPrice) state.managingRoomsHotelId=payload.id;
      await loadCloudData(); showToast('تم الحفظ ✅');
    } catch(ex){ btn.disabled=false; btn.textContent='حفظ'; err.textContent=ex.message; err.classList.remove('hidden'); }
  });
  document.getElementById('room-form')?.addEventListener('submit', async (e) => {
    e.preventDefault(); const ri=getRoleInfo(), btn=document.getElementById('rf-submit'), err=document.getElementById('rf-error');
    err.classList.add('hidden'); btn.disabled=true; btn.textContent='جاري الحفظ...';
    try {
      const r = state.editingRoom;
      let payload = { id:r.id, hotel_id:state.managingRoomsHotelId, name_ar:r.name_ar, name_en:r.name_en, size_sqm:r.size_sqm||45, available_units:r.available_units||5, max_adults:r.max_adults||2, max_children:r.max_children||0, max_child_age:r.max_child_age||12, tags:r.tags||['family'], image_url:r.image_url||'', gallery_urls:r.gallery_urls||[], price_room_only:r.price_room_only||0, price_with_breakfast:r.price_with_breakfast||0, price_half_board:r.price_half_board||0, price_full_board:r.price_full_board||0, meal_pricing_mode:r.meal_pricing_mode||'room', extra_bed_price:r.extra_bed_price||0, weekly_rates:r.weekly_rates||{}, seasonal_rates:r.seasonal_rates||[], child_meal_rates:r.child_meal_rates||{}, child_free_max_age:r.child_free_max_age??5, child_mid_max_age:r.child_mid_max_age??11, child_mid_breakfast_price:r.child_mid_breakfast_price||0, child_older_breakfast_price:r.child_older_breakfast_price||0 };
      if (!ri.isPrice) {
        const gallery_urls = await uploadGallery(r._gallery, 'rooms');
        payload.name_ar=document.getElementById('rf-name-ar').value.trim(); payload.name_en=document.getElementById('rf-name-en').value.trim()||payload.name_ar;
        payload.size_sqm=Number(document.getElementById('rf-size').value)||45; payload.available_units=Number(document.getElementById('rf-units').value)||5;
        payload.max_adults=Number(document.getElementById('rf-adults').value)||2; payload.max_children=Number(document.getElementById('rf-children').value)||0;
        payload.max_child_age=Number(document.getElementById('rf-age').value)||12; payload.gallery_urls=gallery_urls; payload.image_url=gallery_urls[0]||'';
      }
      if (!ri.isContent) {
        syncSeasonsFromDOM();
        const base = readMealSet('rf-base'), mode = document.getElementById('rf-rate-mode').value;
        payload.meal_pricing_mode=document.getElementById('rf-meal-mode').value;
        payload.extra_bed_price=Number(document.getElementById('rf-extra-bed').value)||0;
        payload.price_room_only=base.ro; payload.price_with_breakfast=base.bb; payload.price_half_board=base.hb; payload.price_full_board=base.fb;
        payload.weekly_rates={ mode, days:buildDaysMap(mode, base, readMealSet('rf-wknd'), readMealSet('rf-wed'), readMealSet('rf-fri'), 'rf-day') };
        payload.seasonal_rates=r._seasons||[];
        const cm={}; ['bb','hb','fb'].forEach((bk)=>{ cm[bk]={ mid:Number(document.getElementById(`rf-cm-${bk}-mid`)?.value)||0, older:Number(document.getElementById(`rf-cm-${bk}-old`)?.value)||0 }; });
        payload.child_meal_rates=cm; payload.child_free_max_age=Number(document.getElementById('rf-free-age').value)||5; payload.child_mid_max_age=Number(document.getElementById('rf-mid-age').value)||11;
        payload.child_mid_breakfast_price=cm.bb.mid; payload.child_older_breakfast_price=cm.bb.older;
      }
      const { error } = await sb.from('rooms').upsert(payload); if(error)throw error;
      state.editingRoom=null; await loadCloudData(); showToast('تم حفظ الغرفة ✅');
    } catch(ex){ btn.disabled=false; btn.textContent='حفظ التعديلات'; err.textContent=ex.message; err.classList.remove('hidden'); }
  });
};

window.handleAdminClick = async function (btn) {
  const act = btn.dataset.action, val = btn.dataset.val, id = btn.dataset.id;
  if (act==='switch-auth-mode') { state.adminAuthMode=val; render(); }
  else if (act==='admin-logout') { await sb.auth.signOut(); state.currentUser=null; state.profile=null; render(); }
  else if (act==='admin-tab') { state.adminTab=val; render(); }
  else if (act==='toggle-user-approve') { const { error } = await sb.from('profiles').update({ is_approved: val==='1' }).eq('id', id); if(error)return showToast('خطأ: '+error.message); await loadCloudData(); showToast('تم تحديث الحالة ✅'); }
  else if (act==='del-pending-role') { await sb.from('pending_roles').delete().eq('email', id); await loadCloudData(); showToast('تم الحذف'); }
  else if (act==='admin-new-promo') { state.editingPromo={ _isNew:true, id:'promo-'+Date.now(), title_ar:'', subtitle_ar:'', badge_ar:'عرض خاص', hotel_id:'', is_active:true, image_url:'', _previewUrl:'' }; render(); }
  else if (act==='admin-edit-promo') { const p=state.promotions.find((x)=>x.id===id); state.editingPromo={ ...p, _previewUrl:p.image_url||'' }; render(); }
  else if (act==='admin-cancel-promo') { state.editingPromo=null; render(); }
  else if (act==='admin-delete-promo') { await sb.from('promotions').delete().eq('id',id); await loadCloudData(); showToast('تم الحذف'); }
  else if (act==='admin-new-hotel') { state.editingHotel={ _isNew:true, id:'hotel-'+Date.now(), name_ar:'', name_en:'', area_ar:'خليج البحرين', badge_ar:'فندق • عائلات', type:'hotel', map_url:'', includes_stay_fee:true, stay_fee_per_night:3.3, has_boat_transfer:false, boat_adult_price:0, boat_child_price:0, boat_free_max_age:5, description_ar:'', is_active:true, image_url:'', _gallery:[] }; render(); }
  else if (act==='admin-edit-hotel') { const h=state.hotels.find((x)=>x.id===id); state.editingHotel={ ...h, _gallery:getGallery(h).map((u)=>({url:u})) }; render(); }
  else if (act==='remove-hotel-img') { state.editingHotel._gallery.splice(Number(btn.dataset.idx),1); document.getElementById('hf-gallery-preview').innerHTML=renderGalleryGrid(state.editingHotel._gallery,'remove-hotel-img'); }
  else if (act==='admin-cancel-hotel') { state.editingHotel=null; render(); }
  else if (act==='admin-delete-hotel') { const { error } = await sb.from('hotels').delete().eq('id',id); if(error)return showToast('خطأ: '+error.message); await loadCloudData(); showToast('تم الحذف'); }
  else if (act==='admin-manage-rooms') { state.managingRoomsHotelId=id; render(); }
  else if (act==='admin-back-hotels') { state.managingRoomsHotelId=null; state.editingRoom=null; render(); }
  else if (act==='admin-new-room') { state.editingRoom={ _isNew:true, id:'room-'+Date.now(), name_ar:'', name_en:'', price_room_only:0, price_with_breakfast:0, price_half_board:0, price_full_board:0, meal_pricing_mode:'room', extra_bed_price:0, weekly_rates:{}, _rateMode:'flat', _seasons:[], child_meal_rates:{}, child_free_max_age:5, child_mid_max_age:11, size_sqm:60, available_units:5, max_adults:2, max_children:2, max_child_age:12, image_url:'', _gallery:[] }; render(); }
  else if (act==='admin-edit-room') { const h=state.hotels.find((x)=>x.id===state.managingRoomsHotelId), r=h.rooms.find((rm)=>rm.id===id); state.editingRoom={ ...r, _rateMode:r.weekly_rates?.mode||'flat', _seasons:Array.isArray(r.seasonal_rates)?JSON.parse(JSON.stringify(r.seasonal_rates)):[], _gallery:getGallery(r).map((u)=>({url:u})) }; render(); }
  else if (act==='add-season') { syncSeasonsFromDOM(); state.editingRoom._seasons.push({ id:'s-'+Date.now(), name:'', from:'2026-12-31', to:'2026-12-31', mode:'flat', ro:0, bb:0, hb:0, fb:0, w_ro:0, w_bb:0, w_hb:0, w_fb:0 }); const b=document.getElementById('rf-seasons-box'); if(b){b.innerHTML=renderSeasonsList(state.editingRoom._seasons); window.bindAdminForms();} }
  else if (act==='remove-season') { syncSeasonsFromDOM(); state.editingRoom._seasons.splice(Number(btn.dataset.idx),1); const b=document.getElementById('rf-seasons-box'); if(b){b.innerHTML=renderSeasonsList(state.editingRoom._seasons); window.bindAdminForms();} }
  else if (act==='remove-room-img') { state.editingRoom._gallery.splice(Number(btn.dataset.idx),1); document.getElementById('rf-gallery-preview').innerHTML=renderGalleryGrid(state.editingRoom._gallery,'remove-room-img'); }
  else if (act==='admin-cancel-room') { state.editingRoom=null; render(); }
  else if (act==='admin-delete-room') { const { error } = await sb.from('rooms').delete().eq('id',id); if(error)return showToast('خطأ: '+error.message); await loadCloudData(); showToast('تم الحذف'); }
  else if (act==='admin-confirm-req') { const c=val==='1'; await sb.from('booking_requests').update({is_confirmed:c,status_ar:c?'مؤكد':'قيد المتابعة',status_en:c?'Confirmed':'Pending'}).eq('id',id); await loadCloudData(); }
  else if (act==='admin-delete-req') { await sb.from('booking_requests').delete().eq('id',id); await loadCloudData(); showToast('تم الحذف'); }
};
