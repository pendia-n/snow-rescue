// Check once on entry, before a game or drawing session starts.
(() => {
  const marker = 'balagan-session-restored';
  try {
    const previous = Number(sessionStorage.getItem(marker));
    if (Date.now() - previous > 300000) {
      sessionStorage.setItem(marker, String(Date.now()));
      location.replace('/auth/restore?' + new URLSearchParams({next:location.pathname+location.search+location.hash}));
      return;
    }
  } catch { /* Storage can be disabled. Manual sign-in remains available. */ }
  let claimedDay, pending=false;
  async function visit() {
    const day=Math.floor((Date.now()-75900000)/86400000);
    if (document.hidden || pending || day===claimedDay) return;
    pending=true;
    try {
      const response=await fetch('/auth/visit',{method:'POST',credentials:'same-origin',cache:'no-store'});
      if(response.ok){
        const user=await response.json();
        if(user)document.dispatchEvent(new CustomEvent('balagan-user',{detail:user}));
        claimedDay=day;
      }
    } catch { /* Retry on the next interaction. */ }
    finally { pending=false; }
  }
  document.addEventListener('DOMContentLoaded',visit,{once:true});
  for(const event of ['pointerdown','keydown','visibilitychange'])document.addEventListener(event,visit,{passive:true});
})();
