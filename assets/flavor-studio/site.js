const drinks = [
  { id:'matcha', image:'matcha', name:'มัทฉะลาเต้', lines:['มัทฉะ','ลาเต้'], note:'มัทฉะญี่ปุ่นหอมเข้ม เติมนมให้รสนุ่ม', price:55, mark:'MATCHA', label:'MATCHA LATTE', swatch:'#8da54a' },
  { id:'thai', image:'thai-tea', name:'ชาไทยเย็น', lines:['ชาไทย','เย็น'], note:'ชาไทยหอมเข้ม ชงกับนมแล้วเสิร์ฟเย็น', price:25, mark:'THAI TEA', label:'ICED THAI TEA', swatch:'#e98345' },
  { id:'berry', image:'strawberry', name:'สตรอว์เบอร์รีปั่น', lines:['สตรอว์เบอร์รี','ปั่น'], note:'สตรอว์เบอร์รีปั่น รสเปรี้ยวหวานสดชื่น', price:30, mark:'BERRY', label:'STRAWBERRY SMOOTHIE', swatch:'#d36b94' },
  { id:'orange', image:'orange-smoothie', name:'ส้มปั่น', lines:['ส้มปั่น'], note:'ส้มปั่นเย็นจัด รสเปรี้ยวหวาน', price:30, mark:'ORANGE', label:'ORANGE SMOOTHIE', swatch:'#edaf47' },
  { id:'coconut', image:'coconut', name:'มะพร้าวนมสดปั่น', lines:['มะพร้าว','นมสดปั่น'], note:'มะพร้าวหอมปั่นกับนมสด รสนุ่มละมุน', price:40, mark:'COCONUT', label:'COCONUT MILK SMOOTHIE', swatch:'#b1b289' },
  { id:'coffee', image:'coffee', name:'เอสเปรสโซ', lines:['เอสเปรสโซ'], note:'กาแฟสดรสเข้ม หอมกาแฟทุกคำ', price:45, mark:'COFFEE', label:'ESPRESSO', swatch:'#aa7057' }
];

const byId = id => document.getElementById(id);
const flavors = byId('flavors');
const art = byId('drink-art');
const cup = byId('cup');
const picture = byId('drink-image');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const pointerMotion = matchMedia('(hover: hover) and (pointer: fine)');
let active = 0;
let displayed = 0;
let requested = 0;
let cupAnimation;
const buttons = drinks.map((drink, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'flavor';
  button.setAttribute('aria-label', drink.name);
  button.setAttribute('aria-pressed', String(index === active));
  button.style.setProperty('--swatch', drink.swatch);
  const thumbnail = document.createElement('img');
  thumbnail.src = 'assets/drinks-hero/' + drink.image + '.webp';
  thumbnail.alt = '';
  thumbnail.decoding = 'async';
  button.append(thumbnail);
  button.addEventListener('click', () => select(index));
  flavors.append(button);
  return button;
});

async function select(index) {
  active = (index + drinks.length) % drinks.length;
  const next = active;
  const token = ++requested;
  const drink = drinks[next];
  const src = 'assets/drinks-hero/' + drink.image + '.webp';
  const pending = new Image();
  pending.src = src;
  try {
    await pending.decode();
  } catch {
    if (requested === token) active = displayed;
    return;
  }
  if (token !== requested) return;
  displayed = next;
  document.documentElement.dataset.flavor = drink.id;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--base').trim();
  buttons.forEach((button, position) => button.setAttribute('aria-pressed', String(position === next)));
  byId('drink-name').replaceChildren(...drink.lines.flatMap((line, position) => position ? [document.createElement('br'), line] : [line]));
  byId('drink-description').textContent = drink.note;
  byId('drink-price').textContent = '฿' + drink.price;
  byId('watermark').textContent = drink.mark;
  byId('art-label').textContent = drink.label;
  picture.src = src;
  picture.alt = drink.name;
  cupAnimation?.cancel();
  if (!motion.matches) {
    cupAnimation = cup.animate([
      { opacity:.35, translate:'1.3rem .7rem', scale:.95 },
      { opacity:1, translate:'0 0', scale:1 }
    ], { duration:480, easing:'cubic-bezier(.18,.72,.24,1)' });
  }
}
byId('prev').addEventListener('click', () => select(active - 1));
byId('next').addEventListener('click', () => select(active + 1));
document.querySelector('.selector').addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  select(active + (event.key === 'ArrowRight' ? 1 : -1));
});

let gesture;
art.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  gesture = { id:event.pointerId, x:event.clientX, y:event.clientY };
  art.setPointerCapture(event.pointerId);
});
art.addEventListener('pointerup', event => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  gesture = undefined;
  if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy)) select(active + (dx < 0 ? 1 : -1));
});
art.addEventListener('pointercancel', () => { gesture = undefined; });
art.addEventListener('pointermove', event => {
  if (!pointerMotion.matches || motion.matches || event.pointerType !== 'mouse') return;
  const box = art.getBoundingClientRect();
  art.style.setProperty('--x', ((event.clientX - box.left) / box.width - .5) * 36 + 'px');
  art.style.setProperty('--y', ((event.clientY - box.top) / box.height - .5) * 24 + 'px');
});
art.addEventListener('pointerleave', () => {
  art.style.removeProperty('--x');
  art.style.removeProperty('--y');
});

const menuGroups = [
  ['drinks', 'เครื่องดื่ม'], ['food', 'อาหาร'], ['snacks', 'ขนมและของทานเล่น'], ['all', 'ทั้งหมด']
];
const catalog = byId('catalog');
const filters = byId('filters');
const search = byId('menu-search');
const category = byId('menu-category');
const more = byId('menu-more');
const menuStatus = byId('menu-count');
const pageSize = 8;
let visibleCount = pageSize;
let group = 'drinks';
const groupItems = () => window.storeMenu.filter(item => group === 'all' || item.group === group);
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

function renderMenu(offset = 0) {
  const query = normalize(search.value);
  const items = groupItems().filter(item =>
    (!category.value || item.category === category.value) &&
    normalize(item.name + ' ' + item.category).includes(query)
  );
  const shown = Math.min(items.length, visibleCount);
  const cards = items.slice(offset, shown).map(item => {
    const card = document.createElement('li');
    const picture = document.createElement('img');
    picture.src = item.image;
    picture.loading = 'lazy';
    picture.decoding = 'async';
    picture.alt = '';
    const details = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = item.name;
    const price = document.createElement('span');
    price.className = 'amount';
    price.textContent = '฿' + item.price;
    details.append(name, price);
    if (item.id === 'century-egg') {
      const credit = document.createElement('a');
      credit.className = 'photo-credit';
      credit.href = 'https://commons.wikimedia.org/wiki/File:Century_egg.jpg';
      credit.textContent = 'ภาพประกอบ · Laughlin Elkind (CC BY 2.0)';
      const license = document.createElement('a');
      license.href = 'https://creativecommons.org/licenses/by/2.0/';
      license.textContent = 'สัญญาอนุญาต';
      const credits = document.createElement('small');
      credits.append(credit, ' · ', license);
      details.append(credits);
    }
    card.append(picture, details);
    return card;
  });
  if (offset) catalog.append(...cards);
  else catalog.replaceChildren(...cards);
  const remaining = items.length - shown;
  more.hidden = remaining <= 0;
  more.textContent = 'ดูเมนูเพิ่ม (' + remaining + ')';
  menuStatus.classList.toggle('has-results', items.length > 0);
  menuStatus.textContent = items.length ? 'แสดง ' + shown + ' จาก ' + items.length + ' รายการ' : 'ไม่พบเมนูที่ค้นหา';

}

function showGroup(nextGroup) {
  group = nextGroup;
  visibleCount = pageSize;
  for (const button of filters.children) {
    button.setAttribute('aria-pressed', String(button.dataset.group === group));
  }
  const names = new Set(groupItems().map(item => item.category));
  category.replaceChildren(new Option('ทุกหมวดย่อย', ''), ...Array.from(names, name => new Option(name, name)));
  renderMenu();
}

for (const [id, label] of menuGroups) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pill outline';
  button.dataset.group = id;
  button.textContent = label;
  button.addEventListener('click', () => showGroup(id));
  filters.append(button);
}
function resetMenuPage() {
  visibleCount = pageSize;
  renderMenu();
}
search.addEventListener('input', resetMenuPage);
category.addEventListener('change', resetMenuPage);
more.addEventListener('click', () => {
  const firstNewCard = visibleCount;
  visibleCount += pageSize;
  renderMenu(firstNewCard);
  const card = catalog.children[firstNewCard];
  if (card) {
    card.tabIndex = -1;
    card.focus();
  }
});
showGroup(group);
