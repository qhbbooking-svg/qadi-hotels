const SUPABASE_URL = 'https://sztddssribrmwkytjrrx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_kqh6ZR7X7LixqazUrk2HIQ_UqeTkpjg';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

const MEAL_PLANS = [
  { id:'ro', ar:'بدون وجبات', en:'Room Only' },
  { id:'bb', ar:'إفطار', en:'Breakfast' },
  { id:'hb', ar:'وجبتين', en:'Half Board' },
  { id:'fb', ar:'3 وجبات', en:'Full Board' }
];
const DAYS_ORDER = [
  { dow:6, ar:'السبت', en:'Sat' }, { dow:0, ar:'الأحد', en:'Sun' }, { dow:1, ar:'الإثنين', en:'Mon' },
  { dow:2, ar:'الثلاثاء', en:'Tue' }, { dow:3, ar:'الأربعاء', en:'Wed' }, { dow:4, ar:'الخميس', en:'Thu' }, { dow:5, ar:'الجمعة', en:'Fri' }
];
const RATE_MODES = [
  { id:'flat', label:'نفس السعر طوال الأسبوع' },
  { id:'sat_wed', label:'السبت–الأربعاء سعر | الخميس والجمعة سعر' },
  { id:'sat_tue_wed', label:'السبت–الثلاثاء | الأربعاء | الخميس والجمعة' },
  { id:'sat_thu', label:'السبت–الخميس سعر | الجمعة فقط سعر' },
  { id:'custom', label:'تخصيص كل يوم على حدة' }
];
const BAHRAIN_AREAS = [
  { ar:'خليج البحرين', en:'Bahrain Bay', vibe:['city','family'] }, { ar:'السيف', en:'Seef', vibe:['city','family'] },
  { ar:'جزر أمواج', en:'Amwaj Islands', vibe:['beach','family'] }, { ar:'ديار المحرق', en:'Diyar Al Muharraq', vibe:['beach','family'] },
  { ar:'العرين', en:'Al Areen', vibe:['beach','family'] }, { ar:'الزلاق', en:'Zallaq', vibe:['beach','family'] },
  { ar:'جزر حوار', en:'Hawar Islands', vibe:['beach','family'] }, { ar:'درة البحرين', en:'Durrat Al Bahrain', vibe:['beach','family'] },
  { ar:'المنامة', en:'Manama', vibe:['city'] }, { ar:'الجفير', en:'Juffair', vibe:['city'] },
  { ar:'العدلية', en:'Adliya', vibe:['city'] }, { ar:'الحد', en:'Hidd', vibe:['city','family'] },
  { ar:'الرفاع', en:'Riffa', vibe:['city','family'] }, { ar:'سترة', en:'Sitra', vibe:['beach'] }
];

const state = {
  lang:'ar', tab:'explore', typeFilter:'all', areaFilter:'all', vibeFilter:'all', reqFilter:'all', query:'',
  dates:{ checkIn:'2026-12-16', checkOut:'2026-12-18' }, adults:2, children:0, childAges:[], extraBeds:0,
  favorites:JSON.parse(localStorage.getItem('qadi_favs')||'[]'), myRefs:JSON.parse(localStorage.getItem('qadi_refs')||'[]'),
  hotels:[], promotions:[], promoIndex:0, requests:[],
  settings:{ whatsapp_bookings:'97339001234', whatsapp_inquiries:'97339005678' },
  selectedHotelId:null, heroImageIndex:0, selectedRoomId:null, boardType:'bb',
  showCriteriaModal:false, lightboxPhotos:null, lightboxIndex:0,
  currentUser:null, profile:null, allProfiles:[], pendingRoles:[], adminAuthMode:'login', adminTab:'hotels',
  editingHotel:null, editingPromo:null, managingRoomsHotelId:null, editingRoom:null, toast:''
};
let promoTimer = null, touchStartX = 0;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
const t = (ar, en) => state.lang === 'ar' ? ar : en;
const fmt = (v) => { const n = Number(v) || 0; return n % 1 === 0 ? n.toFixed(0) : n.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''); };
const parseUTC = (s) => { const [y,m,d] = (s||'2026-12-16').split('-').map(Number); return new Date(Date.UTC(y,(m||1)-1,d||1)); };
const getNights = () => Math.max(1, Math.round((parseUTC(state.dates.checkOut) - parseUTC(state.dates.checkIn)) / 86400000));
const spanDays = (a, b) => Math.max(1, Math.round((parseUTC(b) - parseUTC(a)) / 86400000) + 1);
function syncAges(count, maxAge = 12) {
  while (state.childAges.length < count) state.childAges.push(Math.min(6, maxAge));
  if (state.childAges.length > count) state.childAges = state.childAges.slice(0, count);
  state.childAges = state.childAges.map((a) => Math.min(Number(a) || 0, maxAge));
}
const getGallery = (x) => (Array.isArray(x?.gallery_urls) && x.gallery_urls.length ? x.gallery_urls : (x?.image_url ? [x.image_url] : [])).filter(Boolean);
function showToast(msg) { state.toast = msg; render(); setTimeout(() => { state.toast = ''; render(); }, 5000); }

function getBaseCol(r, b) {
  if (b==='ro') return Number(r?.price_room_only)||0;
  if (b==='bb') return Number(r?.price_with_breakfast)||0;
  if (b==='hb') return Number(r?.price_half_board)||0;
  return Number(r?.price_full_board)||0;
}
function getDayRaw(r, dow, b) {
  const d = r?.weekly_rates?.days?.[String(dow)];
  if (!d) return getBaseCol(r, b);
  if (b==='ro') return Number(d.ro ?? d.only ?? r?.price_room_only)||0;
  if (b==='bb') return Number(d.bb ?? d.bf ?? r?.price_with_breakfast)||0;
  if (b==='hb') return Number(d.hb ?? r?.price_half_board)||0;
  return Number(d.fb ?? r?.price_full_board)||0;
}
function getSeasonRateForDow(s, dow, b) {
  const m = s.mode || 'flat', d = s.days?.[String(dow)];
  if (d) return Number(d[b]) || 0;
  if (m === 'wknd' && (dow === 4 || dow === 5)) return Number(s['w_' + b] || s[b] || 0);
  return Number(s[b] || 0);
}
function getEffectiveNightRate(r, dateStr, dow, b, adultsCount) {
  const isPerPerson = r?.meal_pricing_mode === 'person';
  const seasons = (r?.seasonal_rates || []).filter((s) => s.from && s.to && dateStr >= s.from && dateStr <= s.to);
  let raw = 0, roVal = 0, source = '';
  if (seasons.length > 0) {
    seasons.sort((a, b2) => spanDays(a.from, a.to) - spanDays(b2.from, b2.to));
    const s = seasons[0];
    raw = getSeasonRateForDow(s, dow, b); roVal = getSeasonRateForDow(s, dow, 'ro');
    if (raw > 0) source = s.name || '';
  }
  if (raw === 0) { raw = getDayRaw(r, dow, b); roVal = getDayRaw(r, dow, 'ro'); source = ''; }
  if (raw === 0) return { rate: 0, source };
  if (isPerPerson && b !== 'ro') return { rate: roVal + (raw * adultsCount), source };
  return { rate: raw, source };
}

function getAvailBoards(h) {
  const set = new Set();
  (h?.rooms || []).forEach((r) => MEAL_PLANS.forEach((mp) => {
    if (DAYS_ORDER.some((x) => getDayRaw(r, x.dow, mp.id) > 0) || (r.seasonal_rates || []).some((s) => Number(s[mp.id]) > 0 || Object.values(s.days || {}).some((dv) => Number(dv?.[mp.id]) > 0))) set.add(mp.id);
  }));
  const list = MEAL_PLANS.filter((mp) => set.has(mp.id));
  return list.length ? list : [MEAL_PLANS[0], MEAL_PLANS[1]];
}
function getRoomMinMax(r, b) {
  const vals = DAYS_ORDER.map((x) => {
    const raw = getDayRaw(r, x.dow, b), ro = getDayRaw(r, x.dow, 'ro');
    if (raw === 0) return 0;
    return (r?.meal_pricing_mode === 'person' && b !== 'ro') ? (ro + raw * state.adults) : raw;
  }).filter((p) => p > 0);
  return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : { min: 0, max: 0 };
}
function getLowestPrice(h) {
  const vals = [];
  (h.rooms || []).forEach((r) => MEAL_PLANS.forEach((mp) => { const mm = getRoomMinMax(r, mp.id); if (mm.min > 0) vals.push(mm.min); }));
  return vals.length ? Math.min(...vals) : 0;
}
function getChildMealRate(r, b) {
  if (b === 'ro') return { mid: 0, older: 0 };
  const cm = r?.child_meal_rates?.[b];
  if (cm) return { mid: Number(cm.mid) || 0, older: Number(cm.older) || 0 };
  if (b === 'bb') return { mid: Number(r?.child_mid_breakfast_price) || 0, older: Number(r?.child_older_breakfast_price) || 0 };
  return { mid: 0, older: 0 };
}

function checkRoomEligibility(r) {
  if (!r) return { ok:false, reason:'' };
  const maxA = Number(r.max_adults ?? 2), maxC = Number(r.max_children ?? 0), maxAge = Number(r.max_child_age ?? 12);
  if (state.adults > maxA) return { ok:false, reason:t(`الحد الأقصى لهذه الغرفة ${maxA} بالغين`, `Max ${maxA} adults for this room`) };
  if (state.children > maxC) return { ok:false, reason:maxC===0 ? t('هذه الغرفة لا تقبل أطفالاً', 'No children allowed in this room') : t(`الحد الأقصى للغرفة ${maxC} أطفال فقط`, `Max ${maxC} children for this room`) };
  syncAges(state.children, maxAge);
  return { ok:true, reason:'' };
}

function calculatePrice(r, h) {
  const nights = getNights(), incFee = h ? (h.includes_stay_fee !== false) : true;
  const feeNight = incFee ? 0 : (Number(h?.stay_fee_per_night ?? 3.3) || 3.3), stayFeeTotal = feeNight * nights;
  let boatTotal = 0;
  const maxAge = Number(r?.max_child_age ?? 12);
  if (h?.has_boat_transfer) {
    boatTotal += state.adults * (Number(h.boat_adult_price) || 0);
    if (state.children > 0) {
      syncAges(state.children, maxAge);
      state.childAges.forEach((age) => { if (age > Number(h.boat_free_max_age ?? 5)) boatTotal += Number(h.boat_child_price) || 0; });
    }
  }
  if (!r) return { hasPrice:false, nights, roomTotal:0, nightLines:[], includesStayFee:incFee, stayFeePerNight:feeNight, stayFeeTotal, extraBedTotal:0, boatTotal, total:0, childBreakdown:[] };

  const start = parseUTC(state.dates.checkIn); let roomTotal = 0; const nightLines = [];
  for (let i = 0; i < nights; i++) {
    const dt = new Date(start.getTime() + i * 86400000), dow = dt.getUTCDay(), ds = dt.toISOString().slice(0,10);
    const dm = DAYS_ORDER.find((x) => x.dow === dow) || DAYS_ORDER[0], res = getEffectiveNightRate(r, ds, dow, state.boardType, state.adults);
    roomTotal += res.rate; nightLines.push({ ar: dm.ar, en: dm.en, rate: res.rate, source: res.source });
  }
  const freeAge = Number(r.child_free_max_age ?? 5), midAge = Number(r.child_mid_max_age ?? maxAge), { mid, older } = getChildMealRate(r, state.boardType);
  let childNightly = 0; const childBreakdown = [];
  if (state.boardType !== 'ro' && state.children > 0) {
    syncAges(state.children, maxAge);
    state.childAges.forEach((age, i) => { const fee = age <= freeAge ? 0 : (age <= midAge ? mid : older); childNightly += fee; childBreakdown.push({ index:i+1, age, fee }); });
  }
  const extraBedTotal = (Number(r.extra_bed_price) || 0) * state.extraBeds * nights;
  const total = roomTotal > 0 ? (roomTotal + (childNightly * nights) + extraBedTotal + stayFeeTotal + boatTotal) : 0;
  return { hasPrice:roomTotal>0, nights, roomTotal, nightLines, includesStayFee:incFee, stayFeePerNight:feeNight, stayFeeTotal, extraBedTotal, boatTotal, total, childBreakdown };
}

function getAllAreas() {
  const map = new Map(); BAHRAIN_AREAS.forEach((a) => map.set(a.ar, { ...a }));
  state.hotels.forEach((h) => { if (h.area_ar && !map.has(h.area_ar)) map.set(h.area_ar, { ar:h.area_ar, en:h.area_en||h.area_ar, vibe:['city','family'] }); });
  return Array.from(map.values());
}

async function loadCloudData() {
  try {
    const { data: sd } = await sb.auth.getSession();
    state.currentUser = sd?.session?.user || null;
    if (state.currentUser) {
      const { data: prof } = await sb.from('profiles').select('*').eq('id', state.currentUser.id).maybeSingle();
      state.profile = prof || { id: state.currentUser.id, email: state.currentUser.email, role: 'customer', is_approved: true };
      if (state.profile.role === 'super_admin' && state.profile.is_approved) {
        const { data: allP } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
        if (allP) state.allProfiles = allP;
        const { data: pend } = await sb.from('pending_roles').select('*');
        if (pend) state.pendingRoles = pend;
      }
    } else { state.profile = null; state.allProfiles = []; state.pendingRoles = []; }

    const { data: hd } = await sb.from('hotels').select('*, rooms(*)').order('created_at', { ascending: false });
    if (hd) state.hotels = hd;
    const { data: pd } = await sb.from('promotions').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false });
    if (pd) state.promotions = pd;
    const { data: st } = await sb.from('app_settings').select('*').eq('id', 1).maybeSingle();
    if (st) state.settings = st;
    const { data: rq } = await sb.from('booking_requests').select('*').order('created_at', { ascending: false });
    if (rq) state.requests = rq;
  } catch (e) { console.error(e); }
  render();
}

function openWA(text, inq = false) {
  window.open(`https://wa.me/${inq ? state.settings.whatsapp_inquiries : state.settings.whatsapp_bookings}?text=${encodeURIComponent(text)}`, '_blank');
}

function renderPromoBannerInner() {
  const list = state.promotions.filter((p) => p.is_active && p.image_url);
  if (!list.length) return '';
  const idx = state.promoIndex % list.length, p = list[idx], title = t(p.title_ar, p.title_en), sub = t(p.subtitle_ar, p.subtitle_en), badge = t(p.badge_ar, p.badge_en), hasTxt = Boolean(title || sub);
  return `<div class="relative rounded-2xl overflow-hidden border border-outlineVariant bg-surfaceLow shadow-sm h-40">
    <button data-action="tap-promo" data-id="${esc(p.id)}" class="w-full h-full block text-start relative"><img src="${esc(p.image_url)}" class="w-full h-full object-cover">${hasTxt?'<div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"></div>':''}${badge?`<span class="absolute top-2.5 right-2.5 rounded-full bg-accent text-white px-2.5 py-0.5 text-[11px] font-bold">${esc(badge)}</span>`:''}${hasTxt?`<div class="absolute bottom-3 inset-x-3 text-white">${title?`<div class="font-bold text-sm">${esc(title)}</div>`:''}${sub?`<div class="text-[11px] opacity-90 mt-0.5">${esc(sub)}</div>`:''}</div>`:''}</button>
    ${list.length>1?`<div class="absolute bottom-2.5 left-3 flex gap-1.5 z-10">${list.map((_,i)=>`<button data-action="pick-promo" data-idx="${i}" class="h-1.5 rounded-full ${i===idx?'w-5 bg-white':'w-1.5 bg-white/50'}"></button>`).join('')}</div>`:''}
  </div>`;
}

function startPromoAutoRotate() {
  if (promoTimer) clearInterval(promoTimer);
  const list = state.promotions.filter((p) => p.is_active && p.image_url);
  if (list.length <= 1 || state.tab !== 'explore' || state.selectedHotelId) return;
  promoTimer = setInterval(() => { const b = document.getElementById('promo-banner'); if (!b) return; state.promoIndex = (state.promoIndex + 1) % list.length; b.innerHTML = renderPromoBannerInner(); }, 4500);
}

function renderHeader() {
  return `<header class="sticky top-0 z-30 bg-surfaceLowest border-b border-outlineVariant px-4 py-3 flex items-center justify-between gap-2">
    <div class="flex items-center gap-2.5"><img src="./logo.png" onerror="this.style.display='none'" class="w-10 h-10 rounded-xl border border-outlineVariant object-contain bg-white p-0.5 shrink-0"><div><div class="flex items-baseline gap-1"><span class="font-numeric font-bold text-lg text-primary">Qadi Hotels</span><span class="font-numeric text-xs font-semibold text-tertiary">Booking</span></div><div class="text-xs text-onSurfaceVariant">${t('فنادق ومنتجعات البحرين','Bahrain Hotels & Resorts')}</div></div></div>
    <div class="flex items-center gap-2"><button data-action="set-tab" data-val="admin" aria-label="الإدارة" class="w-9 h-9 rounded-full bg-surfaceLow border border-outlineVariant text-primary flex items-center justify-center"><span class="material-symbols-outlined text-[20px]">admin_panel_settings</span></button><button data-action="toggle-lang" class="rounded-full bg-surfaceLow border border-outlineVariant text-primary px-3 py-1 font-numeric text-xs font-bold">${state.lang==='ar'?'EN':'AR'}</button></div>
  </header>`;
}

function renderExplore() {
  const allAreas = getAllAreas(), promoHtml = renderPromoBannerInner();
  const filtered = state.hotels.filter((h) => h.is_active && (state.typeFilter==='all'||h.type===state.typeFilter) && (state.areaFilter==='all'||h.area_ar===state.areaFilter) && (!state.query.trim()||`${h.name_ar} ${h.name_en} ${h.area_ar} ${h.area_en}`.toLowerCase().includes(state.query.trim().toLowerCase())));
  return `<main class="px-4 pt-4 flex flex-col gap-4">
    ${promoHtml?`<section><div class="text-xs font-bold text-primary mb-1.5 inline-flex items-center gap-1"><span class="material-symbols-outlined text-[16px] text-accent">campaign</span>${t('العروض والفعاليات','Offers & Events')}</div><div id="promo-banner">${promoHtml}</div></section>`:''}
    <div><h1 class="text-2xl font-bold">${t('إقامتك في البحرين تبدأ من هنا','Your stay in Bahrain starts here')}</h1><p class="text-sm text-onSurfaceVariant mt-1">${t('فنادق ومنتجعات مختارة بأسعار شاملة الضريبة وحجز مباشر.','Curated Bahrain stays with direct booking.')}</p></div>
    <div class="flex items-center gap-2 rounded-full bg-surfaceLowest border border-outlineVariant px-4 py-2 shadow-sm"><input id="search-box" type="search" value="${esc(state.query)}" placeholder="${t('ابحث عن فندق، منتجع، أو منطقة...','Search hotel, resort, or area...')}" class="w-full border-0 bg-transparent p-0 text-sm focus:ring-0"><span class="w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[18px]">search</span></span></div>
    <div class="grid grid-cols-2 gap-2">
      <button data-action="open-criteria" class="flex items-center justify-between rounded-xl bg-surfaceLowest border border-outlineVariant px-3 py-2 text-start"><div class="flex items-center gap-2"><span class="material-symbols-outlined text-primary text-[20px]">calendar_month</span><div><div class="text-[11px] text-onSurfaceVariant">${t('التواريخ','Dates')}</div><div class="font-numeric text-xs font-semibold">${esc(state.dates.checkIn.slice(5))} → ${esc(state.dates.checkOut.slice(5))}</div></div></div><span class="material-symbols-outlined text-[18px] text-onSurfaceVariant">expand_more</span></button>
      <button data-action="open-criteria" class="flex items-center justify-between rounded-xl bg-surfaceLowest border border-outlineVariant px-3 py-2 text-start"><div class="flex items-center gap-2"><span class="material-symbols-outlined text-primary text-[20px]">group</span><div><div class="text-[11px] text-onSurfaceVariant">${t('الضيوف','Guests')}</div><div class="text-xs font-semibold">${state.adults} ${t('بالغين','Adults')} • ${state.children} ${t('أطفال','Kids')}</div></div></div><span class="material-symbols-outlined text-[18px] text-onSurfaceVariant">expand_more</span></button>
    </div>
    <div class="flex items-center gap-2">${['all','hotel','resort'].map((tp)=>`<button data-action="set-type" data-val="${tp}" class="rounded-full px-3.5 py-1.5 text-xs font-semibold ${state.typeFilter===tp?'bg-primary text-white':'bg-surfaceLowest border border-outlineVariant text-onSurfaceVariant'}">${tp==='all'?t('الكل','All'):tp==='hotel'?t('فنادق','Hotels'):t('منتجعات','Resorts')}</button>`).join('')}</div>
    <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"><button data-action="set-area" data-val="all" class="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${state.areaFilter==='all'?'bg-secondaryContainer text-onSecondaryContainer':'bg-surfaceLowest border border-outlineVariant'}">${t('كل المناطق','All Areas')}</button>${allAreas.map((a)=>`<button data-action="set-area" data-val="${esc(a.ar)}" class="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 ${state.areaFilter===a.ar?'bg-secondaryContainer text-onSecondaryContainer':'bg-surfaceLowest border border-outlineVariant'}"><span class="material-symbols-outlined text-[14px] text-primary">location_on</span>${esc(t(a.ar,a.en))}</button>`).join('')}</div>
    <div class="flex items-center justify-between"><h2 class="font-bold text-base">${t('مجموعة Qadi Hotels Booking','Qadi Hotels Collection')}</h2><span class="text-xs text-onSurfaceVariant">${filtered.length} ${t('منشآت','stays')}</span></div>
    <div class="grid grid-cols-1 gap-4">${filtered.length?filtered.map(renderHotelCard).join(''):`<div class="card text-center py-8 text-sm text-onSurfaceVariant">${t('لا توجد فنادق مضافة بعد أو مطابقة للبحث','No hotels found')}</div>`}</div>
    <button data-action="whatsapp-general" class="rounded-2xl bg-secondaryContainer text-onSecondaryContainer p-4 flex items-center justify-between text-start"><div class="flex items-center gap-3"><div class="w-11 h-11 rounded-full bg-whatsapp text-white flex items-center justify-center shrink-0"><span class="material-symbols-outlined">chat</span></div><div><div class="font-bold text-sm">${t('تواصل سريع عبر واتساب','Quick WhatsApp Concierge')}</div><div class="text-xs opacity-85">${t('فريق الحجز في البحرين يتابع طلبك مباشرة.','Our Bahrain team follows up directly.')}</div></div></div><span class="material-symbols-outlined">${state.lang==='ar'?'chevron_left':'chevron_right'}</span></button>
  </main>`;
}

function renderHotelCard(h) {
  const isFav = state.favorites.includes(h.id), photos = getGallery(h), minP = getLowestPrice(h), incFee = h.includes_stay_fee !== false, feeVal = Number(h.stay_fee_per_night ?? 3.3) || 3.3;
  return `<article class="rounded-2xl bg-surfaceLowest border border-outlineVariant overflow-hidden shadow-sm">
    <div class="relative h-48 bg-surfaceLow"><img src="${esc(photos[0]||'./logo.png')}" class="w-full h-full object-cover"><span class="absolute top-3 right-3 rounded-full bg-surfaceLowest text-primary px-3 py-1 text-xs font-semibold border border-outlineVariant shadow-sm">${esc(t(h.badge_ar||'فندق',h.badge_en||'Hotel'))}</span>${photos.length>1?`<span class="absolute bottom-3 right-3 rounded-full bg-black/60 text-white px-2.5 py-0.5 font-numeric text-[11px] font-semibold inline-flex items-center gap-1"><span class="material-symbols-outlined text-[14px]">photo_library</span> ${photos.length}</span>`:''}<button data-action="toggle-fav" data-id="${esc(h.id)}" class="absolute top-3 left-3 w-9 h-9 rounded-full bg-surfaceLowest border border-outlineVariant flex items-center justify-center shadow-sm ${isFav?'text-danger':'text-onSurface'}"><span class="material-symbols-outlined ${isFav?'filled-icon':''} text-[20px]">favorite</span></button></div>
    <div class="p-4 flex flex-col gap-2.5">
      <div class="flex items-start justify-between gap-2"><div><h3 class="font-bold text-base">${esc(t(h.name_ar,h.name_en))}</h3><p class="font-numeric text-xs text-onSurfaceVariant">${esc(t(h.name_en,h.name_ar))} • ${esc(t(h.area_ar,h.area_en))}</p></div><span class="rounded-full bg-tertiaryContainer text-onTertiaryContainer px-2.5 py-1 font-numeric text-xs font-bold shrink-0">${h.rating||4.8} ★</span></div>
      ${minP>0?`<div class="flex flex-col gap-0.5"><div class="flex items-baseline gap-1 text-xs"><span class="text-onSurfaceVariant">${t('تبدأ من','From')}</span><span class="font-numeric font-bold text-base text-primary">${fmt(minP)}</span><span class="font-bold text-primary">${t('د.ب','BHD')}</span><span class="text-onSurfaceVariant">/ ${t('ليلة','night')}</span></div><span class="text-[11px] ${incFee?'text-success':'text-tertiary'} font-medium">${incFee?t('شامل الضريبة ورسوم الإقامة','Incl. tax & stay fee'):t(`شامل الضريبة • + ${fmt(feeVal)} د.ب/ليلة رسوم إقامة`,`Incl. tax • + ${fmt(feeVal)} BHD/night stay fee`)}</span>${h.has_boat_transfer?`<span class="text-[11px] text-danger font-semibold">${t('غير شامل مواصلات القارب للجزيرة','Excludes island boat transfer')}</span>`:''}</div>`:''}
      <button data-action="open-hotel" data-id="${esc(h.id)}" class="w-full rounded-full bg-primary text-white py-2.5 text-sm font-semibold mt-1">${t('التفاصيل والحجز','Details & Book')}</button>
    </div>
  </article>`;
}

function renderHotelDetails() {
  const h = state.hotels.find((x) => x.id === state.selectedHotelId);
  if (!h) { state.selectedHotelId = null; return renderExplore(); }
  const photos = getGallery(h), heroIdx = Math.min(state.heroImageIndex, Math.max(0, photos.length - 1)), rooms = h.rooms || [], availBoards = getAvailBoards(h);
  if (!availBoards.some((b) => b.id === state.boardType)) state.boardType = availBoards[0].id;
  if (!state.selectedRoomId && rooms.length > 0) state.selectedRoomId = rooms[0].id;
  const activeRoom = rooms.find((r) => r.id === state.selectedRoomId) || rooms[0];
  const maxAge = Number(activeRoom?.max_child_age ?? 12);
  syncAges(state.children, maxAge);
  const elig = checkRoomEligibility(activeRoom), calc = calculatePrice(activeRoom, h);

  return `<main class="px-4 pt-4 flex flex-col gap-4">
    <div class="flex items-center justify-between"><button data-action="close-hotel" class="inline-flex items-center gap-1 rounded-full bg-surfaceLowest border border-outlineVariant px-3 py-1.5 text-xs font-semibold"><span class="material-symbols-outlined text-[18px]">${state.lang==='ar'?'arrow_forward':'arrow_back'}</span>${t('رجوع','Back')}</button><button data-action="toggle-fav" data-id="${esc(h.id)}" class="w-9 h-9 rounded-full bg-surfaceLowest border border-outlineVariant flex items-center justify-center ${state.favorites.includes(h.id)?'text-danger':''}"><span class="material-symbols-outlined ${state.favorites.includes(h.id)?'filled-icon':''} text-[20px]">favorite</span></button></div>
    <div class="flex flex-col gap-2"><div class="relative"><img data-action="open-hotel-lightbox" data-idx="${heroIdx}" src="${esc(photos[heroIdx]||'./logo.png')}" class="w-full h-56 object-cover rounded-2xl border border-outlineVariant cursor-pointer">${photos.length>1?`<span class="absolute bottom-3 left-3 rounded-full bg-black/65 text-white px-2.5 py-0.5 font-numeric text-xs font-semibold">${heroIdx+1} / ${photos.length}</span>`:''}</div>${photos.length>1?`<div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">${photos.map((u,i)=>`<button data-action="pick-hero" data-idx="${i}" class="shrink-0 w-20 h-14 rounded-xl overflow-hidden border-2 ${i===heroIdx?'border-primary':'border-outlineVariant opacity-70'}"><img src="${esc(u)}" class="w-full h-full object-cover"></button>`).join('')}</div>`:''}</div>
    <div>
      <div class="flex items-start justify-between gap-2"><h1 class="text-xl font-bold">${esc(t(h.name_ar,h.name_en))}</h1><span class="rounded-full bg-tertiaryContainer text-onTertiaryContainer px-2.5 py-1 font-numeric text-xs font-bold">${h.rating||4.8} ★</span></div>
      <p class="font-numeric text-xs text-onSurfaceVariant mt-1">${esc(t(h.area_ar,h.area_en))} • ${esc(h.name_en)}</p>
      <div class="flex flex-wrap gap-1.5 mt-2">
        <span class="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${calc.includesStayFee?'bg-secondaryContainer text-success':'bg-tertiaryContainer text-onTertiaryContainer'}">${calc.includesStayFee?t('شامل الضريبة ورسوم الإقامة','Incl. tax & stay fee'):t(`شامل الضريبة • + ${fmt(calc.stayFeePerNight)} د.ب/ليلة رسوم إقامة`,`Incl. tax • + ${fmt(calc.stayFeePerNight)} BHD/night stay fee`)}</span>
        ${h.has_boat_transfer?`<span class="inline-flex items-center gap-1 rounded-full bg-red-50 border border-danger text-danger px-3 py-1 text-xs font-bold"><span class="material-symbols-outlined text-[15px]">directions_boat</span>${t(`غير شامل القارب: ${fmt(h.boat_adult_price)} د.ب للبالغ • ${fmt(h.boat_child_price)} د.ب للطفل (مجاناً حتى ${h.boat_free_max_age}س)`,`Boat extra: ${fmt(h.boat_adult_price)} BHD adult • ${fmt(h.boat_child_price)} BHD child`)}</span>`:''}
      </div>
      <p class="text-sm text-onSurfaceVariant mt-2 leading-relaxed">${esc(t(h.description_ar,h.description_en))}</p>
      ${h.map_url?`<a href="${esc(h.map_url)}" target="_blank" rel="noopener" class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-surfaceLow border border-outlineVariant text-primary px-3.5 py-1.5 text-xs font-semibold"><span class="material-symbols-outlined text-[16px]">location_on</span>${t('عرض الموقع على الخريطة','View on Map')}</a>`:''}
    </div>
    <div class="grid gap-1 p-1 rounded-full bg-surfaceHigh border border-outlineVariant" style="grid-template-columns:repeat(${availBoards.length},minmax(0,1fr));">${availBoards.map((mp)=>`<button data-action="set-board" data-val="${mp.id}" class="rounded-full py-1.5 text-xs font-semibold ${state.boardType===mp.id?'bg-surfaceLowest text-primary shadow-sm':'text-onSurfaceVariant'}">${t(mp.ar,mp.en)}</button>`).join('')}</div>
    <div class="flex flex-col gap-3">
      <h2 class="font-bold text-base">${t('اختر الغرفة أو الجناح','Select Room or Suite')}</h2>
      ${rooms.length ? rooms.map((r) => {
        const sel = activeRoom && r.id === activeRoom.id, rPhotos = getGallery(r), mm = getRoomMinMax(r, state.boardType), rElig = checkRoomEligibility(r);
        const rMaxAge = Number(r.max_child_age ?? 12), freeAge = Number(r.child_free_max_age ?? 5), midAge = Number(r.child_mid_max_age ?? rMaxAge), { mid:midP, older:oldP } = getChildMealRate(r, state.boardType);
        const pLbl = mm.min===0 ? t('غير متوفر لهذه الخطة / عند الطلب','On request') : (mm.min===mm.max ? `${fmt(mm.min)} ${t('د.ب / ليلة','BHD/night')}` : `${fmt(mm.min)} - ${fmt(mm.max)} ${t('د.ب / ليلة','BHD/night')}`);
        return `<div class="rounded-2xl bg-surfaceLowest p-3.5 flex flex-col gap-2.5 border-2 ${sel?'border-primary':'border-outlineVariant'} ${!rElig.ok?'opacity-75':''}">${rPhotos.length?`<div class="flex gap-2 overflow-x-auto no-scrollbar">${rPhotos.map((u,ri)=>`<button data-action="open-room-lightbox" data-id="${esc(r.id)}" data-idx="${ri}" class="shrink-0 ${rPhotos.length===1?'w-full':'w-44'} h-32 rounded-xl overflow-hidden bg-surfaceLow"><img src="${esc(u)}" class="w-full h-full object-cover"></button>`).join('')}</div>`:''}<button data-action="select-room" data-id="${esc(r.id)}" class="flex items-center justify-between gap-3 text-start w-full"><div class="min-w-0 flex-1"><div class="font-bold text-sm truncate">${esc(t(r.name_ar,r.name_en))}</div><div class="text-xs text-onSurfaceVariant mt-0.5">${r.size_sqm} ${t('م²','m²')} • ${t('الحد:','Max:')} ${r.max_adults} ${t('بالغين','Adults')} • ${r.max_children} ${t('أطفال حتى','Kids up to')} ${rMaxAge} ${t('سنة','y')}</div>${!rElig.ok?`<div class="text-[11px] text-danger font-bold mt-1">${esc(rElig.reason)}</div>`:''}<div class="mt-1.5 flex flex-wrap gap-1.5 items-center"><span class="rounded-lg bg-secondaryContainer text-onSecondaryContainer px-2 py-0.5 font-numeric text-xs font-bold">${pLbl}</span>${r.meal_pricing_mode==='person'&&state.boardType!=='ro'?`<span class="text-[11px] text-primary">${t('شامل وجبة '+state.adults+' بالغين','Incl. '+state.adults+' adults meals')}</span>`:''}</div>${Number(r.extra_bed_price)>0?`<div class="text-[11px] text-onSurfaceVariant mt-0.5">${t('سرير إضافي:','Extra bed:')} ${fmt(r.extra_bed_price)} ${t('د.ب/ليلة','BHD/night')}</div>`:''}${state.boardType!=='ro'&&(midP>0||oldP>0)?`<div class="text-[11px] text-tertiary mt-0.5">${t('وجبات الأطفال:','Kids meals:')} ${t('مجاناً حتى','Free up to')} ${freeAge}${t('س','y')}${midP>0?` • ${freeAge+1}-${Math.min(midAge,rMaxAge)}${t('س:','y:')} ${fmt(midP)} ${t('د.ب','BHD')}`:''}${oldP>0&&midAge<rMaxAge?` • ${midAge+1}-${rMaxAge}${t('س:','y:')} ${fmt(oldP)} ${t('د.ب','BHD')}`:''}</div>`:''}</div><span class="material-symbols-outlined ${sel?'filled-icon text-primary':'text-outlineVariant'} shrink-0">${sel?'check_circle':'radio_button_unchecked'}</span></button></div>`;
      }).join('') : `<div class="text-xs text-onSurfaceVariant">${t('سيتم تحديد الغرفة عبر واتساب.','Room arranged via WhatsApp.')}</div>`}
    </div>
    <div class="card flex flex-col gap-3">
      <div class="flex justify-between items-center text-xs"><button data-action="open-criteria" class="text-primary font-semibold underline">${state.dates.checkIn} → ${state.dates.checkOut} (${calc.nights} ${t('ليالٍ','nights')})</button></div>
      <div class="grid grid-cols-2 gap-2">
        <div class="flex items-center justify-between rounded-xl bg-surfaceLow px-2.5 py-2 text-xs"><span class="font-semibold">${t('البالغون','Adults')}</span><div class="flex items-center gap-1.5"><button data-action="ad-dec" class="w-6 h-6 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">-</button><span class="font-numeric font-bold">${state.adults}</span><button data-action="ad-inc" class="w-6 h-6 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">+</button></div></div>
        <div class="flex items-center justify-between rounded-xl bg-surfaceLow px-2.5 py-2 text-xs"><span class="font-semibold">${t('الأطفال','Kids')}</span><div class="flex items-center gap-1.5"><button data-action="ch-dec" class="w-6 h-6 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">-</button><span class="font-numeric font-bold">${state.children}</span><button data-action="ch-inc" class="w-6 h-6 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">+</button></div></div>
      </div>
      ${Number(activeRoom?.extra_bed_price)>0?`<div class="flex items-center justify-between rounded-xl bg-surfaceLow px-3 py-2 text-xs"><span class="font-semibold">${t('سرير إضافي','Extra Bed')} (${fmt(activeRoom.extra_bed_price)} ${t('د.ب/ليلة','BHD/night')})</span><div class="flex items-center gap-2"><button data-action="bed-dec" class="w-7 h-7 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">-</button><span class="font-numeric font-bold">${state.extraBeds}</span><button data-action="bed-inc" class="w-7 h-7 rounded-full bg-surfaceLowest border border-outlineVariant font-bold">+</button></div></div>`:''}
      ${state.children>0?`<div class="rounded-xl bg-surfaceLow p-2.5 flex flex-col gap-2"><div class="text-[11px] font-bold text-onSurfaceVariant">${t(`أعمار الأطفال (حتى ${maxAge} سنة — الأكبر يُحسب كبالغ):`,`Children ages (up to ${maxAge}y — older counts as adult):`)}</div><div class="grid grid-cols-2 gap-2">${state.childAges.map((age,i)=>`<label class="text-xs flex items-center justify-between bg-surfaceLowest rounded-lg px-2 py-1 border border-outlineVariant"><span>${t('طفل','Child')} ${i+1}</span><select data-child-age-idx="${i}" class="child-age-sel border-0 bg-transparent p-0 text-xs font-numeric font-bold focus:ring-0">${Array.from({length:maxAge+1},(_,y)=>`<option value="${y}" ${y===age?'selected':''}>${y} ${t('سنة','y')}</option>`).join('')}</select></label>`).join('')}</div></div>`:''}
      ${!elig.ok?`<div class="rounded-xl bg-red-50 border border-danger text-danger p-3 text-xs font-bold">${esc(elig.reason)}</div>`:''}
      ${calc.hasPrice && elig.ok ? `<div class="rounded-xl bg-surfaceLow p-3 flex flex-col gap-1.5 text-xs">${calc.nightLines.map((nl,i)=>`<div class="flex justify-between"><span class="text-onSurfaceVariant">${t(`ليلة ${i+1} (${nl.ar})`,`Night ${i+1} (${nl.en})`)}${nl.source?` <span class="text-accent font-bold">• ${esc(nl.source)}</span>`:''}</span><span class="font-numeric font-semibold">${fmt(nl.rate)} ${t('د.ب','BHD')}</span></div>`).join('')}${calc.childBreakdown.map((c)=>`<div class="flex justify-between"><span class="text-onSurfaceVariant">${t('وجبات طفل','Child meal')} (${c.age} ${t('سنة','y')}) × ${calc.nights}</span><span class="font-numeric font-semibold ${c.fee===0?'text-success':''}">${c.fee===0?t('مجاناً','Free'):`${fmt(c.fee*calc.nights)} ${t('د.ب','BHD')}`}</span></div>`).join('')}${calc.extraBedTotal>0?`<div class="flex justify-between"><span class="text-onSurfaceVariant">${t('سرير إضافي','Extra bed')} (${state.extraBeds} × ${calc.nights})</span><span class="font-numeric font-semibold">${fmt(calc.extraBedTotal)} ${t('د.ب','BHD')}</span></div>`:''}<div class="flex justify-between"><span class="text-onSurfaceVariant">${t('رسوم الإقامة الفندقية','Hotel Stay Fee')}${!calc.includesStayFee?` (${calc.nights} × ${fmt(calc.stayFeePerNight)})`:''}</span><span class="font-numeric font-semibold ${calc.includesStayFee?'text-success':''}">${calc.includesStayFee?t('مشمولة ✓','Included ✓'):`${fmt(calc.stayFeeTotal)} ${t('د.ب','BHD')}`}</span></div>${h.has_boat_transfer?`<div class="flex justify-between"><span class="text-danger font-semibold">${t('مواصلات القارب للجزيرة (ذهاب وعودة)','Island Boat Transfer')}</span><span class="font-numeric font-bold text-danger">${fmt(calc.boatTotal)} ${t('د.ب','BHD')}</span></div>`:''}<div class="border-t border-outlineVariant pt-1.5 mt-0.5 flex justify-between text-sm font-bold text-primary"><span>${t('الإجمالي النهائي (شامل الضريبة)','Total (incl. tax & fees)')}</span><span class="font-numeric">${fmt(calc.total)} ${t('د.ب','BHD')}</span></div></div>`:''}
      <button data-action="submit-booking" ${!elig.ok&&rooms.length?'disabled':''} class="w-full rounded-full ${!elig.ok&&rooms.length?'bg-gray-300 text-gray-500':'bg-whatsapp text-white'} py-3.5 font-bold text-sm flex items-center justify-center gap-2"><span class="material-symbols-outlined text-[20px]">chat</span>${t('إرسال طلب الحجز عبر واتساب','Send Request via WhatsApp')}</button>
    </div>
  </main>`;
}

function renderAreas() {
  const allAreas = getAllAreas();
  return `<main class="px-4 pt-4 flex flex-col gap-4"><h1 class="text-2xl font-bold">${t('مناطق البحرين','Bahrain Areas')}</h1><div class="flex gap-2 overflow-x-auto no-scrollbar">${[['all','الكل','All'],['beach','شاطئية','Beach'],['city','وسط المدينة','City'],['family','عائلية','Family']].map(([k,ar,en])=>`<button data-action="set-vibe" data-val="${k}" class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${state.vibeFilter===k?'bg-primary text-white':'bg-surfaceLowest border border-outlineVariant'}">${t(ar,en)}</button>`).join('')}</div><div class="grid gap-3">${allAreas.filter((a)=>state.vibeFilter==='all'||(a.vibe||[]).includes(state.vibeFilter)).map((a)=>{const c=state.hotels.filter((h)=>h.is_active&&h.area_ar===a.ar).length;return `<button data-action="jump-area" data-val="${esc(a.ar)}" class="card flex items-center justify-between text-start"><div><div class="font-bold text-base">${esc(t(a.ar,a.en))}</div><div class="text-xs text-onSurfaceVariant font-numeric">${esc(a.en)}</div></div><span class="rounded-full bg-secondaryContainer text-onSecondaryContainer px-3 py-1 text-xs font-bold">${c} ${t('منشآت','stays')}</span></button>`;}).join('')}</div></main>`;
}

function renderFavorites() {
  const favs = state.hotels.filter((h) => state.favorites.includes(h.id));
  return `<main class="px-4 pt-4 flex flex-col gap-4"><h1 class="text-2xl font-bold">${t('المفضلة','Saved Stays')}</h1>${favs.length?favs.map(renderHotelCard).join(''):`<div class="card p-10 text-center text-sm text-onSurfaceVariant">${t('اضغط على القلب لحفظ فنادقك المفضلة.','Tap heart to save hotels.')}</div>`}</main>`;
}

function renderRequests() {
  const uid = state.currentUser?.id;
  const list = state.requests.filter((r) => (state.myRefs.includes(r.reference_code) || (uid && r.user_id === uid)) && (state.reqFilter==='all'||(state.reqFilter==='confirmed'?r.is_confirmed:!r.is_confirmed)));
  return `<main class="px-4 pt-4 flex flex-col gap-4">
    <div><h1 class="text-2xl font-bold">${t('طلباتي وحسابي','My Requests & Account')}</h1></div>
    <div class="card flex items-center justify-between gap-2">${state.currentUser?`<div class="min-w-0"><div class="text-xs font-bold text-success">${t('مسجل بحساب Gmail / البريد','Signed in')}</div><div class="text-xs text-onSurfaceVariant truncate">${esc(state.currentUser.email)}</div></div><button data-action="signout-all" class="rounded-full bg-surfaceLow border border-outlineVariant px-3 py-1.5 text-xs font-bold text-danger">${t('خروج','Logout')}</button>`:`<div><div class="font-bold text-sm">${t('تتصفح حالياً كزائر','Browsing as Guest')}</div><div class="text-xs text-onSurfaceVariant">${t('سجّل بـ Gmail لحفظ طلباتك دائماً','Sign in with Gmail to sync requests')}</div></div><button data-action="google-signin" class="rounded-full bg-primary text-white px-3.5 py-2 text-xs font-bold shrink-0">${t('دخول Gmail','Gmail Login')}</button>`}</div>
    <div class="flex gap-2">${[['all','الكل','All'],['pending','قيد المتابعة','Pending'],['confirmed','مؤكد','Confirmed']].map(([k,ar,en])=>`<button data-action="set-req-filter" data-val="${k}" class="rounded-full px-3.5 py-1.5 text-xs font-semibold ${state.reqFilter===k?'bg-primary text-white':'bg-surfaceLowest border border-outlineVariant'}">${t(ar,en)}</button>`).join('')}</div>
    ${list.length?list.map((r)=>`<article class="card flex flex-col gap-3"><div class="flex justify-between items-start gap-2"><div><h3 class="font-bold text-sm">${esc(t(r.hotel_name_ar,r.hotel_name_en))}</h3><div class="text-xs text-onSurfaceVariant">${esc(r.room_title)} • ${esc(r.board_type)}</div><div class="font-mono text-xs text-primary mt-0.5">${esc(r.reference_code)}</div></div><span class="rounded-full px-2.5 py-1 text-xs font-semibold ${r.is_confirmed?'bg-secondaryContainer text-success':'bg-tertiaryContainer text-onTertiaryContainer'}">${esc(t(r.status_ar,r.status_en))}</span></div><div class="text-xs bg-surfaceLow rounded-xl p-2.5 flex justify-between"><span class="font-numeric">${esc(r.date_range)}</span><span>${r.total_price>0?`${fmt(r.total_price)} ${t('د.ب','BHD')}`:`${r.adults} ${t('بالغين','Adults')}`}</span></div><button data-action="wa-followup" data-ref="${esc(r.reference_code)}" data-hotel="${esc(r.hotel_name_ar)}" class="w-full rounded-full bg-whatsapp text-white py-2 text-xs font-bold">${t('متابعة عبر واتساب','Follow up on WhatsApp')}</button></article>`).join(''):`<div class="card p-6 text-center text-sm text-onSurfaceVariant">${t('لا توجد طلبات مسجلة بعد.','No booking requests yet.')}</div>`}
    <div class="card flex flex-col gap-3"><h2 class="font-bold text-base">${t('تواصل مباشر مع فريق الحجز','Direct Office Contact')}</h2><div class="grid grid-cols-2 gap-2"><button data-action="whatsapp-general" class="rounded-full bg-whatsapp text-white py-2.5 text-xs font-bold">${t('واتساب الحجوزات 1','Bookings WA 1')}</button><button data-action="whatsapp-inquiry" class="rounded-full bg-surfaceLow border border-outlineVariant text-primary py-2.5 text-xs font-bold">${t('واتساب الاستفسار 2','Inquiry WA 2')}</button></div></div>
  </main>`;
}

function renderBottomNav() {
  const items = [['explore','explore',t('استكشف','Explore')],['areas','map',t('المناطق','Areas')],['favorites','favorite',t('المفضلة','Saved')],['requests','receipt_long',t('طلباتي','Requests')]];
  return `<nav class="fixed bottom-0 inset-x-0 z-40 max-w-md mx-auto bg-surfaceLowest border-t border-outlineVariant px-2 pt-2 nav-safe grid grid-cols-4">${items.map(([id,ic,lb])=>{const act=state.tab===id&&!state.selectedHotelId;return `<button data-action="set-tab" data-val="${id}" class="flex flex-col items-center gap-0.5 py-1 ${act?'text-primary':'text-onSurfaceVariant'}"><span class="material-symbols-outlined ${act?'filled-icon':''} text-[22px]">${ic}</span><span class="text-[11px] font-semibold">${lb}</span></button>`;}).join('')}</nav>`;
}

function renderCriteriaModal() {
  if (!state.showCriteriaModal) return '';
  return `<div class="fixed inset-0 z-50 max-w-md mx-auto bg-black/50 flex items-end"><div class="w-full rounded-t-3xl bg-surfaceLowest p-5 flex flex-col gap-4"><div class="flex justify-between items-center"><h2 class="font-bold text-base">${t('تحديد التواريخ والضيوف','Dates & Guests')}</h2><button data-action="close-criteria" class="text-sm text-onSurfaceVariant">${t('تم','Done')}</button></div><div class="grid grid-cols-2 gap-2"><label class="text-xs">${t('الدخول','Check-in')}<input id="crit-in" type="date" value="${state.dates.checkIn}" class="inp mt-1"></label><label class="text-xs">${t('الخروج','Check-out')}<input id="crit-out" type="date" value="${state.dates.checkOut}" class="inp mt-1"></label></div><div class="grid grid-cols-2 gap-2"><label class="text-xs">${t('البالغون','Adults')}<input id="crit-ad" type="number" min="1" max="12" value="${state.adults}" class="inp mt-1"></label><label class="text-xs">${t('الأطفال','Children')}<input id="crit-ch" type="number" min="0" max="8" value="${state.children}" class="inp mt-1"></label></div><button data-action="save-criteria" class="w-full rounded-full bg-primary text-white py-3 font-bold text-sm">${t('تطبيق','Apply')}</button></div></div>`;
}

function renderLightbox() {
  if (!state.lightboxPhotos?.length) return '';
  return `<div class="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4"><div class="flex justify-between text-white pt-2"><span class="font-numeric text-sm">${state.lightboxIndex+1} / ${state.lightboxPhotos.length}</span><button data-action="close-lightbox" class="w-9 h-9 rounded-full bg-white/15 text-white">✕</button></div><img src="${esc(state.lightboxPhotos[state.lightboxIndex])}" class="w-full max-h-[75vh] object-contain mx-auto"><div class="flex gap-2 overflow-x-auto no-scrollbar pb-4 justify-center">${state.lightboxPhotos.map((p,i)=>`<button data-action="lightbox-jump" data-idx="${i}" class="shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 ${i===state.lightboxIndex?'border-white':'border-transparent opacity-60'}"><img src="${esc(p)}" class="w-full h-full object-cover"></button>`).join('')}</div></div>`;
}

function render() {
  document.documentElement.dir = state.lang==='ar'?'rtl':'ltr'; document.documentElement.lang = state.lang;
  let mainHtml = '';
  if (state.selectedHotelId) mainHtml = renderHotelDetails();
  else if (state.tab==='explore') mainHtml = renderExplore();
  else if (state.tab==='areas') mainHtml = renderAreas();
  else if (state.tab==='favorites') mainHtml = renderFavorites();
  else if (state.tab==='requests') mainHtml = renderRequests();
  else if (state.tab==='admin') mainHtml = typeof window.renderAdminPortal === 'function' ? window.renderAdminPortal() : '<main class="p-6 text-center text-sm">جاري تحميل الإدارة...</main>';

  document.getElementById('app').innerHTML = `${renderHeader()}${mainHtml}${renderBottomNav()}${renderCriteriaModal()}${renderLightbox()}${state.toast?`<div class="fixed bottom-20 inset-x-4 max-w-md mx-auto z-50 rounded-2xl bg-primary text-white px-4 py-3 text-xs font-bold shadow-lg text-center">${esc(state.toast)}</div>`:''}`;

  const sbInput = document.getElementById('search-box');
  if (sbInput) sbInput.addEventListener('input', (e) => { state.query = e.target.value; render(); const el = document.getElementById('search-box'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
  const promoBox = document.getElementById('promo-banner');
  if (promoBox) {
    promoBox.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive:true });
    promoBox.addEventListener('touchend', (e) => {
      const ap = state.promotions.filter((p) => p.is_active && p.image_url); if (ap.length <= 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 40) { state.promoIndex = (state.promoIndex + (dx > 0 ? 1 : -1) + ap.length) % ap.length; promoBox.innerHTML = renderPromoBannerInner(); startPromoAutoRotate(); }
    }, { passive:true });
  }
  document.querySelectorAll('.child-age-sel').forEach((s) => s.addEventListener('change', (e) => { state.childAges[Number(e.target.dataset.childAgeIdx)] = Number(e.target.value); render(); }));
  if (typeof window.bindAdminForms === 'function') window.bindAdminForms();
  startPromoAutoRotate();
}

document.getElementById('app').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]'); if (!btn) return;
  const act = btn.dataset.action, val = btn.dataset.val, id = btn.dataset.id;
  if (act==='toggle-lang') { state.lang = state.lang==='ar'?'en':'ar'; render(); }
  else if (act==='set-tab') { state.tab=val; state.selectedHotelId=null; state.editingHotel=null; state.editingPromo=null; state.managingRoomsHotelId=null; render(); }
  else if (act==='set-type') { state.typeFilter=val; render(); }
  else if (act==='set-area') { state.areaFilter=val; render(); }
  else if (act==='set-vibe') { state.vibeFilter=val; render(); }
  else if (act==='set-req-filter') { state.reqFilter=val; render(); }
  else if (act==='jump-area') { state.areaFilter=val; state.tab='explore'; render(); }
  else if (act==='pick-promo') { state.promoIndex=Number(btn.dataset.idx)||0; const b=document.getElementById('promo-banner'); if(b)b.innerHTML=renderPromoBannerInner(); startPromoAutoRotate(); }
  else if (act==='tap-promo') { const p=state.promotions.find((x)=>x.id===id); if(p?.hotel_id&&state.hotels.some((h)=>h.id===p.hotel_id)){state.selectedHotelId=p.hotel_id;state.heroImageIndex=0;state.selectedRoomId=null;state.extraBeds=0;render();window.scrollTo(0,0);} else openWA(`استفسار عن العرض: ${p?.title_ar||p?.badge_ar||'عروض البحرين'}`); }
  else if (act==='open-hotel') { state.selectedHotelId=id; state.heroImageIndex=0; state.selectedRoomId=null; state.extraBeds=0; render(); window.scrollTo(0,0); }
  else if (act==='close-hotel') { state.selectedHotelId=null; render(); }
  else if (act==='pick-hero') { state.heroImageIndex=Number(btn.dataset.idx)||0; render(); }
  else if (act==='open-hotel-lightbox') { state.lightboxPhotos=getGallery(state.hotels.find((x)=>x.id===state.selectedHotelId)); state.lightboxIndex=Number(btn.dataset.idx)||0; render(); }
  else if (act==='open-room-lightbox') { const h=state.hotels.find((x)=>x.id===state.selectedHotelId); state.lightboxPhotos=getGallery((h?.rooms||[]).find((r)=>r.id===id)); state.lightboxIndex=Number(btn.dataset.idx)||0; render(); }
  else if (act==='lightbox-jump') { state.lightboxIndex=Number(btn.dataset.idx)||0; render(); }
  else if (act==='close-lightbox') { state.lightboxPhotos=null; render(); }
  else if (act==='select-room') { state.selectedRoomId=id; state.extraBeds=0; render(); }
  else if (act==='set-board') { state.boardType=val; render(); }
  else if (act==='ad-inc' || act==='ad-dec' || act==='ch-inc' || act==='ch-dec') {
    const h=state.hotels.find((x)=>x.id===state.selectedHotelId), r=(h?.rooms||[]).find((rm)=>rm.id===state.selectedRoomId)||(h?.rooms||[])[0];
    const maxA=Number(r?.max_adults??10), maxC=Number(r?.max_children??6), maxAge=Number(r?.max_child_age??12);
    if (act==='ad-inc' && state.adults < maxA) state.adults++;
    else if (act==='ad-dec' && state.adults > 1) state.adults--;
    else if (act==='ch-inc' && state.children < maxC) { state.children++; syncAges(state.children, maxAge); }
    else if (act==='ch-dec' && state.children > 0) { state.children--; syncAges(state.children, maxAge); }
    render();
  }
  else if (act==='bed-inc') { if(state.extraBeds<3){state.extraBeds++; render();} }
  else if (act==='bed-dec') { if(state.extraBeds>0){state.extraBeds--; render();} }
  else if (act==='open-criteria') { state.showCriteriaModal=true; render(); }
  else if (act==='close-criteria') { state.showCriteriaModal=false; render(); }
  else if (act==='save-criteria') {
    const ci = document.getElementById('crit-in').value;
    let co = document.getElementById('crit-out').value;
    if (co <= ci) { const dt = parseUTC(ci); dt.setUTCDate(dt.getUTCDate() + 1); co = dt.toISOString().slice(0,10); }
    state.dates.checkIn=ci; state.dates.checkOut=co; state.adults=Number(document.getElementById('crit-ad').value)||2; state.children=Number(document.getElementById('crit-ch').value)||0; syncAges(state.children, 12); state.showCriteriaModal=false; render();
  }
  else if (act==='toggle-fav') { state.favorites=state.favorites.includes(id)?state.favorites.filter((x)=>x!==id):[...state.favorites,id]; localStorage.setItem('qadi_favs',JSON.stringify(state.favorites)); render(); }
  else if (act==='google-signin') { await sb.auth.signInWithOAuth({ provider:'google', options:{ redirectTo: window.location.origin + window.location.pathname } }); }
  else if (act==='signout-all') { await sb.auth.signOut(); state.currentUser=null; state.profile=null; render(); }
  else if (act==='whatsapp-general') openWA('مرحباً فريق Qadi Hotels Booking، أرغب بالاستفسار عن الحجز.');
  else if (act==='whatsapp-inquiry') openWA('لدي استفسار عن فنادق البحرين.', true);
  else if (act==='wa-followup') openWA(`متابعة طلب الحجز ${btn.dataset.ref} - ${btn.dataset.hotel}`);
  else if (act==='submit-booking') {
    const h=state.hotels.find((x)=>x.id===state.selectedHotelId), r=(h.rooms||[]).find((x)=>x.id===state.selectedRoomId)||(h.rooms||[])[0];
    if (r && !checkRoomEligibility(r).ok) return showToast(checkRoomEligibility(r).reason);
    const calc=calculatePrice(r,h);
    const ref=`BH-2026-${Math.floor(100+Math.random()*899)}`, rTitle=r?r.name_ar:'غرفة قياسية', mp=MEAL_PLANS.find((m)=>m.id===state.boardType)||MEAL_PLANS[0];
    const dr=`${state.dates.checkIn} → ${state.dates.checkOut}`, agesTxt=state.children>0?state.childAges.map((a)=>`${a}س`).join('، '):'';
    const reqObj={ reference_code:ref, hotel_id:h.id, hotel_name_ar:h.name_ar, hotel_name_en:h.name_en, hotel_image_url:h.image_url||'', room_title:rTitle, board_type:mp.ar, date_range:dr, adults:state.adults, children:state.children, child_ages:agesTxt, extra_beds:state.extraBeds, user_id:state.currentUser?.id||null, total_price:calc.total||0, status_ar:'قيد المتابعة', status_en:'Pending', is_confirmed:false };
    state.myRefs.unshift(ref); localStorage.setItem('qadi_refs',JSON.stringify(state.myRefs)); state.requests.unshift(reqObj);
    await sb.from('booking_requests').insert(reqObj);
    const bedTxt = state.extraBeds>0?`\nسرير إضافي: ${state.extraBeds}`:'';
    const boatTxt = h.has_boat_transfer?`\nمواصلات القارب للجزيرة: ${fmt(calc.boatTotal)} د.ب`:'';
    const feeLine = calc.includesStayFee?'شامل الضريبة ورسوم الإقامة':`شامل الضريبة + رسوم الإقامة (${fmt(calc.stayFeeTotal)} د.ب)`;
    const priceLine = calc.hasPrice?`\nالإجمالي النهائي: ${fmt(calc.total)} د.ب (${calc.nights} ليالٍ - ${feeLine})`:'';
    openWA(`طلب حجز جديد من Qadi Hotels Booking\nالمرجع: ${ref}\nالفندق: ${h.name_ar}\nالغرفة: ${rTitle} (${mp.ar})\nالتواريخ: ${dr}\nالضيوف: ${state.adults} بالغين، ${state.children} أطفال${agesTxt?`\nأعمار الأطفال: ${agesTxt}`:''}${bedTxt}${boatTxt}${priceLine}`);
    showToast(`تم تجهيز الطلب ${ref}`);
  }
  else if (typeof window.handleAdminClick === 'function') await window.handleAdminClick(btn);
});

render();
loadCloudData();
