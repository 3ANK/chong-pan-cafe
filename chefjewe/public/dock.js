(() => {
  const gate = document.querySelector('#gate');
  if (!gate) return;
  const book = document.querySelector('#book');
  const rail = book.querySelector('.app-sidebar');
  const icons = [
    'M3 3h7v8H3z M14 3h7v5h-7z M3 15h7v6H3z M14 12h7v9h-7z',
    'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
    'M3 11h18q-1 9-9 9t-9-9 M9 11Q3 10 4 4q6 0 6 7 M13 11q0-8 8-9 0 8-8 9',
    'M3 8h18l-5-5 M21 16H3l5 5', 'M4 12l5 5L20 6'
  ];
  const iconMarkup = path => '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+path+'"/></svg>';
  rail.querySelectorAll('.nav-button').forEach((item,i) => {
    // The review counter replaces its button text whenever the queue changes.
    if (item.dataset.appView === 'review') {
      const sync = () => {
        if (item.firstElementChild) return;
        const label = item.textContent.replace(/^✓\s*/, '');
        item.innerHTML = '<span class="nav-icon"></span><span></span>';
        item.lastElementChild.textContent = label;
        item.setAttribute('aria-label',label);
        item.firstElementChild.innerHTML = iconMarkup(icons[i]);
      };
      sync();
      new MutationObserver(sync).observe(item,{childList:true});
      return;
    }
    item.setAttribute('aria-label',item.lastElementChild.textContent);
    item.querySelector('.nav-icon').innerHTML = iconMarkup(icons[i]);
  });
  const password = gate.querySelector('input');
  const reveal = document.createElement('button');
  reveal.type = 'button';
  reveal.id = 'revealPass';
  function conceal() {
    password.type = 'password';
    reveal.textContent = 'แสดง';
  }
  conceal();
  reveal.onclick = () => {
    if (password.type === 'text') return conceal();
    password.type = 'text';
    reveal.textContent = 'ซ่อน';
  };
  password.after(reveal);
  new MutationObserver(() => {
    conceal();
    if (book.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = rail.getBoundingClientRect();
    const cx = target.x + target.width/2;
    const cy = target.y + target.height/2;
    const covers = document.createElement('div');
    covers.id = 'unlockMotion';
    const bead = document.createElement('div');
    covers.append(bead);
    document.body.append(covers);
    const timing = {duration:1550, easing:'ease-in-out'};
    bead.animate([
      {width:'min(380px,90vw)',height:'368px',borderRadius:'26px'},
      {offset:.32,width:'60px',height:'60px',borderRadius:'60px',left:'50%',top:'50%',rotate:'-25deg'},
      {offset:.72,width:'54px',height:'54px',left:cx+'px',top:cy+'px',rotate:'0deg'},
      {width:target.width+'px',height:target.height+'px',left:cx+'px',top:cy+'px',borderRadius:'32px'}
    ],{...timing,fill:'forwards'});
    covers.animate([{opacity:1},{opacity:1,offset:.81},{opacity:0}],timing)
      .finished.finally(()=>covers.remove());
  }).observe(book,{attributes:true,attributeFilter:['hidden']});
})();
