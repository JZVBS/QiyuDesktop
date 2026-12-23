const vectors={
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
 down:'<path d="m6.5 9 5.5 5.5L17.5 9"/>',
 layers:'<path d="m3 7 9-4 9 4-9 4-9-4zm0 5 9 4 9-4m-18 5 9 4 9-4"/>',
 display:'<rect x="2.5" y="4" width="19" height="13" rx="3"/><path d="M12 17v3m-4 0h8"/>',
 timer:'<circle cx="12" cy="13.5" r="8"/><path d="M10 2h4m-2 3V2m6 6 2-2m-8 8 3-4"/>',
 digital:'<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M7 10v4m4-4v4m3-3h.1m-.1 2h.1m3-3v4"/>',
 disk:'<rect x="2.5" y="12" width="19" height="8" rx="2.7"/><path d="m2.8 13 3-8q.5-1.2 2-1.2h8.4q1.5 0 2 1.2l3 8M15 16h.2m2.8 0h.1"/>',
 widgets:'<rect x="3" y="3" width="10" height="8" rx="2.3"/><rect x="16" y="3" width="5" height="8" rx="2"/><rect x="3" y="14" width="6" height="7" rx="2"/><rect x="12" y="14" width="9" height="7" rx="2"/>',
 fold:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16m7-11-3 3 3 3"/>',
 unfold:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16m5-11 3 3-3 3"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2"/>',
 search:'<circle cx="10.8" cy="10.8" r="7.5"/><path d="m16.3 16.3 5 5"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 wall:'<rect x="2.5" y="3.5" width="19" height="17" rx="4"/><circle cx="8" cy="9" r="1.8"/><path d="m4 18 4-4 2 2 5-6 6.5 7"/>',
 gear:'<path d="M10 2.5h4l.7 2.3 2 .9 2.3-1 2 3.5-1.6 1.8v3.8l1.6 1.9-2 3.5-2.4-.9-1.9.9-.7 2.3h-4l-.7-2.3-2-.9-2.3.9-2-3.5L4.6 14v-4L3 8.2l2-3.5 2.4 1 1.9-.9z"/><circle cx="12" cy="12" r="3.6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',
 tune:'<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
 back:'<path d="m15 6-6 6 6 6"/>',next:'<path d="m9 6 6 6-6 6"/>',
 check:'<path d="m4 12 5 5L20 6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 folder:'<path d="M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 file:'<path d="M13 3H6q-2 0-2 2v14q0 2 2 2h12q2 0 2-2V10z M13 3v7h7M8 14h8M8 17h6"/>',
 app:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 9h18M7 6h1"/>',
 pin:'<path d="m14 3 7 7-4 1-4 4-1 4-7-7 4-1 4-4zM9 15l-6 6"/>',
 location:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
 open:'<path d="M14 4h6v6M20 4 10 14M10 5H5v14h14v-5"/>',
 eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
 refresh:'<path d="M20 10a8 8 0 1 0-.3 5M20 4v6h-6"/>',
 exit:'<path d="M7 4a9 9 0 1 0 10 0M12 2v10"/>',
 tag:'<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1"/>',
 edit:'<path d="m4 15 12-12 5 5L9 20l-6 1zM13 6l5 5"/>',
 bin:'<path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 play:'<path d="M6 3v18l14-9z" fill="currentColor"/>',pause:'<path d="M8 4v16M16 4v16" stroke-width="4"/>',
 video:'<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',
 code:'<path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"/>',
 laptop:'<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M2 20h20"/>'
};
function icon(key,size=20){
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" aria-hidden="true">${vectors[key]||''}</svg>`;
}
const escapeText=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const controlPanelIcon=`<svg class="panelGear" width="1em" height="1em" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id="gearTile" x2="0" y2="1">
      <stop stop-color="#f3f8ff"/><stop offset=".53" stop-color="#c9d7e9"/><stop offset="1" stop-color="#8a9db7"/>
    </linearGradient>
    <linearGradient id="gearInset" x2="0" y2="1">
      <stop stop-color="#233850"/><stop offset="1" stop-color="#607993"/>
    </linearGradient>
    <linearGradient id="gearMetal" x2=".22" y2="1">
      <stop stop-color="white"/><stop offset=".57" stop-color="#e3edfa"/><stop offset="1" stop-color="#b1c4de"/>
    </linearGradient>
  </defs>
  <rect x="1.5" y="1.5" width="61" height="61" rx="15" fill="url(#gearTile)" stroke="#fff" stroke-opacity=".6"/>
  <circle cx="32" cy="32.6" r="25.2" fill="url(#gearInset)" stroke="#f5fbff" stroke-width="1.5"/>
  <circle cx="32" cy="32" r="22.5" fill="none" stroke="#b7c8e8" stroke-opacity=".6" stroke-width="2" stroke-dasharray="1.45 2.48"/>
  <g fill="url(#gearMetal)" stroke-linejoin="round" stroke="#f1f7ff" stroke-width="1.4">
    <path fill-rule="evenodd" d="M29 12h6l1.3 5.2 3.2 1.3 4.6-2.7 4.1 4.1-2.7 4.6 1.3 3.2L52 29v6l-5.2 1.3-1.3 3.2 2.7 4.6-4.1 4.1-4.6-2.7-3.2 1.3L35 52h-6l-1.3-5.2-3.2-1.3-4.6 2.7-4.1-4.1 2.7-4.6-1.3-3.2L12 35v-6l5.2-1.3 1.3-3.2-2.7-4.6 4.1-4.1 4.6 2.7 3.2-1.3ZM32 22a10 10 0 1 0 0 20 10 10 0 1 0 0-20Z"/>
  </g>
  <circle cx="32" cy="32" r="6" fill="url(#gearMetal)"/>
</svg>`;
function picture(entry){
  if(entry.id==='controlPanel')return controlPanelIcon;
  if(entry.id==='launch')return '<span class="launcher">'+['#ff6559','#ffca4e','#56db97','#6acbff','#5d86fd','#bd72f0','#fa81b8','#ff9051','#62c6df'].map(c=>`<i style="background:linear-gradient(#ffffff4a,transparent),${c}"></i>`).join('')+'</span>';
  if(entry.id==='trash')return '<span class="trash"><b></b><i></i></span>';
  if(entry.kind==='folder')return '<span class="folder"><i></i></span>';
  if(entry.icon && entry.icon.startsWith('data:image/png;base64,'))return `<img draggable="false" src="${escapeText(entry.icon)}" alt="">`;
  if(entry.kind==='app')return `<span class="generic">${escapeText(entry.name[0].toUpperCase())}</span>`;
  const e=(entry.ext||'').toLowerCase();
  const color=/^(jpg|png|gif|jpeg|webp|avif|bmp|svg)$/.test(e)?'#df679d':/^(mp4|avi|mkv|mp3|wav|mov)$/.test(e)?'#9061da': /^(xls|xlsx|csv)$/.test(e)?'#21a471':/^(pptx?|pdf)$/.test(e)?'#ec5b45':/^(blend|zip|7z|rar)$/.test(e)?'#ef913b':'#347edf';
  return `<span class="doc" style="--doc:${color}"><i></i><b>${escapeText((e||'FILE').slice(0,5).toUpperCase())}</b></span>`;
}
