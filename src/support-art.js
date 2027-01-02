"use strict";
const icon = s => "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(s);
const cabinet = icon(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 276">
<defs><linearGradient id="wall" x2=".13" y2="1"><stop stop-color="#190f18"/><stop offset="1" stop-color="#542e25"/></linearGradient>
<linearGradient id="wood"><stop stop-color="#6f3e30"/><stop offset=".18" stop-color="#a35c38"/><stop offset=".8" stop-color="#7f422d"/><stop offset="1" stop-color="#512a28"/></linearGradient>
<linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#905537"/><stop offset="1" stop-color="#422431"/></linearGradient>
<radialGradient id="light"><stop stop-color="#ffbd63" stop-opacity=".84"/><stop offset="1" stop-color="#f47921" stop-opacity="0"/></radialGradient>
<g id="post" stroke="#3f2321" fill="url(#wood)" stroke-width="2">
<path d="M57 52h25v166H57z"/><path fill="#552c27" d="M52 53h36v14H52zM52 193h36v14H52z"/>
<path stroke="#efb66b" d="M60 69v121M54 63h31M54 197h31"/><path stroke="#542a22" stroke-width=".8" d="M74 75q-6 43-1 64t-1 48M69 86l-2 53"/>
<path fill="#d59959" d="M70 112l5 10-5 10-5-10z"/></g></defs>
<ellipse cx="150" cy="251" rx="144" ry="20" opacity=".24" fill="#211221"/>
<g stroke="#361f21" stroke-width="2.6" stroke-linejoin="round">
<path d="M54 44h192v166H54z" fill="url(#wall)"/>
<path d="M76 193h148l15 19H61z" fill="#9d5833"/>
<ellipse cx="150" cy="184" rx="82" ry="50" fill="url(#light)" stroke="none"/>
<path d="M84 64h132v125H84z" fill="none" stroke="#ae6d38" stroke-width="1"/>
<path d="M91 89q20 0 20-19m78 0q0 19 20 19" stroke="#ce8a50" fill="none"/>
<use href="#post"/><use href="#post" transform="translate(300 0)scale(-1 1)"/>
<path d="M37 42h226v12H37zM49 55h202v7H49zM38 210h224v37H38z" fill="url(#wood)"/>
<path d="M24 41Q56 24 67 12h166q11 12 43 29zM22 40h256v9H22zM56 8h188v7H56zM26 205h248v10H26zM28 242h244v11H28z" fill="url(#roof)"/>
<path d="M26 42h248M31 207h238M59 10h182M32 244h236M45 220h210v16H45z" stroke-width="1.3" stroke="#efbd76" fill="none"/>
<path d="M106 16L85 39M194 16l21 23M150 16v22" stroke="#452929" stroke-width="1.4"/>
<path d="M150 32l6 11 10 5-10 5-6 11-6-11-10-5 10-5z" fill="#ebb772"/>
<path d="M150 37l4 11-4 11-4-11z" fill="#6bc2c6" stroke-width="1.3"/>
</g><g fill="#ffdf9d"><path d="M150 80l3 12 8 3-8 3-3 12-3-12-8-3 8-3z"/><circle cx="119" cy="124" r="1.5"/><circle cx="183" cy="114" r="2"/><circle cx="170" cy="134" r="1"/><circle cx="131" cy="107" r="1.3"/></g></svg>`);
const charm = icon(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 48">
<path d="M3 5Q42 10 81 5L79 21Q61 21 52 42Q42 46 32 42Q23 21 5 21Z" fill="#fffcf2" stroke="#876356" stroke-width="2"/>
<path d="M5 10Q42 16 79 10M8 17Q27 18 34 41M76 17Q57 18 50 41" stroke="#d6c8bf" stroke-width="2.5" fill="none"/>
<path d="M42 12Q26 1 34 17L41 14L38 21H40L42 15L45 21H47L43 14L50 17Q57 1 42 12Z" fill="#393344"/></svg>`);
module.exports={cabinet,charm};
